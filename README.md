# CloudDash — UI nativa renderizada 100% em WebAssembly

Um dashboard estilo Cloudflare onde **toda a interface é desenhada pixel a pixel
dentro do WASM** (AssemblyScript) num framebuffer RGBA. O JavaScript é só a casca:
não desenha UI nenhuma, apenas assa o atlas de fontes, encaminha input e copia o
framebuffer para um `<canvas>`. O contrato completo está em [`SPECS.md`](./SPECS.md).

## Arquitetura (5 linhas)

1. `app.wasm` (AssemblyScript) mantém o framebuffer RGBA e todo o rasterizador/GUI.
2. `www/host.js` instancia o wasm e, no boot, assa o **atlas de glifos** das 7 fontes
   do sistema num canvas offscreen, enviando métricas e bitmaps alpha ao engine.
3. O host encaminha mouse/teclado/roda via exports numéricos (coordenadas em pixels
   físicos, já multiplicadas por `devicePixelRatio`).
4. A cada `requestAnimationFrame`, o host chama `frame(t)`; se retornar 1 (dirty),
   copia o framebuffer com `putImageData` e aplica o cursor de `getCursor()`.
5. Mudança de DPR (zoom) re-assa o atlas antes do `resize`; nenhum DOM de UI existe
   além do canvas.

## Como rodar

```powershell
npm install          # baixa o assemblyscript (única dependência)
npm run asbuild      # compila assembly/ → www/app.wasm
npm start            # build + serve www (npx serve www)
# alternativa de servidor estático:
python -m http.server 8080 -d www
```

Abra `http://localhost:8080` (ou a porta indicada pelo `serve`).

### Smoke test (headless, Node)

```powershell
node test/smoke.mjs
```

Instancia o `www/app.wasm` com fontes fake, roda `init(1280,800,1)` + `frame`, e
verifica que o framebuffer não é todo zero e que o pixel `(5,5)` é branco.

## Controles

- **Mouse:** hover destaca elementos clicáveis; clique aciona botões, abas, itens da
  sidebar e abre dropdowns/modais. Roda do mouse rola listas e a sidebar.
- **Teclado (input focado):** digitação insere texto; `Backspace`/`Delete`, setas,
  `Home`/`End` movem o caret; `Shift`+setas seleciona; `Ctrl`+`A` seleciona tudo.
- **Escape** fecha dropdowns e modais. **Tab** navega o foco.
