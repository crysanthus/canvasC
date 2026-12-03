import type { ImageFit } from './types';

export interface ImageDrawRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

/**
 * Computes source crop and destination rect for drawing an image inside a shape box.
 * Pure function so it can be unit-tested independently of DOM Image/Bitmap APIs.
 */
export function computeImageDrawRect(
  imgW: number,
  imgH: number,
  boxW: number,
  boxH: number,
  fit: ImageFit
): ImageDrawRect {
  const safeImgW = Math.max(1, imgW);
  const safeImgH = Math.max(1, imgH);
  const safeBoxW = Math.max(1, boxW);
  const safeBoxH = Math.max(1, boxH);

  if (fit === 'fill') {
    return {
      sx: 0,
      sy: 0,
      sw: safeImgW,
      sh: safeImgH,
      dx: 0,
      dy: 0,
      dw: safeBoxW,
      dh: safeBoxH,
    };
  }

  const imgRatio = safeImgW / safeImgH;
  const boxRatio = safeBoxW / safeBoxH;

  if (fit === 'cover') {
    let sw = safeImgW;
    let sh = safeImgH;
    let sx = 0;
    let sy = 0;

    if (imgRatio > boxRatio) {
      // Image is wider than box: crop left/right
      sw = safeImgH * boxRatio;
      sx = (safeImgW - sw) / 2;
    } else {
      // Image is taller than box: crop top/bottom
      sh = safeImgW / boxRatio;
      sy = (safeImgH - sh) / 2;
    }

    return {
      sx,
      sy,
      sw,
      sh,
      dx: 0,
      dy: 0,
      dw: safeBoxW,
      dh: safeBoxH,
    };
  }

  // fit === 'contain'
  let dw = safeBoxW;
  let dh = safeBoxH;
  let dx = 0;
  let dy = 0;

  if (imgRatio > boxRatio) {
    dh = safeBoxW / imgRatio;
    dy = (safeBoxH - dh) / 2;
  } else {
    dw = safeBoxH * imgRatio;
    dx = (safeBoxW - dw) / 2;
  }

  return {
    sx: 0,
    sy: 0,
    sw: safeImgW,
    sh: safeImgH,
    dx,
    dy,
    dw,
    dh,
  };
}

export interface CachedImageEntry {
  status: 'loading' | 'ready' | 'error';
  bitmap?: ImageBitmap;
  img?: HTMLImageElement;
  width: number;
  height: number;
}

export class ImageCache {
  private entries = new Map<string, CachedImageEntry>();
  private onChange: () => void;

  constructor(onChange: () => void) {
    this.onChange = onChange;
  }

  get(src: string): CachedImageEntry | null {
    if (!src) return null;
    const existing = this.entries.get(src);
    if (existing) return existing;

    const entry: CachedImageEntry = {
      status: 'loading',
      width: 0,
      height: 0,
    };
    this.entries.set(src, entry);

    if (typeof Image === 'undefined') {
      entry.status = 'error';
      return entry;
    }

    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }

    img.onload = () => {
      entry.img = img;
      entry.width = img.naturalWidth || img.width || 100;
      entry.height = img.naturalHeight || img.height || 100;
      entry.status = 'ready';

      if (typeof createImageBitmap === 'function') {
        createImageBitmap(img)
          .then((bitmap) => {
            entry.bitmap = bitmap;
            this.onChange();
          })
          .catch(() => {
            // Fallback to HTMLImageElement already stored in entry.img
            this.onChange();
          });
      } else {
        this.onChange();
      }
    };

    img.onerror = () => {
      entry.status = 'error';
      this.onChange();
    };

    img.src = src;
    return entry;
  }

  clear(): void {
    for (const entry of this.entries.values()) {
      entry.bitmap?.close?.();
    }
    this.entries.clear();
  }
}

export async function fileToOptimizedDataUrl(
  file: File,
  maxDim = 1400
): Promise<{ src: string; naturalWidth: number; naturalHeight: number }> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  // Preserve SVGs directly as vector data URLs
  if (file.type === 'image/svg+xml') {
    return { src: rawDataUrl, naturalWidth: 400, naturalHeight: 400 };
  }

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file'));
    el.src = rawDataUrl;
  });

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;

  if (w <= maxDim && h <= maxDim) {
    return { src: rawDataUrl, naturalWidth: w, naturalHeight: h };
  }

  const scale = maxDim / Math.max(w, h);
  const targetW = Math.max(1, Math.round(w * scale));
  const targetH = Math.max(1, Math.round(h * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { src: rawDataUrl, naturalWidth: w, naturalHeight: h };
  }

  ctx.drawImage(img, 0, 0, targetW, targetH);
  const preserveAlpha = file.type === 'image/png' || file.type === 'image/webp';
  const outUrl = preserveAlpha
    ? canvas.toDataURL('image/png')
    : canvas.toDataURL('image/jpeg', 0.88);

  return { src: outUrl, naturalWidth: targetW, naturalHeight: targetH };
}
