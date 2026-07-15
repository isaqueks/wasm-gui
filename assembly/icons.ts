// icons.ts — procedural icons drawn from primitives (no bitmaps).
// icon(kind, cx, cy, size, color): centered at (cx,cy), fitting a `size` box.

import { line, fillCircle, strokeCircle, fillRoundRect, strokeRoundRect, fillRect } from "./draw";

// Icon kinds
export const IC_CHEVRON_RIGHT: i32 = 0;
export const IC_CHEVRON_DOWN: i32 = 1;
export const IC_SEARCH: i32 = 2;
export const IC_CLOUD: i32 = 3;
export const IC_BELL: i32 = 4;
export const IC_GEAR: i32 = 5;
export const IC_CHECK: i32 = 6;
export const IC_CLOSE: i32 = 7;
export const IC_USER: i32 = 8;
export const IC_ARROW_RIGHT: i32 = 9;
export const IC_STATUS_DOT: i32 = 10;
export const IC_HAMBURGER: i32 = 11;
export const IC_BRACES: i32 = 12;
export const IC_SHIELD: i32 = 13;
export const IC_BOLT: i32 = 14;
export const IC_DATABASE: i32 = 15;
export const IC_PLAY: i32 = 16;
export const IC_GLOBE: i32 = 17;
export const IC_LOCK: i32 = 18;
export const IC_CHEVRON_UP: i32 = 19;
export const IC_PLUS: i32 = 20;
export const IC_SPARKLE: i32 = 21;
export const IC_QUESTION: i32 = 22;
export const IC_DOTS: i32 = 23;
export const IC_INFO: i32 = 24;
export const IC_WARN: i32 = 25;
export const IC_MINUS: i32 = 26;
export const IC_TRASH: i32 = 27;
export const IC_FOLDER: i32 = 28;
export const IC_FILE: i32 = 29;
export const IC_LIST: i32 = 30;
export const IC_TABLE: i32 = 31;
export const IC_LAYERS: i32 = 32;
export const IC_INBOX: i32 = 33;
export const IC_HOME: i32 = 34;
export const IC_CHEVRON_LEFT: i32 = 35;

export function icon(kind: i32, cx: f32, cy: f32, size: f32, color: u32): void {
  let s = size;
  let h = s * 0.5;
  let sw = Mathf.max(1.2, s * 0.083); // stroke width

  if (kind == IC_CHEVRON_RIGHT) {
    let ax = s * 0.16, ay = s * 0.26;
    line(cx - ax, cy - ay, cx + s * 0.20, cy, sw, color);
    line(cx + s * 0.20, cy, cx - ax, cy + ay, sw, color);
  } else if (kind == IC_CHEVRON_DOWN) {
    let ax = s * 0.26, ay = s * 0.16;
    line(cx - ax, cy - ay, cx, cy + s * 0.20, sw, color);
    line(cx, cy + s * 0.20, cx + ax, cy - ay, sw, color);
  } else if (kind == IC_CHEVRON_LEFT) {
    let ax = s * 0.16, ay = s * 0.26;
    line(cx + ax, cy - ay, cx - s * 0.20, cy, sw, color);
    line(cx - s * 0.20, cy, cx + ax, cy + ay, sw, color);
  } else if (kind == IC_CHEVRON_UP) {
    let ax = s * 0.26, ay = s * 0.16;
    line(cx - ax, cy + ay, cx, cy - s * 0.20, sw, color);
    line(cx, cy - s * 0.20, cx + ax, cy + ay, sw, color);
  } else if (kind == IC_SEARCH) {
    let r = s * 0.28;
    strokeCircle(cx - s * 0.08, cy - s * 0.08, r, sw, color);
    line(cx + s * 0.12, cy + s * 0.12, cx + s * 0.34, cy + s * 0.34, sw, color);
  } else if (kind == IC_CLOUD) {
    // simplified Cloudflare cloud silhouette
    fillCircle(cx - s * 0.20, cy + s * 0.05, s * 0.20, color);
    fillCircle(cx + s * 0.06, cy - s * 0.10, s * 0.26, color);
    fillCircle(cx + s * 0.26, cy + s * 0.08, s * 0.18, color);
    fillRoundRect(cx - s * 0.34, cy + s * 0.02, s * 0.66, s * 0.22, s * 0.11, color);
  } else if (kind == IC_BELL) {
    strokeRoundRect(cx - s * 0.22, cy - s * 0.26, s * 0.44, s * 0.42, s * 0.20, sw, color);
    line(cx - s * 0.30, cy + s * 0.16, cx + s * 0.30, cy + s * 0.16, sw, color);
    fillCircle(cx, cy + s * 0.30, s * 0.06, color);
    line(cx, cy - s * 0.34, cx, cy - s * 0.26, sw, color);
  } else if (kind == IC_GEAR) {
    strokeCircle(cx, cy, s * 0.16, sw, color);
    for (let i = 0; i < 8; i++) {
      let a = <f32>i * (6.28318 / 8.0);
      let ca = Mathf.cos(a), sa = Mathf.sin(a);
      line(cx + ca * s * 0.24, cy + sa * s * 0.24, cx + ca * s * 0.36, cy + sa * s * 0.36, sw, color);
    }
  } else if (kind == IC_CHECK) {
    line(cx - s * 0.24, cy + s * 0.02, cx - s * 0.06, cy + s * 0.20, sw, color);
    line(cx - s * 0.06, cy + s * 0.20, cx + s * 0.26, cy - s * 0.20, sw, color);
  } else if (kind == IC_CLOSE) {
    line(cx - s * 0.22, cy - s * 0.22, cx + s * 0.22, cy + s * 0.22, sw, color);
    line(cx + s * 0.22, cy - s * 0.22, cx - s * 0.22, cy + s * 0.22, sw, color);
  } else if (kind == IC_USER) {
    fillCircle(cx, cy - s * 0.14, s * 0.16, color);
    fillRoundRect(cx - s * 0.24, cy + s * 0.06, s * 0.48, s * 0.30, s * 0.15, color);
  } else if (kind == IC_ARROW_RIGHT) {
    line(cx - s * 0.28, cy, cx + s * 0.28, cy, sw, color);
    line(cx + s * 0.28, cy, cx + s * 0.10, cy - s * 0.18, sw, color);
    line(cx + s * 0.28, cy, cx + s * 0.10, cy + s * 0.18, sw, color);
  } else if (kind == IC_STATUS_DOT) {
    fillCircle(cx, cy, s * 0.22, color);
  } else if (kind == IC_HAMBURGER) {
    line(cx - s * 0.28, cy - s * 0.18, cx + s * 0.28, cy - s * 0.18, sw, color);
    line(cx - s * 0.28, cy, cx + s * 0.28, cy, sw, color);
    line(cx - s * 0.28, cy + s * 0.18, cx + s * 0.28, cy + s * 0.18, sw, color);
  } else if (kind == IC_BRACES) {
    // { }
    line(cx - s * 0.12, cy - s * 0.26, cx - s * 0.22, cy - s * 0.26, sw, color);
    line(cx - s * 0.22, cy - s * 0.26, cx - s * 0.22, cy - s * 0.04, sw, color);
    line(cx - s * 0.22, cy - s * 0.04, cx - s * 0.30, cy, sw, color);
    line(cx - s * 0.30, cy, cx - s * 0.22, cy + s * 0.04, sw, color);
    line(cx - s * 0.22, cy + s * 0.04, cx - s * 0.22, cy + s * 0.26, sw, color);
    line(cx - s * 0.22, cy + s * 0.26, cx - s * 0.12, cy + s * 0.26, sw, color);
    line(cx + s * 0.12, cy - s * 0.26, cx + s * 0.22, cy - s * 0.26, sw, color);
    line(cx + s * 0.22, cy - s * 0.26, cx + s * 0.22, cy - s * 0.04, sw, color);
    line(cx + s * 0.22, cy - s * 0.04, cx + s * 0.30, cy, sw, color);
    line(cx + s * 0.30, cy, cx + s * 0.22, cy + s * 0.04, sw, color);
    line(cx + s * 0.22, cy + s * 0.04, cx + s * 0.22, cy + s * 0.26, sw, color);
    line(cx + s * 0.22, cy + s * 0.26, cx + s * 0.12, cy + s * 0.26, sw, color);
  } else if (kind == IC_SHIELD) {
    line(cx, cy - s * 0.30, cx - s * 0.26, cy - s * 0.16, sw, color);
    line(cx, cy - s * 0.30, cx + s * 0.26, cy - s * 0.16, sw, color);
    line(cx - s * 0.26, cy - s * 0.16, cx - s * 0.26, cy + s * 0.06, sw, color);
    line(cx + s * 0.26, cy - s * 0.16, cx + s * 0.26, cy + s * 0.06, sw, color);
    line(cx - s * 0.26, cy + s * 0.06, cx, cy + s * 0.32, sw, color);
    line(cx + s * 0.26, cy + s * 0.06, cx, cy + s * 0.32, sw, color);
  } else if (kind == IC_BOLT) {
    line(cx + s * 0.10, cy - s * 0.32, cx - s * 0.18, cy + s * 0.04, sw, color);
    line(cx - s * 0.18, cy + s * 0.04, cx + s * 0.02, cy + s * 0.04, sw, color);
    line(cx + s * 0.02, cy + s * 0.04, cx - s * 0.10, cy + s * 0.32, sw, color);
  } else if (kind == IC_DATABASE) {
    strokeCircle(cx, cy - s * 0.20, s * 0.24, sw, color); // stand-in top ellipse
    line(cx - s * 0.24, cy - s * 0.20, cx - s * 0.24, cy + s * 0.16, sw, color);
    line(cx + s * 0.24, cy - s * 0.20, cx + s * 0.24, cy + s * 0.16, sw, color);
    strokeCircle(cx, cy + s * 0.16, s * 0.24, sw, color);
  } else if (kind == IC_PLAY) {
    line(cx - s * 0.16, cy - s * 0.24, cx - s * 0.16, cy + s * 0.24, sw, color);
    line(cx - s * 0.16, cy - s * 0.24, cx + s * 0.26, cy, sw, color);
    line(cx - s * 0.16, cy + s * 0.24, cx + s * 0.26, cy, sw, color);
  } else if (kind == IC_GLOBE) {
    strokeCircle(cx, cy, s * 0.30, sw, color);
    line(cx - s * 0.30, cy, cx + s * 0.30, cy, sw, color);
    strokeCircle(cx - s * 0.15, cy, s * 0.15, sw, color);
    strokeCircle(cx + s * 0.15, cy, s * 0.15, sw, color);
  } else if (kind == IC_LOCK) {
    fillRoundRect(cx - s * 0.22, cy - s * 0.02, s * 0.44, s * 0.32, s * 0.06, color);
    strokeRoundRect(cx - s * 0.14, cy - s * 0.28, s * 0.28, s * 0.30, s * 0.14, sw, color);
  } else if (kind == IC_PLUS) {
    line(cx - s * 0.24, cy, cx + s * 0.24, cy, sw, color);
    line(cx, cy - s * 0.24, cx, cy + s * 0.24, sw, color);
  } else if (kind == IC_SPARKLE) {
    line(cx, cy - s * 0.28, cx, cy + s * 0.28, sw, color);
    line(cx - s * 0.28, cy, cx + s * 0.28, cy, sw, color);
    line(cx - s * 0.16, cy - s * 0.16, cx + s * 0.16, cy + s * 0.16, sw * 0.8, color);
    line(cx + s * 0.16, cy - s * 0.16, cx - s * 0.16, cy + s * 0.16, sw * 0.8, color);
  } else if (kind == IC_QUESTION) {
    strokeCircle(cx, cy, s * 0.30, sw, color);
    line(cx - s * 0.09, cy - s * 0.10, cx + s * 0.09, cy - s * 0.10, sw * 0.9, color);
    line(cx + s * 0.09, cy - s * 0.10, cx, cy + s * 0.04, sw * 0.9, color);
    fillCircle(cx, cy + s * 0.16, s * 0.045, color);
  } else if (kind == IC_DOTS) {
    fillCircle(cx - s * 0.24, cy, s * 0.055, color);
    fillCircle(cx, cy, s * 0.055, color);
    fillCircle(cx + s * 0.24, cy, s * 0.055, color);
  } else if (kind == IC_INFO) {
    strokeCircle(cx, cy, s * 0.30, sw, color);
    fillCircle(cx, cy - s * 0.13, s * 0.05, color);
    line(cx, cy - s * 0.02, cx, cy + s * 0.15, sw, color);
  } else if (kind == IC_WARN) {
    line(cx, cy - s * 0.28, cx - s * 0.28, cy + s * 0.22, sw, color);
    line(cx, cy - s * 0.28, cx + s * 0.28, cy + s * 0.22, sw, color);
    line(cx - s * 0.28, cy + s * 0.22, cx + s * 0.28, cy + s * 0.22, sw, color);
    line(cx, cy - s * 0.12, cx, cy + s * 0.06, sw, color);
    fillCircle(cx, cy + s * 0.14, s * 0.045, color);
  } else if (kind == IC_MINUS) {
    line(cx - s * 0.24, cy, cx + s * 0.24, cy, sw, color);
  } else if (kind == IC_TRASH) {
    line(cx - s * 0.26, cy - s * 0.20, cx + s * 0.26, cy - s * 0.20, sw, color);
    line(cx - s * 0.08, cy - s * 0.28, cx + s * 0.08, cy - s * 0.28, sw, color);
    line(cx - s * 0.20, cy - s * 0.20, cx - s * 0.16, cy + s * 0.28, sw, color);
    line(cx + s * 0.20, cy - s * 0.20, cx + s * 0.16, cy + s * 0.28, sw, color);
    line(cx - s * 0.16, cy + s * 0.28, cx + s * 0.16, cy + s * 0.28, sw, color);
    line(cx - s * 0.06, cy - s * 0.10, cx - s * 0.05, cy + s * 0.18, sw * 0.8, color);
    line(cx + s * 0.06, cy - s * 0.10, cx + s * 0.05, cy + s * 0.18, sw * 0.8, color);
  } else if (kind == IC_FOLDER) {
    line(cx - s * 0.30, cy - s * 0.20, cx - s * 0.06, cy - s * 0.20, sw, color);
    line(cx - s * 0.06, cy - s * 0.20, cx, cy - s * 0.12, sw, color);
    line(cx, cy - s * 0.12, cx + s * 0.30, cy - s * 0.12, sw, color);
    line(cx + s * 0.30, cy - s * 0.12, cx + s * 0.30, cy + s * 0.20, sw, color);
    line(cx + s * 0.30, cy + s * 0.20, cx - s * 0.30, cy + s * 0.20, sw, color);
    line(cx - s * 0.30, cy + s * 0.20, cx - s * 0.30, cy - s * 0.20, sw, color);
  } else if (kind == IC_FILE) {
    line(cx - s * 0.20, cy - s * 0.28, cx + s * 0.08, cy - s * 0.28, sw, color);
    line(cx + s * 0.08, cy - s * 0.28, cx + s * 0.20, cy - s * 0.16, sw, color);
    line(cx + s * 0.20, cy - s * 0.16, cx + s * 0.20, cy + s * 0.28, sw, color);
    line(cx + s * 0.20, cy + s * 0.28, cx - s * 0.20, cy + s * 0.28, sw, color);
    line(cx - s * 0.20, cy + s * 0.28, cx - s * 0.20, cy - s * 0.28, sw, color);
    line(cx - s * 0.10, cy, cx + s * 0.10, cy, sw * 0.8, color);
    line(cx - s * 0.10, cy + s * 0.12, cx + s * 0.10, cy + s * 0.12, sw * 0.8, color);
  } else if (kind == IC_LIST) {
    fillCircle(cx - s * 0.26, cy - s * 0.18, s * 0.05, color);
    fillCircle(cx - s * 0.26, cy, s * 0.05, color);
    fillCircle(cx - s * 0.26, cy + s * 0.18, s * 0.05, color);
    line(cx - s * 0.12, cy - s * 0.18, cx + s * 0.28, cy - s * 0.18, sw, color);
    line(cx - s * 0.12, cy, cx + s * 0.28, cy, sw, color);
    line(cx - s * 0.12, cy + s * 0.18, cx + s * 0.28, cy + s * 0.18, sw, color);
  } else if (kind == IC_TABLE) {
    strokeRoundRect(cx - s * 0.30, cy - s * 0.24, s * 0.60, s * 0.48, s * 0.05, sw, color);
    line(cx - s * 0.30, cy - s * 0.08, cx + s * 0.30, cy - s * 0.08, sw * 0.9, color);
    line(cx - s * 0.30, cy + s * 0.08, cx + s * 0.30, cy + s * 0.08, sw * 0.9, color);
    line(cx - s * 0.06, cy - s * 0.08, cx - s * 0.06, cy + s * 0.24, sw * 0.9, color);
  } else if (kind == IC_LAYERS) {
    line(cx - s * 0.28, cy - s * 0.10, cx, cy - s * 0.26, sw, color);
    line(cx, cy - s * 0.26, cx + s * 0.28, cy - s * 0.10, sw, color);
    line(cx + s * 0.28, cy - s * 0.10, cx, cy + s * 0.06, sw, color);
    line(cx, cy + s * 0.06, cx - s * 0.28, cy - s * 0.10, sw, color);
    line(cx - s * 0.28, cy + s * 0.06, cx, cy + s * 0.22, sw * 0.9, color);
    line(cx, cy + s * 0.22, cx + s * 0.28, cy + s * 0.06, sw * 0.9, color);
  } else if (kind == IC_INBOX) {
    line(cx - s * 0.28, cy - s * 0.18, cx - s * 0.28, cy + s * 0.20, sw, color);
    line(cx + s * 0.28, cy - s * 0.18, cx + s * 0.28, cy + s * 0.20, sw, color);
    line(cx - s * 0.28, cy + s * 0.20, cx + s * 0.28, cy + s * 0.20, sw, color);
    line(cx - s * 0.28, cy - s * 0.18, cx - s * 0.20, cy - s * 0.18, sw, color);
    line(cx + s * 0.28, cy - s * 0.18, cx + s * 0.20, cy - s * 0.18, sw, color);
    line(cx - s * 0.28, cy + s * 0.02, cx - s * 0.10, cy + s * 0.02, sw, color);
    line(cx + s * 0.28, cy + s * 0.02, cx + s * 0.10, cy + s * 0.02, sw, color);
    line(cx - s * 0.10, cy + s * 0.02, cx - s * 0.04, cy + s * 0.10, sw, color);
    line(cx + s * 0.10, cy + s * 0.02, cx + s * 0.04, cy + s * 0.10, sw, color);
    line(cx - s * 0.04, cy + s * 0.10, cx + s * 0.04, cy + s * 0.10, sw, color);
  } else if (kind == IC_HOME) {
    line(cx - s * 0.30, cy, cx, cy - s * 0.28, sw, color);
    line(cx, cy - s * 0.28, cx + s * 0.30, cy, sw, color);
    line(cx - s * 0.22, cy - s * 0.06, cx - s * 0.22, cy + s * 0.26, sw, color);
    line(cx + s * 0.22, cy - s * 0.06, cx + s * 0.22, cy + s * 0.26, sw, color);
    line(cx - s * 0.22, cy + s * 0.26, cx + s * 0.22, cy + s * 0.26, sw, color);
  } else {
    // unknown -> small box
    strokeRoundRect(cx - h * 0.5, cy - h * 0.5, h, h, 2, sw, color);
  }
}
