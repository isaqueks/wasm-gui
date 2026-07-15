// draw.ts — 2D primitives with signed-distance-field anti-aliasing.
// All coordinates are physical pixels (f32). Colors are 0xAARRGGBB.
// Coverage AA: coverage = clamp(0.5 - dist, 0, 1) sampled at pixel centers.

import { blendPixel, fillSpan, clipX0, clipY0, clipX1, clipY1 } from "./fb";
import { px } from "./env";

// @ts-ignore
@inline function clampf(v: f32, lo: f32, hi: f32): f32 {
  return v < lo ? lo : (v > hi ? hi : v);
}

// Signed distance from point (px,py) to an axis-aligned rounded rect whose
// interior spans [rx,rx+rw] x [ry,ry+rh] with corner radius r. Negative inside.
// @ts-ignore
@inline function sdRoundRect(px: f32, py: f32, rx: f32, ry: f32, rw: f32, rh: f32, r: f32): f32 {
  let cx = rx + rw * 0.5;
  let cy = ry + rh * 0.5;
  let hx = rw * 0.5;
  let hy = rh * 0.5;
  let qx = Mathf.abs(px - cx) - (hx - r);
  let qy = Mathf.abs(py - cy) - (hy - r);
  let dx = qx > 0 ? qx : 0;
  let dy = qy > 0 ? qy : 0;
  let outside = Mathf.sqrt(dx * dx + dy * dy);
  let mx = qx > qy ? qx : qy;
  let inside = mx < 0 ? mx : 0;
  return outside + inside - r;
}

// fillRect(x,y,w,h,color): AA on fractional edges; opaque interior fast path.
export function fillRect(x: f32, y: f32, w: f32, h: f32, color: u32): void {
  if (w <= 0 || h <= 0) return;
  let x0 = x, y0 = y, x1 = x + w, y1 = y + h;

  let ix0 = <i32>Mathf.floor(x0);
  let iy0 = <i32>Mathf.floor(y0);
  let ix1 = <i32>Mathf.ceil(x1);
  let iy1 = <i32>Mathf.ceil(y1);
  if (ix0 < clipX0) ix0 = clipX0;
  if (iy0 < clipY0) iy0 = clipY0;
  if (ix1 > clipX1) ix1 = clipX1;
  if (iy1 > clipY1) iy1 = clipY1;
  if (ix1 <= ix0 || iy1 <= iy0) return;

  let opaque = ((color >> 24) & 0xFF) == 0xFF;
  // Inner region where coverage is exactly 1.
  let inX0 = <i32>Mathf.ceil(x0);
  let inY0 = <i32>Mathf.ceil(y0);
  let inX1 = <i32>Mathf.floor(x1);
  let inY1 = <i32>Mathf.floor(y1);

  for (let py = iy0; py < iy1; py++) {
    let covY = clampf(Mathf.min(<f32>(py + 1), y1) - Mathf.max(<f32>py, y0), 0, 1);
    if (covY <= 0) continue;
    let fullRow = py >= inY0 && py < inY1;
    if (opaque && fullRow) {
      // Opaque full row: AA left/right edge pixels, fillSpan the middle.
      if (inX0 > ix0) {
        for (let px = ix0; px < inX0; px++) {
          let covX = clampf(Mathf.min(<f32>(px + 1), x1) - Mathf.max(<f32>px, x0), 0, 1);
          blendPixel(px, py, color, covX);
        }
      }
      let sx0 = inX0 > ix0 ? inX0 : ix0;
      let sx1 = inX1 < ix1 ? inX1 : ix1;
      if (sx1 > sx0) fillSpan(sx0, sx1, py, color);
      if (inX1 < ix1) {
        for (let px = inX1; px < ix1; px++) {
          let covX = clampf(Mathf.min(<f32>(px + 1), x1) - Mathf.max(<f32>px, x0), 0, 1);
          blendPixel(px, py, color, covX);
        }
      }
    } else {
      for (let px = ix0; px < ix1; px++) {
        let covX = clampf(Mathf.min(<f32>(px + 1), x1) - Mathf.max(<f32>px, x0), 0, 1);
        blendPixel(px, py, color, covX * covY);
      }
    }
  }
}

// fillRoundRect(x,y,w,h,r,color): SDF anti-aliased rounded rectangle.
export function fillRoundRect(x: f32, y: f32, w: f32, h: f32, r: f32, color: u32): void {
  if (w <= 0 || h <= 0) return;
  let maxR = Mathf.min(w, h) * 0.5;
  if (r > maxR) r = maxR;
  if (r < 0.5) { fillRect(x, y, w, h, color); return; }

  let ix0 = <i32>Mathf.floor(x);
  let iy0 = <i32>Mathf.floor(y);
  let ix1 = <i32>Mathf.ceil(x + w);
  let iy1 = <i32>Mathf.ceil(y + h);
  if (ix0 < clipX0) ix0 = clipX0;
  if (iy0 < clipY0) iy0 = clipY0;
  if (ix1 > clipX1) ix1 = clipX1;
  if (iy1 > clipY1) iy1 = clipY1;

  for (let py = iy0; py < iy1; py++) {
    let fy = <f32>py + 0.5;
    for (let px = ix0; px < ix1; px++) {
      let fx = <f32>px + 0.5;
      let d = sdRoundRect(fx, fy, x, y, w, h, r);
      let cov = clampf(0.5 - d, 0, 1);
      if (cov > 0) blendPixel(px, py, color, cov);
    }
  }
}

// strokeRoundRect(x,y,w,h,r,strokeW,color): AA ring, stroke centered on border.
export function strokeRoundRect(x: f32, y: f32, w: f32, h: f32, r: f32, strokeW: f32, color: u32): void {
  if (w <= 0 || h <= 0 || strokeW <= 0) return;
  let maxR = Mathf.min(w, h) * 0.5;
  if (r > maxR) r = maxR;
  let half = strokeW * 0.5;

  let ix0 = <i32>Mathf.floor(x - strokeW);
  let iy0 = <i32>Mathf.floor(y - strokeW);
  let ix1 = <i32>Mathf.ceil(x + w + strokeW);
  let iy1 = <i32>Mathf.ceil(y + h + strokeW);
  if (ix0 < clipX0) ix0 = clipX0;
  if (iy0 < clipY0) iy0 = clipY0;
  if (ix1 > clipX1) ix1 = clipX1;
  if (iy1 > clipY1) iy1 = clipY1;

  for (let py = iy0; py < iy1; py++) {
    let fy = <f32>py + 0.5;
    for (let px = ix0; px < ix1; px++) {
      let fx = <f32>px + 0.5;
      let d = sdRoundRect(fx, fy, x, y, w, h, r);
      let ring = Mathf.abs(d) - half;
      let cov = clampf(0.5 - ring, 0, 1);
      if (cov > 0) blendPixel(px, py, color, cov);
    }
  }
}

// fillCircle(cx,cy,radius,color): AA disc.
export function fillCircle(cx: f32, cy: f32, radius: f32, color: u32): void {
  if (radius <= 0) return;
  let ix0 = <i32>Mathf.floor(cx - radius - 1);
  let iy0 = <i32>Mathf.floor(cy - radius - 1);
  let ix1 = <i32>Mathf.ceil(cx + radius + 1);
  let iy1 = <i32>Mathf.ceil(cy + radius + 1);
  if (ix0 < clipX0) ix0 = clipX0;
  if (iy0 < clipY0) iy0 = clipY0;
  if (ix1 > clipX1) ix1 = clipX1;
  if (iy1 > clipY1) iy1 = clipY1;
  for (let py = iy0; py < iy1; py++) {
    let dy = <f32>py + 0.5 - cy;
    for (let px = ix0; px < ix1; px++) {
      let dx = <f32>px + 0.5 - cx;
      let d = Mathf.sqrt(dx * dx + dy * dy) - radius;
      let cov = clampf(0.5 - d, 0, 1);
      if (cov > 0) blendPixel(px, py, color, cov);
    }
  }
}

// strokeCircle(cx,cy,radius,strokeW,color): AA ring.
export function strokeCircle(cx: f32, cy: f32, radius: f32, strokeW: f32, color: u32): void {
  if (radius <= 0 || strokeW <= 0) return;
  let half = strokeW * 0.5;
  let ix0 = <i32>Mathf.floor(cx - radius - strokeW - 1);
  let iy0 = <i32>Mathf.floor(cy - radius - strokeW - 1);
  let ix1 = <i32>Mathf.ceil(cx + radius + strokeW + 1);
  let iy1 = <i32>Mathf.ceil(cy + radius + strokeW + 1);
  if (ix0 < clipX0) ix0 = clipX0;
  if (iy0 < clipY0) iy0 = clipY0;
  if (ix1 > clipX1) ix1 = clipX1;
  if (iy1 > clipY1) iy1 = clipY1;
  for (let py = iy0; py < iy1; py++) {
    let dy = <f32>py + 0.5 - cy;
    for (let px = ix0; px < ix1; px++) {
      let dx = <f32>px + 0.5 - cx;
      let d = Mathf.abs(Mathf.sqrt(dx * dx + dy * dy) - radius) - half;
      let cov = clampf(0.5 - d, 0, 1);
      if (cov > 0) blendPixel(px, py, color, cov);
    }
  }
}

// line(x0,y0,x1,y1,strokeW,color): AA line segment with round-ish caps.
export function line(x0: f32, y0: f32, x1: f32, y1: f32, strokeW: f32, color: u32): void {
  let half = strokeW * 0.5;
  let minx = <i32>Mathf.floor(Mathf.min(x0, x1) - half - 1);
  let miny = <i32>Mathf.floor(Mathf.min(y0, y1) - half - 1);
  let maxx = <i32>Mathf.ceil(Mathf.max(x0, x1) + half + 1);
  let maxy = <i32>Mathf.ceil(Mathf.max(y0, y1) + half + 1);
  if (minx < clipX0) minx = clipX0;
  if (miny < clipY0) miny = clipY0;
  if (maxx > clipX1) maxx = clipX1;
  if (maxy > clipY1) maxy = clipY1;

  let vx = x1 - x0;
  let vy = y1 - y0;
  let len2 = vx * vx + vy * vy;
  if (len2 < 0.0001) { fillCircle((x0 + x1) * 0.5, (y0 + y1) * 0.5, half, color); return; }

  for (let py = miny; py < maxy; py++) {
    let fy = <f32>py + 0.5;
    for (let px = minx; px < maxx; px++) {
      let fx = <f32>px + 0.5;
      let t = ((fx - x0) * vx + (fy - y0) * vy) / len2;
      t = clampf(t, 0, 1);
      let cxp = x0 + t * vx;
      let cyp = y0 + t * vy;
      let dx = fx - cxp;
      let dy = fy - cyp;
      let d = Mathf.sqrt(dx * dx + dy * dy) - half;
      let cov = clampf(0.5 - d, 0, 1);
      if (cov > 0) blendPixel(px, py, color, cov);
    }
  }
}

// shadowRoundRect(x,y,w,h,r,blur,alpha): continuous SDF drop shadow.
// Renders a smooth, band-free soft shadow for the rounded rect [x,x+w]×[y,y+h]
// with corner radius r. For every pixel in the expanded region we take the
// signed distance d to the rect (same SDF as fillRoundRect) and map it through
// a smooth falloff over `blur` px, so there are NO hard layers/bands — just one
// continuous gaussian-like gradient. `alpha` is the peak alpha (0..255) at the
// shape edge; the interior is filled at peak too (it is normally covered by the
// opaque element painted on top). Any downward offset is baked into `y` by the
// caller (e.g. y + offsetY), giving a shadow that sits below the element.
export function shadowRoundRect(x: f32, y: f32, w: f32, h: f32, r: f32, blur: f32, alpha: u32): void {
  if (w <= 0 || h <= 0 || alpha == 0) return;
  if (blur < 0.5) blur = 0.5;
  let maxR = Mathf.min(w, h) * 0.5;
  if (r > maxR) r = maxR;
  let peak: f32 = <f32>alpha * (1.0 / 255.0);
  let invBlur: f32 = 1.0 / blur;

  let ix0 = <i32>Mathf.floor(x - blur - 1.0);
  let iy0 = <i32>Mathf.floor(y - blur - 1.0);
  let ix1 = <i32>Mathf.ceil(x + w + blur + 1.0);
  let iy1 = <i32>Mathf.ceil(y + h + blur + 1.0);
  if (ix0 < clipX0) ix0 = clipX0;
  if (iy0 < clipY0) iy0 = clipY0;
  if (ix1 > clipX1) ix1 = clipX1;
  if (iy1 > clipY1) iy1 = clipY1;
  if (ix1 <= ix0 || iy1 <= iy0) return;

  const BLACK: u32 = 0xFF000000;
  for (let py = iy0; py < iy1; py++) {
    let fy = <f32>py + 0.5;
    for (let px2 = ix0; px2 < ix1; px2++) {
      let fx = <f32>px2 + 0.5;
      let d = sdRoundRect(fx, fy, x, y, w, h, r);
      if (d <= 0.0) {
        // Inside the shape: full-strength core.
        blendPixel(px2, py, BLACK, peak);
        continue;
      }
      let t: f32 = d * invBlur;     // 0 at the edge .. 1 at the blur radius
      if (t >= 1.0) continue;       // early-out once the shadow has vanished
      // Smooth shoulder: s = 1-t, smoothstep(s) gives a soft gaussian-like
      // curve (1 at the edge, 0 at the blur radius) — perfectly continuous.
      let s: f32 = 1.0 - t;
      let fall: f32 = s * s * (3.0 - 2.0 * s);
      let a: f32 = peak * fall;
      if (a <= 0.0) continue;
      blendPixel(px2, py, BLACK, a);
    }
  }
}

// fillRectGradV(x,y,w,h,top,bottom): vertical gradient (used for hover states).
export function fillRectGradV(x: f32, y: f32, w: f32, h: f32, top: u32, bottom: u32): void {
  if (w <= 0 || h <= 0) return;
  let iy0 = <i32>Mathf.floor(y);
  let iy1 = <i32>Mathf.ceil(y + h);
  if (iy0 < clipY0) iy0 = clipY0;
  if (iy1 > clipY1) iy1 = clipY1;
  let tr = <f32>((top >> 16) & 0xFF), tg = <f32>((top >> 8) & 0xFF), tb = <f32>(top & 0xFF), ta = <f32>((top >> 24) & 0xFF);
  let br = <f32>((bottom >> 16) & 0xFF), bg = <f32>((bottom >> 8) & 0xFF), bb = <f32>(bottom & 0xFF), ba = <f32>((bottom >> 24) & 0xFF);
  for (let py = iy0; py < iy1; py++) {
    let f = clampf((<f32>py + 0.5 - y) / h, 0, 1);
    let r = <u32>(tr + (br - tr) * f);
    let g = <u32>(tg + (bg - tg) * f);
    let b = <u32>(tb + (bb - tb) * f);
    let a = <u32>(ta + (ba - ta) * f);
    let c = (a << 24) | (r << 16) | (g << 8) | b;
    fillRect(x, <f32>py, w, 1, c);
  }
}

// ── DEPTH / SEMI-3D PRIMITIVES (§6) ─────────────────────────────

// snap(v): round a coordinate to the physical pixel grid so straight edges of
// rectangles land crisp (AA is reserved for the rounded corners only, §8.3).
// @ts-ignore
@inline export function snap(v: f32): f32 { return Mathf.round(v); }

// hair(): a 1px-logical hairline in physical px, at least 1 device pixel.
// @ts-ignore
@inline export function hair(): f32 { let d = Mathf.round(px(1.0)); return d < 1.0 ? 1.0 : d; }

// fillRoundRectGradV(x,y,w,h,r,top,bottom): SDF-antialiased rounded rectangle
// filled with a vertical gradient (top color -> bottom color). Same AA as
// fillRoundRect; the interior is shaded per scanline. This is the workhorse of
// the "semi-3D" look for buttons and knobs.
export function fillRoundRectGradV(x: f32, y: f32, w: f32, h: f32, r: f32, top: u32, bottom: u32): void {
  if (w <= 0 || h <= 0) return;
  let maxR = Mathf.min(w, h) * 0.5;
  if (r > maxR) r = maxR;

  let ix0 = <i32>Mathf.floor(x);
  let iy0 = <i32>Mathf.floor(y);
  let ix1 = <i32>Mathf.ceil(x + w);
  let iy1 = <i32>Mathf.ceil(y + h);
  if (ix0 < clipX0) ix0 = clipX0;
  if (iy0 < clipY0) iy0 = clipY0;
  if (ix1 > clipX1) ix1 = clipX1;
  if (iy1 > clipY1) iy1 = clipY1;

  let tr = <f32>((top >> 16) & 0xFF), tg = <f32>((top >> 8) & 0xFF), tb = <f32>(top & 0xFF), ta = <f32>((top >> 24) & 0xFF);
  let br = <f32>((bottom >> 16) & 0xFF), bg = <f32>((bottom >> 8) & 0xFF), bb = <f32>(bottom & 0xFF), ba = <f32>((bottom >> 24) & 0xFF);

  for (let py = iy0; py < iy1; py++) {
    let fy = <f32>py + 0.5;
    let f = clampf((fy - y) / h, 0, 1);
    let cr = <u32>(tr + (br - tr) * f);
    let cg = <u32>(tg + (bg - tg) * f);
    let cb = <u32>(tb + (bb - tb) * f);
    let ca = <u32>(ta + (ba - ta) * f);
    let color = (ca << 24) | (cr << 16) | (cg << 8) | cb;
    for (let px2 = ix0; px2 < ix1; px2++) {
      let fx = <f32>px2 + 0.5;
      let d = sdRoundRect(fx, fy, x, y, w, h, r);
      let cov = clampf(0.5 - d, 0, 1);
      if (cov > 0) blendPixel(px2, py, color, cov);
    }
  }
}

// innerShadowTop(x,y,w,h,r,depth,alpha): a short dark gradient descending from
// the interior top edge, clipped to the rounded interior — the "carved" look
// for inputs and sunken tracks. `alpha` is the peak (0..255) at the very top.
export function innerShadowTop(x: f32, y: f32, w: f32, h: f32, r: f32, depth: f32, alpha: u32): void {
  if (w <= 0 || h <= 0 || depth <= 0) return;
  let col: u32 = (alpha << 24); // black with peak alpha
  let ix0 = <i32>Mathf.floor(x);
  let ix1 = <i32>Mathf.ceil(x + w);
  let iy0 = <i32>Mathf.floor(y);
  let iy1 = <i32>Mathf.ceil(y + depth + 1.0);
  if (ix0 < clipX0) ix0 = clipX0;
  if (ix1 > clipX1) ix1 = clipX1;
  if (iy0 < clipY0) iy0 = clipY0;
  if (iy1 > clipY1) iy1 = clipY1;
  for (let py = iy0; py < iy1; py++) {
    let fy = <f32>py + 0.5;
    let vt = clampf((fy - y) / depth, 0, 1);
    let fade: f32 = (1.0 - vt) * (1.0 - vt);
    if (fade <= 0) continue;
    for (let px2 = ix0; px2 < ix1; px2++) {
      let fx = <f32>px2 + 0.5;
      let d = sdRoundRect(fx, fy, x, y, w, h, r);
      let cov = clampf(0.5 - d, 0, 1);
      if (cov <= 0) continue;
      blendPixel(px2, py, col, cov * fade);
    }
  }
}

// topHighlight(x,y,w,h,r,thickness,color): a thin light line hugging the inner
// top edge (the 1px specular highlight that reads as a raised button face).
export function topHighlight(x: f32, y: f32, w: f32, h: f32, r: f32, thickness: f32, color: u32): void {
  if (w <= r * 2) return;
  fillRect(x + r, y + thickness, w - r * 2, thickness, color);
}
