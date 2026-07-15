// Smoke test headless (Node) — SPECS.md §8 item 2.
// Instancia www/app.wasm com stubs, registra 1 glifo fake por fonte, roda
// init(1280,800,1) + frame, e verifica que o framebuffer não é todo zero e que
// o pixel em (5,5) é branco (fundo #FFFFFF da UI).
//
// Rodar: node test/smoke.mjs

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';

const wasmUrl = new URL('../www/app.wasm', import.meta.url);
const wasmPath = fileURLToPath(wasmUrl);

const W = 1280, H = 800, DPR = 1;

function fail(msg) { console.error('SMOKE FAIL:', msg); process.exit(1); }
function ok(msg) { console.log('  ok —', msg); }

if (!existsSync(wasmPath)) {
  console.error('SMOKE SKIP: www/app.wasm ainda não existe. Rode `npm run asbuild` primeiro.');
  process.exit(2);
}

const bytes = await readFile(wasmPath);

// Imports mínimos: abort deve lançar (para não mascarar traps); debug é no-op.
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
      throw new Error(`wasm abort: ${readAsString(msgPtr)} @ ${line}:${col}`);
    },
    logf() {}, logi() {},
    trace() {}, seed() { return 42; },
  },
};

const { instance } = await WebAssembly.instantiate(bytes, imports);
const ex = instance.exports;
memoryRef = ex.memory;

// Sanidade: exports obrigatórios presentes.
const required = [
  'init', 'resize', 'frame', 'getFrameBufferPtr',
  'onMouseMove', 'onMouseDown', 'onMouseUp', 'onWheel',
  'onKeyDown', 'onKeyUp', 'onChar', 'onBlur', 'getCursor',
  'atlasAlloc', 'registerFont', 'addGlyph', 'fontsReady',
];
for (const name of required) {
  if (typeof ex[name] !== 'function') fail(`export ausente: ${name}`);
}
ok('todos os exports da ABI presentes');

// Atlas fake: um único glifo 4×4 opaco, reutilizado por todas as fontes.
const AW = 64, AH = 64;
const atlasPtr = ex.atlasAlloc(AW, AH);
{
  const atlas = new Uint8Array(ex.memory.buffer, atlasPtr, AW * AH);
  atlas.fill(0);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) atlas[y * AW + x] = 255;
}

// 7 fontes (ids 0..6). Cada uma recebe o glifo 'A' e o fallback '?'.
for (let id = 0; id <= 6; id++) {
  ex.registerFont(id, 14, 12, 3, 20); // sizePx, ascent, descent, lineHeight
  // fontId, codepoint, ax, ay, w, h, bearingX, bearingY, advance
  ex.addGlyph(id, 0x41 /* A */, 0, 0, 4, 4, 0, 4, 6);
  ex.addGlyph(id, 0x3f /* ? */, 0, 0, 4, 4, 0, 4, 6);
}
ex.fontsReady();
ok('atlas + 7 fontes registradas');

// Ciclo de vida + input mínimo.
ex.init(W, H, DPR);
ex.onMouseMove(100, 100);
const changed = ex.frame(16.0);
ok(`frame() retornou ${changed}`);

// Verificações do framebuffer (releia o ptr — resize/init pode ter realocado).
const fbPtr = ex.getFrameBufferPtr();
if (!fbPtr) fail('getFrameBufferPtr() retornou 0');
const fb = new Uint8Array(ex.memory.buffer, fbPtr, W * H * 4);

let anyNonZero = false;
for (let i = 0; i < fb.length; i++) { if (fb[i] !== 0) { anyNonZero = true; break; } }
if (!anyNonZero) fail('framebuffer é todo zero');
ok('framebuffer não é todo zero');

// Pixel (5,5) deve ser branco opaco (fundo da UI).
const idx = (5 * W + 5) * 4;
const [r, g, b, a] = [fb[idx], fb[idx + 1], fb[idx + 2], fb[idx + 3]];
if (!(r === 255 && g === 255 && b === 255 && a === 255)) {
  fail(`pixel (5,5) não é branco opaco: rgba(${r},${g},${b},${a})`);
}
ok('pixel (5,5) é branco opaco');

console.log('SMOKE PASS');
