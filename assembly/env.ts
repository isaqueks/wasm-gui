// env.ts — global engine state: dimensions, dpr, time, dirty flags.
// All buffers exposed to the host live outside the GC (heap.alloc) and keep a
// stable pointer between calls (framebuffer may be reallocated on resize only).

export let fbWidth: i32 = 0;   // physical pixels
export let fbHeight: i32 = 0;  // physical pixels
export let dpr: f32 = 1.0;     // device pixel ratio

export let timeMs: f64 = 0;    // current frame timestamp (ms), set by frame()
export let prevMs: f64 = 0;    // previous frame timestamp
export let dtMs: f32 = 16.6;   // delta since previous frame (ms), clamped

// Dirty rendering: engine redraws only when something changed. Any code that
// mutates visible state calls markDirty(); animations that must keep running
// call keepAnimating() so the next frame is produced too.
export let dirty: bool = true;       // needs a redraw this frame
export let animating: bool = false;  // an animation/caret wants another frame

export function setDims(w: i32, h: i32, d: f32): void {
  fbWidth = w;
  fbHeight = h;
  dpr = d;
}

export function setTime(t: f64): void {
  prevMs = timeMs;
  timeMs = t;
  let d = <f32>(timeMs - prevMs);
  if (d < 0) d = 0;
  if (d > 64) d = 64; // clamp big gaps (tab was backgrounded)
  dtMs = d;
}

export function markDirty(): void { dirty = true; }
export function keepAnimating(): void { animating = true; }
export function clearAnimating(): void { animating = false; }
export function clearDirty(): void { dirty = false; }

// px(v): logical token -> physical pixels.
// @ts-ignore: inline decorator
@inline export function px(v: f32): f32 { return v * dpr; }
// pxi: rounded physical pixels as i32.
// @ts-ignore
@inline export function pxi(v: f32): i32 { return <i32>Mathf.round(v * dpr); }
