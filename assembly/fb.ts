// fb.ts — framebuffer: heap allocation, clear, per-pixel straight-alpha blend
// with rectangular clipping. Memory layout is RGBA8888 (R at byte 0) so the
// host can wrap it directly in an ImageData without swizzling.

import { fbWidth, fbHeight } from "./env";

let fbPtr: usize = 0;
let fbCap: i32 = 0; // capacity in pixels currently allocated

// Current clip rectangle (physical pixels, half-open [x0,x1) x [y0,y1)).
export let clipX0: i32 = 0;
export let clipY0: i32 = 0;
export let clipX1: i32 = 0;
export let clipY1: i32 = 0;

export function fbPointer(): usize { return fbPtr; }

// (Re)allocate the framebuffer for the given size. Returns the (possibly new)
// pointer. The host re-reads the pointer every frame, so reallocation is safe.
export function fbAlloc(w: i32, h: i32): usize {
  let need = w * h;
  if (need > fbCap) {
    if (fbPtr != 0) heap.free(fbPtr);
    fbPtr = heap.alloc(<usize>need * 4);
    fbCap = need;
  }
  resetClip();
  return fbPtr;
}

export function resetClip(): void {
  clipX0 = 0;
  clipY0 = 0;
  clipX1 = fbWidth;
  clipY1 = fbHeight;
}

// Directly set clip (already intersected by caller / ui clip stack).
export function setClip(x0: i32, y0: i32, x1: i32, y1: i32): void {
  clipX0 = x0; clipY0 = y0; clipX1 = x1; clipY1 = y1;
}

// clear(color): fill the whole framebuffer with an opaque color.
export function clear(color: u32): void {
  let r = (color >> 16) & 0xFF;
  let g = (color >> 8) & 0xFF;
  let b = color & 0xFF;
  let packed: u32 = r | (g << 8) | (b << 16) | (0xFF000000);
  let n = fbWidth * fbHeight;
  let p = fbPtr;
  for (let i = 0; i < n; i++) {
    store<u32>(p, packed);
    p += 4;
  }
}

// blendPixel(x,y,color,coverage): straight-alpha composite of `color`
// (0xAARRGGBB) over the existing pixel, scaled by coverage in [0,1].
// Honors the current clip rectangle. Final alpha is forced opaque.
// @ts-ignore
@inline export function blendPixel(x: i32, y: i32, color: u32, coverage: f32): void {
  if (x < clipX0 || x >= clipX1 || y < clipY0 || y >= clipY1) return;
  if (coverage <= 0) return;
  if (coverage > 1) coverage = 1;

  let a = <f32>((color >> 24) & 0xFF) * coverage; // 0..255 effective source alpha
  if (a <= 0) return;

  let sr = <f32>((color >> 16) & 0xFF);
  let sg = <f32>((color >> 8) & 0xFF);
  let sb = <f32>(color & 0xFF);

  let idx = (y * fbWidth + x) * 4;
  let addr = fbPtr + <usize>idx;
  let dst = load<u32>(addr);
  let dr = <f32>(dst & 0xFF);
  let dg = <f32>((dst >> 8) & 0xFF);
  let db = <f32>((dst >> 16) & 0xFF);

  let ia = a * (1.0 / 255.0);
  let na = 1.0 - ia;
  let orr = sr * ia + dr * na;
  let og = sg * ia + dg * na;
  let ob = sb * ia + db * na;

  let ri = <u32>(orr + 0.5);
  let gi = <u32>(og + 0.5);
  let bi = <u32>(ob + 0.5);
  if (ri > 255) ri = 255;
  if (gi > 255) gi = 255;
  if (bi > 255) bi = 255;

  store<u32>(addr, ri | (gi << 8) | (bi << 16) | 0xFF000000);
}

// Fast opaque horizontal span (coverage==1, alpha==255). Used by fillRect
// interiors for speed. Coordinates already clipped by caller when possible;
// still clip-checked here for safety.
export function fillSpan(x0: i32, x1: i32, y: i32, color: u32): void {
  if (y < clipY0 || y >= clipY1) return;
  if (x0 < clipX0) x0 = clipX0;
  if (x1 > clipX1) x1 = clipX1;
  if (x1 <= x0) return;
  let r = (color >> 16) & 0xFF;
  let g = (color >> 8) & 0xFF;
  let b = color & 0xFF;
  let packed: u32 = r | (g << 8) | (b << 16) | 0xFF000000;
  let addr = fbPtr + <usize>((y * fbWidth + x0) * 4);
  for (let x = x0; x < x1; x++) {
    store<u32>(addr, packed);
    addr += 4;
  }
}
