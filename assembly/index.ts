// index.ts — the ABI. Wires host calls (see SPECS §2) to the engine modules.
// Everything here is a thin adapter; logic lives in the imported modules.

import {
  setDims, setTime, fbWidth, fbHeight,
  dirty, animating, markDirty, clearDirty, clearAnimating
} from "./env";
import { fbAlloc, fbPointer } from "./fb";
import {
  allocAtlas, registerFont as regFont, addGlyph as addG, setReady
} from "./text";
import {
  pushMove, pushDown, pushUp, pushWheel, pushKey, pushChar, blurAll,
  hasInputThisFrame
} from "./input";
import { uiBeginFrame, uiEndFrame, cursorKind, blinkChanged } from "./ui";
import { render } from "./app";

// ── lifecycle ───────────────────────────────────────────────────
export function init(width: i32, height: i32, dpr: f32): void {
  setDims(width, height, dpr);
  fbAlloc(width, height);
  markDirty();
}

export function resize(width: i32, height: i32, dpr: f32): void {
  setDims(width, height, dpr);
  fbAlloc(width, height);
  markDirty();
}

export function getFrameBufferPtr(): usize { return fbPointer(); }

// frame(timeMs): render only when dirty / animating / input / caret-blink.
// Returns 1 if the framebuffer changed (host should blit), else 0.
export function frame(timeMs: f64): i32 {
  setTime(timeMs);
  if (hasInputThisFrame()) markDirty();
  if (blinkChanged()) markDirty();

  if (!dirty && !animating) {
    // idle: nothing to draw. (No input edges to clear in this path.)
    return 0;
  }

  uiBeginFrame();
  clearAnimating();
  render(<f32>fbWidth, <f32>fbHeight);
  uiEndFrame();
  clearDirty();
  return 1;
}

// ── input ───────────────────────────────────────────────────────
export function onMouseMove(x: f32, y: f32): void { pushMove(x, y); markDirty(); }
export function onMouseDown(x: f32, y: f32, button: i32): void { pushDown(x, y, button); markDirty(); }
export function onMouseUp(x: f32, y: f32, button: i32): void { pushUp(x, y, button); markDirty(); }
export function onWheel(dx: f32, dy: f32): void { pushWheel(dx, dy); markDirty(); }
export function onKeyDown(key: i32, mods: i32): void { pushKey(key, mods); markDirty(); }
export function onKeyUp(key: i32, mods: i32): void { /* no-op: state is edge-based */ }
export function onChar(codepoint: i32): void { pushChar(codepoint); markDirty(); }
export function onBlur(): void { blurAll(); markDirty(); }
export function getCursor(): i32 { return cursorKind(); }

// ── fonts (host bakes atlas & uploads) ──────────────────────────
export function atlasAlloc(w: i32, h: i32): usize { return allocAtlas(w, h); }
export function registerFont(id: i32, sizePx: f32, ascent: f32, descent: f32, lineHeight: f32): void {
  regFont(id, sizePx, ascent, descent, lineHeight);
}
export function addGlyph(fontId: i32, codepoint: i32, ax: i32, ay: i32, w: i32, h: i32,
                         bearingX: f32, bearingY: f32, advance: f32): void {
  addG(fontId, codepoint, ax, ay, w, h, bearingX, bearingY, advance);
}
export function fontsReady(): void { setReady(); markDirty(); }
