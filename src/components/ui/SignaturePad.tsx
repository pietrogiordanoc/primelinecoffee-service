import { useRef, useEffect, useState } from 'react';
import { cn } from '@/utils/helpers';
import { RotateCcw } from 'lucide-react';

interface SignaturePadProps {
  value?: string;
  onChange: (signature: string) => void;
  onClear?: () => void;
  label?: string;
  required?: boolean;
  error?: string;
}

export default function SignaturePad({
  value,
  onChange,
  onClear,
  label,
  required,
  error,
}: SignaturePadProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<number | null>(null);
  const emitted = useRef<string | null>(null);
  const [isEmpty, setIsEmpty] = useState(!value);
  const [loadingImage, setLoadingImage] = useState(false);
  const [loadError, setLoadError] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // Do not resize or clear the canvas after its own drawing changes.
    if (canvas.dataset.initialized && emitted.current === (value || '')) return;
    let cancelled = false;
    const rect = canvas.getBoundingClientRect();
    const scale = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(rect.width * scale));
    canvas.height = Math.max(1, Math.round(rect.height * scale));
    canvas.dataset.initialized = 'true';
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.strokeStyle = ctx.fillStyle = '#000000';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    setLoadError(false);
    setIsEmpty(!value);
    setLoadingImage(!!value);
    if (value) {
      const img = new Image();
      if (!value.startsWith('data:')) img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (cancelled) return;
        ctx.drawImage(img, 0, 0, rect.width, rect.height);
        setLoadingImage(false);
      };
      img.onerror = () => {
        if (cancelled) return;
        // Retain the saved signature value rather than silently deleting it.
        setLoadError(true);
        setLoadingImage(false);
      };
      img.src = value;
    }
    return () => { cancelled = true; };
  }, [value]);

  const point = (canvas: HTMLCanvasElement, e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = canvas.getBoundingClientRect();
    const scale = window.devicePixelRatio || 1;
    return { x: (e.clientX - rect.left) * canvas.width / rect.width / scale,
      y: (e.clientY - rect.top) * canvas.height / rect.height / scale };
  };

  const startDrawing = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (loadingImage || loadError || drawing.current !== null || e.button !== 0) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    e.preventDefault();
    drawing.current = e.pointerId;
    canvas.setPointerCapture(e.pointerId);
    const {x,y} = point(canvas, e);
    ctx.beginPath(); ctx.arc(x, y, 1, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.moveTo(x, y);
    setIsEmpty(false);
  };

  const draw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (drawing.current !== e.pointerId) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const {x,y} = point(canvas, e);
    ctx.lineTo(x, y); ctx.stroke();
  };

  const stopDrawing = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (drawing.current !== e.pointerId) return;
    drawing.current = null;
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.getContext('2d')?.closePath();
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    const dataUrl = canvas.toDataURL('image/png');
    emitted.current = dataUrl;
    onChange(dataUrl);
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx?.clearRect(0, 0, canvas.width, canvas.height);
    drawing.current = null;
    emitted.current = '';
    setIsEmpty(true); setLoadError(false); setLoadingImage(false);
    onChange(''); onClear?.();
  };

  return (
    <div className="w-full">
      {label && (
        <label className="block text-xs md:text-sm font-medium text-gray-700 mb-1">
          {label}
          {required && <span className="text-red-500 ml-1">*</span>}
        </label>
      )}
      
      <div className="relative">
        <canvas
          ref={canvasRef}
          onPointerDown={startDrawing}
          onPointerMove={draw}
          onPointerUp={stopDrawing}
          onPointerCancel={stopDrawing}
          onLostPointerCapture={stopDrawing}
          className={cn(
            'w-full h-32 md:h-40 border-2 border-dashed rounded-lg bg-white cursor-crosshair touch-none',
            error ? 'border-red-300' : 'border-gray-300',
            isEmpty && 'bg-gray-50'
          )}
          style={{ touchAction: 'none' }}
        />
        
        {isEmpty && !loadingImage && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <p className="text-xs md:text-sm text-gray-400">
              ✍️ Sign here with your finger or mouse
            </p>
          </div>
        )}

        {!isEmpty && !loadingImage && (
          <button
            type="button"
            onClick={clearSignature}
            className="absolute top-2 right-2 p-1.5 bg-white rounded-full shadow-md hover:bg-gray-100 transition"
            title="Clear signature" aria-label="Clear signature"
          >
            <RotateCcw className="w-4 h-4 text-gray-600" />
          </button>
        )}
      </div>

      {loadingImage && <p className="mt-1 text-xs text-gray-500">Loading saved signature…</p>}
      {loadError && <p className="mt-1 text-xs text-amber-700">Saved signature could not be displayed. It has not been deleted. Clear it only to sign again.</p>}
      {error && <p className="mt-1 text-sm text-red-600">{error}</p>}
      
      {!isEmpty && !loadingImage && !loadError && (
        <p className="mt-1 text-xs text-green-600">
          ✓ Signature captured
        </p>
      )}
    </div>
  );
}
