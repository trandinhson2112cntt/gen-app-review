import type { ScreenshotTarget } from "./specs";
import { ctx2d, makeCanvas } from "./encode";

export type Layout =
  | "caption-top"
  | "caption-bottom"
  | "tilt"
  | "duo"
  | "panorama"
  | "dark-glow"
  | "bleed-badge"
  | "plain";

export const LAYOUTS: { id: Layout; name: string; desc: string }[] = [
  { id: "caption-top", name: "Cổ điển – caption trên", desc: "Headline trên, máy đặt thẳng phía dưới." },
  { id: "caption-bottom", name: "Cổ điển – caption dưới", desc: "Máy phía trên, headline ở dưới." },
  { id: "tilt", name: "Máy nghiêng", desc: "Máy xoay nhẹ, caption canh trái, tràn cạnh dưới — năng động." },
  { id: "duo", name: "Hai máy chồng", desc: "Màn hình kế tiếp nằm phía sau, tạo chiều sâu." },
  { id: "panorama", name: "Panorama nối liền", desc: "Nền và hình khối nối liền qua các screenshot khi xem trên store." },
  { id: "dark-glow", name: "Nền tối + glow", desc: "Nền tối tối giản, từ đầu headline tô màu thương hiệu, máy phát sáng." },
  { id: "bleed-badge", name: "Phóng to + badge", desc: "Máy phóng lớn tràn cạnh dưới, dòng phụ thành badge nổi bật." },
  { id: "plain", name: "Ảnh gốc", desc: "Chỉ resize/crop, không thêm gì." },
];

export interface ShotStyle {
  layout: Layout;
  bgFrom: string;
  bgTo: string;
  textColor: string;
  frameColor: string;
  showFrame: boolean;
}

export interface ShotInput {
  img: HTMLImageElement;
  headline: string;
  subline: string;
}

export interface RenderContext {
  index: number;
  total: number;
  /** Next screenshot in the set (used by "duo"). */
  next?: ShotInput;
}

export const FONT_STACK =
  '-apple-system, "SF Pro Display", "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif';

/** A screenshot is treated as a tablet screenshot when it is not very tall. */
export function isTabletShot(img: HTMLImageElement): boolean {
  const r = Math.min(img.naturalWidth, img.naturalHeight) / Math.max(img.naturalWidth, img.naturalHeight);
  return r > 0.62;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.max(0, Math.min(r, w / 2, h / 2)));
}

function drawCover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const s = Math.max(w / iw, h / ih);
  const sw = w / s;
  const sh = h / s;
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", ""), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex: string, a: number) {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? cur + " " + w : w;
    if (ctx.measureText(t).width <= maxW || !cur) cur = t;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

interface CaptionOpts {
  align?: "center" | "left";
  x?: number;
  maxW?: number;
  size?: number;
  /** Color for the first word of the headline. */
  highlight?: string;
  /** Render subline as a pill badge with this background. */
  badgeBg?: string;
  badgeText?: string;
}

/** Draws headline + subline inside a box, shrinking the font until it fits. */
function drawCaption(
  ctx: CanvasRenderingContext2D,
  W: number,
  box: { y: number; h: number },
  headline: string,
  subline: string,
  color: string,
  o: CaptionOpts = {},
) {
  const align = o.align ?? "center";
  const maxW = o.maxW ?? W * 0.86;
  const x = o.x ?? (align === "center" ? W / 2 : W * 0.07);
  let hs = W * (o.size ?? 0.085);
  let ss = W * 0.042;
  const badge = !!o.badgeBg && !!subline;
  const subBlock = (lines: number) => (lines ? (badge ? ss * 0.9 + ss * 2 : ss * 0.6 + lines * ss * 1.3) : 0);
  let hl: string[] = [];
  let sl: string[] = [];
  for (let i = 0; i < 40; i++) {
    ctx.font = `800 ${hs}px ${FONT_STACK}`;
    hl = headline ? wrapLines(ctx, headline, maxW) : [];
    ctx.font = `600 ${ss}px ${FONT_STACK}`;
    sl = subline ? (badge ? [subline] : wrapLines(ctx, subline, maxW)) : [];
    const badgeFits = !badge || ctx.measureText(subline).width + ss * 2 <= maxW;
    const total = hl.length * hs * 1.12 + subBlock(sl.length);
    if (total <= box.h && hl.length <= 3 && sl.length <= 3 && badgeFits) break;
    hs *= 0.93;
    ss *= 0.95;
  }
  const total = hl.length * hs * 1.12 + subBlock(sl.length);
  let y = box.y + (box.h - total) / 2;
  ctx.textAlign = align;
  ctx.textBaseline = "top";
  ctx.font = `800 ${hs}px ${FONT_STACK}`;
  hl.forEach((l, li) => {
    if (o.highlight && li === 0) {
      const [first, ...rest] = l.split(" ");
      const restText = rest.length ? " " + rest.join(" ") : "";
      const fw = ctx.measureText(first).width;
      const full = ctx.measureText(first + restText).width;
      const start = align === "center" ? x - full / 2 : x;
      ctx.textAlign = "left";
      ctx.fillStyle = o.highlight;
      ctx.fillText(first, start, y);
      ctx.fillStyle = color;
      ctx.fillText(restText, start + fw, y);
      ctx.textAlign = align;
    } else {
      ctx.fillStyle = color;
      ctx.fillText(l, x, y);
    }
    y += hs * 1.12;
  });
  if (!sl.length) return;
  ctx.font = `600 ${ss}px ${FONT_STACK}`;
  if (badge) {
    y += ss * 0.9;
    const tw = ctx.measureText(subline).width;
    const bw = tw + ss * 1.6;
    const bh = ss * 1.9;
    const bx = align === "center" ? x - bw / 2 : x;
    roundRect(ctx, bx, y, bw, bh, bh / 2);
    ctx.fillStyle = o.badgeBg!;
    ctx.fill();
    ctx.fillStyle = o.badgeText ?? "#111";
    ctx.textAlign = "left";
    ctx.fillText(subline, bx + ss * 0.8, y + (bh - ss) / 2 - ss * 0.05);
    return;
  }
  y += ss * 0.6;
  ctx.globalAlpha = 0.88;
  ctx.fillStyle = color;
  for (const l of sl) {
    ctx.fillText(l, x, y);
    y += ss * 1.3;
  }
  ctx.globalAlpha = 1;
}

type FrameKind = "iphone" | "android-phone" | "ipad" | "android-tablet";

const BEZEL = (kind: FrameKind, show: boolean) => (show ? (kind === "ipad" || kind === "android-tablet" ? 0.035 : 0.04) : 0);

/** Screen width so that the whole device fits into the box. */
function fitScreenWidth(img: HTMLImageElement, kind: FrameKind, show: boolean, boxW: number, boxH: number) {
  const a = img.naturalWidth / img.naturalHeight;
  const r = BEZEL(kind, show);
  return Math.min(boxW / (1 + 2 * r), (boxH / (1 + 2 * r * a)) * a);
}

interface DeviceOpts {
  rotation?: number; // radians
  shadow?: number; // 0..1
  glow?: string;
}

/** Draws a device centred on (cx, cy) whose screen is `sw` wide. */
function drawDeviceAt(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  kind: FrameKind,
  cx: number,
  cy: number,
  sw: number,
  frameColor: string,
  showFrame: boolean,
  o: DeviceOpts = {},
) {
  const tablet = kind === "ipad" || kind === "android-tablet";
  const sh = sw / (img.naturalWidth / img.naturalHeight);
  const b = sw * BEZEL(kind, showFrame);
  const bw = sw + 2 * b;
  const bh = sh + 2 * b;
  const screenR = sw * (tablet ? 0.04 : 0.1);
  const bodyR = screenR + b;
  ctx.save();
  ctx.translate(cx, cy);
  if (o.rotation) ctx.rotate(o.rotation);
  const bx = -bw / 2;
  const by = -bh / 2;

  ctx.save();
  if (o.glow) {
    ctx.shadowColor = o.glow;
    ctx.shadowBlur = bw * 0.25;
  } else {
    ctx.shadowColor = `rgba(0,0,0,${0.35 * (o.shadow ?? 1)})`;
    ctx.shadowBlur = bw * 0.06;
    ctx.shadowOffsetY = bw * 0.02;
  }
  roundRect(ctx, bx, by, bw, bh, showFrame ? bodyR : screenR);
  ctx.fillStyle = showFrame ? frameColor : "#000";
  ctx.fill();
  ctx.restore();

  if (showFrame) {
    roundRect(ctx, bx + b * 0.15, by + b * 0.15, bw - b * 0.3, bh - b * 0.3, bodyR - b * 0.15);
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = Math.max(1, b * 0.12);
    ctx.stroke();
  }

  const sx = bx + b;
  const sy = by + b;
  ctx.save();
  roundRect(ctx, sx, sy, sw, sh, screenR);
  ctx.clip();
  drawCover(ctx, img, sx, sy, sw, sh);
  ctx.restore();

  if (showFrame) {
    ctx.fillStyle = "#000";
    if (kind === "iphone") {
      const iw = sw * 0.3;
      const ih = sw * 0.085;
      roundRect(ctx, sx + (sw - iw) / 2, sy + sw * 0.03, iw, ih, ih / 2);
      ctx.fill();
    } else if (kind === "android-phone") {
      ctx.beginPath();
      ctx.arc(sx + sw / 2, sy + sw * 0.045, sw * 0.027, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = "#222";
      ctx.beginPath();
      ctx.arc(0, by + b / 2, b * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  return { bw, bh };
}

function paintGradient(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, from: string, to: string) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, from);
  g.addColorStop(1, to);
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);
}

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

export function renderScreenshot(
  target: ScreenshotTarget,
  shot: ShotInput,
  style: ShotStyle,
  rc: RenderContext = { index: 0, total: 1 },
): HTMLCanvasElement {
  const W = target.width;
  const H = target.height;
  const c = makeCanvas(W, H);
  const ctx = ctx2d(c);

  if (style.layout === "plain") {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, H);
    drawCover(ctx, shot.img, 0, 0, W, H);
    return c;
  }

  const tabletTarget = target.device === "ipad" || target.device === "android-tablet";
  const tabletShot = isTabletShot(shot.img);
  const frame: FrameKind =
    tabletTarget && tabletShot
      ? target.device === "ipad"
        ? "ipad"
        : "android-tablet"
      : target.store === "apple"
        ? "iphone"
        : "android-phone";
  const devScale = tabletTarget && !tabletShot ? 0.62 : tabletTarget ? 0.88 : 0.8;
  const capH = H * (tabletTarget ? 0.17 : 0.2);
  const pad = H * 0.035;
  const { bgFrom, bgTo, textColor, frameColor, showFrame } = style;
  const fitW = (img: HTMLImageElement, k: FrameKind, bw: number, bh: number) => fitScreenWidth(img, k, showFrame, bw, bh);

  switch (style.layout) {
    case "caption-top":
    case "caption-bottom": {
      paintGradient(ctx, 0, 0, W, H, bgFrom, bgTo);
      circle(ctx, W * 0.9, H * 0.12, W * 0.45, "rgba(255,255,255,0.12)");
      const devW = W * devScale;
      if (style.layout === "caption-top") {
        drawCaption(ctx, W, { y: pad, h: capH }, shot.headline, shot.subline, textColor);
        const top = pad + capH + pad * 0.6;
        const h = H - top - pad;
        const sw = fitW(shot.img, frame, devW, h);
        drawDeviceAt(ctx, shot.img, frame, W / 2, top + h / 2, sw, frameColor, showFrame);
      } else {
        const capY = H - pad - capH;
        const h = capY - pad * 2.6;
        const sw = fitW(shot.img, frame, devW, h);
        drawDeviceAt(ctx, shot.img, frame, W / 2, pad + h / 2, sw, frameColor, showFrame);
        drawCaption(ctx, W, { y: capY, h: capH }, shot.headline, shot.subline, textColor);
      }
      break;
    }

    case "tilt": {
      paintGradient(ctx, 0, 0, W, H, bgFrom, bgTo);
      circle(ctx, W * 0.05, H * 0.95, W * 0.6, "rgba(255,255,255,0.10)");
      circle(ctx, W * 1.0, H * 0.3, W * 0.25, "rgba(255,255,255,0.08)");
      drawCaption(ctx, W, { y: pad, h: capH }, shot.headline, shot.subline, textColor, { align: "left", maxW: W * 0.84 });
      const sw = fitW(shot.img, frame, W * devScale * 1.05, H * 0.9);
      const rot = rc.index % 2 === 0 ? -0.12 : 0.12;
      const sh = sw / (shot.img.naturalWidth / shot.img.naturalHeight);
      drawDeviceAt(ctx, shot.img, frame, W * (rc.index % 2 === 0 ? 0.56 : 0.46), pad + capH + pad + sh * 0.5, sw, frameColor, showFrame, {
        rotation: rot,
      });
      break;
    }

    case "duo": {
      paintGradient(ctx, 0, 0, W, H, bgFrom, bgTo);
      circle(ctx, W * 0.5, H * 0.62, W * 0.55, "rgba(255,255,255,0.10)");
      drawCaption(ctx, W, { y: pad, h: capH }, shot.headline, shot.subline, textColor);
      const top = pad + capH + pad;
      const h = H - top - pad;
      const sw = fitW(shot.img, frame, W * devScale * 0.86, h * 0.92);
      const back = rc.next && isTabletShot(rc.next.img) === tabletShot ? rc.next : shot;
      ctx.save();
      ctx.globalAlpha = 0.95;
      drawDeviceAt(ctx, back.img, frame, W * 0.68, top + h * 0.47, sw * 0.88, frameColor, showFrame, { rotation: 0.09, shadow: 0.6 });
      ctx.restore();
      drawDeviceAt(ctx, shot.img, frame, W * 0.4, top + h * 0.53, sw, frameColor, showFrame, { rotation: -0.04 });
      break;
    }

    case "panorama": {
      // Background spans total*W so adjacent screenshots join seamlessly in the store gallery.
      const total = Math.max(1, rc.total);
      ctx.save();
      ctx.translate(-rc.index * W, 0);
      paintGradient(ctx, 0, 0, W * total, H, bgFrom, bgTo);
      // a wave band and circles centred on the seams
      ctx.fillStyle = "rgba(255,255,255,0.10)";
      ctx.beginPath();
      ctx.moveTo(0, H * 0.72);
      for (let x = 0; x <= W * total; x += W / 20) {
        ctx.lineTo(x, H * 0.72 + Math.sin((x / W) * Math.PI) * H * 0.06);
      }
      ctx.lineTo(W * total, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.fill();
      for (let k = 0; k <= total; k++) {
        circle(ctx, k * W, H * (k % 2 ? 0.25 : 0.5), W * 0.3, "rgba(255,255,255,0.12)");
      }
      ctx.restore();
      drawCaption(ctx, W, { y: pad, h: capH }, shot.headline, shot.subline, textColor);
      const top = pad + capH + pad * 0.6;
      const h = H - top - pad;
      const sw = fitW(shot.img, frame, W * devScale, h);
      drawDeviceAt(ctx, shot.img, frame, W / 2, top + h / 2, sw, frameColor, showFrame);
      break;
    }

    case "dark-glow": {
      ctx.fillStyle = "#0B0B12";
      ctx.fillRect(0, 0, W, H);
      const rg = ctx.createRadialGradient(W / 2, H * 0.62, 0, W / 2, H * 0.62, W * 0.9);
      rg.addColorStop(0, rgba(bgFrom, 0.45));
      rg.addColorStop(1, rgba(bgFrom, 0));
      ctx.fillStyle = rg;
      ctx.fillRect(0, 0, W, H);
      drawCaption(ctx, W, { y: pad, h: capH }, shot.headline, shot.subline, "#FFFFFF", { highlight: bgFrom });
      const top = pad + capH + pad * 0.6;
      const h = H - top - pad * 1.5;
      const sw = fitW(shot.img, frame, W * devScale * 0.95, h);
      drawDeviceAt(ctx, shot.img, frame, W / 2, top + h / 2, sw, frameColor === "#111111" ? "#1C1C24" : frameColor, showFrame, {
        glow: rgba(bgTo, 0.7),
      });
      break;
    }

    case "bleed-badge": {
      paintGradient(ctx, 0, 0, W, H, bgFrom, bgTo);
      circle(ctx, W * 0.15, H * 0.1, W * 0.35, "rgba(255,255,255,0.10)");
      const capBox = H * (tabletTarget ? 0.2 : 0.24);
      drawCaption(ctx, W, { y: pad, h: capBox }, shot.headline, shot.subline, textColor, {
        size: 0.1,
        badgeBg: textColor,
        badgeText: bgFrom,
      });
      const sw = fitW(shot.img, frame, W * Math.min(0.95, devScale * 1.15), H * 2);
      const sh = sw / (shot.img.naturalWidth / shot.img.naturalHeight);
      const top = pad + capBox + pad * 0.8;
      // device top aligned under the caption, bottom bleeds off the canvas
      drawDeviceAt(ctx, shot.img, frame, W / 2, top + sh / 2 + sw * 0.04, sw, frameColor, showFrame);
      break;
    }
  }
  return c;
}
