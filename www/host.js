// CloudDash — HOST JavaScript
// ---------------------------------------------------------------------------
// O host é "burro": ele instancia o app.wasm, assa o atlas de glifos das fontes
// do sistema, encaminha input e copia o framebuffer RGBA para um <canvas>.
// Nenhuma UI é desenhada em JS. A única exceção é assar o atlas (asset), o que
// o navegador exige que seja feito com um canvas 2D offscreen.
//
// Contrato (ABI) descrito em SPECS.md §2 e §5. Coordenadas trocadas com o WASM
// estão SEMPRE em pixels físicos (já multiplicados por devicePixelRatio).
// ---------------------------------------------------------------------------

'use strict';

// ── Constantes da ABI ──────────────────────────────────────────────────────

// Fontes registradas (§2). tamanho lógico em px CSS; multiplicado por dpr ao assar.
const FONTS = [
  { id: 0, size: 12, weight: 400 }, // caption/badge
  { id: 1, size: 13, weight: 400 }, // small
  { id: 2, size: 14, weight: 400 }, // body
  { id: 3, size: 14, weight: 600 }, // body-semibold
  { id: 4, size: 16, weight: 600 }, // h3
  { id: 5, size: 20, weight: 700 }, // h2
  { id: 6, size: 28, weight: 700 }, // h1
];

const FONT_FAMILY = '-apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

// Charset exato do §2: ASCII imprimível 32..126 + acentos PT + símbolos.
const CHARSET = (() => {
  let s = '';
  for (let c = 0x20; c <= 0x7e; c++) s += String.fromCharCode(c);
  s += 'ÀÁÂÃÄÇÈÉÊËÌÍÎÏÑÒÓÔÕÖÙÚÛÜàáâãäçèéêëìíîïñòóôõöùúûü·•–—…°§ªº©';
  // Deduplica preservando ordem (defensivo).
  const seen = new Set();
  let out = '';
  for (const ch of s) {
    if (!seen.has(ch)) { seen.add(ch); out += ch; }
  }
  return out;
})();

// Enum Key (§2). mods bitmask: 1=Shift 2=Ctrl 4=Alt 8=Meta.
const KEY = {
  Backspace: 1, Delete: 2,
  ArrowLeft: 3, ArrowRight: 4, ArrowUp: 5, ArrowDown: 6,
  Home: 7, End: 8,
  Enter: 9, Tab: 10, Escape: 11,
  PageUp: 12, PageDown: 13,
};
const KEY_A = 14; // A para Ctrl+A (selecionar tudo)

// getCursor() → CSS cursor.
const CURSORS = ['default', 'pointer', 'text', 'ew-resize', 'ns-resize'];

// ── Estado do host ─────────────────────────────────────────────────────────

const canvas = document.getElementById('app');
const ctx = canvas.getContext('2d', { alpha: false });
const loadingEl = document.getElementById('loading');

let wasm = null;      // instance.exports
let memory = null;    // WebAssembly.Memory
let ready = false;    // init() chamado; loop/eventos/resize podem falar com o WASM
let dpr = window.devicePixelRatio || 1;
let cssW = 0, cssH = 0;   // tamanho lógico (CSS px)
let pxW = 0, pxH = 0;     // tamanho físico (device px) = o que o WASM enxerga
let dprMedia = null;      // MediaQueryList para detectar mudança de DPR (zoom)
let sizeObserver = null;  // ResizeObserver (device-pixel-content-box)

// ── Decodificação de string AssemblyScript (para env.abort) ────────────────
// Runtime incremental do AS guarda o tamanho em BYTES no header, offset -4.
function readAsString(ptr) {
  if (!ptr || !memory) return '';
  try {
    const u32 = new Uint32Array(memory.buffer);
    const byteLen = u32[(ptr - 4) >>> 2];
    const u16 = new Uint16Array(memory.buffer, ptr, byteLen >>> 1);
    let out = '';
    // Em chunks para não estourar o stack em strings grandes.
    for (let i = 0; i < u16.length; i += 1024) {
      out += String.fromCharCode.apply(null, u16.subarray(i, i + 1024));
    }
    return out;
  } catch {
    return '';
  }
}

// ── Imports fornecidos ao módulo ───────────────────────────────────────────
function makeImports() {
  const env = {
    // abort(message, fileName, line, column) — strings são ponteiros AS (ou 0).
    abort(msgPtr, filePtr, line, col) {
      const msg = readAsString(msgPtr) || '(sem mensagem)';
      const file = readAsString(filePtr) || '(módulo)';
      console.error(`[wasm abort] ${msg} @ ${file}:${line}:${col}`);
      throw new Error(`wasm abort: ${msg}`);
    },
    // Imports opcionais de debug.
    logf(v) { console.log(v); },
    logi(v) { console.log(v | 0); },
    // Imports comuns do AS que podem aparecer conforme o código do engine.
    trace(msgPtr, n) { console.log('[wasm trace]', readAsString(msgPtr), n); },
    seed() { return Date.now(); },
  };
  return { env };
}

// ── Boot ───────────────────────────────────────────────────────────────────
async function boot() {
  const imports = makeImports();
  let instance;
  try {
    const res = fetch('./app.wasm');
    instance = (await WebAssembly.instantiateStreaming(res, imports)).instance;
  } catch (e) {
    // Fallback: alguns servidores não enviam Content-Type application/wasm.
    const bytes = await (await fetch('./app.wasm')).arrayBuffer();
    instance = (await WebAssembly.instantiate(bytes, imports)).instance;
  }
  wasm = instance.exports;
  memory = wasm.memory;

  await document.fonts.ready; // garante que fontes web (se houver) estejam prontas

  // PIXEL-PERFECT: espera a PRIMEIRA medição do ResizeObserver (que entrega o
  // tamanho EXATO em device px via devicePixelContentBoxSize) antes de assar o
  // atlas e chamar init — assim o primeiro frame já sai 1:1 com o monitor.
  await installSizeObserver();
  bakeAtlas();                 // atlasAlloc + registerFont + addGlyph + fontsReady
  wasm.init(pxW, pxH, dpr);
  ready = true;
  if (loadingEl && loadingEl.parentNode) loadingEl.parentNode.removeChild(loadingEl);

  installInput();
  watchDpr();
  requestAnimationFrame(loop);
}

// ── Dimensionamento ─────────────────────────────────────────────────────────
// PIXEL-PERFECT (SPECS §5 item 2): o backing store do canvas precisa casar 1:1
// com os pixels físicos do monitor. Com DPR fracionário (1.25/1.5, comum no
// Windows), round(cssSize*dpr) pode divergir 1px do tamanho real em device px —
// e aí o browser reescala o canvas INTEIRO com filtro bilinear = borrão global.
// A única medida exata é `devicePixelContentBoxSize` do ResizeObserver; o
// cálculo por round() fica apenas como fallback para browsers sem suporte.

// Extrai o tamanho em device px de uma entry do ResizeObserver.
function deviceSizeOf(entry) {
  const d = window.devicePixelRatio || 1;
  if (entry && entry.devicePixelContentBoxSize && entry.devicePixelContentBoxSize.length > 0) {
    const s = entry.devicePixelContentBoxSize[0];
    return { w: Math.max(1, s.inlineSize), h: Math.max(1, s.blockSize), exact: true };
  }
  // Fallback (ex.: Safari antigo): melhor aproximação possível.
  let cw, ch;
  if (entry && entry.contentRect) {
    cw = entry.contentRect.width; ch = entry.contentRect.height;
  } else {
    const r = canvas.getBoundingClientRect();
    cw = r.width; ch = r.height;
  }
  return { w: Math.max(1, Math.round(cw * d)), h: Math.max(1, Math.round(ch * d)), exact: false };
}

// Aplica o tamanho físico ao backing store. O tamanho CSS fica 100vw/100vh
// (definido no index.html) — NUNCA setar style width/height em px aqui, senão
// css*dpr ≠ backing store e o browser reescala.
function applySize(w, h) {
  pxW = w;
  pxH = h;
  if (canvas.width !== w) canvas.width = w;
  if (canvas.height !== h) canvas.height = h;
}

// Observa o canvas em device-pixel-content-box (fallback content-box). Resolve
// a promessa na primeira medição; depois disso trata resizes/mudanças de DPR.
function installSizeObserver() {
  return new Promise((resolve) => {
    let first = true;
    // Insurance: se a medição inicial não vier (browser exótico), não travar o
    // boot — usa o fallback round(css*dpr) e deixa o observer corrigir depois.
    const bootTimer = setTimeout(() => {
      if (!first) return;
      first = false;
      const size = deviceSizeOf(null);
      dpr = window.devicePixelRatio || 1;
      cssW = window.innerWidth;
      cssH = window.innerHeight;
      applySize(size.w, size.h);
      resolve();
    }, 300);
    const onEntries = (entries) => {
      const entry = entries[entries.length - 1];
      const size = deviceSizeOf(entry);
      const newDpr = window.devicePixelRatio || 1;
      const dprChanged = Math.abs(newDpr - dpr) >= 1e-3;
      dpr = newDpr;
      if (entry && entry.contentRect) {
        cssW = entry.contentRect.width;
        cssH = entry.contentRect.height;
      }
      if (first) {
        first = false;
        clearTimeout(bootTimer);
        applySize(size.w, size.h);
        resolve();
        return;
      }
      if (!ready) { applySize(size.w, size.h); return; } // init() usará os novos valores
      if (size.w === pxW && size.h === pxH && !dprChanged) return;
      if (dprChanged) {
        bakeAtlas();   // glifos foram rasterizados a round(size*dpr) — re-assar ANTES
        watchDpr();    // re-arma o matchMedia para o novo dpr
      }
      applySize(size.w, size.h);
      wasm.resize(pxW, pxH, dpr);
    };
    sizeObserver = new ResizeObserver(onEntries);
    try {
      sizeObserver.observe(canvas, { box: 'device-pixel-content-box' });
    } catch (e) {
      // Browser sem device-pixel-content-box: observa o content-box e usa o
      // fallback round(cssSize*dpr) em deviceSizeOf.
      sizeObserver.observe(canvas);
    }
  });
}

// Cinto de segurança para mudança de DPR que NÃO altera o tamanho em device px
// (ex.: zoom 100%→125% num monitor DPR 1: cssW cai e dpr sobe, produto igual —
// o ResizeObserver pode não disparar, mas o atlas precisa ser re-assado).
function watchDpr() {
  if (dprMedia) dprMedia.removeEventListener('change', onDprChange);
  dprMedia = window.matchMedia(`(resolution: ${dpr}dppx)`);
  dprMedia.addEventListener('change', onDprChange);
}

function onDprChange() {
  const newDpr = window.devicePixelRatio || 1;
  if (Math.abs(newDpr - dpr) < 1e-3) return; // já tratado pelo ResizeObserver
  dpr = newDpr;
  const r = canvas.getBoundingClientRect();
  cssW = r.width;
  cssH = r.height;
  bakeAtlas();         // re-assa o atlas na nova densidade e reenvia as fontes
  wasm.resize(pxW, pxH, dpr);
  watchDpr();          // re-arma o matchMedia para o novo dpr
}

// ── Assar o atlas de glifos ─────────────────────────────────────────────────
// Convenções fixadas aqui (a spec dava margem):
//  • bearingY = offset do pen (baseline) ao TOPO do bitmap, POSITIVO PARA CIMA
//    (== actualBoundingBoxAscent do glifo). Topo do glifo na tela: y = baseline - bearingY.
//  • bearingX = offset do pen à ESQUERDA do bitmap (== -actualBoundingBoxLeft).
//    Esquerda do glifo na tela: x = pen.x + bearingX.
//  • advance = TextMetrics.width (largura de avanço do pen).
//  • ascent/descent da fonte = fontBoundingBoxAscent/Descent (fallback:
//    actualBoundingBox* de uma amostra "ÁÇgjpqy"), ARREDONDADOS para inteiro
//    (baselines caem no grid físico; drawText também arredonda por segurança).
//  • lineHeight = max(ascent+descent, round(1.4 * fontPxInt)).
// PIXEL-PERFECT: a fonte é rasterizada em px físico INTEIRO —
// fontPxInt = round(size*dpr) — e TODAS as métricas derivam desse tamanho.
// Rasterizar a tamanho fracionário (ex.: 14×1.25 = 17.5px) produz glifos
// borrados no atlas, e nenhum blit inteiro conserta isso depois.

let scratch = null, sctx = null;

// Reconfigura o contexto do scratch (estado é perdido quando o canvas muda de
// tamanho). Alpha grayscale puro: branco sólido sobre transparente, sem sombra,
// sem filtro, sem subpixel-AA (canvas 2D nunca faz subpixel sobre transparente).
function setupScratchCtx(cssFont) {
  sctx.font = cssFont;
  sctx.textBaseline = 'alphabetic';
  sctx.textAlign = 'left';
  sctx.fillStyle = '#ffffff';
  sctx.globalAlpha = 1;
  sctx.globalCompositeOperation = 'source-over';
  sctx.shadowBlur = 0;
  sctx.shadowColor = 'transparent';
  sctx.filter = 'none';
  // Posicionamento geométrico exato dos glifos (sem hinting agressivo que
  // mexeria no advance). NÃO usar 'optimizeLegibility'.
  if ('textRendering' in sctx) sctx.textRendering = 'geometricPrecision';
  if ('fontKerning' in sctx) sctx.fontKerning = 'none'; // advance por glifo, sem pares
}

function bakeAtlas() {
  if (!scratch) {
    scratch = document.createElement('canvas');
    sctx = scratch.getContext('2d', { willReadFrequently: true });
  }

  // Fase 1: rasterizar cada glifo de cada fonte para um bitmap alpha tight.
  const fonts = [];       // { id, sizePx, ascent, descent, lineHeight, glyphs[] }
  const allGlyphs = [];   // referência plana p/ packing

  for (const f of FONTS) {
    // Tamanho físico INTEIRO (nunca rasterizar a 17.5px etc.).
    const fontPxInt = Math.max(1, Math.round(f.size * dpr));
    const cssFont = `${f.weight} ${fontPxInt}px ${FONT_FAMILY}`;

    // Métricas de fonte a partir de uma amostra com ascendentes e descendentes,
    // medidas no MESMO tamanho inteiro em que os glifos serão rasterizados.
    setupScratchCtx(cssFont);
    const fm = sctx.measureText('ÁÇMgjpqy');
    let ascent = fm.fontBoundingBoxAscent;
    let descent = fm.fontBoundingBoxDescent;
    if (!(ascent > 0)) ascent = fm.actualBoundingBoxAscent;
    if (!(descent > 0)) descent = fm.actualBoundingBoxDescent;
    ascent = Math.round(ascent);
    descent = Math.round(descent);
    const lineHeight = Math.max(ascent + descent, Math.round(1.4 * fontPxInt));

    const glyphs = [];
    for (const ch of CHARSET) {
      const g = rasterGlyph(cssFont, ch);
      g.codepoint = ch.codePointAt(0);
      glyphs.push(g);
      allGlyphs.push(g);
    }
    fonts.push({ id: f.id, sizePx: fontPxInt, ascent, descent, lineHeight, glyphs });
  }

  // Fase 2: shelf packing num atlas quadrado potência de 2 (1024→2048→4096).
  let atlasW = 1024, atlasH = 1024;
  while (!packShelf(allGlyphs, atlasW, atlasH)) {
    if (atlasW >= 4096) break; // limite; deixa o que couber (não deve acontecer)
    atlasW *= 2; atlasH *= 2;
  }

  // Fase 3: alocar no WASM e escrever o canal alpha.
  const ptr = wasm.atlasAlloc(atlasW, atlasH);
  // Recria o view após alloc (memory.grow pode ter invalidado buffers antigos).
  const atlas = new Uint8Array(memory.buffer, ptr, atlasW * atlasH);
  atlas.fill(0);
  for (const g of allGlyphs) {
    if (g.w <= 0 || g.h <= 0 || !g.alpha) continue;
    for (let row = 0; row < g.h; row++) {
      const dst = (g.ay + row) * atlasW + g.ax;
      const src = row * g.w;
      atlas.set(g.alpha.subarray(src, src + g.w), dst);
    }
  }

  // Fase 4: registrar fontes e glifos no engine.
  for (const font of fonts) {
    wasm.registerFont(font.id, font.sizePx, font.ascent, font.descent, font.lineHeight);
    for (const g of font.glyphs) {
      wasm.addGlyph(font.id, g.codepoint, g.ax, g.ay, g.w, g.h, g.bearingX, g.bearingY, g.advance);
    }
  }
  wasm.fontsReady();
}

// Rasteriza um único glifo e devolve o bitmap alpha tight + métricas.
// O pen fica em coordenada INTEIRA (ox,oy) dentro do scratch, e a janela de
// extração (x0,y0) é derivada com floor/ceil COERENTES com os bearings
// devolvidos (bearingX = x0-ox, bearingY = oy-y0, ambos inteiros) — zero
// possibilidade de offset de 1px entre o raster e o blit.
function rasterGlyph(cssFont, ch) {
  setupScratchCtx(cssFont);
  const m = sctx.measureText(ch);
  const advance = m.width;

  const abbL = m.actualBoundingBoxLeft || 0;   // >0 = tinta à esquerda do pen
  const abbR = m.actualBoundingBoxRight || 0;  // >0 = tinta à direita do pen
  const abbA = m.actualBoundingBoxAscent || 0; // >0 = tinta acima da baseline
  const abbD = m.actualBoundingBoxDescent || 0;// >0 = tinta abaixo da baseline

  // Caixa de tinta em px (+1 de folga em cada eixo: o AA do rasterizador pode
  // depositar tinta 1px além do actualBoundingBox reportado).
  if (abbL + abbR <= 0 || abbA + abbD <= 0) {
    return { w: 0, h: 0, bearingX: 0, bearingY: 0, advance, alpha: null, ax: 0, ay: 0 };
  }

  const pad = 2;
  // Origem do pen dentro do scratch (inteira), com folga p/ tinta à esquerda/topo.
  const ox = pad + Math.ceil(Math.max(0, abbL)) + 1;
  const oy = pad + Math.ceil(abbA) + 1;
  const needW = ox + Math.ceil(abbR) + 1 + pad;
  const needH = oy + Math.ceil(abbD) + 1 + pad;
  if (scratch.width < needW) scratch.width = needW;
  if (scratch.height < needH) scratch.height = needH;

  // O canvas reseta TODO o estado do contexto após mudar de tamanho.
  setupScratchCtx(cssFont);
  sctx.clearRect(0, 0, scratch.width, scratch.height);
  sctx.fillText(ch, ox, oy);

  // Janela de extração: 1px além da caixa de tinta em todas as direções,
  // com floor/ceil coerentes (bearings derivam DESTA janela, não das métricas).
  const x0 = Math.floor(ox - abbL) - 1;
  const y0 = Math.floor(oy - abbA) - 1;
  const x1 = Math.ceil(ox + abbR) + 1;
  const y1 = Math.ceil(oy + abbD) + 1;
  const w = x1 - x0;
  const h = y1 - y0;

  const img = sctx.getImageData(x0, y0, w, h).data;
  const alpha = new Uint8Array(w * h);
  for (let i = 0, j = 3; i < alpha.length; i++, j += 4) alpha[i] = img[j];

  return {
    w, h,
    bearingX: x0 - ox,   // inteiro: offset pen → esquerda do bitmap
    bearingY: oy - y0,   // inteiro: offset pen → topo do bitmap (positivo p/ cima)
    advance,
    alpha,
    ax: 0, ay: 0,        // preenchidos no packing
  };
}

// Shelf packing simples. Retorna true se tudo coube em atlasW×atlasH.
function packShelf(glyphs, atlasW, atlasH) {
  const GAP = 1; // separa glifos p/ evitar bleeding de amostragem
  let x = GAP, y = GAP, shelfH = 0;
  for (const g of glyphs) {
    if (g.w <= 0 || g.h <= 0) { g.ax = 0; g.ay = 0; continue; }
    if (x + g.w + GAP > atlasW) { // nova prateleira
      x = GAP;
      y += shelfH + GAP;
      shelfH = 0;
    }
    if (y + g.h + GAP > atlasH) return false;
    g.ax = x;
    g.ay = y;
    x += g.w + GAP;
    if (g.h > shelfH) shelfH = g.h;
  }
  return true;
}

// ── Input ────────────────────────────────────────────────────────────────────
function installInput() {
  // Ponteiro (mouse/touch/pen). Coordenadas × dpr → pixels físicos.
  canvas.addEventListener('pointermove', (e) => {
    wasm.onMouseMove(e.clientX * dpr, e.clientY * dpr);
  });
  canvas.addEventListener('pointerdown', (e) => {
    canvas.focus();
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    wasm.onMouseDown(e.clientX * dpr, e.clientY * dpr, e.button);
  });
  canvas.addEventListener('pointerup', (e) => {
    try { canvas.releasePointerCapture(e.pointerId); } catch {}
    wasm.onMouseUp(e.clientX * dpr, e.clientY * dpr, e.button);
  });

  // Roda: preventDefault + normaliza deltaMode (linhas→~16px, páginas→altura).
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    let dx = e.deltaX, dy = e.deltaY;
    if (e.deltaMode === 1) { dx *= 16; dy *= 16; }             // DOM_DELTA_LINE
    else if (e.deltaMode === 2) { dx *= cssW; dy *= cssH; }    // DOM_DELTA_PAGE
    wasm.onWheel(dx * dpr, dy * dpr);
  }, { passive: false });

  // Teclado no window (funciona mesmo sem foco explícito no canvas).
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', () => { if (ready) wasm.onBlur(); });

  // Menu de contexto suprimido (UI é toda desenhada no WASM).
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
}

function modsOf(e) {
  return (e.shiftKey ? 1 : 0) | (e.ctrlKey ? 2 : 0) | (e.altKey ? 4 : 0) | (e.metaKey ? 8 : 0);
}

function onKeyDown(e) {
  if (!ready) return;
  const mods = modsOf(e);

  // Ctrl+A / Cmd+A → selecionar tudo no input focado.
  if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A')) {
    e.preventDefault();
    wasm.onKeyDown(KEY_A, mods);
    return;
  }

  const k = KEY[e.key];
  if (k !== undefined) {
    // Impede defaults do navegador (Tab move foco, Backspace navega, setas rolam).
    e.preventDefault();
    wasm.onKeyDown(k, mods);
    return;
  }

  // Caractere imprimível (sem Ctrl/Meta) → texto digitado.
  if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
    wasm.onChar(e.key.codePointAt(0));
  }
}

function onKeyUp(e) {
  if (!ready) return;
  const k = KEY[e.key];
  if (k !== undefined) {
    wasm.onKeyUp(k, modsOf(e));
  } else if ((e.ctrlKey || e.metaKey) && (e.key === 'a' || e.key === 'A')) {
    wasm.onKeyUp(KEY_A, modsOf(e));
  }
}

// ── Loop de render ────────────────────────────────────────────────────────────
function loop(t) {
  if (ready) {
    // frame() retorna 1 se o framebuffer mudou (dirty). Só então fazemos o blit.
    if (wasm.frame(t)) blit();
    const c = CURSORS[wasm.getCursor()] || 'default';
    if (canvas.style.cursor !== c) canvas.style.cursor = c;
  }
  requestAnimationFrame(loop);
}

function blit() {
  // Releia o ponteiro a cada frame (resize pode ter realocado o framebuffer) e
  // recrie o view (memory.grow invalida views antigos ao trocar o ArrayBuffer).
  const ptr = wasm.getFrameBufferPtr();
  const view = new Uint8ClampedArray(memory.buffer, ptr, pxW * pxH * 4);
  const img = new ImageData(view, pxW, pxH);
  ctx.putImageData(img, 0, 0);
}

boot().catch((e) => {
  console.error('Falha no boot do CloudDash:', e);
  if (loadingEl) loadingEl.textContent = 'Falha ao carregar. Veja o console.';
});
