// ui.ts — immediate-mode GUI core: id hashing, hot/active/focus, clip stack,
// animation store, scroll containers, and the text-editing engine used by
// textInput/select. Widgets (widgets.ts) build on these primitives.

import {
  mx, my, mousePressed, mouseReleased, mouseDown,
  wheelY, keyEventCount, keyEventKey, keyEventMods, charEventCount, charEventCp,
  endFrameInput, hasInputThisFrame,
  K_LEFT, K_RIGHT, K_HOME, K_END, K_BACKSPACE, K_DELETE, K_A, M_SHIFT, M_CTRL, M_META
} from "./input";
import { clipX0, clipY0, clipX1, clipY1, setClip, resetClip } from "./fb";
import { fillRoundRect } from "./draw";
import { timeMs, dtMs, markDirty, keepAnimating } from "./env";

// ── ids ─────────────────────────────────────────────────────────
let seedStack = new StaticArray<u32>(32);
let seedTop: i32 = 0;

export function pushIdSeed(seed: u32): void {
  if (seedTop < 31) { seedTop++; seedStack[seedTop] = seed; }
}
export function popIdSeed(): void { if (seedTop > 0) seedTop--; }

// FNV-1a over a string, mixed with the current seed. Never returns 0.
export function idOf(label: string): u32 {
  let h: u32 = seedStack[seedTop] ^ 2166136261;
  for (let i = 0; i < label.length; i++) {
    h = (h ^ <u32>label.charCodeAt(i)) * 16777619;
  }
  h ^= h >> 15;
  return h == 0 ? 1 : h;
}
// idOfN: id from a base label + numeric index (list items).
export function idOfN(label: string, n: i32): u32 {
  let h = idOf(label);
  h = (h ^ <u32>n) * 16777619;
  h ^= h >> 13;
  return h == 0 ? 1 : h;
}

// ── interaction state ───────────────────────────────────────────
export let hotId: u32 = 0;
export let activeId: u32 = 0;
export let focusId: u32 = 0;

let gClickConsumed: bool = false;   // a widget claimed this frame's left press
let gOverlayActive: bool = false;   // a modal/dropdown is currently open
let gInOverlay: bool = false;       // currently drawing overlay content
let gCursor: i32 = 0;               // desired cursor for this frame

// setCursor(kind): 0=default 1=pointer 2=text 3=ew-resize 4=ns-resize.
export function setCursor(kind: i32): void { gCursor = kind; }
export function cursorKind(): i32 { return gCursor; }

export function setOverlayActive(v: bool): void { gOverlayActive = v; }
export function beginOverlay(): void { gInOverlay = true; }
export function endOverlay(): void { gInOverlay = false; }
export function interactable(): bool { return !gOverlayActive || gInOverlay; }

export function setHot(id: u32): void { hotId = id; }
export function setActive(id: u32): void { activeId = id; }
export function setFocus(id: u32): void { focusId = id; markDirty(); }
export function clearFocus(): void { focusId = 0; }
export function consumeClick(): void { gClickConsumed = true; }
export function clickConsumed(): bool { return gClickConsumed; }

// pointInClippedRect: mouse inside rect AND inside current clip region.
export function pointIn(x: f32, y: f32, w: f32, h: f32): bool {
  let px = mx, py = my;
  if (px < x || px >= x + w || py < y || py >= y + h) return false;
  if (px < <f32>clipX0 || px >= <f32>clipX1 || py < <f32>clipY0 || py >= <f32>clipY1) return false;
  return true;
}

// buttonBehavior(id, rect): returns true on click (press+release inside).
// Sets hot/active and consumes the click.
export function buttonBehavior(id: u32, x: f32, y: f32, w: f32, h: f32): bool {
  if (!interactable()) return false;
  let inside = pointIn(x, y, w, h);
  if (inside) hotId = id;
  let clicked = false;
  if (activeId == id) {
    if (mouseReleased(0)) {
      if (inside) clicked = true;
      activeId = 0;
    }
  } else if (hotId == id && mousePressed(0)) {
    activeId = id;
    gClickConsumed = true;
    markDirty();
  }
  return clicked;
}

// isHot / isActive helpers
// @ts-ignore
@inline export function isHot(id: u32): bool { return hotId == id; }
// @ts-ignore
@inline export function isActive(id: u32): bool { return activeId == id; }
// @ts-ignore
@inline export function isFocus(id: u32): bool { return focusId == id; }

// ── clip stack ──────────────────────────────────────────────────
let clipStk = new StaticArray<i32>(64 * 4);
let clipDepth: i32 = 0;

export function pushClip(x: f32, y: f32, w: f32, h: f32): void {
  // save current
  let b = clipDepth * 4;
  clipStk[b] = clipX0; clipStk[b + 1] = clipY0; clipStk[b + 2] = clipX1; clipStk[b + 3] = clipY1;
  clipDepth++;
  // intersect
  let nx0 = <i32>Mathf.floor(x);
  let ny0 = <i32>Mathf.floor(y);
  let nx1 = <i32>Mathf.ceil(x + w);
  let ny1 = <i32>Mathf.ceil(y + h);
  if (nx0 < clipX0) nx0 = clipX0;
  if (ny0 < clipY0) ny0 = clipY0;
  if (nx1 > clipX1) nx1 = clipX1;
  if (ny1 > clipY1) ny1 = clipY1;
  if (nx1 < nx0) nx1 = nx0;
  if (ny1 < ny0) ny1 = ny0;
  setClip(nx0, ny0, nx1, ny1);
}
export function popClip(): void {
  if (clipDepth <= 0) { resetClip(); return; }
  clipDepth--;
  let b = clipDepth * 4;
  setClip(clipStk[b], clipStk[b + 1], clipStk[b + 2], clipStk[b + 3]);
}

// ── animation store (id -> current value) ───────────────────────
let animMap = new Map<u32, f32>();

// animTo(id, target, speedPerSec): eases the stored value toward target and
// keeps the frame alive until it arrives. Returns the current value.
export function animTo(id: u32, target: f32, speedPerSec: f32): f32 {
  let cur = animMap.has(id) ? animMap.get(id) : target;
  if (cur != target) {
    let step = speedPerSec * (dtMs * 0.001);
    if (cur < target) { cur += step; if (cur > target) cur = target; }
    else { cur -= step; if (cur < target) cur = target; }
    keepAnimating();
    markDirty();
  }
  animMap.set(id, cur);
  return cur;
}
// anim01(id, on, speed): convenience easing toward 1 (on) or 0 (off).
export function anim01(id: u32, on: bool, speedPerSec: f32): f32 {
  return animTo(id, on ? 1.0 : 0.0, speedPerSec);
}

// lerpColor(a,b,t): straight per-channel color interpolation (0xAARRGGBB).
export function lerpColor(a: u32, b: u32, t: f32): u32 {
  if (t <= 0) return a;
  if (t >= 1) return b;
  let aa = <f32>((a >> 24) & 0xFF), ar = <f32>((a >> 16) & 0xFF), ag = <f32>((a >> 8) & 0xFF), ab = <f32>(a & 0xFF);
  let ba = <f32>((b >> 24) & 0xFF), br = <f32>((b >> 16) & 0xFF), bg = <f32>((b >> 8) & 0xFF), bb = <f32>(b & 0xFF);
  let ra = <u32>(aa + (ba - aa) * t);
  let rr = <u32>(ar + (br - ar) * t);
  let rg = <u32>(ag + (bg - ag) * t);
  let rb = <u32>(ab + (bb - ab) * t);
  return (ra << 24) | (rr << 16) | (rg << 8) | rb;
}

// ── scroll containers ───────────────────────────────────────────
let scrollMap = new Map<u32, f32>();
let scrStk = new StaticArray<f32>(8 * 6); // id-as-f32bits, x,y,w,h,contentH
let scrIdStk = new StaticArray<u32>(8);
let scrDepth: i32 = 0;

// beginScroll(id,x,y,w,h,contentH): clips to the viewport, applies wheel, and
// returns the current scroll offset (px) the caller should subtract from
// content y positions. Pair with endScroll().
export function beginScroll(id: u32, x: f32, y: f32, w: f32, h: f32, contentH: f32): f32 {
  let off = scrollMap.has(id) ? scrollMap.get(id) : 0;
  let maxOff = contentH - h;
  if (maxOff < 0) maxOff = 0;
  if (interactable() && pointIn(x, y, w, h) && wheelY != 0) {
    off += wheelY;
    markDirty();
  }
  if (off < 0) off = 0;
  if (off > maxOff) off = maxOff;
  scrollMap.set(id, off);
  let b = scrDepth * 6;
  scrStk[b] = x; scrStk[b + 1] = y; scrStk[b + 2] = w; scrStk[b + 3] = h; scrStk[b + 4] = contentH; scrStk[b + 5] = off;
  scrIdStk[scrDepth] = id;
  scrDepth++;
  pushClip(x, y, w, h);
  return off;
}
export function endScroll(): void {
  if (scrDepth <= 0) return;
  scrDepth--;
  let b = scrDepth * 6;
  let x = scrStk[b], y = scrStk[b + 1], w = scrStk[b + 2], h = scrStk[b + 3], contentH = scrStk[b + 4], off = scrStk[b + 5];
  popClip();
  if (contentH > h) {
    let trackH = h;
    let thumbH = Mathf.max(24.0, h * (h / contentH));
    let maxOff = contentH - h;
    let t = maxOff > 0 ? off / maxOff : 0;
    let thumbY = y + t * (trackH - thumbH);
    let bw: f32 = 6.0;
    fillRoundRect(x + w - bw - 2, thumbY, bw, thumbH, bw * 0.5, 0x33000000);
  }
}

// ── text editing engine (single focused field) ─────────────────
let gEditId: u32 = 0;
let gEditStr: string = "";
let gCaret: i32 = 0;
let gAnchor: i32 = 0;
let gEditScroll: f32 = 0;      // horizontal px scroll inside the field
let gCaretBase: f64 = 0;       // time of last caret activity (blink reset)

export function editScroll(): f32 { return gEditScroll; }
export function setEditScroll(v: f32): void { gEditScroll = v; }

// editBegin(id, initial): make `id` the active edit field (once), seeding text.
export function editBegin(id: u32, initial: string): void {
  if (gEditId != id) {
    gEditId = id;
    gEditStr = initial;
    gCaret = initial.length;
    gAnchor = gCaret;
    gEditScroll = 0;
    gCaretBase = timeMs;
  }
}
export function editIsActive(id: u32): bool { return gEditId == id; }
export function editValue(): string { return gEditStr; }
export function editCaret(): i32 { return gCaret; }
export function editAnchor(): i32 { return gAnchor; }
export function editSelStart(): i32 { return gCaret < gAnchor ? gCaret : gAnchor; }
export function editSelEnd(): i32 { return gCaret > gAnchor ? gCaret : gAnchor; }
export function editHasSelection(): bool { return gCaret != gAnchor; }

function resetBlink(): void { gCaretBase = timeMs; }

function editDeleteSelection(): void {
  let s = editSelStart(), e = editSelEnd();
  if (s == e) return;
  gEditStr = gEditStr.substring(0, s) + gEditStr.substring(e, gEditStr.length);
  gCaret = s; gAnchor = s;
}

// editInsert(cp): insert a codepoint at the caret (replacing selection).
export function editInsert(cp: i32): void {
  editDeleteSelection();
  let ch = String.fromCharCode(cp);
  gEditStr = gEditStr.substring(0, gCaret) + ch + gEditStr.substring(gCaret, gEditStr.length);
  gCaret += 1; gAnchor = gCaret;
  resetBlink(); markDirty();
}

function moveCaret(pos: i32, extend: bool): void {
  if (pos < 0) pos = 0;
  if (pos > gEditStr.length) pos = gEditStr.length;
  gCaret = pos;
  if (!extend) gAnchor = pos;
  resetBlink(); markDirty();
}

// editSetCaret(index, extend): position caret (used by mouse click/drag).
export function editSetCaret(index: i32, extend: bool): void { moveCaret(index, extend); }
export function editSelectAll(): void { gAnchor = 0; gCaret = gEditStr.length; resetBlink(); markDirty(); }

// editHandleKey(key, mods): apply an editing key to the focused field.
export function editHandleKey(k: i32, mods: i32): void {
  let shift = (mods & M_SHIFT) != 0;
  let ctrl = (mods & (M_CTRL | M_META)) != 0;
  if (k == K_A && ctrl) { editSelectAll(); return; }
  if (k == K_LEFT) {
    if (!shift && editHasSelection()) moveCaret(editSelStart(), false);
    else moveCaret(gCaret - 1, shift);
  } else if (k == K_RIGHT) {
    if (!shift && editHasSelection()) moveCaret(editSelEnd(), false);
    else moveCaret(gCaret + 1, shift);
  } else if (k == K_HOME) {
    moveCaret(0, shift);
  } else if (k == K_END) {
    moveCaret(gEditStr.length, shift);
  } else if (k == K_BACKSPACE) {
    if (editHasSelection()) editDeleteSelection();
    else if (gCaret > 0) { gEditStr = gEditStr.substring(0, gCaret - 1) + gEditStr.substring(gCaret, gEditStr.length); gCaret--; gAnchor = gCaret; }
    resetBlink(); markDirty();
  } else if (k == K_DELETE) {
    if (editHasSelection()) editDeleteSelection();
    else if (gCaret < gEditStr.length) { gEditStr = gEditStr.substring(0, gCaret) + gEditStr.substring(gCaret + 1, gEditStr.length); }
    resetBlink(); markDirty();
  }
}

// caretVisible(): blink at 530ms; solid for ~1 cycle after activity.
export function caretVisible(): bool {
  let dtb = timeMs - gCaretBase;
  let phase = <i32>(dtb / 530.0);
  return (phase & 1) == 0;
}

// ── frame lifecycle ─────────────────────────────────────────────
// uiBeginFrame(): reset per-frame flags; hot is recomputed by widgets.
export function uiBeginFrame(): void {
  hotId = 0;
  gClickConsumed = false;
  gCursor = 0;
}

// uiEndFrame(): release active on mouse-up, clear focus on outside click,
// keep the caret blinking, then clear per-frame input.
export function uiEndFrame(): void {
  if (!mouseDown(0) && activeId != 0) activeId = 0;
  // outside click clears focus (unless a widget consumed it)
  if (mousePressed(0) && !gClickConsumed && !gOverlayActive) {
    focusId = 0;
    gEditId = 0;
    markDirty();
  }
  endFrameInput();
}

// blinkChanged(): true when the focused caret's blink phase flipped since the
// last call — lets frame() mark dirty only at blink transitions (not every rAF).
let gLastBlink: i32 = -1;
export function blinkChanged(): bool {
  if (focusId == 0 || gEditId != focusId) { gLastBlink = -1; return false; }
  let phase = <i32>((timeMs - gCaretBase) / 530.0) & 1;
  if (phase != gLastBlink) { gLastBlink = phase; return true; }
  return false;
}

// consumeEditingInput(): feed queued key/char events to the focused editor.
// Called by textInput while focused. Returns true if Enter was pressed.
export function consumeEditingInput(): bool {
  let submitted = false;
  let kc = keyEventCount();
  for (let i = 0; i < kc; i++) {
    let k = keyEventKey(i);
    let m = keyEventMods(i);
    if (k == 9) { submitted = true; continue; } // Enter
    editHandleKey(k, m);
  }
  let cc = charEventCount();
  for (let i = 0; i < cc; i++) {
    let cp = charEventCp(i);
    if (cp >= 32) editInsert(cp);
  }
  return submitted;
}
