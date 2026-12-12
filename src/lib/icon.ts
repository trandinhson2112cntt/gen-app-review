import { ICON_SPECS } from "./specs";
import { canvasToJpeg, canvasToRgbaPng, canvasToRgbPng, ctx2d, makeCanvas } from "./encode";
import { FONT_STACK } from "./render";

export interface IconStyle {
  bgType: "solid" | "gradient";
  bgFrom: string;
  bgTo: string;
  /** Fraction of the icon width the logo may take (0.3–0.95). */
  logoScale: number;
  monogram: string;
  monogramColor: string;
}

export type IconFiles = Record<string, Uint8Array | Blob | string>;

function paintBg(ctx: CanvasRenderingContext2D, w: number, h: number, s: IconStyle) {
  if (s.bgType === "gradient") {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, s.bgFrom);
    g.addColorStop(1, s.bgTo);
    ctx.fillStyle = g;
  } else ctx.fillStyle = s.bgFrom;
  ctx.fillRect(0, 0, w, h);
}

/** Draws the logo (or a monogram) centered inside a box of boxW x boxH. */
function paintLogo(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  boxW: number,
  boxH: number,
  logo: HTMLImageElement | null,
  s: IconStyle,
) {
  if (logo) {
    const k = Math.min(boxW / logo.naturalWidth, boxH / logo.naturalHeight);
    const w = logo.naturalWidth * k;
    const h = logo.naturalHeight * k;
    ctx.drawImage(logo, cx - w / 2, cy - h / 2, w, h);
    return;
  }
  const text = (s.monogram || "A").slice(0, 2);
  let size = boxH;
  ctx.font = `800 ${size}px ${FONT_STACK}`;
  while (ctx.measureText(text).width > boxW && size > 8) {
    size *= 0.95;
    ctx.font = `800 ${size}px ${FONT_STACK}`;
  }
  ctx.fillStyle = s.monogramColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, cx, cy + size * 0.04);
}

/** Full-bleed square icon: background + logo. */
export function renderSquareIcon(size: number, logo: HTMLImageElement | null, s: IconStyle): HTMLCanvasElement {
  const c = makeCanvas(size, size);
  const ctx = ctx2d(c);
  paintBg(ctx, size, size, s);
  const box = size * s.logoScale;
  paintLogo(ctx, size / 2, size / 2, box, box, logo, s);
  return c;
}

/** Adaptive icon foreground: transparent 108dp canvas, art inside the 66dp safe circle. */
function renderAdaptiveForeground(px: number, logo: HTMLImageElement | null, s: IconStyle): HTMLCanvasElement {
  const c = makeCanvas(px, px);
  const ctx = ctx2d(c);
  const safeD = (px * ICON_SPECS.adaptive.safeZoneDp) / ICON_SPECS.adaptive.canvasDp;
  // map the user's logoScale (relative to a full icon) into the safe circle
  const k = Math.min(1, s.logoScale / 0.62);
  let bw: number, bh: number;
  if (logo) {
    const a = logo.naturalWidth / logo.naturalHeight;
    // largest box with this aspect whose diagonal fits the safe circle
    bh = safeD / Math.sqrt(1 + a * a);
    bw = bh * a;
  } else {
    bw = bh = safeD / Math.SQRT2;
  }
  paintLogo(ctx, px / 2, px / 2, bw * k, bh * k, logo, s);
  return c;
}

function renderAdaptiveBackground(px: number, s: IconStyle): HTMLCanvasElement {
  const c = makeCanvas(px, px);
  paintBg(ctx2d(c), px, px, s);
  return c;
}

function toMonochrome(fg: HTMLCanvasElement): HTMLCanvasElement {
  const c = makeCanvas(fg.width, fg.height);
  const ctx = ctx2d(c);
  ctx.drawImage(fg, 0, 0);
  ctx.globalCompositeOperation = "source-in";
  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, c.width, c.height);
  return c;
}

function masked(src: HTMLCanvasElement, shape: "squircle" | "circle"): HTMLCanvasElement {
  const n = src.width;
  const c = makeCanvas(n, n);
  const ctx = ctx2d(c);
  ctx.beginPath();
  if (shape === "circle") ctx.arc(n / 2, n / 2, n / 2, 0, Math.PI * 2);
  else ctx.roundRect(0, 0, n, n, n * 0.22);
  ctx.clip();
  ctx.drawImage(src, 0, 0);
  return c;
}

const ADAPTIVE_XML = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@mipmap/ic_launcher_background" />
    <foreground android:drawable="@mipmap/ic_launcher_foreground" />
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome" />
</adaptive-icon>
`;

const IOS_CONTENTS_JSON = JSON.stringify(
  {
    images: [{ filename: "AppIcon-1024.png", idiom: "universal", platform: "ios", size: "1024x1024" }],
    info: { author: "store-asset-studio", version: 1 },
  },
  null,
  2,
);

export interface IconBuildResult {
  files: IconFiles;
  previews: { label: string; url: string }[];
  checks: { label: string; ok: boolean; detail: string }[];
}

export async function buildIconSet(
  logo: HTMLImageElement | null,
  s: IconStyle,
  app: { name: string; tagline: string; textColor: string },
): Promise<IconBuildResult> {
  const files: IconFiles = {};
  const previews: { label: string; url: string }[] = [];
  const checks: IconBuildResult["checks"] = [];

  // Apple 1024 (RGB, no alpha, square)
  const apple = renderSquareIcon(1024, logo, s);
  const applePng = canvasToRgbPng(apple, s.bgFrom);
  files["icons/apple/AppStore-1024.png"] = applePng;
  files["icons/apple/AppIcon.appiconset/AppIcon-1024.png"] = applePng;
  files["icons/apple/AppIcon.appiconset/Contents.json"] = IOS_CONTENTS_JSON;
  previews.push({ label: "Apple 1024 (iOS tự bo góc)", url: apple.toDataURL("image/png") });
  checks.push({ label: "Apple icon 1024×1024, PNG không alpha", ok: true, detail: `${(applePng.length / 1024).toFixed(0)} KB, RGB 24-bit` });

  // Play store icon 512 (32-bit PNG, ≤1MB)
  const play = renderSquareIcon(512, logo, s);
  const playPng = canvasToRgbaPng(play);
  files["icons/google-play/play-store-icon-512.png"] = playPng;
  previews.push({ label: "Play Store 512", url: play.toDataURL("image/png") });
  checks.push({
    label: "Play icon 512×512 PNG 32-bit ≤1024KB",
    ok: playPng.length <= ICON_SPECS.playStoreIcon.maxBytes,
    detail: `${(playPng.length / 1024).toFixed(0)} KB`,
  });

  // Android adaptive + legacy launcher icons
  for (const d of ICON_SPECS.adaptive.densities) {
    const px = Math.round(ICON_SPECS.adaptive.canvasDp * d.scale);
    const fg = renderAdaptiveForeground(px, logo, s);
    const bg = renderAdaptiveBackground(px, s);
    const mono = toMonochrome(fg);
    const dir = `icons/android/res/mipmap-${d.name}`;
    files[`${dir}/ic_launcher_foreground.png`] = canvasToRgbaPng(fg);
    files[`${dir}/ic_launcher_background.png`] = canvasToRgbaPng(bg);
    files[`${dir}/ic_launcher_monochrome.png`] = canvasToRgbaPng(mono);

    const lpx = Math.round(ICON_SPECS.adaptive.legacyDp * d.scale);
    const legacySq = renderSquareIcon(lpx, logo, s);
    files[`${dir}/ic_launcher.png`] = canvasToRgbaPng(masked(legacySq, "squircle"));
    files[`${dir}/ic_launcher_round.png`] = canvasToRgbaPng(masked(legacySq, "circle"));

    if (d.name === "xxxhdpi") {
      // preview: what launchers show (fg over bg, circle mask)
      const comp = makeCanvas(px, px);
      const cctx = ctx2d(comp);
      cctx.drawImage(bg, 0, 0);
      cctx.drawImage(fg, 0, 0);
      previews.push({ label: "Android adaptive (mask tròn)", url: masked(comp, "circle").toDataURL("image/png") });
      // safe-zone overlay preview
      const sz = makeCanvas(px, px);
      const sctx = ctx2d(sz);
      sctx.drawImage(comp, 0, 0);
      sctx.strokeStyle = "rgba(255,0,0,0.8)";
      sctx.setLineDash([8, 6]);
      sctx.lineWidth = 3;
      sctx.beginPath();
      sctx.arc(px / 2, px / 2, (px * 33) / 108, 0, Math.PI * 2);
      sctx.stroke();
      previews.push({ label: "Adaptive foreground + vùng an toàn 66dp", url: sz.toDataURL("image/png") });
    }
  }
  files["icons/android/res/mipmap-anydpi-v26/ic_launcher.xml"] = ADAPTIVE_XML;
  files["icons/android/res/mipmap-anydpi-v26/ic_launcher_round.xml"] = ADAPTIVE_XML;
  checks.push({ label: "Adaptive icon 108dp, logo trong vùng an toàn 66dp", ok: true, detail: "mdpi→xxxhdpi + monochrome (Android 13 themed icon)" });

  // Feature graphic 1024x500
  const fgW = ICON_SPECS.featureGraphic.width;
  const fgH = ICON_SPECS.featureGraphic.height;
  const feat = makeCanvas(fgW, fgH);
  const fctx = ctx2d(feat);
  const grad = fctx.createLinearGradient(0, 0, fgW, fgH);
  grad.addColorStop(0, s.bgFrom);
  grad.addColorStop(1, s.bgType === "gradient" ? s.bgTo : s.bgFrom);
  fctx.fillStyle = grad;
  fctx.fillRect(0, 0, fgW, fgH);
  fctx.globalAlpha = 0.1;
  fctx.fillStyle = "#fff";
  fctx.beginPath();
  fctx.arc(fgW * 0.95, fgH * 0.1, fgH * 0.8, 0, Math.PI * 2);
  fctx.fill();
  fctx.globalAlpha = 1;
  const iconPx = 260;
  const iconCanvas = masked(renderSquareIcon(iconPx, logo, s), "squircle");
  fctx.save();
  fctx.shadowColor = "rgba(0,0,0,0.3)";
  fctx.shadowBlur = 30;
  fctx.shadowOffsetY = 10;
  fctx.drawImage(iconCanvas, 90, (fgH - iconPx) / 2);
  fctx.restore();
  const tx = 90 + iconPx + 60;
  const maxW = fgW - tx - 60;
  fctx.fillStyle = app.textColor;
  fctx.textAlign = "left";
  fctx.textBaseline = "alphabetic";
  let ns = 84;
  fctx.font = `800 ${ns}px ${FONT_STACK}`;
  while (fctx.measureText(app.name).width > maxW && ns > 30) {
    ns -= 2;
    fctx.font = `800 ${ns}px ${FONT_STACK}`;
  }
  fctx.fillText(app.name, tx, fgH / 2 + (app.tagline ? 0 : ns / 3));
  if (app.tagline) {
    let ts = 38;
    fctx.font = `500 ${ts}px ${FONT_STACK}`;
    while (fctx.measureText(app.tagline).width > maxW && ts > 18) {
      ts -= 1;
      fctx.font = `500 ${ts}px ${FONT_STACK}`;
    }
    fctx.globalAlpha = 0.9;
    fctx.fillText(app.tagline, tx, fgH / 2 + ts * 1.5);
    fctx.globalAlpha = 1;
  }
  files["icons/google-play/feature-graphic-1024x500.jpg"] = await canvasToJpeg(feat, 0.92);
  previews.push({ label: "Feature graphic 1024×500", url: feat.toDataURL("image/jpeg", 0.9) });
  checks.push({ label: "Feature graphic 1024×500, JPEG không alpha", ok: true, detail: "Tránh đặt chữ quan trọng sát mép" });

  return { files, previews, checks };
}
