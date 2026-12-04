import imageCompression from 'browser-image-compression';

export interface ProcessedImageResult {
  file: File;
  previewUrl: string;
  base64Data: string;
  mimeType: 'image/jpeg';
  width: number;
  height: number;
  sizeKB: number;
  contrastEnhanced: boolean;
}

export interface CropAreaPixels {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const AI_IMAGE_MAX_LONG_EDGE = 1024;
export const AI_IMAGE_JPEG_QUALITY = 0.8;

export function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('讀取圖片失敗'));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('無法載入圖片進行處理'));
    img.src = src;
  });
}

/**
 * Pixel-level contrast & slight brightness boost so faint handwritten pen/pencil
 * strokes on exam paper are crisp across all mobile browsers (including iOS Safari).
 */
function applyHandwritingContrast(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  contrastFactor = 1.24,
  brightnessOffset = 6
): void {
  const imageData = ctx.getImageData(0, 0, width, height);
  const data = imageData.data;
  for (let i = 0; i < data.length; i += 4) {
    const r = (data[i] - 128) * contrastFactor + 128 + brightnessOffset;
    const g = (data[i + 1] - 128) * contrastFactor + 128 + brightnessOffset;
    const b = (data[i + 2] - 128) * contrastFactor + 128 + brightnessOffset;
    data[i] = r < 0 ? 0 : r > 255 ? 255 : r;
    data[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
    data[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
  }
  ctx.putImageData(imageData, 0, 0);
}

function canvasToJpegBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('圖片 JPEG 轉檔失敗'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      quality
    );
  });
}

/**
 * Compresses and normalizes an uploaded or captured image:
 * - Scales long edge proportionally to <= 1024px (also strictly within 1280px)
 * - Optionally boosts contrast for handwritten exam paper legibility
 * - Outputs JPEG (quality 0.8) ready for Gemini Vision API
 */
export async function processImageForAi(
  inputFile: File,
  options?: {
    maxLongEdge?: number;
    quality?: number;
    enhanceContrast?: boolean;
  }
): Promise<ProcessedImageResult> {
  const maxLongEdge = options?.maxLongEdge ?? AI_IMAGE_MAX_LONG_EDGE;
  const quality = options?.quality ?? AI_IMAGE_JPEG_QUALITY;
  const enhanceContrast = options?.enhanceContrast ?? true;

  // Pre-compress huge phone camera photos quickly via browser-image-compression
  const preCompressed = await imageCompression(inputFile, {
    maxWidthOrHeight: maxLongEdge,
    useWebWorker: true,
    fileType: 'image/jpeg',
    initialQuality: quality,
    maxSizeMB: 1.5,
  });

  const tempUrl = URL.createObjectURL(preCompressed);
  try {
    const img = await loadImageElement(tempUrl);
    const scale = Math.min(1, maxLongEdge / Math.max(img.naturalWidth, img.naturalHeight));
    const outW = Math.max(1, Math.round(img.naturalWidth * scale));
    const outH = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('瀏覽器不支援 Canvas 圖片處理');
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(img, 0, 0, outW, outH);

    if (enhanceContrast) {
      applyHandwritingContrast(ctx, outW, outH);
    }

    const jpegBlob = await canvasToJpegBlob(canvas, quality);
    const outName = inputFile.name.replace(/\.[^.]+$/, '') || 'exam-photo';
    const finalFile = new File([jpegBlob], `${outName}.jpg`, { type: 'image/jpeg' });
    const base64Data = await blobToBase64(finalFile);

    return {
      file: finalFile,
      previewUrl: URL.createObjectURL(finalFile),
      base64Data,
      mimeType: 'image/jpeg',
      width: outW,
      height: outH,
      sizeKB: Math.max(1, Math.round(finalFile.size / 1024)),
      contrastEnhanced: enhanceContrast,
    };
  } finally {
    URL.revokeObjectURL(tempUrl);
  }
}

/**
 * Rotates (in degrees, e.g. -90 / +90), optionally crops to `cropPixels`,
 * applies optional contrast boost, scales long edge <= 1024px, and exports JPEG 0.8.
 */
export async function transformImageForAi(
  srcUrl: string,
  fileName: string,
  options: {
    rotationDeg?: number;
    cropPixels?: CropAreaPixels | null;
    maxLongEdge?: number;
    quality?: number;
    enhanceContrast?: boolean;
  }
): Promise<ProcessedImageResult> {
  const rotationDeg = options.rotationDeg ?? 0;
  const maxLongEdge = options.maxLongEdge ?? AI_IMAGE_MAX_LONG_EDGE;
  const quality = options.quality ?? AI_IMAGE_JPEG_QUALITY;
  const enhanceContrast = options.enhanceContrast ?? true;

  const img = await loadImageElement(srcUrl);
  const rad = (rotationDeg * Math.PI) / 180;
  const sin = Math.abs(Math.sin(rad));
  const cos = Math.abs(Math.cos(rad));

  const rotW = Math.max(1, Math.round(img.naturalWidth * cos + img.naturalHeight * sin));
  const rotH = Math.max(1, Math.round(img.naturalWidth * sin + img.naturalHeight * cos));

  const rotCanvas = document.createElement('canvas');
  rotCanvas.width = rotW;
  rotCanvas.height = rotH;
  const rotCtx = rotCanvas.getContext('2d');
  if (!rotCtx) throw new Error('瀏覽器不支援 Canvas 旋轉處理');

  rotCtx.fillStyle = '#ffffff';
  rotCtx.fillRect(0, 0, rotW, rotH);
  rotCtx.translate(rotW / 2, rotH / 2);
  rotCtx.rotate(rad);
  rotCtx.drawImage(img, -img.naturalWidth / 2, -img.naturalHeight / 2);

  const crop = options.cropPixels;
  const sx = crop ? Math.max(0, Math.round(crop.x)) : 0;
  const sy = crop ? Math.max(0, Math.round(crop.y)) : 0;
  const sw = crop ? Math.max(1, Math.min(rotW - sx, Math.round(crop.width))) : rotW;
  const sh = crop ? Math.max(1, Math.min(rotH - sy, Math.round(crop.height))) : rotH;

  const scale = Math.min(1, maxLongEdge / Math.max(sw, sh));
  const outW = Math.max(1, Math.round(sw * scale));
  const outH = Math.max(1, Math.round(sh * scale));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = outW;
  outCanvas.height = outH;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) throw new Error('瀏覽器不支援 Canvas 裁切處理');

  outCtx.fillStyle = '#ffffff';
  outCtx.fillRect(0, 0, outW, outH);
  outCtx.drawImage(rotCanvas, sx, sy, sw, sh, 0, 0, outW, outH);

  if (enhanceContrast) {
    applyHandwritingContrast(outCtx, outW, outH);
  }

  const jpegBlob = await canvasToJpegBlob(outCanvas, quality);
  const outName = fileName.replace(/\.[^.]+$/, '') || 'exam-cropped';
  const rawFile = new File([jpegBlob], `${outName}.jpg`, { type: 'image/jpeg' });
  const finalFile = await imageCompression(rawFile, {
    maxWidthOrHeight: maxLongEdge,
    useWebWorker: true,
    fileType: 'image/jpeg',
    initialQuality: quality,
    maxSizeMB: 1.2,
  });

  const base64Data = await blobToBase64(finalFile);
  return {
    file: new File([finalFile], `${outName}.jpg`, { type: 'image/jpeg' }),
    previewUrl: URL.createObjectURL(finalFile),
    base64Data,
    mimeType: 'image/jpeg',
    width: outW,
    height: outH,
    sizeKB: Math.max(1, Math.round(finalFile.size / 1024)),
    contrastEnhanced: enhanceContrast,
  };
}
