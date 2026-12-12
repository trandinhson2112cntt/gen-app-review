import { encode as encodePng } from "fast-png";

export type Canvas = HTMLCanvasElement | OffscreenCanvas;

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

export function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const ctx = c.getContext("2d", { willReadFrequently: false });
  if (!ctx) throw new Error("Canvas 2D không khả dụng");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  return ctx;
}

/** PNG with 3 channels (RGB, no alpha) — required by Apple for the 1024 icon. */
export function canvasToRgbPng(c: HTMLCanvasElement, bg = "#FFFFFF"): Uint8Array {
  const flat = makeCanvas(c.width, c.height);
  const fctx = ctx2d(flat);
  fctx.fillStyle = bg;
  fctx.fillRect(0, 0, c.width, c.height);
  fctx.drawImage(c, 0, 0);
  const rgba = fctx.getImageData(0, 0, c.width, c.height).data;
  const rgb = new Uint8Array(c.width * c.height * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
    rgb[j] = rgba[i];
    rgb[j + 1] = rgba[i + 1];
    rgb[j + 2] = rgba[i + 2];
  }
  return encodePng({ width: c.width, height: c.height, data: rgb, channels: 3, depth: 8 });
}

/** PNG with alpha (RGBA, 32-bit). */
export function canvasToRgbaPng(c: HTMLCanvasElement): Uint8Array {
  const ctx = ctx2d(c);
  const rgba = ctx.getImageData(0, 0, c.width, c.height).data;
  return encodePng({
    width: c.width,
    height: c.height,
    data: new Uint8Array(rgba.buffer.slice(0)),
    channels: 4,
    depth: 8,
  });
}

export function canvasToJpeg(c: HTMLCanvasElement, quality = 0.92): Promise<Blob> {
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error("Không encode được JPEG"))), "image/jpeg", quality),
  );
}

export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Không đọc được ảnh"));
    img.src = src;
  });
}

export function fileToDataUrl(f: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(f);
  });
}

export function svgToDataUrl(svg: string): string {
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}
