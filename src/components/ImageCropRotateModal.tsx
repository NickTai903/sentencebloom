import { useRef, useState, type PointerEvent } from 'react';
import { RotateCcw, RotateCw } from 'lucide-react';
import { GlassButton, GlassButtonGroup, GlassButtonGroupItem } from '@/components/liquid-glass';
import { GlassDialog, GlassDialogContent, GlassDialogDescription, GlassDialogTitle } from '@/components/liquid-glass/glass-dialog';
import { type ProcessedImageResult, transformImageForAi } from '../utils/imageProcessing';

interface ImageCropRotateModalProps {
  imageSrc: string;
  fileName: string;
  initialContrast: boolean;
  onCancel: () => void;
  onApply: (result: ProcessedImageResult) => void;
}

const corners = [
  { x: 'left', y: 'top', label: '左上' },
  { x: 'right', y: 'top', label: '右上' },
  { x: 'left', y: 'bottom', label: '左下' },
  { x: 'right', y: 'bottom', label: '右下' },
] as const;

const initialCrop = { left: 0.08, top: 0.08, right: 0.92, bottom: 0.92 };
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

export function ImageCropRotateModal({ imageSrc, fileName, initialContrast, onCancel, onApply }: ImageCropRotateModalProps) {
  const [dimensions, setDimensions] = useState({ width: 0, height: 0 });
  const [crop, setCrop] = useState(initialCrop);
  const [rotation, setRotation] = useState(0);
  const [enhanceContrast, setEnhanceContrast] = useState(initialContrast);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState('');
  const frame = useRef<HTMLDivElement>(null);
  const swapped = rotation % 180 !== 0;
  const width = swapped ? dimensions.height : dimensions.width;
  const height = swapped ? dimensions.width : dimensions.height;
  const ratio = width && height ? width / height : 1;

  function rotate(degrees: number) {
    setRotation((current) => (current + degrees + 360) % 360);
    setCrop(initialCrop);
  }

  function moveCorner(corner: typeof corners[number], x: number, y: number) {
    setCrop((current) => ({
      ...current,
      [corner.x]: corner.x === 'left' ? clamp(x, 0, current.right - 0.06) : clamp(x, current.left + 0.06, 1),
      [corner.y]: corner.y === 'top' ? clamp(y, 0, current.bottom - 0.06) : clamp(y, current.top + 0.06, 1),
    }));
  }

  function drag(event: PointerEvent<HTMLButtonElement>, corner: typeof corners[number]) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId) || !frame.current) return;
    const bounds = frame.current.getBoundingClientRect();
    moveCorner(corner, (event.clientX - bounds.left) / bounds.width, (event.clientY - bounds.top) / bounds.height);
  }

  async function apply() {
    setApplying(true);
    setError('');
    try {
      const x = Math.round(crop.left * width);
      const y = Math.round(crop.top * height);
      onApply(await transformImageForAi(imageSrc, fileName, {
        rotationDeg: rotation,
        cropPixels: { x, y, width: Math.round(crop.right * width) - x, height: Math.round(crop.bottom * height) - y },
        enhanceContrast,
      }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '圖片裁切失敗，請重試。');
    } finally {
      setApplying(false);
    }
  }

  return (
    <GlassDialog open onOpenChange={(open) => { if (!open && !applying) onCancel(); }}>
      <GlassDialogContent className="!w-[min(94vw,36rem)] !max-h-[92dvh] !overflow-y-auto !p-4 sm:!p-6">
        <GlassDialogTitle>框選翻譯題範圍</GlassDialogTitle>
        <GlassDialogDescription>拖曳四個角，將翻譯題與手寫答案框進白線內。</GlassDialogDescription>
        <div className="grid place-items-center rounded-xl bg-[var(--muted)] p-5">
          <div ref={frame} className="relative" style={{ aspectRatio: ratio, width: `min(100%, ${ratio * 41}dvh)` }}>
            <div className="absolute inset-0 overflow-hidden rounded-md">
              <img src={imageSrc} alt="待裁切的考卷" draggable={false}
                onLoad={(event) => setDimensions({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
                onError={() => setError('無法讀取照片，請取消後重新選取。')}
                className="pointer-events-none absolute left-1/2 top-1/2 max-w-none"
                style={{
                  width: swapped ? `${100 / ratio}%` : '100%',
                  height: swapped ? `${100 * ratio}%` : '100%',
                  transform: `translate(-50%, -50%) rotate(${rotation}deg)`,
                }} />
              {width > 0 && <div className="absolute border-2 border-white shadow-[0_0_0_100vmax_#0009]"
                style={{ left: `${crop.left * 100}%`, top: `${crop.top * 100}%`, right: `${(1 - crop.right) * 100}%`, bottom: `${(1 - crop.bottom) * 100}%` }} />}
            </div>
            {width > 0 && corners.map((corner) => (
              <button key={corner.label} type="button" aria-label={`拖曳${corner.label}裁切角`}
                className="absolute grid size-11 -translate-x-1/2 -translate-y-1/2 touch-none cursor-grab place-items-center rounded-full"
                style={{ left: `${crop[corner.x] * 100}%`, top: `${crop[corner.y] * 100}%` }}
                onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
                onPointerMove={(event) => drag(event, corner)}
                onKeyDown={(event) => {
                  const offsets: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
                  const offset = offsets[event.key];
                  if (!offset) return;
                  event.preventDefault();
                  moveCorner(corner, crop[corner.x] + offset[0] * 0.02, crop[corner.y] + offset[1] * 0.02);
                }}>
                <span className="size-4 rounded-full border-2 border-neutral-600 bg-white shadow" />
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <GlassButtonGroup aria-label="旋轉照片" size="md" className="bg-[var(--card)]">
            <GlassButtonGroupItem aria-label="逆時針 90 度" onClick={() => rotate(-90)}><RotateCcw /></GlassButtonGroupItem>
            <GlassButtonGroupItem aria-label="順時針 90 度" onClick={() => rotate(90)}><RotateCw /></GlassButtonGroupItem>
          </GlassButtonGroup>
          <label className="flex min-h-10 items-center gap-2 text-sm">
            <input type="checkbox" checked={enhanceContrast} onChange={(event) => setEnhanceContrast(event.target.checked)} />
            提高文字對比
          </label>
        </div>
        {error && <p role="alert" className="text-sm text-[var(--destructive)]">{error}</p>}
        <div className="grid grid-cols-2 gap-2">
          <GlassButton size="lg" material="tinted" disabled={applying} onClick={onCancel}
            className="w-full bg-[var(--card)] text-[var(--foreground)]">取消</GlassButton>
          <GlassButton size="lg" material="tinted" disabled={!width || applying} onClick={() => void apply()}
            className="w-full !px-2 bg-[var(--primary)] text-[var(--primary-foreground)]">{applying ? '處理中…' : '套用裁切'}</GlassButton>
        </div>
      </GlassDialogContent>
    </GlassDialog>
  );
}
