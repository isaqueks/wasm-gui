# SPECS — "CloudDash": UI nativa renderizada 100% em WebAssembly

> Projeto recreativo: um dashboard estilo Cloudflare onde **toda a UI é renderizada
> pixel a pixel dentro do WASM** (AssemblyScript) num framebuffer RGBA, e o JavaScript
> apenas encaminha eventos de input e copia o buffer para um `<canvas>`.
> Nenhum elemento DOM de UI além do canvas. Deve parecer uma aplicação nativa.

---

## 1. Visão geral da arquitetura

```
┌────────────────────────────── Browser ──────────────────────────────┐
│                                                                      │
│  www/host.js (fino, "burro")            app.wasm (AssemblyScript)   │
│  ─────────────────────────────          ───────────────────────────  │
│  • cria <canvas> fullscreen      init→  • framebuffer RGBA (u32)     │
│  • assa atlas de glifos (1x, no  ────►  • rasterizador 2D com AA     │
│    boot, com canvas offscreen)          • engine de texto (atlas)    │
│  • encaminha mouse/teclado/roda  ────►  • immediate-mode GUI         │
│  • rAF: chama frame(t)           ────►  • widgets + telas do app     │
│  • se frame()==1: putImageData   ◄────  • getFrameBufferPtr()        │
│  • aplica cursor (getCursor())   ◄────                               │
└──────────────────────────────────────────────────────────────────────┘
```

Regras de ouro:
1. **JS nunca desenha UI.** A única exceção é a preparação de *asset*: assar o atlas
   de glifos da fonte do sistema uma vez no boot (e em resize de DPR) — isso é
   carregamento de recurso, não rendering de UI.
2. **WASM nunca vê o DOM.** Comunicação apenas via exports numéricos e memória linear.
3. Todas as coordenadas trocadas na ABI são em **pixels físicos** (já multiplicados
   por `devicePixelRatio`). O engine guarda `dpr` e converte tokens lógicos com
   `px(v) = v * dpr`.

### Toolchain
- **AssemblyScript** (`assemblyscript` mais recente via npm) → `app.wasm`.
- Sem bundler. `www/index.html` + `www/host.js` (ES module) servidos estaticamente.
- Servir com `npx serve www` (ou `python -m http.server -d www`).
- SO alvo do dev: Windows 11, PowerShell. Citar caminhos sempre entre aspas
  (o diretório do projeto contém espaços).

### Estrutura de arquivos
```
WASM-GUI/
  SPECS.md              ← este arquivo
  package.json          ← scripts: asbuild, serve, start
  asconfig.json         ← target release → www/app.wasm (+ .wat opcional em debug)
  assembly/
    index.ts            ← só a ABI (exports) e wiring
    env.ts              ← estado global: dpr, largura/altura, tempo, dirty flags
    fb.ts               ← framebuffer, alloc, clear, blend de pixel (straight alpha)
    draw.ts             ← primitivas: rect, roundRect AA (SDF), círculo, linha, sombra
    text.ts             ← registro de fontes/glifos, measureText, drawText
    icons.ts            ← ícones procedurais (chevron, lupa, nuvem, check, X, gear…)
    theme.ts            ← design tokens (cores, radii, espaçamentos, tipografia)
    input.ts            ← fila/estado de input: mouse, teclado, wheel, mods
    ui.ts               ← core imgui: ids, hot/active/focus, layout helpers, clip,
                          scroll containers, animações (lerp por tempo), caret
    widgets.ts          ← button, input de texto, checkbox, radio, toggle, select,
                          slider, tabs, badge, tooltip, modal, toast, tabela
    app.ts              ← telas do aplicativo (sidebar, topbar, conteúdo, roteamento)
  www/
    index.html          ← canvas + loading; visual mínimo (fundo branco)
    host.js             ← host completo (descrito na §5)
  README.md             ← como buildar e rodar
```

---

## 2. ABI (contrato exato entre host.js e app.wasm)

Todos os exports abaixo são obrigatórios, com estas assinaturas exatas
(tipos AssemblyScript; no JS tudo chega como number):

```ts
// ── ciclo de vida ────────────────────────────────────────────────
export function init(width: i32, height: i32, dpr: f32): void
export function resize(width: i32, height: i32, dpr: f32): void
// Renderiza se necessário. Retorna 1 se o framebuffer mudou (host faz blit), 0 senão.
export function frame(timeMs: f64): i32
export function getFrameBufferPtr(): usize   // RGBA8888, width*height*4 bytes

// ── input (coordenadas em pixels físicos) ───────────────────────
export function onMouseMove(x: f32, y: f32): void
export function onMouseDown(x: f32, y: f32, button: i32): void  // 0=esq,1=meio,2=dir
export function onMouseUp(x: f32, y: f32, button: i32): void
export function onWheel(dx: f32, dy: f32): void                 // deltas físicos
export function onKeyDown(key: i32, mods: i32): void            // enum Key + bitmask
export function onKeyUp(key: i32, mods: i32): void
export function onChar(codepoint: i32): void                    // texto digitado
export function onBlur(): void                                  // janela perdeu foco
export function getCursor(): i32   // 0=default 1=pointer 2=text 3=ew-resize 4=ns-resize

// ── fontes (host assa o atlas e envia) ──────────────────────────
// Aloca o atlas alpha-8 (1 byte/pixel) e retorna o ponteiro para o host escrever.
export function atlasAlloc(w: i32, h: i32): usize
// Métricas em PIXELS FÍSICOS (a fonte foi rasterizada a sizePx*dpr).
export function registerFont(id: i32, sizePx: f32, ascent: f32, descent: f32, lineHeight: f32): void
export function addGlyph(fontId: i32, codepoint: i32,
                         ax: i32, ay: i32, w: i32, h: i32,      // retângulo no atlas
                         bearingX: f32, bearingY: f32,           // offset do pen ao topo-esq do bitmap
                         advance: f32): void
export function fontsReady(): void   // fim do upload; UI pode desenhar texto
```

`memory` é exportada (padrão do AS). **Atenção no host:** a memória pode crescer
(`memory.grow`) — recriar o `Uint8ClampedArray` view a cada frame antes do
`putImageData`, nunca cachear o view.

### Enum de teclas (`key`) e modificadores (`mods`)
```
Key: 1=Backspace 2=Delete 3=Left 4=Right 5=Up 6=Down 7=Home 8=End
     9=Enter 10=Tab 11=Escape 12=PageUp 13=PageDown 14=A(p/ Ctrl+A)
Mods (bitmask): 1=Shift 2=Ctrl 4=Alt 8=Meta
```
O host mapeia `event.key`; teclas de caractere único (`e.key.length===1`, sem
Ctrl/Meta) viram `onChar(codepoint)`. Ctrl+A → `onKeyDown(14, 2)` (selecionar tudo
no input focado).

### Fontes registradas (IDs fixos, usados por theme.ts e host.js)
| id | uso            | tamanho lógico | peso |
|----|----------------|----------------|------|
| 0  | caption/badge  | 12px           | 400  |
| 1  | small          | 13px           | 400  |
| 2  | body           | 14px           | 400  |
| 3  | body-semibold  | 14px           | 600  |
| 4  | h3             | 16px           | 600  |
| 5  | h2             | 20px           | 700  |
| 6  | h1             | 28px           | 700  |

Família: `-apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`.

**Charset do atlas** (assado para cada fonte):
ASCII imprimível (U+0020–U+007E) + `ÀÁÂÃÄÇÈÉÊËÌÍÎÏÑÒÓÔÕÖÙÚÛÜàáâãäçèéêëìíîïñòóôõöùúûü·•–—…°§ªº©`.
Codepoint ausente no drawText → desenhar o glifo de `?`.

---

## 3. Engine de rendering (assembly/)

### Framebuffer (fb.ts)
- Buffer `StaticArray`/heap de `width*height*4` bytes, layout RGBA (R no byte 0 —
  compatível com `ImageData`). Alpha final sempre 255.
- Blend: straight alpha, `out = src*a + dst*(1-a)`, por canal, inteiro rápido.
- `clear(color)`, `blendPixel(x,y,color,coverage)`, clipping por retângulo de clip
  corrente (stack de clips em ui.ts).

### Primitivas (draw.ts) — qualidade é prioridade
- `fillRect(x,y,w,h,color)` — coordenadas f32; bordas fracionárias com AA por cobertura.
- `fillRoundRect(x,y,w,h,r,color)` — **AA obrigatório** via distância assinada ao
  contorno (coverage = clamp(0.5 - dist, 0, 1)); raios por canto uniformes bastam.
- `strokeRoundRect(x,y,w,h,r,strokeW,color)` — anel SDF.
- `fillCircle`, `strokeCircle`, `line(x0,y0,x1,y1,w,color)` com AA.
- `shadowRoundRect(x,y,w,h,r,blur,alpha)` — sombra barata: 4–6 camadas de
  roundRects expandidos com alpha decrescente (sem gaussian real). Sutil, como
  `box-shadow: 0 1px 3px rgba(0,0,0,.08)`.
- Gradiente vertical simples `fillRectGradV` (para hover states, opcional).

### Texto (text.ts)
- Atlas alpha-8 na memória; glifos por `Map<u32,Glyph>` por fonte (chave
  `fontId<<21 | codepoint`).
- `drawText(fontId, text, x, y, color)` — `y` é a **baseline**; itera codepoints
  UTF-16 (surrogates podem ser ignorados), blenda o alpha do glifo com a cor.
- **PIXEL-PERFECT (obrigatório):** o bitmap de cada glifo deve ser blitado em
  coordenadas INTEIRAS nos dois eixos — arredondar `pen.x + bearingX` e
  `baseline − bearingY` para inteiro por glifo (o avanço acumula em f32, mas o
  blit é sempre inteiro). Nunca reamostrar/escalar o bitmap do glifo.
- **Blend de texto gamma-aware:** blend linear de alpha deixa texto escuro em
  fundo claro "fino/borrado". Aplicar correção no alpha do glifo antes do blend
  (ex.: `a' = pow(a, 1/1.43)` via LUT de 256 entradas pré-computada) — ajustar a
  curva até texto escuro em fundo branco parecer denso e nítido como texto nativo.
- `measureText(fontId, text): f32`, `lineHeight(fontId)`, `ascent(fontId)`.
- `drawTextClipped`/elipsização com `…` quando exceder maxWidth (usado em tabela/sidebar).

### Ícones (icons.ts)
Procedurais, desenhados com primitivas (sem imagens): chevron right/down, lupa,
nuvem Cloudflare (silhueta simplificada em laranja), sino, engrenagem, check,
X/close, usuário (círculo+ombros), setas, ponto de status, hambúrguer, `{ }`,
escudo, raio, banco de dados, play, globo, cadeado. Assinatura:
`icon(kind: i32, cx: f32, cy: f32, size: f32, color: u32)`.

---

## 4. UI core (immediate-mode) e widgets

### ui.ts — contexto imgui
- IDs por hash (FNV-1a de string + seed hierárquica). Estado: `hotId`, `activeId`,
  `focusId`, posição do mouse, botões, wheel acumulado, chars/keys do frame.
- **Dirty rendering:** redesenhar só quando (a) houve input, (b) há animação ativa,
  (c) caret piscando com input focado, (d) resize. `frame()` retorna 0 nos demais
  casos. Animações: helper `animTo(id, target, speedPerSec)` que interpola e marca
  frame como "ainda animando".
- Stack de clip rects (interseção). Scroll container: `beginScroll(id,x,y,w,h,contentH)`
  / `endScroll()` — wheel move o offset com clamp; scrollbar overlay fina (6px,
  `#00000033`) que aparece durante scroll/hover e some com fade.
- Estado de edição de texto (um global, do input focado): string UTF-16, caret,
  seleção (âncora+caret), inserção via onChar, Backspace/Delete/setas/Home/End,
  Shift+setas seleciona, Ctrl+A seleciona tudo, clique posiciona caret,
  arrastar seleciona, caret pisca (530ms), scroll horizontal interno se exceder.

### widgets.ts — catálogo (estilo Cloudflare, ver tokens §6)
Todos com transições de hover/press animadas (~120ms) e cursor adequado:

| widget | comportamento/visual |
|---|---|
| `button` | variantes: `primary` (azul, texto branco), `secondary` (branco, borda cinza, texto azul-escuro), `danger`, `ghost`; estados hover/active/disabled/focus-ring; altura 36px lógicos, radius 6, padding-x 16, fonte id3 |
| `textInput` | borda 1px `#d9d9d9`, radius 6, altura 36; foco = borda azul + ring 3px `rgba(0,81,195,.18)`; placeholder cinza; suporte a seleção/caret conforme ui.ts; variante `search` em pill (radius = h/2) com ícone de lupa à esquerda |
| `checkbox` | 16px, radius 3; marcado = fundo azul + check branco; animação de escala do check |
| `radio` | círculo 16px, ponto interno animado |
| `toggle` | trilho 36×20 radius 10, knob branco 16px com sombra, anima posição+cor (cinza→azul) |
| `select` | como textInput + chevron; abre dropdown overlay (lista, hover, check no selecionado, sombra, radius 6, max-h com scroll); fecha em clique fora/Escape |
| `slider` | trilho 4px cinza, preenchido azul, knob 16px com sombra; drag |
| `tabs` | linha inferior; aba ativa: texto azul + underline 2px azul animado (desliza) |
| `badge` | pill 11px, ex.: "Beta" (fundo `#fbe9d4`? não — usar cinza claro `#f2f2f2`, texto `#595959`), variantes success/warn |
| `card` | fundo branco, borda `#d9d9d9`, radius 8, sombra sutil |
| `table` | header 13px semibold cinza com fundo `#f7f7f8`, linhas 48px com borda inferior `#ebebeb`, hover `#f7f9fc` |
| `modal` | overlay `rgba(0,0,0,.35)` com fade, painel central 480px radius 8 com sombra grande, anima scale .96→1; Escape/X/Cancelar fecham |
| `toast` | canto inferior-direito, desliza de baixo, some após 4s; ícone check verde; empilha |
| `tooltip` | após ~500ms de hover em ícones da topbar |
| `progress`/`spinner` | barra 4px azul; spinner arco girando (usado no loading fake) |

---

## 5. Host JS (www/)

### index.html
- `<!doctype html>`, fundo `#fff`, `margin:0; overflow:hidden`, canvas
  `position:fixed; inset:0; width:100vw; height:100vh`, `<title>CloudDash — WASM UI</title>`.
- Texto "Carregando…" simples que o host remove quando `fontsReady`.

### host.js (ES module) — responsabilidades
1. `WebAssembly.instantiateStreaming(fetch('./app.wasm'))` (fallback arrayBuffer).
   Imports: fornecer `env.abort` (log no console) e, opcionalmente, `env.logf`/`env.logi`
   para debug (`(v: f64) => console.log(v)`).
2. Dimensionar canvas — **PIXEL-PERFECT (obrigatório):** o backing store deve
   casar 1:1 com os pixels físicos do monitor, senão o browser reescala o canvas
   e TUDO fica borrado (especialmente em DPR fracionário como 1.25/1.5 do
   Windows). Usar `ResizeObserver` com `devicePixelContentBoxSize` (tamanho
   exato em device px; fallback `round(cssSize*dpr)` onde não suportado);
   `canvas.width/height` = exatamente esse valor; `image-rendering: pixelated`
   como cinto de segurança. Chamar `init`/`resize` com esses valores. Mudança de
   DPR (zoom/monitor) → re-assar atlas e reenviar fontes antes do resize.
   Rasterizar fontes em tamanho físico INTEIRO: `round(sizePx*dpr)`.
3. **Assar atlas:** para cada fonte da tabela §2, com um canvas 2D offscreen:
   `ctx.font = "<weight> <size*dpr>px <família>"`, medir cada char do charset com
   `measureText` (usar `actualBoundingBoxLeft/Right/Ascent/Descent`), empacotar
   em linhas (shelf packing) num atlas único (potência de 2, tipicamente
   1024–2048), desenhar com `fillText` em branco sobre transparente, extrair
   canal alpha para o buffer `atlasAlloc`, e chamar `registerFont`/`addGlyph`
   (métricas do `TextMetrics`: ascent = `fontBoundingBoxAscent` (fallback
   `actualBoundingBoxAscent` de "Mg"), lineHeight = ascent+descent+leading ~1.4×size).
   Depois `fontsReady()`.
4. Eventos → ABI (coordenadas × dpr): pointermove/down/up (com `setPointerCapture`),
   wheel (`preventDefault`, normalizar deltaMode), keydown/keyup/blur, contextmenu
   suprimido. Mapear teclas conforme enum §2.
5. Loop: `requestAnimationFrame(t => { if (exports.frame(t)) blit(); cursor(); })`.
   Blit: `new ImageData(new Uint8ClampedArray(memory.buffer, ptr, w*h*4), w, h)` →
   `ctx.putImageData(img, 0, 0)`. Recriar o view a cada blit (memória pode crescer).
   Cursor: mapear `getCursor()` → `canvas.style.cursor`.

### package.json / asconfig.json
- `npm run asbuild` → `asc assembly/index.ts --target release` gerando
  `www/app.wasm` (otimizado, `-O3`, shrinkLevel 1); target `debug` com sourcemap.
- `npm start` → build + `npx serve www` (ou `python -m http.server 8080 -d www`).
- devDependency: `assemblyscript`. Nada mais.

---

## 6. Design system — "Cirrus-like" (réplica do dashboard Cloudflare)

### Tokens de cor (theme.ts, formato 0xAARRGGBB)
```
brand-orange   #F6821F   (logo nuvem)
blue           #0051C3   (primário: botões, links, seleção)
blue-hover     #003F9E
blue-active    #003681
blue-ring      rgba(0,81,195,0.18)
text           #313131   (títulos/corpo forte)
text-secondary #595959   (subtítulos, labels)
text-muted     #797979   (placeholders, captions)
border         #D9D9D9
border-subtle  #EBEBEB
bg             #FFFFFF
bg-hover       #F5F5F5   (itens de nav/hover)
bg-selected    #F0F0F0   (item de nav ativo)
bg-table-head  #F7F7F8
row-hover      #F7F9FC
success        #10B981   / danger #DC2626 / warn #D97706
shadow         rgba(0,0,0,0.08)
```

### Profundidade ("semi-3D") — a alma do estilo dos componentes
O objetivo NÃO é replicar telas da Cloudflare, e sim o *design language* dos
componentes dela: controles com leve relevo, profundidade e materialidade.
Receita por componente (draw.ts precisa de `fillRoundRectGradV` — gradiente
vertical dentro de roundRect com AA — e de highlight/sombra interna):

- **Botão primary:** gradiente vertical sutil (topo ~8% mais claro que a base,
  ex. #1263D6 → #0051C3), borda 1px um tom mais escura que a base (#00418F),
  highlight interno de 1px no topo `rgba(255,255,255,.25)`, drop shadow
  `0 1px 2px rgba(0,0,0,.15)`. Hover: gradiente inteiro ~6% mais claro + sombra
  um pouco maior. Pressed: gradiente invertido/escurecido + sombra interna no
  topo `rgba(0,0,0,.15)` + conteúdo desce 1px. Focus: ring 3px azul translúcido.
- **Botão secondary:** fundo branco→#F7F7F8 (gradiente quase imperceptível),
  borda #C9C9C9, highlight topo branco, drop shadow `0 1px 2px rgba(0,0,0,.08)`;
  pressed com fundo #EFEFEF e sombra interna.
- **Inputs:** fundo branco, borda #C9C9C9, **sombra interna** no topo
  `0 1px 2px rgba(0,0,0,.06) inset` (dá o efeito "cavado"); foco = borda azul +
  ring 3px.
- **Toggle/checkbox/radio/slider-knob:** knobs/caixas com gradiente sutil +
  drop shadow; trilhos "cavados" com sombra interna.
- **Cards/tabelas/modais:** superfícies elevadas — borda #D9D9D9 + sombra em
  2 camadas (`0 1px 2px .06` + `0 4px 12px .06`); modal com sombra grande.
- Radius padrão 6 (controles) / 8 (superfícies). Nada de flat total nem de
  skeuomorfismo pesado: relevo *sutil*, como o dashboard real da Cloudflare.

### Métricas de layout (lógicas; multiplicar por dpr)
- Topbar: h 56, fundo branco, borda inferior `border-subtle`. Esquerda: logo nuvem
  laranja (28px) + email `iskschluter@gmail.com'…` (fonte 2) + chevron-down.
  Direita: "✦ Ask AI", "? Suporte" (fonte 2, hover azul) e avatar círculo cinza.
- Sidebar: w 260, fundo branco, borda direita `border-subtle`, scroll próprio.
  Item: h 36, padding-x 16, ícone 16px cinza + label fonte 2 `text`; hover
  `bg-hover`; selecionado `bg-selected` + fonte 3. Seções com label 12px
  `text-muted` (ex.: "Proteja e conecte"). Grupos expansíveis com chevron
  (right→down animado). Subitens indent 44px, h 32.
- Conteúdo: max-w 1100 centralizado-esquerda com padding 40; fundo branco.
- Footer do conteúdo: links 13px `text-secondary` separados por `|`, © 2026.

### Estrutura do app (app.ts) — showcase de componentes ("CloudKit")
O app é uma **galeria/showcase de componentes** (estilo Storybook nativo), NÃO
uma réplica de telas da Cloudflare. Topbar 56px (logo nuvem laranja + "CloudKit"
em fonte 5 + à direita "✦ Tema", "? Sobre", avatar — com tooltips). Sidebar 260px
com as categorias abaixo (item ativo com bg-selected, hover, ícones), conteúdo
scrollável max-w 1100 padding 40, cada tela com h1 + subtítulo + seções em cards
(h3 + descrição curta + demos interativas lado a lado com espaçamento generoso):

1. **Visão geral** (inicial): hero com título "CloudKit — UI 100% WebAssembly",
   parágrafo explicando a arquitetura, linha de 4 stat-cards (ex.: "0 nós DOM",
   "~30 KB de WASM", "60 fps", "1 canvas") com números grandes, e uma grade de
   cards-atalho para as demais telas (título + descrição + chevron, clicáveis).
2. **Botões**: variantes primary/secondary/danger/ghost; estados normal/hover/
   pressed/disabled/focus; 3 tamanhos (sm 28 / md 36 / lg 44); botão com ícone;
   grupo de botões segmentado (segmented control); split button (ação + chevron
   com menu dropdown).
3. **Formulários**: inputs (normal, com placeholder, desabilitado, inválido com
   hint vermelho, com ícone, search pill), select, multiline NÃO é necessário;
   checkbox (+ estado indeterminado), radio group, toggles (2 tamanhos), slider
   (com bolha de valor durante drag), stepper numérico (– valor +), grupo
   "Formulário de exemplo" com validação ao enviar + toast de sucesso.
4. **Tabelas**: tabela rica com: ordenação por coluna (clique no header alterna
   ▲/▼), seleção de linhas por checkbox (+ selecionar todas, header mostra "N
   selecionados" + botão danger "Excluir"), badges de status com ponto colorido,
   hover de linha, paginação (‹ 1 2 3 › + "10/página" select), busca que filtra.
   Dataset fake de ~23 linhas (serviços/deploys: nome, ambiente, status, região,
   data fixa "15 jul 2026").
5. **Listas**: list view com avatar+título+subtítulo+ação; tree view expansível
   (pastas/arquivos, chevrons animados, seleção); accordion (3 painéis com
   animação de altura); breadcrumbs; tags removíveis (chip com ×).
6. **Feedback**: badges (default/success/warn/danger); alert banners (info/
   success/warn/error com ícone e botão fechar); progress bar (com toggle
   "Simular progresso"); spinner em 3 tamanhos; skeleton loading (blocos
   pulsando, toggle liga/desliga); tooltip; empty-state (ícone grande + texto +
   botão).
7. **Overlays**: botões que abrem — modal de formulário (input+select+toggle →
   Cancelar/Salvar → toast), modal de confirmação destrutiva (botão danger),
   dropdown menu (itens com ícone, separador, item danger), toast nos 3 sabores.

Transição de tela com fade rápido (80ms); hover em tudo que é clicável;
qualquer tela extra criativa é bem-vinda desde que consistente com o tema.

---

## 7. Restrições do AssemblyScript (IMPORTANTE para quem implementa)

- **Closures NÃO são suportadas** (funções aninhadas não capturam locals).
  Usar funções top-level + estado em globals/classes.
- Sem regex; strings UTF-16 com API parcial (charCodeAt/indexOf/slice ok).
- Tipos explícitos: `i32/u32/f32/f64/usize/bool`; literais precisam de cast
  consciente; comparação de `u32` com sinal é armadilha.
- `Map`, `Set`, `Array`, `StaticArray`, `String` disponíveis. Ponteiros crus:
  `load<u8>/store<u8>` e `heap.alloc` (ou `new StaticArray<u8>` pinned).
- Para buffers expostos ao host (framebuffer, atlas), alocar com `heap.alloc`
  (fora do GC) OU manter referência global viva; retornar `usize` estável.
- Compilar com runtime padrão (`incremental`); não é preciso `--exportRuntime`.
- f32 vs f64: `Math.*` é f64; usar `Mathf.*` p/ f32 ou converter.

## 8. Qualidade / critérios de aceite

1. `npm install && npm run asbuild` conclui sem erros e gera `www/app.wasm`.
2. Smoke test headless (Node): instanciar o wasm com fontes fake (1 glifo),
   `init(1280,800,1)`, injetar `onMouseMove`+`frame` e verificar que o
   framebuffer não é todo zero e que não há trap. (script `test/smoke.mjs`,
   rodado com `node test/smoke.mjs`.)
3. Visual **A+ pixel-perfect**: bordas com AA limpo (sem serrilhado), hovers
   suaves, nenhum flicker. Texto NÍTIDO como nativo em DPR 1/1.25/1.5/2 —
   requisitos duros: backing store do canvas 1:1 com device px
   (devicePixelContentBoxSize), fontes rasterizadas em px físico inteiro,
   glifos blitados em coordenadas inteiras, blend de texto gamma-aware (LUT).
   Bordas de 1px lógico devem cair no grid físico: helper `snap(v)`/`snapRect`
   arredondando arestas de retângulos retos para inteiro antes de desenhar
   (widgets usam para bordas/fundos; AA fica só para cantos arredondados).
4. Interações completas: navegação de sidebar, modal de criação de token
   funcional de ponta a ponta (com toast e tabela), edição de texto com
   seleção/caret, dropdowns fechando em clique-fora, scroll com rolagem
   inercial NÃO necessária (scroll direto ok).
5. Performance: frame de render completo < 8ms em 1080p DPR1 (release build);
   dirty-flag evita rAF-blit quando idle.
6. Zero dependências de runtime além de `app.wasm` + `host.js`.
```
