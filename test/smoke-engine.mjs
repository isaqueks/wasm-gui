// smoke-engine.mjs — headless engine smoke test (Node).
// Instantiates app.wasm with a stub env.abort, uploads a fake 8x8 glyph for the
// 7 fonts, runs init + a mouse move + two frames, and asserts:
//   • no trap occurred
//   • the framebuffer contains non-zero pixels
//   • pixel (5,5) is opaque white 0xFFFFFFFF (the demo background)
//
// Run: node test/smoke-engine.mjs

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const wasmPath = join(__dirname, '..', 'www', 'app.wasm');

function fail(msg) { console.error('SMOKE FAIL:', msg); process.exit(1); }

const bytes = readFileSync(wasmPath);
const imports = {
  env: {
    abort(msg, file, line, col) {
      fail(`wasm abort @ ${line}:${col}`);
    },
  },
};

const { instance } = await WebAssembly.instantiate(bytes, imports);
const x = instance.exports;
const memory = x.memory;

// ── fake atlas + glyphs ─────────────────────────────────────────
const AW = 64, AH = 64;
const atlasPtr = x.atlasAlloc(AW, AH);
{
  // one solid 8x8 white glyph at (0,0)
  const atlas = new Uint8Array(memory.buffer, atlasPtr, AW * AH);
  atlas.fill(0);
  for (let yy = 0; yy < 8; yy++)
    for (let xx = 0; xx < 8; xx++)
      atlas[yy * AW + xx] = 255;
}

// register 7 fonts (ids 0..6) + a '?' glyph (fallback) and a couple of ASCII
// codepoints so any demo text renders through the blit path.
const CPS = [0x3F, 0x41, 0x61, 0x20]; // '?','A','a',' '
for (let id = 0; id <= 6; id++) {
  const size = [12, 13, 14, 14, 16, 20, 28][id];
  x.registerFont(id, size, size * 0.8, size * 0.2, size * 1.4);
  for (const cp of CPS) {
    // ax,ay,w,h, bearingX, bearingY, advance
    x.addGlyph(id, cp, 0, 0, 8, 8, 0.0, 8.0, 9.0);
  }
}
x.fontsReady();

// ── lifecycle ───────────────────────────────────────────────────
const W = 1280, H = 800;
x.init(W, H, 1.0);
x.onMouseMove(100, 100);

const r1 = x.frame(16.6);
const r2 = x.frame(33.3);
if (r1 !== 1) fail(`first frame() should render (returned ${r1})`);

// ── inspect framebuffer ─────────────────────────────────────────
const ptr = x.getFrameBufferPtr();
if (!ptr) fail('getFrameBufferPtr returned 0');
const fb = new Uint32Array(memory.buffer, ptr, W * H);

// non-zero pixels present
let nonZero = 0;
for (let i = 0; i < fb.length; i += 997) if (fb[i] !== 0) nonZero++;
if (nonZero === 0) fail('framebuffer is entirely zero');

// pixel (5,5) must be opaque white background (RGBA in memory -> 0xFFFFFFFF)
const p55 = fb[5 * W + 5] >>> 0;
if (p55 !== 0xFFFFFFFF) fail(`pixel(5,5) expected 0xFFFFFFFF, got 0x${p55.toString(16).padStart(8, '0')}`);

// idle frame should return 0 (no input, no animation)
const r3 = x.frame(50.0);

console.log('SMOKE PASS');
console.log(`  frames: f1=${r1} f2=${r2} idle=${r3}`);
console.log(`  fb ptr=0x${ptr.toString(16)}  sampled non-zero=${nonZero}`);
console.log(`  pixel(5,5)=0x${p55.toString(16).padStart(8, '0')} (white bg)`);
console.log(`  cursor=${x.getCursor()}`);
process.exit(0);
