// widgets.ts — CloudKit widget catalog (immediate mode), Cloudflare-inspired
// "semi-3D" styling (§6): subtle vertical gradients, 1px top highlights,
// carved inner shadows, layered drop shadows, pressed state sinks 1px.
//
// CONVENTIONS:
//  • All x/y/w/h are PHYSICAL pixels. Convert logical tokens with px() from env.
//  • Widgets return their new state (bool clicked / new value / etc).
//  • Give each widget a UNIQUE string id. For lists use idOfN / pushIdSeed.
//  • Colors are 0xAARRGGBB. Fonts are ids 0..6 (see theme F_*).
//  • Straight rect edges are snapped to the physical grid (snap/hair from
//    draw.ts); AA is reserved for rounded corners.

import {
  fillRect, fillRoundRect, strokeRoundRect, fillCircle, strokeCircle, line,
  shadowRoundRect, fillRoundRectGradV, innerShadowTop, topHighlight, snap, hair
} from "./draw";
import {
  drawText, drawTextClipped, measureText, ascent, descent, caretXFor, indexAtX
} from "./text";
import {
  icon, IC_SEARCH, IC_CHEVRON_DOWN, IC_CHEVRON_UP, IC_CHEVRON_LEFT,
  IC_CHEVRON_RIGHT, IC_CHECK, IC_CLOSE, IC_MINUS, IC_PLUS, IC_WARN, IC_INFO
} from "./icons";
import {
  idOf, idOfN, hotId, activeId, focusId, pointIn, buttonBehavior, interactable,
  setFocus, setActive, setCursor, animTo, anim01, lerpColor,
  editBegin, editValue, editCaret, editSelStart, editSelEnd,
  editHasSelection, editSetCaret, consumeEditingInput, caretVisible,
  editScroll, setEditScroll, consumeClick, pushClip, popClip,
  beginOverlay, endOverlay, setOverlayActive
} from "./ui";
import {
  mx, my, mousePressed, mouseDown,
  keyEventCount, keyEventKey, K_ESCAPE
} from "./input";
import { px, markDirty, timeMs, keepAnimating as keepAnim } from "./env";
import * as T from "./theme";

// Button variants
export const BTN_PRIMARY: i32 = 0;
export const BTN_SECONDARY: i32 = 1;
export const BTN_DANGER: i32 = 2;
export const BTN_GHOST: i32 = 3;

// Button sizes
export const SIZE_SM: i32 = 0; // 28 logical
export const SIZE_MD: i32 = 1; // 36
export const SIZE_LG: i32 = 2; // 44

// Badge variants
export const BADGE_DEFAULT: i32 = 0;
export const BADGE_SUCCESS: i32 = 1;
export const BADGE_WARN: i32 = 2;
export const BADGE_DANGER: i32 = 3;

// Checkbox tri-state
export const CHK_OFF: i32 = 0;
export const CHK_ON: i32 = 1;
export const CHK_IND: i32 = 2;

// Alert kinds
export const ALERT_INFO: i32 = 0;
export const ALERT_SUCCESS: i32 = 1;
export const ALERT_WARN: i32 = 2;
export const ALERT_ERROR: i32 = 3;

// Toast kinds
export const TOAST_SUCCESS: i32 = 0;
export const TOAST_WARN: i32 = 1;
export const TOAST_ERROR: i32 = 2;

// ── internal helpers ────────────────────────────────────────────
// baselineIn: baseline y that vertically centers a line of fontId in [y,y+h].
export function baselineIn(fontId: i32, y: f32, h: f32): f32 {
  return y + h * 0.5 + (ascent(fontId) - descent(fontId)) * 0.5;
}

// drawTextCentered: horizontally + vertically centered single line.
export function drawTextCentered(fontId: i32, s: string, x: f32, y: f32, w: f32, h: f32, color: u32): void {
  let tw = measureText(fontId, s);
  drawText(fontId, s, x + (w - tw) * 0.5, baselineIn(fontId, y, h), color);
}

// focusRing: 3px soft blue ring around a focused control.
function focusRing(x: f32, y: f32, w: f32, h: f32, r: f32): void {
  strokeRoundRect(x - px(2), y - px(2), w + px(4), h + px(4), r + px(2), px(3), T.BLUE_RING);
}

function btnHFor(size: i32): f32 {
  return size == SIZE_SM ? 28.0 : (size == SIZE_LG ? 44.0 : 36.0);
}
function btnFontFor(size: i32): i32 {
  return size == SIZE_SM ? T.F_SMALL : T.F_BODY_SB;
}
function btnPadFor(size: i32): f32 {
  return size == SIZE_SM ? 12.0 : (size == SIZE_LG ? 20.0 : 16.0);
}

// ── BUTTON (semi-3D) ────────────────────────────────────────────
// buttonFull(id,label,iconKind,x,y,w,variant,size,disabled): full-control
//   button. iconKind<0 = no icon. w<=0 auto-sizes. Returns true on click.
export function buttonFull(idStr: string, label: string, iconKind: i32, x: f32, y: f32,
                           w: f32, variant: i32, size: i32, disabled: bool): bool {
  let id = idOf(idStr);
  let h = snap(px(btnHFor(size)));
  let font = btnFontFor(size);
  let padX = px(btnPadFor(size));
  let iconS = px(size == SIZE_SM ? 14.0 : 16.0);
  let gap = px(7);
  let tw = measureText(font, label);
  let contentW = tw + (iconKind >= 0 ? iconS + gap : 0);
  if (w <= 0) w = snap(contentW + padX * 2);
  else w = snap(w);
  x = snap(x); y = snap(y);
  let r = px(T.R_MD);
  let hl = hair();

  let clicked = false;
  let hovT: f32 = 0, prsT: f32 = 0;
  if (!disabled) {
    clicked = buttonBehavior(id, x, y, w, h);
    if (clicked) setFocus(id); // focus ring stays on the last clicked button
    if (hotId == id) setCursor(1);
    hovT = anim01(id ^ 0x1, hotId == id && activeId != id, 9.0);
    prsT = anim01(id ^ 0x2, activeId == id, 16.0);
  }
  let dy = prsT * hl; // pressed: content sinks 1px

  let fg: u32 = T.WHITE;
  if (variant == BTN_PRIMARY || variant == BTN_DANGER) {
    let gTop: u32; let gBot: u32; let border: u32;
    if (variant == BTN_PRIMARY) {
      gTop = lerpColor(T.BLUE_GRAD_TOP, T.BLUE_GRAD_TOP_H, hovT);
      gBot = lerpColor(T.BLUE_GRAD_BOT, T.BLUE_GRAD_BOT_H, hovT);
      // pressed: darker, inverted feel
      gTop = lerpColor(gTop, T.BLUE_ACTIVE, prsT);
      gBot = lerpColor(gBot, T.BLUE_HOVER, prsT);
      border = T.BLUE_BORDER;
      if (disabled) { gTop = 0xFFA9C3E8; gBot = 0xFFA9C3E8; border = 0xFF98B5DC; }
    } else {
      gTop = lerpColor(T.DANGER_GRAD_TOP, 0xFFF05252, hovT);
      gBot = lerpColor(T.DANGER_GRAD_BOT, 0xFFE23030, hovT);
      gTop = lerpColor(gTop, 0xFFB91C1C, prsT);
      gBot = lerpColor(gBot, 0xFFCC2222, prsT);
      border = T.DANGER_BORDER;
      if (disabled) { gTop = 0xFFE8A9A9; gBot = 0xFFE8A9A9; border = 0xFFDCA0A0; }
    }
    // drop shadow 0 1px 2px (grows slightly on hover, gone when pressed)
    if (!disabled && prsT < 0.9) {
      let sa = <u32>((1.0 - prsT) * (24.0 + 12.0 * hovT));
      shadowRoundRect(x, y + px(1), w, h, r, px(2.5 + 2.0 * hovT), sa);
    }
    fillRoundRectGradV(x, y, w, h, r, gTop, gBot);
    strokeRoundRect(x + hl * 0.5, y + hl * 0.5, w - hl, h - hl, r, hl, border);
    // top inner highlight fades while pressed
    if (!disabled) topHighlight(x, y, w, h, r, hl, T.withAlpha(0x00FFFFFF, <u32>((1.0 - prsT) * 64.0)));
    // pressed inner shadow at the top
    if (prsT > 0.02) innerShadowTop(x, y, w, h, r, px(4), <u32>(prsT * 40.0));
    fg = T.WHITE;
  } else if (variant == BTN_SECONDARY) {
    let gTop = lerpColor(T.CTRL_GRAD_TOP, 0xFFFAFAFB, hovT);
    let gBot = lerpColor(T.CTRL_GRAD_BOT, 0xFFF0F0F2, hovT);
    gTop = lerpColor(gTop, T.CTRL_PRESSED, prsT);
    gBot = lerpColor(gBot, T.CTRL_PRESSED, prsT);
    if (!disabled && prsT < 0.9) {
      shadowRoundRect(x, y + px(1), w, h, r, px(2), <u32>((1.0 - prsT) * 16.0));
    }
    fillRoundRectGradV(x, y, w, h, r, gTop, gBot);
    strokeRoundRect(x + hl * 0.5, y + hl * 0.5, w - hl, h - hl, r, hl, T.BORDER_STRONG);
    if (!disabled) topHighlight(x, y, w, h, r, hl, T.withAlpha(0x00FFFFFF, <u32>((1.0 - prsT) * 190.0)));
    if (prsT > 0.02) innerShadowTop(x, y, w, h, r, px(3), <u32>(prsT * 26.0));
    fg = disabled ? T.TEXT_MUTED : T.BLUE;
  } else { // ghost
    let a = <u32>(Mathf.max(hovT, prsT) * 255.0);
    if (a > 0) fillRoundRect(x, y, w, h, r, T.withAlpha(T.BG_HOVER, a));
    if (prsT > 0.02) innerShadowTop(x, y, w, h, r, px(3), <u32>(prsT * 18.0));
    fg = disabled ? T.TEXT_MUTED : T.BLUE;
  }

  if (!disabled && focusId == id) focusRing(x, y, w, h, r);

  let cx = x + (w - contentW) * 0.5;
  if (iconKind >= 0) {
    icon(iconKind, cx + iconS * 0.5, y + h * 0.5 + dy, iconS, fg);
    cx += iconS + gap;
  }
  drawText(font, label, cx, baselineIn(font, y + dy, h), fg);
  return clicked;
}

// buttonEx(label,x,y,w,variant,disabled): md-size button (id = label).
export function buttonEx(label: string, x: f32, y: f32, w: f32, variant: i32, disabled: bool): bool {
  return buttonFull(label, label, -1, x, y, w, variant, SIZE_MD, disabled);
}
// button(label,x,y,variant): auto-width md convenience.
export function button(label: string, x: f32, y: f32, variant: i32): bool {
  return buttonFull(label, label, -1, x, y, -1, variant, SIZE_MD, false);
}
// buttonSized(id,label,x,y,variant,size): auto-width at a given size.
export function buttonSized(idStr: string, label: string, x: f32, y: f32, variant: i32, size: i32): bool {
  return buttonFull(idStr, label, -1, x, y, -1, variant, size, false);
}
// buttonIcon(id,label,iconKind,x,y,variant): md button with a leading icon.
export function buttonIcon(idStr: string, label: string, iconKind: i32, x: f32, y: f32, variant: i32): bool {
  return buttonFull(idStr, label, iconKind, x, y, -1, variant, SIZE_MD, false);
}
// buttonW(label,size): measured auto width (physical px) for layout.
export function buttonW(label: string, size: i32): f32 {
  return snap(measureText(btnFontFor(size), label) + px(btnPadFor(size)) * 2);
}

// ── SEGMENTED CONTROL ───────────────────────────────────────────
// segmented(id,x,y,labels,active): sunken rail with a raised active segment.
//   Returns the new active index. Height 32 logical.
export function segmented(idStr: string, x: f32, y: f32, labels: Array<string>, active: i32): i32 {
  let n = labels.length;
  let h = snap(px(32));
  let padX = px(14);
  let font = T.F_SMALL;
  x = snap(x); y = snap(y);
  let hl = hair();
  // measure
  let total: f32 = 0;
  for (let i = 0; i < n; i++) total += snap(measureText(font, labels[i]) + padX * 2);
  let r = px(T.R_MD);
  // sunken rail
  fillRoundRect(x, y, total + px(8), h, r, T.BG_SELECTED);
  innerShadowTop(x, y, total + px(8), h, r, px(3), 26);
  strokeRoundRect(x + hl * 0.5, y + hl * 0.5, total + px(8) - hl, h - hl, r, hl, T.BORDER_SUBTLE);

  let cx = x + px(4);
  let segY = y + px(3);
  let segH = h - px(6);
  for (let i = 0; i < n; i++) {
    let segW = snap(measureText(font, labels[i]) + padX * 2);
    let id = idOfN(idStr, i);
    if (buttonBehavior(id, cx, y, segW, h)) { active = i; markDirty(); }
    if (hotId == id) setCursor(1);
    let onT = anim01(id, active == i, 12.0);
    if (onT > 0.03) {
      // raised active pill
      let a = <u32>(onT * 255.0);
      shadowRoundRect(cx, segY + px(1), segW, segH, px(4), px(3), <u32>(onT * 20.0));
      fillRoundRectGradV(cx, segY, segW, segH, px(4),
        T.withAlpha(T.CTRL_GRAD_TOP, a), T.withAlpha(T.CTRL_GRAD_BOT, a));
      strokeRoundRect(cx, segY, segW, segH, px(4), hl, T.withAlpha(T.BORDER_STRONG, a));
    }
    let fg = active == i ? T.TEXT : (hotId == id ? T.TEXT : T.TEXT_SECONDARY);
    drawTextCentered(font, labels[i], cx, y, segW, h, fg);
    cx += segW;
  }
  return active;
}
// segmentedW(labels): layout width of a segmented control.
export function segmentedW(labels: Array<string>): f32 {
  let total: f32 = px(8);
  for (let i = 0; i < labels.length; i++) total += snap(measureText(T.F_SMALL, labels[i]) + px(14) * 2);
  return total;
}

// ── DROPDOWN MENU (overlay) ─────────────────────────────────────
// Build items with menuItem()/menuSeparator(), open with openMenu(). The menu
// paints via menuOverlay() late in the frame; menuPickedFor(id) returns the
// picked item index exactly once after the menu closes.
export class MenuItem {
  label: string = "";
  icon: i32 = -1;
  danger: bool = false;
  separator: bool = false;
}
export function menuItem(label: string, iconKind: i32, danger: bool): MenuItem {
  let m = new MenuItem();
  m.label = label; m.icon = iconKind; m.danger = danger;
  return m;
}
export function menuSeparator(): MenuItem {
  let m = new MenuItem();
  m.separator = true;
  return m;
}

let gMenuId: u32 = 0;
let gMenuX: f32 = 0; let gMenuY: f32 = 0; let gMenuW: f32 = 0;
let gMenuItems: Array<MenuItem> | null = null;
let gMenuPickOwner: u32 = 0;
let gMenuPicked: i32 = -1;
let gMenuJustOpened: bool = false;

export function openMenu(idStr: string, x: f32, y: f32, w: f32, items: Array<MenuItem>): void {
  gMenuId = idOf(idStr); gMenuX = snap(x); gMenuY = snap(y); gMenuW = snap(w);
  gMenuItems = items; gMenuJustOpened = true; markDirty();
}
export function closeMenu(): void { gMenuId = 0; markDirty(); }
export function menuIsOpen(): bool { return gMenuId != 0; }
export function menuOpenFor(idStr: string): bool { return gMenuId == idOf(idStr); }
// menuPickedFor(id): index of the picked item (or -1); consumed on read.
export function menuPickedFor(idStr: string): i32 {
  if (gMenuPickOwner == idOf(idStr) && gMenuPicked >= 0) {
    let r = gMenuPicked;
    gMenuPicked = -1; gMenuPickOwner = 0;
    return r;
  }
  return -1;
}

// menuOverlay(): render the open dropdown menu. Call late in the frame.
export function menuOverlay(): void {
  if (gMenuId == 0 || gMenuItems == null) return;
  let items = gMenuItems as Array<MenuItem>;
  let n = items.length;
  let itemH = px(34);
  let sepH = px(9);
  let listH = px(8);
  for (let i = 0; i < n; i++) listH += items[i].separator ? sepH : itemH;

  let x = gMenuX, w = gMenuW, y = gMenuY;
  setOverlayActive(true);
  beginOverlay();

  let kc = keyEventCount();
  for (let i = 0; i < kc; i++) if (keyEventKey(i) == K_ESCAPE) closeMenu();
  if (gMenuId == 0) { endOverlay(); return; }
  if (mousePressed(0) && !gMenuJustOpened && !pointIn(x, y, w, listH)) { closeMenu(); endOverlay(); return; }
  gMenuJustOpened = false;

  let hl = hair();
  shadowRoundRect(x, y + px(4), w, listH, px(T.R_MD), px(18), 34);
  fillRoundRect(x, y, w, listH, px(T.R_MD), T.WHITE);
  strokeRoundRect(x + hl * 0.5, y + hl * 0.5, w - hl, listH - hl, px(T.R_MD), hl, T.BORDER);

  pushClip(x, y, w, listH);
  let iy = y + px(4);
  for (let i = 0; i < n; i++) {
    let it = items[i];
    if (it.separator) {
      fillRect(snap(x + px(8)), snap(iy + sepH * 0.5), snap(w - px(16)), hl, T.BORDER_SUBTLE);
      iy += sepH;
      continue;
    }
    let hovered = interactable() && pointIn(x, iy, w, itemH);
    if (hovered) { setCursor(1); fillRect(snap(x + px(4)), snap(iy), snap(w - px(8)), itemH, it.danger ? T.DANGER_BG : T.BG_HOVER); }
    if (hovered && mousePressed(0)) {
      gMenuPicked = i; gMenuPickOwner = gMenuId;
      consumeClick();
      closeMenu();
    }
    let fg: u32 = it.danger ? T.DANGER : T.TEXT;
    let tx = x + px(12);
    if (it.icon >= 0) {
      icon(it.icon, tx + px(8), iy + itemH * 0.5, px(16), it.danger ? T.DANGER : T.TEXT_SECONDARY);
      tx += px(24);
    }
    drawText(T.F_BODY, it.label, tx, baselineIn(T.F_BODY, iy, itemH), fg);
    iy += itemH;
  }
  popClip();
  endOverlay();
}

// ── SPLIT BUTTON ────────────────────────────────────────────────
// splitButton(id,label,x,y,variant,items): main action + chevron that opens a
//   dropdown menu. Returns 1 when the main action is clicked, 0 otherwise.
//   Poll menuPickedFor(id + "#menu") for menu picks.
export function splitButton(idStr: string, label: string, x: f32, y: f32, variant: i32, items: Array<MenuItem>): i32 {
  let mainW = buttonW(label, SIZE_MD);
  let chevW = snap(px(30));
  let h = snap(px(36));
  x = snap(x); y = snap(y);
  let res = 0;
  if (buttonFull(idStr + "#main", label, -1, x, y, mainW, variant, SIZE_MD, false)) res = 1;
  // chevron half (visually attached)
  let cid = idStr + "#chev";
  if (buttonFull(cid, "", IC_CHEVRON_DOWN, x + mainW + hair(), y, chevW, variant, SIZE_MD, false)) {
    let menuId = idStr + "#menu";
    if (menuOpenFor(menuId)) closeMenu();
    else openMenu(menuId, x, y + h + px(4), mainW + chevW + hair(), items);
  }
  return res;
}
// splitButtonW(label): total layout width.
export function splitButtonW(label: string): f32 {
  return buttonW(label, SIZE_MD) + snap(px(30)) + hair();
}

// ── TEXT INPUT (carved) ─────────────────────────────────────────
let gEnterSubmitted: bool = false;
export function textInputSubmitted(): bool { return gEnterSubmitted; }

// textInputEx(id,x,y,w,value,placeholder,search,invalid): editable field with
//   an inner top shadow ("carved"). Returns the updated string.
export function textInputEx(idStr: string, x: f32, y: f32, w: f32, value: string,
                            placeholder: string, search: bool, invalid: bool): string {
  return textInputFull(idStr, x, y, w, value, placeholder, search, invalid, false, -1);
}
// textInputFull adds `disabled` and an optional leading icon kind.
export function textInputFull(idStr: string, x: f32, y: f32, w: f32, value: string,
                              placeholder: string, search: bool, invalid: bool,
                              disabled: bool, leadIcon: i32): string {
  gEnterSubmitted = false;
  let id = idOf(idStr);
  let h = snap(px(T.CTRL_H));
  x = snap(x); y = snap(y); w = snap(w);
  let r = search ? h * 0.5 : px(T.R_MD);
  let font = T.F_BODY;
  let hasLead = search || leadIcon >= 0;
  let padL = hasLead ? px(34) : px(12);
  let padR = px(12);
  let innerX = x + padL;
  let innerW = w - padL - padR;
  let hl = hair();

  let inside = !disabled && interactable() && pointIn(x, y, w, h);
  if (inside) setCursor(2);
  let focused = !disabled && focusId == id;

  if (inside && mousePressed(0)) {
    setFocus(id);
    editBegin(id, value);
    setActive(id);
    consumeClick();
    let localX = mx - innerX + editScroll();
    editSetCaret(indexAtX(font, value, localX), false);
    focused = true;
  }
  if (focused && activeId == id && mouseDown(0) && !mousePressed(0)) {
    let localX = mx - innerX + editScroll();
    editSetCaret(indexAtX(font, editValue(), localX), true);
  }

  let str = focused ? editValue() : value;
  if (focused) {
    if (consumeEditingInput()) gEnterSubmitted = true;
    str = editValue();
  }

  // carved field: white fill, inner top shadow, strong border
  let borderCol: u32 = invalid ? T.DANGER : (focused ? T.BLUE : T.BORDER_STRONG);
  if (disabled) borderCol = T.BORDER;
  fillRoundRect(x, y, w, h, r, disabled ? T.BG_HOVER : T.WHITE);
  if (!disabled) innerShadowTop(x, y, w, h, r, px(3), 16);
  if (focused && !invalid) focusRing(x, y, w, h, r);
  strokeRoundRect(x + hl * 0.5, y + hl * 0.5, w - hl, h - hl, r, focused ? px(1.5) : hl, borderCol);

  if (search) icon(IC_SEARCH, x + padL * 0.5, y + h * 0.5, px(16), T.TEXT_MUTED);
  else if (leadIcon >= 0) icon(leadIcon, x + padL * 0.5, y + h * 0.5, px(16), T.TEXT_MUTED);

  pushClip(innerX, y, innerW, h);
  let baseY = baselineIn(font, y, h);

  if (str.length == 0 && !focused) {
    drawText(font, placeholder, innerX, baseY, T.TEXT_MUTED);
  } else {
    let sc = editScroll();
    if (focused) {
      let cx = caretXFor(font, str, editCaret());
      if (cx - sc < 0) sc = cx;
      else if (cx - sc > innerW) sc = cx - innerW;
      if (sc < 0) sc = 0;
      setEditScroll(sc);
    }
    let tx = innerX - sc;
    if (focused && editHasSelection()) {
      let sx = tx + caretXFor(font, str, editSelStart());
      let ex = tx + caretXFor(font, str, editSelEnd());
      fillRoundRect(sx, y + px(6), ex - sx, h - px(12), px(2), T.BLUE_RING);
    }
    drawText(font, str, tx, baseY, disabled ? T.TEXT_MUTED : T.TEXT);
    if (focused && caretVisible()) {
      let cx = tx + caretXFor(font, str, editCaret());
      fillRect(snap(cx), y + px(8), hl, h - px(16), T.BLUE);
    }
  }
  popClip();
  return str;
}
// textInput(id,x,y,w,value,placeholder): standard field.
export function textInput(idStr: string, x: f32, y: f32, w: f32, value: string, placeholder: string): string {
  return textInputEx(idStr, x, y, w, value, placeholder, false, false);
}
// searchInput(id,x,y,w,value): search pill.
export function searchInput(idStr: string, x: f32, y: f32, w: f32, value: string): string {
  return textInputEx(idStr, x, y, w, value, "Buscar…", true, false);
}

// ── CHECKBOX (tri-state core) ───────────────────────────────────
// checkboxBoxAt(id,x,y,state): 16px box only (no label). Returns true when
//   clicked (caller flips the state). Used by tables and composed widgets.
export function checkboxBoxAt(id: u32, x: f32, y: f32, state: i32): bool {
  let box = snap(px(16));
  x = snap(x); y = snap(y);
  let hl = hair();
  let clicked = buttonBehavior(id, x - px(4), y - px(4), box + px(8), box + px(8));
  if (hotId == id) setCursor(1);
  let t = anim01(id, state != CHK_OFF, 12.0);
  let r = px(T.R_SM);
  if (t < 1) {
    // unchecked: subtle raised white box
    fillRoundRectGradV(x, y, box, box, r, T.CTRL_GRAD_TOP, T.CTRL_GRAD_BOT);
    innerShadowTop(x, y, box, box, r, px(2), 10);
  }
  if (t > 0) {
    let a = <u32>(t * 255.0);
    fillRoundRectGradV(x, y, box, box, r, T.withAlpha(T.BLUE_GRAD_TOP, a), T.withAlpha(T.BLUE_GRAD_BOT, a));
  }
  strokeRoundRect(x + hl * 0.5, y + hl * 0.5, box - hl, box - hl, r, hl,
    lerpColor(T.BORDER_STRONG, T.BLUE_BORDER, t));
  if (state == CHK_IND) {
    let cx = x + box * 0.5, cy = y + box * 0.5;
    line(cx - box * 0.24, cy, cx + box * 0.24, cy, px(2), T.WHITE);
  } else if (t > 0.05 && state == CHK_ON) {
    let cx = x + box * 0.5, cy = y + box * 0.5;
    let s = box * t;
    line(cx - s * 0.24, cy + s * 0.02, cx - s * 0.06, cy + s * 0.20, px(2), T.WHITE);
    line(cx - s * 0.06, cy + s * 0.20, cx + s * 0.26, cy - s * 0.20, px(2), T.WHITE);
  }
  return clicked;
}

// checkboxTri(id,label,x,y,state): tri-state checkbox with label. Click turns
//   OFF→ON, ON→OFF, IND→ON. Returns the new state.
export function checkboxTri(idStr: string, label: string, x: f32, y: f32, state: i32): i32 {
  let id = idOf(idStr);
  let box = px(16);
  let lw = label.length > 0 ? px(8) + measureText(T.F_BODY, label) : <f32>0;
  let labelId = id ^ 0x77;
  let clicked = checkboxBoxAt(id, x, y, state);
  if (lw > 0) {
    if (buttonBehavior(labelId, x + box, y - px(2), lw, box + px(4))) clicked = true;
    if (hotId == labelId) setCursor(1);
  }
  if (clicked) {
    state = state == CHK_ON ? CHK_OFF : CHK_ON;
    markDirty();
  }
  if (label.length > 0)
    drawText(T.F_BODY, label, x + box + px(8), baselineIn(T.F_BODY, y, box), T.TEXT);
  return state;
}

// checkbox(label,x,y,checked): boolean convenience (id = label).
export function checkbox(label: string, x: f32, y: f32, checked: bool): bool {
  return checkboxTri(label, label, x, y, checked ? CHK_ON : CHK_OFF) == CHK_ON;
}

// ── RADIO ───────────────────────────────────────────────────────
// radio(group,index,label,x,y,selectedIndex): returns the new selected index.
export function radio(group: string, index: i32, label: string, x: f32, y: f32, selectedIndex: i32): i32 {
  let id = idOfN(group, index);
  let box = px(16);
  let clickW = box + px(8) + measureText(T.F_BODY, label);
  if (buttonBehavior(id, x, y - px(2), clickW, box + px(4))) { selectedIndex = index; markDirty(); }
  if (hotId == id) setCursor(1);
  let cx = x + box * 0.5, cy = y + box * 0.5;
  let on = selectedIndex == index;
  let t = anim01(id, on, 12.0);
  fillCircle(cx, cy, box * 0.5, T.WHITE);
  strokeCircle(cx, cy, box * 0.5 - hair() * 0.5, hair(), lerpColor(T.BORDER_STRONG, T.BLUE, t));
  if (t > 0.05) fillCircle(cx, cy, box * 0.28 * t, T.BLUE);
  drawText(T.F_BODY, label, x + box + px(8), baselineIn(T.F_BODY, y, box), T.TEXT);
  return selectedIndex;
}

// ── TOGGLE (sunken track + raised knob) ─────────────────────────
// toggleSized(id,label,x,y,on,small): returns the new on state. small=true
//   renders a 28x16 track, else 36x20.
export function toggleSized(idStr: string, label: string, x: f32, y: f32, on: bool, small: bool): bool {
  let id = idOf(idStr);
  let tw = small ? px(28) : px(36);
  let th = small ? px(16) : px(20);
  x = snap(x); y = snap(y);
  let clickW = tw + (label.length > 0 ? px(8) + measureText(T.F_BODY, label) : <f32>0);
  if (buttonBehavior(id, x, y, clickW, th)) { on = !on; markDirty(); }
  if (hotId == id) setCursor(1);
  let t = anim01(id, on, 10.0);
  let track = lerpColor(T.TRACK_OFF, T.BLUE, t);
  fillRoundRect(x, y, tw, th, th * 0.5, track);
  innerShadowTop(x, y, tw, th, th * 0.5, px(3), 40); // sunken rail
  let knobR = small ? px(6) : px(8);
  let kx = x + knobR + px(2) + (tw - knobR * 2 - px(4)) * t;
  let ky = y + th * 0.5;
  shadowRoundRect(kx - knobR, ky - knobR + px(1), knobR * 2, knobR * 2, knobR, px(3), 40);
  fillRoundRectGradV(kx - knobR, ky - knobR, knobR * 2, knobR * 2, knobR, T.KNOB_TOP, T.KNOB_BOT);
  if (label.length > 0) drawText(T.F_BODY, label, x + tw + px(8), baselineIn(T.F_BODY, y, th), T.TEXT);
  return on;
}
// toggle(label,x,y,on): standard 36x20 (id = label).
export function toggle(label: string, x: f32, y: f32, on: bool): bool {
  return toggleSized(label.length > 0 ? label : "tgl" + x.toString(), label, x, y, on, false);
}

// ── SLIDER (sunken track, raised knob, drag bubble) ─────────────
// slider(id,x,y,w,value,minV,maxV): returns the new value. While dragging, a
//   value bubble appears above the knob.
export function slider(idStr: string, x: f32, y: f32, w: f32, value: f32, minV: f32, maxV: f32): f32 {
  let id = idOf(idStr);
  let h = px(20);
  let cy = y + h * 0.5;
  let knobR = px(8);
  let trackX = x + knobR;
  let trackW = w - knobR * 2;

  let inside = interactable() && pointIn(x, y - px(4), w, h + px(8));
  if (inside) setCursor(1);
  if (inside && mousePressed(0)) { setActive(id); consumeClick(); }
  let dragging = activeId == id && mouseDown(0);
  if (dragging) {
    let f = (mx - trackX) / trackW;
    if (f < 0) f = 0; if (f > 1) f = 1;
    value = minV + (maxV - minV) * f;
    markDirty();
  }
  let frac = (value - minV) / (maxV - minV);
  if (frac < 0) frac = 0; if (frac > 1) frac = 1;

  // sunken track
  let ty = snap(cy - px(2));
  fillRoundRect(trackX, ty, trackW, px(4), px(2), T.TRACK_SUNK);
  innerShadowTop(trackX, ty, trackW, px(4), px(2), px(2), 34);
  fillRoundRect(trackX, ty, trackW * frac, px(4), px(2), T.BLUE);
  // raised knob
  let kx = trackX + trackW * frac;
  shadowRoundRect(kx - knobR, cy - knobR + px(1), knobR * 2, knobR * 2, knobR, px(3), 40);
  fillRoundRectGradV(kx - knobR, cy - knobR, knobR * 2, knobR * 2, knobR, T.KNOB_TOP, T.KNOB_BOT);
  strokeCircle(kx, cy, knobR - hair() * 0.5, hair(), T.BORDER_STRONG);

  // value bubble during drag
  let bt = anim01(id ^ 0x5B, dragging, 14.0);
  if (bt > 0.02) {
    let txt = (<i32>Mathf.round(value)).toString();
    let font = T.F_SMALL;
    let bw = measureText(font, txt) + px(16);
    let bh = px(24);
    let bx = kx - bw * 0.5;
    let by = cy - knobR - px(8) - bh + (1.0 - bt) * px(4);
    let a = <u32>(bt * 255.0);
    shadowRoundRect(bx, by + px(3), bw, bh, px(5), px(10), <u32>(bt * 34.0));
    fillRoundRect(bx, by, bw, bh, px(5), T.withAlpha(0x00313131, a));
    drawTextCentered(font, txt, bx, by, bw, bh, T.withAlpha(0x00FFFFFF, a));
  }
  return value;
}

// ── STEPPER ─────────────────────────────────────────────────────
// stepper(id,x,y,value,minV,maxV): numeric [−  n  +] control, 36 high.
//   Returns the new value.
export function stepper(idStr: string, x: f32, y: f32, value: i32, minV: i32, maxV: i32): i32 {
  let h = snap(px(T.CTRL_H));
  let bw = snap(px(32));
  let vw = snap(px(48));
  x = snap(x); y = snap(y);
  let hl = hair();
  let r = px(T.R_MD);
  let total = bw * 2 + vw;

  // carved well
  fillRoundRect(x, y, total, h, r, T.WHITE);
  innerShadowTop(x, y, total, h, r, px(3), 14);
  strokeRoundRect(x + hl * 0.5, y + hl * 0.5, total - hl, h - hl, r, hl, T.BORDER_STRONG);

  // minus
  let mid = idOf(idStr + "#minus");
  let canDec = value > minV;
  let mHov = anim01(mid, hotId == mid && canDec, 10.0);
  if (buttonBehavior(mid, x, y, bw, h) && canDec) { value--; markDirty(); }
  if (hotId == mid && canDec) setCursor(1);
  if (mHov > 0.02) fillRoundRect(x + hl, y + hl, bw - hl, h - hl * 2, r - hl, T.withAlpha(T.BG_HOVER, <u32>(mHov * 255.0)));
  icon(IC_MINUS, x + bw * 0.5, y + h * 0.5, px(14), canDec ? T.TEXT_SECONDARY : T.BORDER);
  fillRect(snap(x + bw), snap(y + px(6)), hl, h - px(12), T.BORDER_SUBTLE);

  // value
  drawTextCentered(T.F_BODY_SB, value.toString(), x + bw, y, vw, h, T.TEXT);

  // plus
  let pid = idOf(idStr + "#plus");
  let canInc = value < maxV;
  let pHov = anim01(pid, hotId == pid && canInc, 10.0);
  if (buttonBehavior(pid, x + bw + vw, y, bw, h) && canInc) { value++; markDirty(); }
  if (hotId == pid && canInc) setCursor(1);
  if (pHov > 0.02) fillRoundRect(x + bw + vw, y + hl, bw - hl, h - hl * 2, r - hl, T.withAlpha(T.BG_HOVER, <u32>(pHov * 255.0)));
  icon(IC_PLUS, x + bw + vw + bw * 0.5, y + h * 0.5, px(14), canInc ? T.TEXT_SECONDARY : T.BORDER);
  fillRect(snap(x + bw + vw), snap(y + px(6)), hl, h - px(12), T.BORDER_SUBTLE);
  return value;
}

// ── TABS ────────────────────────────────────────────────────────
// tabs(id,x,y,labels,active): row of tabs with a sliding underline.
export function tabs(idStr: string, x: f32, y: f32, labels: Array<string>, active: i32): i32 {
  let id = idOf(idStr);
  let h = px(40);
  let gap = px(24);
  let font = T.F_BODY_SB;
  let cursorX = x;
  let baseY = baselineIn(font, y, h);
  let n = labels.length;
  let targetX: f32 = x;
  let targetW: f32 = 0;
  for (let i = 0; i < n; i++) {
    let lw = measureText(font, labels[i]);
    let tid = idOfN(idStr, i);
    if (buttonBehavior(tid, cursorX, y, lw, h)) { active = i; markDirty(); }
    if (hotId == tid) setCursor(1);
    let on = i == active;
    let col = on ? T.BLUE : (hotId == tid ? T.TEXT : T.TEXT_SECONDARY);
    drawText(font, labels[i], cursorX, baseY, col);
    if (on) { targetX = cursorX; targetW = lw; }
    cursorX += lw + gap;
  }
  fillRect(snap(x), snap(y + h - hair()), snap(cursorX - x - gap), hair(), T.BORDER_SUBTLE);
  let ux = animTo(id ^ 0x10, targetX, 2400.0);
  let uw = animTo(id ^ 0x20, targetW, 2400.0);
  fillRoundRect(ux, y + h - px(2), uw, px(2), px(1), T.BLUE);
  return active;
}

// ── BADGE ───────────────────────────────────────────────────────
// badge(text,x,y,variant): pill label. Returns its width (for layout).
export function badge(text: string, x: f32, y: f32, variant: i32): f32 {
  let font = T.F_CAPTION;
  let padX = px(8);
  let h = px(18);
  let tw = measureText(font, text);
  let w = tw + padX * 2;
  let bg = T.BADGE_BG, fg = T.BADGE_TEXT;
  if (variant == BADGE_SUCCESS) { bg = T.SUCCESS_BG; fg = T.SUCCESS; }
  else if (variant == BADGE_WARN) { bg = T.WARN_BG; fg = T.WARN; }
  else if (variant == BADGE_DANGER) { bg = T.DANGER_BG; fg = T.DANGER; }
  fillRoundRect(x, y, w, h, h * 0.5, bg);
  drawText(font, text, x + padX, baselineIn(font, y, h), fg);
  return w;
}

// statusBadge(text,x,y,dotColor): gray pill with a colored status dot.
export function statusBadge(text: string, x: f32, y: f32, dotColor: u32): f32 {
  let font = T.F_CAPTION;
  let h = px(20);
  let padX = px(9);
  let dotR = px(3.5);
  let tw = measureText(font, text);
  let w = tw + padX * 2 + dotR * 2 + px(6);
  fillRoundRect(x, y, w, h, h * 0.5, T.BADGE_BG);
  fillCircle(x + padX + dotR, y + h * 0.5, dotR, dotColor);
  drawText(font, text, x + padX + dotR * 2 + px(6), baselineIn(font, y, h), T.TEXT_SECONDARY);
  return w;
}

// ── CHIP / TAG (removable) ──────────────────────────────────────
// chip(id,label,x,y): pill with an × button. Returns true when removed.
export function chip(idStr: string, label: string, x: f32, y: f32): bool {
  let font = T.F_SMALL;
  let h = snap(px(26));
  let padX = px(10);
  let xs = px(14);
  let tw = measureText(font, label);
  let w = snap(tw + padX * 2 + xs + px(4));
  x = snap(x); y = snap(y);
  let hl = hair();
  fillRoundRectGradV(x, y, w, h, h * 0.5, T.CTRL_GRAD_TOP, T.CTRL_GRAD_BOT);
  strokeRoundRect(x + hl * 0.5, y + hl * 0.5, w - hl, h - hl, h * 0.5, hl, T.BORDER);
  drawText(font, label, x + padX, baselineIn(font, y, h), T.TEXT);
  let cid = idOf(idStr + "#x");
  let cx = x + padX + tw + px(4);
  let removed = buttonBehavior(cid, cx - px(4), y + (h - xs) * 0.5 - px(4), xs + px(8), xs + px(8));
  let hovT = anim01(cid, hotId == cid, 10.0);
  if (hotId == cid) setCursor(1);
  if (hovT > 0.02) fillCircle(cx + xs * 0.5, y + h * 0.5, xs * 0.62, T.withAlpha(0x00DC2626, <u32>(hovT * 34.0)));
  icon(IC_CLOSE, cx + xs * 0.5, y + h * 0.5, xs * 0.9, hovT > 0.4 ? T.DANGER : T.TEXT_MUTED);
  return removed;
}
// chipW(label): layout width of a chip.
export function chipW(label: string): f32 {
  return snap(measureText(T.F_SMALL, label) + px(10) * 2 + px(14) + px(4));
}

// ── CARD (elevated surface) ─────────────────────────────────────
// card(x,y,w,h): white rounded panel, border + two-layer shadow (§6).
export function card(x: f32, y: f32, w: f32, h: f32): void {
  x = snap(x); y = snap(y); w = snap(w); h = snap(h);
  let hl = hair();
  shadowRoundRect(x, y + px(1), w, h, px(T.R_LG), px(2), 20);   // tight ambient
  shadowRoundRect(x, y + px(6), w, h, px(T.R_LG), px(14), 18);  // soft grounded drop
  fillRoundRect(x, y, w, h, px(T.R_LG), T.BG);
  strokeRoundRect(x + hl * 0.5, y + hl * 0.5, w - hl, h - hl, px(T.R_LG), hl, T.BORDER);
}

// ── AVATAR ──────────────────────────────────────────────────────
// avatar(cx,cy,r,initials,bg): filled disc with centered initials.
export function avatar(cx: f32, cy: f32, r: f32, initials: string, bg: u32): void {
  fillCircle(cx, cy, r, bg);
  let font = r >= px(15) ? T.F_BODY_SB : T.F_CAPTION;
  let tw = measureText(font, initials);
  drawText(font, initials, cx - tw * 0.5, cy + (ascent(font) - descent(font)) * 0.5, T.WHITE);
}

// ── SELECT (dropdown) ───────────────────────────────────────────
let gOpenSelect: u32 = 0;

// selectIsOpen(): whether any select dropdown is currently open (drive overlay).
export function selectIsOpen(): bool { return gOpenSelect != 0; }

let gSelX: f32 = 0; let gSelY: f32 = 0; let gSelW: f32 = 0;
let gSelOptions: Array<string> | null = null;
let gSelSelected: i32 = 0;
let gSelResult: i32 = -1;
let gSelPickOwner: u32 = 0;

// select(id,x,y,w,options,selected): closed control (box + chevron). Returns
//   the selected index (updates one frame after a pick). Render the popup by
//   calling selectOverlay() late in the frame.
export function select(idStr: string, x: f32, y: f32, w: f32, options: Array<string>, selected: i32): i32 {
  let id = idOf(idStr);
  let h = snap(px(T.CTRL_H));
  x = snap(x); y = snap(y); w = snap(w);
  let r = px(T.R_MD);
  let hl = hair();
  let inside = interactable() && pointIn(x, y, w, h);
  if (inside) setCursor(1);
  if (inside && mousePressed(0)) {
    consumeClick();
    if (gOpenSelect == id) gOpenSelect = 0;
    else { gOpenSelect = id; gSelX = x; gSelY = y; gSelW = w; gSelOptions = options; gSelSelected = selected; gSelResult = -1; }
    markDirty();
  }
  let open = gOpenSelect == id;
  let hovT = anim01(id ^ 0x3, inside && !open, 10.0);
  // raised control face (like secondary button)
  fillRoundRectGradV(x, y, w, h, r,
    lerpColor(T.CTRL_GRAD_TOP, 0xFFFAFAFB, hovT),
    lerpColor(T.CTRL_GRAD_BOT, 0xFFF0F0F2, hovT));
  topHighlight(x, y, w, h, r, hl, T.withAlpha(0x00FFFFFF, 190));
  strokeRoundRect(x + hl * 0.5, y + hl * 0.5, w - hl, h - hl, r, open ? px(1.5) : hl, open ? T.BLUE : T.BORDER_STRONG);
  let label = selected >= 0 && selected < options.length ? options[selected] : "";
  pushClip(x + px(12), y, w - px(40), h);
  drawText(T.F_BODY, label, x + px(12), baselineIn(T.F_BODY, y, h), T.TEXT);
  popClip();
  icon(open ? IC_CHEVRON_UP : IC_CHEVRON_DOWN, x + w - px(18), y + h * 0.5, px(16), T.TEXT_SECONDARY);
  if (gSelResult >= 0 && gOpenSelect == 0 && gSelPickOwner == id) {
    let res = gSelResult;
    gSelResult = -1; gSelPickOwner = 0;
    return res;
  }
  return selected;
}

// selectOverlay(): render the currently-open dropdown popup. Call once, late.
export function selectOverlay(): void {
  if (gOpenSelect == 0 || gSelOptions == null) return;
  let opts = gSelOptions as Array<string>;
  let n = opts.length;
  let itemH = px(34);
  let x = gSelX, w = gSelW;
  let y = gSelY + snap(px(T.CTRL_H)) + px(4);
  let maxVis = 8;
  let visN = n < maxVis ? n : maxVis;
  let listH = <f32>visN * itemH + px(8);
  let hl = hair();

  setOverlayActive(true);
  beginOverlay();

  let kc = keyEventCount();
  for (let i = 0; i < kc; i++) if (keyEventKey(i) == K_ESCAPE) { closeSelect(); }
  if (gOpenSelect == 0) { endOverlay(); return; }
  let overList = pointIn(x, y, w, listH);
  if (mousePressed(0) && !overList && !pointIn(gSelX, gSelY, gSelW, px(T.CTRL_H))) { closeSelect(); endOverlay(); return; }

  shadowRoundRect(x, y + px(4), w, listH, px(T.R_MD), px(18), 34);
  fillRoundRect(x, y, w, listH, px(T.R_MD), T.WHITE);
  strokeRoundRect(x + hl * 0.5, y + hl * 0.5, w - hl, listH - hl, px(T.R_MD), hl, T.BORDER);

  pushClip(x, y, w, listH);
  let iy = y + px(4);
  for (let i = 0; i < n; i++) {
    let hovered = interactable() && pointIn(x, iy, w, itemH);
    if (hovered) { setCursor(1); fillRect(snap(x + px(4)), snap(iy), snap(w - px(8)), itemH, T.BG_HOVER); }
    if (hovered && mousePressed(0)) {
      gSelResult = i; gSelPickOwner = gOpenSelect;
      consumeClick();
      closeSelect();
    }
    let selNow = i == gSelSelected;
    drawText(T.F_BODY, opts[i], x + px(12), baselineIn(T.F_BODY, iy, itemH), selNow ? T.BLUE : T.TEXT);
    if (selNow) icon(IC_CHECK, x + w - px(16), iy + itemH * 0.5, px(14), T.BLUE);
    iy += itemH;
  }
  popClip();
  endOverlay();
}
function closeSelect(): void { gOpenSelect = 0; markDirty(); }

// ── MODAL ───────────────────────────────────────────────────────
let gModalId: u32 = 0;
let gModalClosing: bool = false;

// openModal(id): request opening. requestCloseModal(): animated close.
export function openModal(idStr: string): void { gModalId = idOf(idStr); gModalClosing = false; animTo(0xA0DA1, 0.0, 100.0); markDirty(); }
export function closeModalNow(): void { gModalId = 0; gModalClosing = false; markDirty(); }
export function requestCloseModal(): void { gModalClosing = true; markDirty(); }
export function modalOpen(idStr: string): bool { return gModalId == idOf(idStr); }
export function anyModalOpen(): bool { return gModalId != 0; }

// modalBegin(id,title,w,h,screenW,screenH): dims the screen, animates the panel
//   in, draws the header + close X. Returns body-top y, or -1 if closed.
export function modalBegin(idStr: string, title: string, w: f32, h: f32, screenW: f32, screenH: f32): f32 {
  let id = idOf(idStr);
  if (gModalId != id) return -1;
  setOverlayActive(true);
  beginOverlay();

  let target: f32 = gModalClosing ? 0.0 : 1.0;
  let t = animTo(0xA0DA1, target, 9.0);
  if (gModalClosing && t <= 0.001) { closeModalNow(); endOverlay(); return -1; }

  let kc = keyEventCount();
  for (let i = 0; i < kc; i++) if (keyEventKey(i) == K_ESCAPE) requestCloseModal();

  fillRect(0, 0, screenW, screenH, T.withAlpha(0x00000000, <u32>(0.35 * 255.0 * t)));
  let scale: f32 = 0.96 + 0.04 * t;
  if (mousePressed(0)) {
    let pw0: f32 = w * scale, ph0: f32 = h * scale;
    let pxx: f32 = (screenW - pw0) * 0.5, pyy: f32 = (screenH - ph0) * 0.5;
    if (!pointIn(pxx, pyy, pw0, ph0)) { requestCloseModal(); consumeClick(); }
  }

  let pw = snap(w * scale), ph = snap(h * scale);
  let x = snap((screenW - pw) * 0.5);
  let y = snap((screenH - ph) * 0.5);
  let hl = hair();
  shadowRoundRect(x, y + px(12), pw, ph, px(T.R_LG), px(40), <u32>(46.0 * t));
  fillRoundRect(x, y, pw, ph, px(T.R_LG), T.BG);
  strokeRoundRect(x + hl * 0.5, y + hl * 0.5, pw - hl, ph - hl, px(T.R_LG), hl, T.BORDER);

  let headH = px(56);
  drawText(T.F_H3, title, x + px(20), baselineIn(T.F_H3, y, headH), T.TEXT);
  let closeId = idOf(idStr + "#close");
  let cs = px(28);
  let cxp = x + pw - px(20) - cs;
  if (buttonBehavior(closeId, cxp, y + (headH - cs) * 0.5, cs, cs)) requestCloseModal();
  if (hotId == closeId) { setCursor(1); fillRoundRect(cxp, y + (headH - cs) * 0.5, cs, cs, px(6), T.BG_HOVER); }
  icon(IC_CLOSE, cxp + cs * 0.5, y + headH * 0.5, px(16), T.TEXT_SECONDARY);
  fillRect(x, snap(y + headH), pw, hair(), T.BORDER_SUBTLE);

  gModalX = x; gModalY = y; gModalW = pw; gModalH = ph; gModalBodyY = y + headH;
  return y + headH;
}
let gModalX: f32 = 0; let gModalY: f32 = 0; let gModalW: f32 = 0; let gModalH: f32 = 0; let gModalBodyY: f32 = 0;
export function modalX(): f32 { return gModalX; }
export function modalY(): f32 { return gModalY; }
export function modalW(): f32 { return gModalW; }
export function modalH(): f32 { return gModalH; }
export function modalBodyY(): f32 { return gModalBodyY; }
export function modalEnd(): void { endOverlay(); }

// ── TOAST (3 flavors) ───────────────────────────────────────────
const MAX_TOASTS = 6;
let toastMsg = new Array<string>(MAX_TOASTS);
let toastBorn = new StaticArray<f64>(MAX_TOASTS);
let toastAlive = new StaticArray<bool>(MAX_TOASTS);
let toastKind = new StaticArray<i32>(MAX_TOASTS);

// pushToastKind(message,kind): enqueue a toast (TOAST_SUCCESS/WARN/ERROR).
export function pushToastKind(message: string, kind: i32): void {
  for (let i = 0; i < MAX_TOASTS; i++) {
    if (!toastAlive[i]) { toastMsg[i] = message; toastBorn[i] = timeMs; toastAlive[i] = true; toastKind[i] = kind; markDirty(); return; }
  }
  toastMsg[0] = message; toastBorn[0] = timeMs; toastAlive[0] = true; toastKind[0] = kind;
}
// pushToast(message): success toast convenience.
export function pushToast(message: string): void { pushToastKind(message, TOAST_SUCCESS); }

// drawToasts(screenW,screenH): render + expire toasts. Call late each frame.
export function drawToasts(screenW: f32, screenH: f32): void {
  let w = px(320), h = px(52);
  let margin = px(20);
  let gap = px(10);
  let slot = 0;
  let hl = hair();
  for (let i = 0; i < MAX_TOASTS; i++) {
    if (!toastAlive[i]) continue;
    let age = <f32>(timeMs - toastBorn[i]);
    let life: f32 = 4000.0;
    if (age > life) { toastAlive[i] = false; markDirty(); continue; }
    let tin = age < 200.0 ? age / 200.0 : 1.0;
    let tout = age > life - 250.0 ? (life - age) / 250.0 : 1.0;
    let vis = Mathf.min(tin, tout);
    markDirty(); keepAnim();
    let y = screenH - margin - h - <f32>slot * (h + gap);
    let x = screenW - margin - w + (1.0 - vis) * px(20);
    shadowRoundRect(x, y + px(4), w, h, px(T.R_MD), px(16), <u32>(30.0 * vis));
    fillRoundRect(x, y, w, h, px(T.R_MD), T.WHITE);
    strokeRoundRect(x + hl * 0.5, y + hl * 0.5, w - hl, h - hl, px(T.R_MD), hl, T.BORDER_SUBTLE);
    let k = toastKind[i];
    let dot: u32 = k == TOAST_ERROR ? T.DANGER : (k == TOAST_WARN ? T.WARN : T.SUCCESS);
    fillCircle(x + px(26), y + h * 0.5, px(9), dot);
    if (k == TOAST_ERROR) icon(IC_CLOSE, x + px(26), y + h * 0.5, px(11), T.WHITE);
    else if (k == TOAST_WARN) drawTextCentered(T.F_CAPTION, "!", x + px(26) - px(9), y, px(18), h, T.WHITE);
    else icon(IC_CHECK, x + px(26), y + h * 0.5, px(12), T.WHITE);
    drawTextClipped(T.F_BODY, toastMsg[i], x + px(46), baselineIn(T.F_BODY, y, h), w - px(60), T.TEXT);
    slot++;
  }
}

// ── TOOLTIP ─────────────────────────────────────────────────────
let gTipId: u32 = 0;
let gTipBorn: f64 = 0;
// tooltip(text,targetRect,hovered): appears after ~500ms of hover, above target.
export function tooltip(text: string, tx: f32, ty: f32, tw: f32, th: f32, hovered: bool): void {
  let id = idOf(text) ^ <u32>(tx);
  if (hovered) {
    if (gTipId != id) { gTipId = id; gTipBorn = timeMs; }
  } else if (gTipId == id) { gTipId = 0; }
  if (gTipId != id) return;
  if (timeMs - gTipBorn < 500.0) { keepAnim(); return; }

  let font = T.F_SMALL;
  let padX = px(8), padY = px(5);
  let w = measureText(font, text) + padX * 2;
  let h = ascent(font) + descent(font) + padY * 2;
  let x = tx + tw * 0.5 - w * 0.5;
  let y = ty - h - px(6);
  shadowRoundRect(x, y + px(3), w, h, px(4), px(9), 40);
  fillRoundRect(x, y, w, h, px(4), 0xFF313131);
  drawText(font, text, x + padX, baselineIn(font, y, h), T.WHITE);
}

// ── PROGRESS / SPINNER / SKELETON ───────────────────────────────
// progressBar(x,y,w,value01): sunken 4px track with a blue fill.
export function progressBar(x: f32, y: f32, w: f32, value01: f32): void {
  if (value01 < 0) value01 = 0; if (value01 > 1) value01 = 1;
  let h = px(4);
  x = snap(x); y = snap(y);
  fillRoundRect(x, y, w, h, h * 0.5, T.TRACK_SUNK);
  innerShadowTop(x, y, w, h, h * 0.5, px(2), 30);
  fillRoundRect(x, y, w * value01, h, h * 0.5, T.BLUE);
}
// spinner(cx,cy,radius): rotating arc. Keeps the frame animating.
export function spinner(cx: f32, cy: f32, radius: f32): void {
  keepAnim(); markDirty();
  let a0 = <f32>(timeMs * 0.006);
  let segs = 12;
  for (let i = 0; i < segs; i++) {
    let a = a0 + <f32>i * (6.28318 / <f32>segs);
    let fade = <f32>i / <f32>segs;
    let x0 = cx + Mathf.cos(a) * radius * 0.6;
    let y0 = cy + Mathf.sin(a) * radius * 0.6;
    let x1 = cx + Mathf.cos(a) * radius;
    let y1 = cy + Mathf.sin(a) * radius;
    line(x0, y0, x1, y1, Mathf.max(px(1.5), radius * 0.14), T.withAlpha(T.BLUE, <u32>(60.0 + 195.0 * fade)));
  }
}
// skeleton(x,y,w,h): pulsing placeholder block. Keeps the frame animating.
export function skeleton(x: f32, y: f32, w: f32, h: f32): void {
  keepAnim(); markDirty();
  let t: f32 = 0.5 + 0.5 * Mathf.sin(<f32>(timeMs * 0.004));
  let c = lerpColor(T.SKELETON_A, T.SKELETON_B, t);
  fillRoundRect(snap(x), snap(y), snap(w), snap(h), px(4), c);
}

// ── ALERT BANNER ────────────────────────────────────────────────
// alertBanner(id,kind,text,x,y,w): 4-flavor banner with icon + close button.
//   Returns true when the close X is clicked. Height = 44 logical.
export function alertBanner(idStr: string, kind: i32, text: string, x: f32, y: f32, w: f32): bool {
  let h = snap(px(44));
  x = snap(x); y = snap(y); w = snap(w);
  let hl = hair();
  let bg: u32; let border: u32; let accent: u32; let ic: i32;
  if (kind == ALERT_SUCCESS) { bg = T.SUCCESS_BG; border = T.SUCCESS_BORDER; accent = T.SUCCESS; ic = IC_CHECK; }
  else if (kind == ALERT_WARN) { bg = T.WARN_BG; border = T.WARN_BORDER; accent = T.WARN; ic = IC_WARN; }
  else if (kind == ALERT_ERROR) { bg = T.DANGER_BG; border = T.DANGER_BORDER2; accent = T.DANGER; ic = IC_WARN; }
  else { bg = T.INFO_BG; border = T.INFO_BORDER; accent = T.INFO; ic = IC_INFO; }
  fillRoundRect(x, y, w, h, px(T.R_MD), bg);
  strokeRoundRect(x + hl * 0.5, y + hl * 0.5, w - hl, h - hl, px(T.R_MD), hl, border);
  // accent stripe on the left
  fillRoundRect(x, y, px(4), h, px(2), accent);
  icon(ic, x + px(24), y + h * 0.5, px(17), accent);
  drawTextClipped(T.F_BODY, text, x + px(42), baselineIn(T.F_BODY, y, h), w - px(84), T.TEXT);
  // close
  let cid = idOf(idStr + "#close");
  let cs = px(24);
  let cx = x + w - px(12) - cs;
  let closed = buttonBehavior(cid, cx, y + (h - cs) * 0.5, cs, cs);
  if (hotId == cid) { setCursor(1); fillRoundRect(cx, y + (h - cs) * 0.5, cs, cs, px(4), T.withAlpha(0x00000000, 16)); }
  icon(IC_CLOSE, cx + cs * 0.5, y + h * 0.5, px(13), T.TEXT_SECONDARY);
  return closed;
}

// ── BREADCRUMBS ─────────────────────────────────────────────────
// breadcrumbs(id,items,x,y): "a / b / c" — last item is current (bold, not a
//   link). Returns the clicked index or -1.
export function breadcrumbs(idStr: string, items: Array<string>, x: f32, y: f32): i32 {
  let font = T.F_BODY;
  let h = px(24);
  let cx = x;
  let clicked = -1;
  let n = items.length;
  for (let i = 0; i < n; i++) {
    let last = i == n - 1;
    let f = last ? T.F_BODY_SB : font;
    let tw = measureText(f, items[i]);
    if (!last) {
      let id = idOfN(idStr, i);
      if (buttonBehavior(id, cx, y, tw, h)) clicked = i;
      let hov = hotId == id;
      if (hov) setCursor(1);
      drawText(f, items[i], cx, baselineIn(f, y, h), hov ? T.BLUE_HOVER : T.BLUE);
      if (hov) fillRect(snap(cx), snap(y + h - px(4)), snap(tw), hair(), T.BLUE_HOVER);
    } else {
      drawText(f, items[i], cx, baselineIn(f, y, h), T.TEXT);
    }
    cx += tw;
    if (!last) {
      drawText(font, "/", cx + px(8), baselineIn(font, y, h), T.TEXT_MUTED);
      cx += px(8) + measureText(font, "/") + px(8);
    }
  }
  return clicked;
}

// ── PAGINATION ──────────────────────────────────────────────────
// pagination(id,x,y,page,pageCount): ‹ 1 2 3 › row of 28px boxes. Returns the
//   new page (0-based). Prev/next arrows disable at the bounds.
export function pagination(idStr: string, x: f32, y: f32, page: i32, pageCount: i32): i32 {
  let s = snap(px(28));
  let gap = px(6);
  x = snap(x); y = snap(y);
  let hl = hair();
  let cx = x;
  // prev
  let pid = idOf(idStr + "#prev");
  let canPrev = page > 0;
  if (buttonBehavior(pid, cx, y, s, s) && canPrev) { page--; markDirty(); }
  if (hotId == pid && canPrev) setCursor(1);
  let phT = anim01(pid, hotId == pid && canPrev, 10.0);
  if (phT > 0.02) fillRoundRect(cx, y, s, s, px(4), T.withAlpha(T.BG_HOVER, <u32>(phT * 255.0)));
  icon(IC_CHEVRON_LEFT, cx + s * 0.5, y + s * 0.5, px(14), canPrev ? T.TEXT : T.BORDER);
  cx += s + gap;
  // pages
  for (let i = 0; i < pageCount; i++) {
    let id = idOfN(idStr + "#p", i);
    if (buttonBehavior(id, cx, y, s, s)) { page = i; markDirty(); }
    if (hotId == id) setCursor(1);
    let onT = anim01(id ^ 0x9, page == i, 12.0);
    let hovT = anim01(id ^ 0xA, hotId == id && page != i, 10.0);
    if (onT > 0.02) {
      let a = <u32>(onT * 255.0);
      shadowRoundRect(cx, y + px(1), s, s, px(4), px(3), <u32>(onT * 20.0));
      fillRoundRectGradV(cx, y, s, s, px(4), T.withAlpha(T.BLUE_GRAD_TOP, a), T.withAlpha(T.BLUE_GRAD_BOT, a));
      strokeRoundRect(cx + hl * 0.5, y + hl * 0.5, s - hl, s - hl, px(4), hl, T.withAlpha(T.BLUE_BORDER, a));
    } else if (hovT > 0.02) {
      fillRoundRect(cx, y, s, s, px(4), T.withAlpha(T.BG_HOVER, <u32>(hovT * 255.0)));
    }
    drawTextCentered(T.F_SMALL, (i + 1).toString(), cx, y, s, s, onT > 0.5 ? T.WHITE : T.TEXT);
    cx += s + gap;
  }
  // next
  let nid = idOf(idStr + "#next");
  let canNext = page < pageCount - 1;
  if (buttonBehavior(nid, cx, y, s, s) && canNext) { page++; markDirty(); }
  if (hotId == nid && canNext) setCursor(1);
  let nhT = anim01(nid, hotId == nid && canNext, 10.0);
  if (nhT > 0.02) fillRoundRect(cx, y, s, s, px(4), T.withAlpha(T.BG_HOVER, <u32>(nhT * 255.0)));
  icon(IC_CHEVRON_RIGHT, cx + s * 0.5, y + s * 0.5, px(14), canNext ? T.TEXT : T.BORDER);
  return page;
}
// paginationW(pageCount): layout width.
export function paginationW(pageCount: i32): f32 {
  let s = snap(px(28));
  let gap = px(6);
  return s * <f32>(pageCount + 2) + gap * <f32>(pageCount + 1);
}

// ── TABLE HELPERS ───────────────────────────────────────────────
// thSortCell(id,label,x,y,w,h,state): sortable header cell. state: 0 unsorted,
//   1 asc, 2 desc. Returns true when clicked.
export function thSortCell(idStr: string, label: string, x: f32, y: f32, w: f32, h: f32, state: i32): bool {
  let id = idOf(idStr);
  let clicked = buttonBehavior(id, x, y, w, h);
  if (hotId == id) setCursor(1);
  let fg = hotId == id || state != 0 ? T.TEXT : T.TEXT_SECONDARY;
  let tw = measureText(T.F_SMALL, label);
  drawText(T.F_SMALL, label, x + px(16), baselineIn(T.F_SMALL, y, h), fg);
  if (state != 0) {
    icon(state == 1 ? IC_CHEVRON_UP : IC_CHEVRON_DOWN, x + px(16) + tw + px(12), y + h * 0.5, px(12), T.BLUE);
  }
  return clicked;
}
// tableRowH(): standard row height.
export function tableRowH(): f32 { return snap(px(48)); }

// ── TREE VIEW helper ────────────────────────────────────────────
// treeChevron(cx,cy,size,t,color): chevron rotating right→down as t goes 0→1.
export function treeChevron(cx: f32, cy: f32, size: f32, t: f32, color: u32): void {
  let ang = t * 1.5707964; // 0..90deg
  let dx = Mathf.cos(ang), dy = Mathf.sin(ang);   // direction of the tip
  let qx = -dy, qy = dx;                          // perpendicular
  let s = size;
  let tipX = cx + dx * s * 0.20, tipY = cy + dy * s * 0.20;
  let b1x = cx - dx * s * 0.16 + qx * s * 0.26, b1y = cy - dy * s * 0.16 + qy * s * 0.26;
  let b2x = cx - dx * s * 0.16 - qx * s * 0.26, b2y = cy - dy * s * 0.16 - qy * s * 0.26;
  let sw = Mathf.max(1.2, s * 0.09);
  line(b1x, b1y, tipX, tipY, sw, color);
  line(tipX, tipY, b2x, b2y, sw, color);
}

// ── EMPTY STATE ─────────────────────────────────────────────────
// emptyState(id,x,y,w,iconKind,title,subtitle,btnLabel): centered icon-in-disc,
//   title, subtitle and an optional action button (pass "" to omit).
//   Returns true when the button is clicked. Occupies ~200 logical px height.
export function emptyState(idStr: string, x: f32, y: f32, w: f32, iconKind: i32,
                           title: string, subtitle: string, btnLabel: string): bool {
  let cx = x + w * 0.5;
  let cy = y + px(44);
  fillCircle(cx, cy, px(32), T.BG_SELECTED);
  icon(iconKind, cx, cy, px(30), T.TEXT_MUTED);
  drawTextCentered(T.F_H3, title, x, y + px(88), w, px(24), T.TEXT);
  drawTextCentered(T.F_BODY, subtitle, x, y + px(114), w, px(20), T.TEXT_SECONDARY);
  if (btnLabel.length > 0) {
    let bw = buttonW(btnLabel, SIZE_MD);
    return buttonFull(idStr + "#btn", btnLabel, -1, cx - bw * 0.5, y + px(150), bw, BTN_SECONDARY, SIZE_MD, false);
  }
  return false;
}
