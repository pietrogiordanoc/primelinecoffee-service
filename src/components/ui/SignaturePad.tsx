import { useRef, useEffect, useState } from 'react';
import { cn } from '@/utils/helpers';
import { RotateCcw, PenLine, X, Check } from 'lucide-react';
import { createPortal } from 'react-dom';

interface SignaturePadProps {
  value?: string;
  onChange: (signature: string) => void;
  onClear?: () => void;
  label?: string;
  required?: boolean;
  error?: string;
}

function SignatureCanvas({
  value,
  onChange,
  onClear,
  label,
  required,
  error,
  expanded = false,
}: SignaturePadProps & { expanded?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef<number | null>(null);
  const emitted = useRef<string | null>(null);
  const original = useRef<HTMLImageElement | HTMLCanvasElement | null>(null);
  const [isEmpty, setIsEmpty] = useState(!value);
  const [loadingImage, setLoadingImage] = useState(false);
  const [loadError, setLoadError] = useState(false);

  // Keep the original raster, rather than repeatedly resizing already-scaled ink
  // whenever the device changes orientation, viewport size or pixel density.
  const snapshot = (canvas: HTMLCanvasElement) => {
    const copy = document.createElement('canvas');
    copy.width = canvas.width;
    copy.height = canvas.height;
    copy.getContext('2d')?.drawImage(canvas, 0, 0);
    return copy;
  };

  const paint = (canvas: HTMLCanvasElement, img: HTMLImageElement | HTMLCanvasElement) => {
    const ctx = canvas.getContext('2d');
    const width = img instanceof HTMLImageElement ? img.naturalWidth : img.width;
    const height = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
    if (!ctx || !width || !height) return;
    const ratio = Math.min(canvas.width / width, canvas.height / height);
    const w = width * ratio, h = height * ratio;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
    ctx.restore();
  };

  const sizeCanvas = (canvas: HTMLCanvasElement, force = false) => {
    const rect = canvas.getBoundingClientRect();
    const scale = window.devicePixelRatio || 1;
    const width = Math.max(1, Math.round(rect.width * scale));
    const height = Math.max(1, Math.round(rect.height * scale));
    if (!force && canvas.dataset.initialized && canvas.width === width && canvas.height === height) return;
    if (!force && drawing.current !== null) original.current = snapshot(canvas);
    canvas.width = width;
    canvas.height = height;
    canvas.dataset.initialized = 'true';
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.strokeStyle = ctx.fillStyle = '#000000';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (original.current) paint(canvas, original.current);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // Do not resize or clear the canvas after its own drawing changes.
    if (canvas.dataset.initialized && emitted.current === (value || '')) return;
    let cancelled = false;
    original.current = null;
    sizeCanvas(canvas, true);
    setLoadError(false);
    setIsEmpty(!value);
    setLoadingImage(!!value);
    if (value) {
      const img = new Image();
      if (!value.startsWith('data:')) img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (cancelled) return;
        original.current = img;
        sizeCanvas(canvas, true);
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

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => sizeCanvas(canvas);
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    window.addEventListener('resize', resize);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, []);

  const point = (canvas: HTMLCanvasElement, e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = canvas.getBoundingClientRect();
    const scale = canvas.getContext('2d')?.getTransform().a || 1;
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
    original.current = snapshot(canvas);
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
    original.current = null;
    setIsEmpty(true); setLoadError(false); setLoadingImage(false);
    onChange(''); onClear?.();
  };

  return (
    <div className={cn("w-full", expanded && "flex flex-col flex-1 min-h-0")}>
      {label && (
        <label className="block text-xs md:text-sm font-medium text-gray-700 mb-1">
          {label}
          {required && <span className="text-red-500 ml-1">*</span>}
        </label>
      )}
      
      <div className={cn("relative", expanded && "flex-1 min-h-0 overflow-hidden")}>
        <canvas
          ref={canvasRef}
          onPointerDown={startDrawing}
          onPointerMove={draw}
          onPointerUp={stopDrawing}
          onPointerCancel={stopDrawing}
          onLostPointerCapture={stopDrawing}
          className={cn(
            'w-full border-2 border-dashed rounded-lg bg-white cursor-crosshair touch-none',
            expanded ? 'absolute inset-0 block h-full' : 'h-32 md:h-40',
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

        {!expanded && !isEmpty && !loadingImage && (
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
      
      {!expanded && !isEmpty && !loadingImage && !loadError && (
        <p className="mt-1 text-xs text-green-600">
          ✓ Signature captured
        </p>
      )}
    </div>
  );
}

function useMediaQuery(query: string) {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const update = () => setMatches(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, [query]);
  return matches;
}

export default function SignaturePad(props: SignaturePadProps) {
  const mobile = useMediaQuery('(pointer: coarse), (max-width: 767px)');
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [revision, setRevision] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKey);
      trigger.current?.focus();
    };
  }, [open]);

  function begin() {
    setDraft(props.value || '');
    setRevision(0);
    setOpen(true);
  }
  function finish() {
    if (draft !== (props.value || '')) {
      props.onChange(draft);
      if (!draft) props.onClear?.();
    }
    setOpen(false);
  }
  function restart() {
    setDraft('');
    setRevision(value => value + 1);
  }

  if (!mobile && !open) return <SignatureCanvas {...props} />;

  return (
    <div className="w-full">
      {props.label && <p className="text-xs md:text-sm font-medium text-gray-700 mb-2">{props.label}{props.required && <span className="text-red-500 ml-1">*</span>}</p>}
      <button ref={trigger} type="button" onClick={begin}
        className="w-full flex items-center justify-center gap-2 min-h-12 border border-gray-300 rounded-lg bg-white text-sm font-medium text-gray-800 hover:bg-gray-50">
        <PenLine className="w-5 h-5" aria-hidden="true" />
        {props.value ? 'View / Sign again' : 'Capture signature'}
      </button>
      {props.value && <p className="text-xs text-green-700 mt-1 flex items-center gap-1"><Check className="w-4 h-4" aria-hidden="true" />Signature captured</p>}
      {props.error && <p className="mt-1 text-sm text-red-600">{props.error}</p>}
      {open && createPortal(
        <div role="dialog" aria-modal="true" aria-label="Customer signature"
          className="fixed inset-0 z-[100] bg-white flex flex-col gap-2"
          style={{ paddingTop: 'max(8px, env(safe-area-inset-top))', paddingBottom: 'max(8px, env(safe-area-inset-bottom))', paddingLeft: 'max(12px, env(safe-area-inset-left))', paddingRight: 'max(12px, env(safe-area-inset-right))' }}>
          <div className="flex items-center justify-between shrink-0 gap-2">
            <h2 className="text-sm font-semibold text-gray-900">Customer Signature</h2>
            <button type="button" ref={closeButton} onClick={() => setOpen(false)} aria-label="Close without saving"
              className="flex items-center justify-center min-w-11 min-h-11 rounded-lg border border-gray-200 text-gray-700"><X className="w-5 h-5" /></button>
          </div>
          <SignatureCanvas expanded key={revision} value={draft} onChange={setDraft} />
          <div className="flex justify-between gap-3 shrink-0">
            <button type="button" onClick={restart} className="inline-flex items-center gap-2 px-4 min-h-11 rounded-lg border border-gray-300 font-medium text-sm text-gray-700">
              <RotateCcw className="w-4 h-4" /> Clear / Try again
            </button>
            <button type="button" onClick={finish} className="inline-flex items-center gap-2 px-6 min-h-11 rounded-lg bg-primary-600 text-white font-semibold text-sm">
              <Check className="w-5 h-5" /> Done
            </button>
          </div>
        </div>, document.body)}
    </div>
  );
}
