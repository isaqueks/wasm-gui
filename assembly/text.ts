// text.ts — font/glyph registry, atlas (alpha-8), text measurement & drawing.
// The host bakes an alpha-8 atlas at boot and uploads metrics via the ABI.
// Glyph key = (fontId << 21) | codepoint.

import { blendPixel, clipX0, clipY0, clipX1, clipY1 } from "./fb";

const MAX_FONTS = 8;

class Glyph {
  ax: i32 = 0; ay: i32 = 0;      // atlas rect origin
  w: i32 = 0;  h: i32 = 0;       // atlas rect size
  bearingX: f32 = 0;             // pen -> bitmap left
  bearingY: f32 = 0;             // baseline -> bitmap top (positive = up)
  advance: f32 = 0;              // pen advance
}

let atlasPtr: usize = 0;
let atlasW: i32 = 0;
let atlasH: i32 = 0;

let fontSize = new StaticArray<f32>(MAX_FONTS);
let fontAscent = new StaticArray<f32>(MAX_FONTS);
let fontDescent = new StaticArray<f32>(MAX_FONTS);
let fontLine = new StaticArray<f32>(MAX_FONTS);

let glyphs = new Map<u32, Glyph>();
let ready: bool = false;

// ── Text gamma correction ───────────────────────────────────────
// A plain linear alpha blend of a glyph's coverage makes dark text on a light
// background look thin/washed-out — which reads to the eye as "blurry". To make
// dark-on-light text land as dense and crisp as a native renderer, we push the
// glyph coverage through a global 256-entry LUT before blending:
//   a' = pow(a/255, 1/GAMMA) * 255
// GAMMA > 1 fattens the mid/low coverages (thickening thin stems). The curve is
// isolated in TEXT_GAMMA so it's trivial to tune; it is applied ONLY to text,
// never to the AA primitives in draw.ts.
const TEXT_GAMMA: f32 = 1.15;
let gammaLUT = new StaticArray<u8>(256);
let gammaReady: bool = false;

function buildGammaLUT(): void {
  let inv: f32 = 1.0 / TEXT_GAMMA;
  gammaLUT[0] = 0;
  gammaLUT[255] = 255;
  for (let i = 1; i < 255; i++) {
    let a: f32 = <f32>i / 255.0;
    let v: f32 = Mathf.pow(a, inv) * 255.0;
    let iv: i32 = <i32>(v + 0.5);
    if (iv < 0) iv = 0;
    if (iv > 255) iv = 255;
    gammaLUT[i] = <u8>iv;
  }
  gammaReady = true;
}

// @ts-ignore
@inline function key(fontId: i32, cp: i32): u32 {
  return (<u32>fontId << 21) | <u32>cp;
}

// ── ABI-facing (called from index.ts) ───────────────────────────
export function allocAtlas(w: i32, h: i32): usize {
  if (!gammaReady) buildGammaLUT();
  if (atlasPtr != 0) heap.free(atlasPtr);
  atlasW = w;
  atlasH = h;
  atlasPtr = heap.alloc(<usize>(w * h));
  return atlasPtr;
}

export function registerFont(id: i32, sizePx: f32, ascent: f32, descent: f32, lineHeight: f32): void {
  if (id < 0 || id >= MAX_FONTS) return;
  fontSize[id] = sizePx;
  fontAscent[id] = ascent;
  fontDescent[id] = descent;
  fontLine[id] = lineHeight;
}

export function addGlyph(fontId: i32, cp: i32, ax: i32, ay: i32, w: i32, h: i32,
                         bearingX: f32, bearingY: f32, advance: f32): void {
  let g = new Glyph();
  g.ax = ax; g.ay = ay; g.w = w; g.h = h;
  g.bearingX = bearingX; g.bearingY = bearingY; g.advance = advance;
  glyphs.set(key(fontId, cp), g);
}

export function setReady(): void {
  if (!gammaReady) buildGammaLUT();
  ready = true;
}
export function isReady(): bool { return ready; }

// ── metrics ─────────────────────────────────────────────────────
export function lineHeight(fontId: i32): f32 { return fontLine[fontId]; }
export function ascent(fontId: i32): f32 { return fontAscent[fontId]; }
export function descent(fontId: i32): f32 { return fontDescent[fontId]; }

// @ts-ignore
@inline function lookup(fontId: i32, cp: i32): Glyph | null {
  let k = key(fontId, cp);
  if (glyphs.has(k)) return glyphs.get(k);
  let q = key(fontId, 0x3F); // '?'
  if (glyphs.has(q)) return glyphs.get(q);
  return null;
}

// measureText(fontId, text): total advance width in physical px.
export function measureText(fontId: i32, text: string): f32 {
  let w: f32 = 0;
  for (let i = 0; i < text.length; i++) {
    let cp = text.charCodeAt(i);
    if (cp >= 0xD800 && cp <= 0xDFFF) continue; // skip surrogates
    let g = lookup(fontId, cp);
    if (g != null) w += g.advance;
  }
  return w;
}

// Blit one glyph's alpha bitmap at integer top-left (gx,gy) tinted by color.
function blitGlyph(g: Glyph, gx: i32, gy: i32, color: u32): void {
  let ax = g.ax, ay = g.ay, gw = g.w, gh = g.h;
  for (let yy = 0; yy < gh; yy++) {
    let dy = gy + yy;
    if (dy < clipY0 || dy >= clipY1) continue;
    let rowAtlas = atlasPtr + <usize>((ay + yy) * atlasW + ax);
    for (let xx = 0; xx < gw; xx++) {
      let dx = gx + xx;
      if (dx < clipX0 || dx >= clipX1) continue;
      let a = load<u8>(rowAtlas + <usize>xx);
      if (a == 0) continue;
      // Gamma-correct the glyph coverage before blending (crisper dark-on-light).
      let ac = <i32>gammaLUT[a];
      if (ac == 0) continue;
      blendPixel(dx, dy, color, <f32>ac * (1.0 / 255.0));
    }
  }
}

// drawText(fontId, text, x, y, color): y is the BASELINE. PIXEL-PERFECT rules:
//  • the baseline widgets pass in may be fractional — snap it to an integer
//    scanline ONCE here, so every glyph of the run shares the same baseline;
//  • each glyph bitmap is blitted at INTEGER coordinates on both axes
//    (round(pen + bearingX), round(baseline - bearingY));
//  • the pen advance still accumulates in f32 (sub-pixel tracking is kept for
//    correct total width), only the blit is snapped. Bitmaps are never scaled
//    or resampled. Returns the final pen x (advance end).
export function drawText(fontId: i32, text: string, x: f32, y: f32, color: u32): f32 {
  let baseline: f32 = Mathf.round(y);
  let pen: f32 = x;
  for (let i = 0; i < text.length; i++) {
    let cp = text.charCodeAt(i);
    if (cp >= 0xD800 && cp <= 0xDFFF) continue;
    let g = lookup(fontId, cp);
    if (g == null) continue;
    if (g.w > 0 && g.h > 0) {
      let gx = <i32>Mathf.round(pen + g.bearingX);
      let gy = <i32>Mathf.round(baseline - g.bearingY);
      blitGlyph(g, gx, gy, color);
    }
    pen += g.advance;
  }
  return pen;
}

// drawTextClipped(fontId, text, x, y, maxWidth, color): draw text, truncating
// with an ellipsis ('…') if it would exceed maxWidth. Returns drawn width.
export function drawTextClipped(fontId: i32, text: string, x: f32, y: f32, maxWidth: f32, color: u32): f32 {
  if (measureText(fontId, text) <= maxWidth) {
    drawText(fontId, text, x, y, color);
    return measureText(fontId, text);
  }
  let ell = "…";
  let ellW = measureText(fontId, ell);
  let budget = maxWidth - ellW;
  if (budget <= 0) { drawText(fontId, ell, x, y, color); return ellW; }
  let pen: f32 = 0;
  let end = 0;
  for (let i = 0; i < text.length; i++) {
    let cp = text.charCodeAt(i);
    let g = lookup(fontId, cp);
    if (g == null) continue;
    if (pen + g.advance > budget) break;
    pen += g.advance;
    end = i + 1;
  }
  let sub = text.substring(0, end);
  drawText(fontId, sub, x, y, color);
  drawText(fontId, ell, x + pen, y, color);
  return pen + ellW;
}

// caretXFor(fontId, text, index): x offset (px) of the caret before glyph index.
export function caretXFor(fontId: i32, text: string, index: i32): f32 {
  let w: f32 = 0;
  let n = index < text.length ? index : text.length;
  for (let i = 0; i < n; i++) {
    let cp = text.charCodeAt(i);
    let g = lookup(fontId, cp);
    if (g != null) w += g.advance;
  }
  return w;
}

// indexAtX(fontId, text, xOffset): character index nearest to xOffset (px).
export function indexAtX(fontId: i32, text: string, xOffset: f32): i32 {
  let w: f32 = 0;
  for (let i = 0; i < text.length; i++) {
    let cp = text.charCodeAt(i);
    let g = lookup(fontId, cp);
    if (g == null) continue;
    let adv = g.advance;
    if (xOffset < w + adv * 0.5) return i;
    w += adv;
  }
  return text.length;
}
