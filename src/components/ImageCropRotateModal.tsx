import { GlassButtonGroup, GlassButtonGroupItem, GlassButton } from '@/components/liquid-glass';
import React, { useCallback, useState } from 'react';
import Cropper, { Area } from 'react-easy-crop';
import { Check, Loader2, RotateCcw, RotateCw, Sparkles, X } from 'lucide-react';
import {
  CropAreaPixels,
  ProcessedImageResult,
  transformImageForAi,
} from '../utils/imageProcessing';

interface ImageCropRotateModalProps {
  imageSrc: string;
  fileName: string;
  initialContrast: boolean;
  onCancel: () => void;
  onApply: (result: ProcessedImageResult) => void;
}

const ASPECT_OPTIONS: Array<{ label: string; value: number }> = [
  { label: '橫式翻譯 16:9', value: 16 / 9 },
  { label: '考卷區塊 4:3', value: 4 / 3 },
  { label: '整頁題組 3:4', value: 3 / 4 },
  { label: '正方形 1:1', value: 1 },
];

export const ImageCropRotateModal: React.FC<ImageCropRotateModalProps> = ({
  imageSrc,
  fileName,
  initialContrast,
  onCancel,
  onApply,
}) => {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [aspect, setAspect] = useState(4 / 3);
  const [enhanceContrast, setEnhanceContrast] = useState(initialContrast);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<CropAreaPixels | null>(null);
  const [applying, setApplying] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCropComplete = useCallback((_croppedArea: Area, croppedPixels: Area) => {
    setCroppedAreaPixels(croppedPixels);
  }, []);

  const handleConfirm = async () => {
    setApplying(true);
    setErrorMsg(null);
    try {
      const result = await transformImageForAi(imageSrc, fileName, {
        rotationDeg: rotation,
        cropPixels: croppedAreaPixels,
        enhanceContrast,
      });
      onApply(result);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '圖片裁切處理失敗，請重試。');
    } finally {
      setApplying(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="裁切與旋轉考卷照片"
    >
      <div className="w-full sm:max-w-xl bg-[var(--card)] border border-[var(--border)] rounded-t-3xl sm:rounded-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="px-4 py-3 border-b border-[var(--border)] flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm sm:text-base font-semibold">框選翻譯題範圍與轉正</h3>
            <p className="text-[11px] text-[var(--muted-foreground)]">
              拖曳框選題目與手寫作答，送出前將自動壓縮至 1024px 以內 JPEG
            </p>
          </div>
          <GlassButton size="md" material="tinted"
            type="button"
            onClick={onCancel}
            aria-label="關閉裁切視窗"
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl hover:bg-[var(--secondary)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </GlassButton>
        </div>

        {/* Crop Canvas */}
        <div className="relative w-full h-64 sm:h-80 bg-black shrink-0">
          <Cropper
            image={imageSrc}
            crop={crop}
            zoom={zoom}
            rotation={rotation}
            aspect={aspect}
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onRotationChange={setRotation}
            onCropComplete={handleCropComplete}
          />
        </div>

        {/* Controls */}
        <div className="p-4 space-y-3.5 overflow-y-auto pb-safe">
          {/* Aspect ratio chips (horizontal scroll on mobile) */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            {ASPECT_OPTIONS.map((opt) => (
              <GlassButton size="md" material="tinted"
                key={opt.label}
                type="button"
                onClick={() => setAspect(opt.value)}
                className={`min-h-[42px] px-3 py-1.5 rounded-xl text-xs font-medium shrink-0 cursor-pointer border transition-colors ${
                  Math.abs(aspect - opt.value) < 0.01
                    ? 'bg-[var(--primary)] text-[var(--primary-foreground)] border-transparent'
                    : 'bg-[var(--background)] border-[var(--border)] text-[var(--foreground)]'
                }`}
              >
                {opt.label}
              </GlassButton>
            ))}
          </div>

          {/* Quick Rotate 90 CCW / CW & Zoom */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <GlassButtonGroup aria-label="旋轉照片" size="md" className="max-w-full bg-[var(--secondary)] text-[var(--foreground)]">
              <GlassButtonGroupItem
                type="button"
                onClick={() => setRotation((r) => (r - 90 + 360) % 360)}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-[var(--secondary)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                逆時針 90°
              </GlassButtonGroupItem>
              <GlassButtonGroupItem
                type="button"
                onClick={() => setRotation((r) => (r + 90) % 360)}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-[var(--secondary)] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
                順時針 90°
              </GlassButtonGroupItem>
            </GlassButtonGroup>

            <label className="flex items-center gap-2 text-xs flex-1 min-w-[140px]">
              <span className="text-[var(--muted-foreground)] shrink-0">縮放</span>
              <input
                type="range"
                min={1}
                max={3}
                step={0.1}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
                className="w-full accent-[var(--primary)]"
              />
            </label>
          </div>

          {/* Contrast Boost Toggle */}
          <label className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[var(--background)] border border-[var(--border)] cursor-pointer">
            <span className="flex items-center gap-2 text-xs font-medium">
              <Sparkles className="w-4 h-4 text-[var(--destructive)] shrink-0" />
              提高對比度（使鉛筆／原子筆手寫字跡更清晰）
            </span>
            <input
              type="checkbox"
              checked={enhanceContrast}
              onChange={(e) => setEnhanceContrast(e.target.checked)}
              className="w-4 h-4 accent-[var(--primary)]"
            />
          </label>

          {errorMsg && (
            <div className="p-2.5 rounded-xl text-xs bg-[var(--diff-error-bg)] text-[var(--diff-error-fg)]">
              {errorMsg}
            </div>
          )}

          {/* Footer actions */}
          <GlassButtonGroup aria-label="裁切確認" size="lg" className="max-w-full bg-[var(--secondary)] text-[var(--foreground)]">
            <GlassButtonGroupItem
              type="button"
              onClick={onCancel}
              className="min-h-[44px] flex-1 px-4 py-2.5 rounded-xl border border-[var(--border)] text-sm font-medium cursor-pointer"
            >
              取消
            </GlassButtonGroupItem>
            <GlassButtonGroupItem
              type="button"
              onClick={() => void handleConfirm()}
              disabled={applying}
              className="min-h-[44px] flex-1 px-4 py-2.5 rounded-xl bg-[var(--primary)] text-[var(--primary-foreground)] text-sm font-medium inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {applying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              套用裁切並壓縮
            </GlassButtonGroupItem>
          </GlassButtonGroup>
        </div>
      </div>
    </div>
  );
};
