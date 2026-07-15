// theme.ts — design tokens (Cirrus-like, Cloudflare dashboard replica).
// Colors are stored as 0xAARRGGBB u32. fb.ts unpacks them when blending.

// ── Brand / accent ──────────────────────────────────────────────
export const BRAND_ORANGE: u32 = 0xFFF6821F;
export const BLUE: u32         = 0xFF0051C3; // primary
export const BLUE_HOVER: u32   = 0xFF003F9E;
export const BLUE_ACTIVE: u32  = 0xFF003681;
export const BLUE_RING: u32    = 0x2E0051C3; // rgba(0,81,195,0.18) -> A=0x2E

// ── Depth / semi-3D gradients (§6) ──────────────────────────────
// Primary button: top ~8% lighter than base, darker border.
export const BLUE_GRAD_TOP: u32   = 0xFF1263D6; // gradient top
export const BLUE_GRAD_BOT: u32   = 0xFF0051C3; // gradient bottom (= BLUE)
export const BLUE_BORDER: u32     = 0xFF00418F; // 1px border a shade darker
export const BLUE_GRAD_TOP_H: u32 = 0xFF2C77E4; // hover top (~6% lighter)
export const BLUE_GRAD_BOT_H: u32 = 0xFF0C5AD0; // hover bottom
// Danger button gradient
export const DANGER_GRAD_TOP: u32 = 0xFFEF4444;
export const DANGER_GRAD_BOT: u32 = 0xFFDC2626;
export const DANGER_BORDER: u32   = 0xFFB91C1C;
// Secondary / surface control: white -> faint gray, stronger border.
export const CTRL_GRAD_TOP: u32   = 0xFFFFFFFF;
export const CTRL_GRAD_BOT: u32   = 0xFFF7F7F8;
export const BORDER_STRONG: u32   = 0xFFC9C9C9; // control borders (inputs/secondary)
export const CTRL_PRESSED: u32    = 0xFFEFEFEF; // secondary pressed fill
// Highlights / inner shadow
export const HILITE_WHITE: u32    = 0x40FFFFFF; // top inner highlight (~.25)
export const INNER_SHADOW: u32    = 0x18000000; // carved inner shadow peak (~.09)
export const KNOB_TOP: u32        = 0xFFFFFFFF;
export const KNOB_BOT: u32        = 0xFFF0F0F0; // knob subtle gradient bottom
export const TRACK_OFF: u32       = 0xFFCFCFCF;
export const TRACK_SUNK: u32      = 0xFFE0E0E0; // sunken track fill

// ── Text ────────────────────────────────────────────────────────
export const TEXT: u32           = 0xFF313131;
export const TEXT_SECONDARY: u32 = 0xFF595959;
export const TEXT_MUTED: u32     = 0xFF797979;
export const WHITE: u32          = 0xFFFFFFFF;

// ── Surfaces / borders ──────────────────────────────────────────
export const BORDER: u32        = 0xFFD9D9D9;
export const BORDER_SUBTLE: u32 = 0xFFEBEBEB;
export const BG: u32            = 0xFFFFFFFF;
export const BG_HOVER: u32      = 0xFFF5F5F5;
export const BG_SELECTED: u32   = 0xFFF0F0F0;
export const BG_TABLE_HEAD: u32 = 0xFFF7F7F8;
export const ROW_HOVER: u32     = 0xFFF7F9FC;

// ── Status ──────────────────────────────────────────────────────
export const SUCCESS: u32 = 0xFF10B981;
export const DANGER: u32  = 0xFFDC2626;
export const WARN: u32    = 0xFFD97706;

export const INFO: u32    = 0xFF0051C3;

// Soft status backgrounds (badges)
export const BADGE_BG: u32      = 0xFFF2F2F2;
export const BADGE_TEXT: u32    = 0xFF595959;
export const SUCCESS_BG: u32    = 0xFFE7F7F0;
export const WARN_BG: u32       = 0xFFFDF3E7;
export const DANGER_BG: u32     = 0xFFFCEBEA;

// Alert banner fills/borders (info/success/warn/error)
export const INFO_BG: u32       = 0xFFEAF1FB;
export const INFO_BORDER: u32   = 0xFFBFD6F2;
export const SUCCESS_BORDER: u32= 0xFFB8E6D2;
export const WARN_BORDER: u32   = 0xFFF3D9AE;
export const DANGER_BORDER2: u32= 0xFFF3C0BD;

// Skeleton pulse endpoints
export const SKELETON_A: u32    = 0xFFECECEE;
export const SKELETON_B: u32    = 0xFFF6F6F8;
export const AVATAR_BG: u32     = 0xFFE3E8EF;

// ── Shadow ──────────────────────────────────────────────────────
export const SHADOW: u32 = 0x14000000; // rgba(0,0,0,0.08) -> A=0x14

// ── Radii (logical px) ──────────────────────────────────────────
export const R_SM: f32 = 3.0;
export const R_MD: f32 = 6.0;
export const R_LG: f32 = 8.0;

// ── Font ids (must match host baking order, §2) ─────────────────
export const F_CAPTION: i32 = 0; // 12
export const F_SMALL: i32   = 1; // 13
export const F_BODY: i32    = 2; // 14
export const F_BODY_SB: i32 = 3; // 14 semibold
export const F_H3: i32      = 4; // 16 semibold
export const F_H2: i32      = 5; // 20 bold
export const F_H1: i32      = 6; // 28 bold

// ── Common metrics (logical px) ─────────────────────────────────
export const TOPBAR_H: f32 = 56.0;
export const SIDEBAR_W: f32 = 260.0;
export const CTRL_H: f32 = 36.0; // buttons / inputs

// withAlpha(color, a): replace alpha channel (a in 0..255).
// @ts-ignore
@inline export function withAlpha(c: u32, a: u32): u32 {
  return (c & 0x00FFFFFF) | (a << 24);
}
