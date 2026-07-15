// smoke-app.mjs — headless UI interaction smoke test (Node).
// Boots app.wasm at 1280x800 dpr1 with fake fonts (all printable ASCII),
// then drives ~200+ frames with increasing timestamps while interleaving:
//   • mousemove sweeping the sidebar + clicking every category (36px steps)
//   • clicks across the content area of every screen
//   • text typing via onChar, wheel scrolling, Escape
// Assertions: no trap/abort ever, and the framebuffer is non-zero after every
// rendered frame.
//
// Run: node test/smoke-app.mjs

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const wasmPath = join(__dirname, '..', 'www', 'app.wasm');

function fail(msg) { console.error('SMOKE-APP FAIL:', msg); process.exit(1); }

const bytes = readFileSync(wasmPath);
let memoryRef = null;
function readAsString(ptr) {
  if (!ptr || !memoryRef) return '';
  try {
    const u32 = new Uint32Array(memoryRef.buffer);
    const byteLen = u32[(ptr - 4) >>> 2];
    const u16 = new Uint16Array(memoryRef.buffer, ptr, byteLen >>> 1);
    return String.fromCharCode(...u16);
  } catch { return ''; }
}
const imports = {
  env: {
    abort(msgPtr, filePtr, line, col) {
      fail(`wasm abort: "${readAsString(msgPtr)}" @ ${line}:${col}`);
    },
  },
};

const { instance } = await WebAssembly.instantiate(bytes, imports);
const x = instance.exports;
memoryRef = x.memory;

// ── fake atlas: one 8x8 solid glyph shared by every codepoint ────
const AW = 64, AH = 64;
const atlasPtr = x.atlasAlloc(AW, AH);
{
  const atlas = new Uint8Array(memoryRef.buffer, atlasPtr, AW * AH);
  atlas.fill(0);
  for (let yy = 0; yy < 8; yy++)
    for (let xx = 0; xx < 8; xx++)
      atlas[yy * AW + xx] = 200;
}
const SIZES = [12, 13, 14, 14, 16, 20, 28];
for (let id = 0; id <= 6; id++) {
  const size = SIZES[id];
  x.registerFont(id, size, size * 0.8, size * 0.2, size * 1.4);
  for (let cp = 0x20; cp <= 0x7e; cp++) {
    x.addGlyph(id, cp, 0, 0, 8, 8, 0.0, 8.0, size * 0.55);
  }
  // a few extended chars used by the UI (accents, ellipsis, dash, bullet)
  for (const cp of [0x3f, 0xe3, 0xe9, 0xea, 0xed, 0xf3, 0xf5, 0xe7, 0x2026, 0x2013, 0x2014, 0xb7, 0x2022, 0xa9]) {
    x.addGlyph(id, cp, 0, 0, 8, 8, 0.0, 8.0, size * 0.55);
  }
}
x.fontsReady();

// ── lifecycle ────────────────────────────────────────────────────
const W = 1280, H = 800;
x.init(W, H, 1.0);

let t = 0;
let framesRun = 0;
let framesRendered = 0;

function checkFb() {
  const ptr = x.getFrameBufferPtr();
  if (!ptr) fail('getFrameBufferPtr returned 0');
  const fb = new Uint32Array(memoryRef.buffer, ptr, W * H);
  let nonZero = 0;
  for (let i = 0; i < fb.length; i += 991) if (fb[i] !== 0) nonZero++;
  if (nonZero === 0) fail(`framebuffer entirely zero at frame ${framesRun} (t=${t})`);
}

function frame() {
  t += 16.7;
  let r;
  try {
    r = x.frame(t);
  } catch (e) {
    fail(`trap during frame ${framesRun} (t=${t.toFixed(1)}): ${e.message}`);
  }
  framesRun++;
  if (r === 1) { framesRendered++; checkFb(); }
  return r;
}

function move(mx, my) { x.onMouseMove(mx, my); }
function click(mx, my) {
  move(mx, my); frame();
  x.onMouseDown(mx, my, 0); frame();
  x.onMouseUp(mx, my, 0); frame();
}
function type(str) {
  for (const ch of str) { x.onChar(ch.codePointAt(0)); frame(); }
}
function key(k, mods = 0) { x.onKeyDown(k, mods); frame(); }
function wheel(dy) { x.onWheel(0, dy); frame(); }

// warm-up
frame(); frame();

// ── sweep the sidebar: hover every item, then click each category ──
const SB_X = 120;
const NAV_Y0 = 56 + 20 + 16; // topbar + padding + section label
for (let i = 0; i < 7; i++) {
  // sweep down in 36px steps (hover states)
  move(SB_X, NAV_Y0 + i * 36 + 10); frame();
  move(SB_X, NAV_Y0 + i * 36 + 18); frame();
}
// click each category and poke its content
const contentPoints = [
  [400, 300], [700, 420], [900, 500], [500, 650],
];
for (let i = 1; i < 7; i++) {
  click(SB_X, NAV_Y0 + i * 36 + 18);           // switch screen
  frame(); frame(); frame();                    // fade + settle
  // mouse sweep across the content (hover everything)
  for (let sx = 320; sx <= 1200; sx += 160) {
    for (let sy = 120; sy <= 760; sy += 160) {
      move(sx, sy); frame();
    }
  }
  // clicks in content regions
  for (const [cxp, cyp] of contentPoints) click(cxp, cyp);
  // typing (lands in whatever input got focused, if any)
  type('abc');
  // scroll down & back up
  wheel(240); wheel(240); wheel(-480);
  // Escape (closes any select/menu/modal opened by the random clicks)
  key(11); key(11);
}
// back to overview via the sidebar
click(SB_X, NAV_Y0 + 18);
frame(); frame();

// ── targeted interactions ────────────────────────────────────────
// Tables screen: search, sort header, select-all, pagination
click(SB_X, NAV_Y0 + 3 * 36 + 18); // "Tabelas"
frame(); frame(); frame();
click(400, 260);   // likely the search input
type('gate');
key(11);           // Escape
click(400, 260);
key(14, 2);        // Ctrl+A
key(2);            // Delete (clear search)
key(11);
frame(); frame();

// Overlays screen: open modal then close with Escape
click(SB_X, NAV_Y0 + 6 * 36 + 18);
frame(); frame(); frame();
click(420, 320);   // some button in the first card
frame(); frame(); frame(); frame();
key(11);           // Escape closes modal if opened
frame(); frame(); frame(); frame(); frame();
key(11);
frame();

// blur + idle frames
x.onBlur();
frame(); frame();
while (framesRun < 220) frame();

if (framesRendered === 0) fail('no frame was ever rendered');
console.log('SMOKE-APP PASS');
console.log(`  frames run=${framesRun} rendered=${framesRendered}`);
console.log(`  final cursor=${x.getCursor()}`);
process.exit(0);
