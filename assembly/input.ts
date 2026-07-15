// input.ts — input state & per-frame event queues.
// Host pushes events between frames; ui.ts consumes them during frame() and
// then calls endFrameInput() to clear per-frame edges.

// Key enum (mirrors §2)
export const K_BACKSPACE: i32 = 1;
export const K_DELETE: i32 = 2;
export const K_LEFT: i32 = 3;
export const K_RIGHT: i32 = 4;
export const K_UP: i32 = 5;
export const K_DOWN: i32 = 6;
export const K_HOME: i32 = 7;
export const K_END: i32 = 8;
export const K_ENTER: i32 = 9;
export const K_TAB: i32 = 10;
export const K_ESCAPE: i32 = 11;
export const K_PAGEUP: i32 = 12;
export const K_PAGEDOWN: i32 = 13;
export const K_A: i32 = 14;

// Mods bitmask
export const M_SHIFT: i32 = 1;
export const M_CTRL: i32 = 2;
export const M_ALT: i32 = 4;
export const M_META: i32 = 8;

// ── pointer ─────────────────────────────────────────────────────
export let mx: f32 = -1;
export let my: f32 = -1;
export let mdx: f32 = 0; // movement since last frame
export let mdy: f32 = 0;

let btnDown = new StaticArray<bool>(3);
let btnPressed = new StaticArray<bool>(3);
let btnReleased = new StaticArray<bool>(3);

export let wheelX: f32 = 0;
export let wheelY: f32 = 0;

// ── key / char queues ───────────────────────────────────────────
const QN = 32;
let keyBuf = new StaticArray<i32>(QN);
let keyMods = new StaticArray<i32>(QN);
let keyCount: i32 = 0;

let charBuf = new StaticArray<i32>(QN);
let charCount: i32 = 0;

// ── host push API ───────────────────────────────────────────────
export function pushMove(x: f32, y: f32): void {
  if (mx >= 0) { mdx += x - mx; mdy += y - my; }
  mx = x; my = y;
}
export function pushDown(x: f32, y: f32, b: i32): void {
  mx = x; my = y;
  if (b >= 0 && b < 3) { btnDown[b] = true; btnPressed[b] = true; }
}
export function pushUp(x: f32, y: f32, b: i32): void {
  mx = x; my = y;
  if (b >= 0 && b < 3) { btnDown[b] = false; btnReleased[b] = true; }
}
export function pushWheel(dx: f32, dy: f32): void {
  wheelX += dx; wheelY += dy;
}
export function pushKey(k: i32, mods: i32): void {
  if (keyCount < QN) { keyBuf[keyCount] = k; keyMods[keyCount] = mods; keyCount++; }
}
export function pushChar(cp: i32): void {
  if (charCount < QN) { charBuf[charCount] = cp; charCount++; }
}
export function blurAll(): void {
  for (let i = 0; i < 3; i++) { btnDown[i] = false; }
}

// ── frame-consumer API (ui.ts) ──────────────────────────────────
// @ts-ignore
@inline export function mouseDown(b: i32): bool { return btnDown[b]; }
// @ts-ignore
@inline export function mousePressed(b: i32): bool { return btnPressed[b]; }
// @ts-ignore
@inline export function mouseReleased(b: i32): bool { return btnReleased[b]; }

export function keyEventCount(): i32 { return keyCount; }
export function keyEventKey(i: i32): i32 { return keyBuf[i]; }
export function keyEventMods(i: i32): i32 { return keyMods[i]; }
export function charEventCount(): i32 { return charCount; }
export function charEventCp(i: i32): i32 { return charBuf[i]; }

// hasInputThisFrame(): did any input arrive that should force a redraw?
export function hasInputThisFrame(): bool {
  if (mdx != 0 || mdy != 0) return true;
  if (wheelX != 0 || wheelY != 0) return true;
  if (keyCount > 0 || charCount > 0) return true;
  for (let i = 0; i < 3; i++) if (btnPressed[i] || btnReleased[i]) return true;
  return false;
}

// endFrameInput(): clear per-frame edges/queues (keep persistent pointer state).
export function endFrameInput(): void {
  for (let i = 0; i < 3; i++) { btnPressed[i] = false; btnReleased[i] = false; }
  wheelX = 0; wheelY = 0;
  mdx = 0; mdy = 0;
  keyCount = 0;
  charCount = 0;
}
