import { useEffect, useId, useRef } from 'react';
import {
  Box,
  Cpu,
  Download,
  Image as ImageIcon,
  Layers,
  PenTool,
  RotateCw,
  Sparkles,
  Waves,
  X,
} from 'lucide-react';
import { BrandLogo, BrandWordmark } from './BrandLogo';

interface PromoBrochureDialogProps {
  open: boolean;
  onClose: () => void;
  onPluckDemo: () => void;
}

const FEATURES = [
  {
    icon: Waves,
    accent: 'bg-blue-50 text-blue-600 border-blue-200',
    title: 'Spring-Physics Flexible Wires',
    badge: 'No Grid Snap',
    description:
      'Connectors behave like live elastic cables—natural gravity sag, port-normal tangents, sub-pixel draping, and smooth reflow as objects move or spin.',
  },
  {
    icon: ImageIcon,
    accent: 'bg-indigo-50 text-indigo-600 border-indigo-200',
    title: 'Shape-Masked Images',
    badge: 'Path2D Clip',
    description:
      'Drop any photo onto a rectangle, circle, or closed ink loop. Images auto-clip to the exact silhouette and adapt live as you resize or reshape.',
  },
  {
    icon: Layers,
    accent: 'bg-sky-50 text-sky-600 border-sky-200',
    title: 'Objects Inside Objects',
    badge: 'True Nesting',
    description:
      'Drop objects inside containers to group workflows. Nested objects keep their own independent size, shape, and orientation when parents resize.',
  },
  {
    icon: PenTool,
    accent: 'bg-emerald-50 text-emerald-600 border-emerald-200',
    title: 'iPen Ink + Edge Correction',
    badge: 'Auto-Clean',
    description:
      'Sketch fluid curves with real-time stabilization. Toggle Edge Fix to turn rough strokes into crisp lines, circles, boxes—or keep raw ink.',
  },
  {
    icon: RotateCw,
    accent: 'bg-amber-50 text-amber-600 border-amber-200',
    title: 'Precision & Edge Labels',
    badge: 'Max 50% Edge',
    description:
      'Objects snap to grid (hold Alt for free move), rotate at fixed or arbitrary angles, adjust BG opacity, and drag labels up to 50% past any edge.',
  },
  {
    icon: Download,
    accent: 'bg-violet-50 text-violet-600 border-violet-200',
    title: 'Pro Export & Auto-Save',
    badge: 'PNG · WebP · JSON',
    description:
      'Export the full canvas, selected objects, or a custom dragged crop area in high-DPI PNG/WebP, copy PNG to clipboard, and persist locally in IndexedDB.',
  },
];

const SHORTCUTS = [
  { keys: 'P', label: 'iPen Draw' },
  { keys: 'V', label: 'Select' },
  { keys: 'Space + Drag', label: 'Pan' },
  { keys: 'Alt + Drag', label: 'Bypass Grid' },
  { keys: '[ / ]', label: 'Rotate ±45°' },
  { keys: 'Drag Ports', label: 'Flex Wire' },
  { keys: 'Drag Label', label: 'Edge Tag' },
  { keys: 'Double-Click', label: 'Reset Wire / Label / Angle' },
];

export function PromoBrochureDialog({
  open,
  onClose,
  onPluckDemo,
}: PromoBrochureDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      if (open) onClose();
    };

    dialog.addEventListener('close', handleClose);
    return () => dialog.removeEventListener('close', handleClose);
  }, [open, onClose]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };

    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
    };

    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby={titleId}
      className="brochure-modal m-auto w-[min(95vw,860px)] max-h-[90dvh] rounded-3xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl overflow-hidden"
    >
      {/* Scrollable Brochure Body */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {/* Hero Spread */}
        <section className="relative overflow-hidden bg-gradient-to-br from-slate-950 via-blue-950 to-indigo-950 text-white px-6 py-7 sm:px-8 sm:py-8">
          {/* Subtle decorative dot matrix */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 opacity-20"
            style={{
              backgroundImage: 'radial-gradient(#93c5fd 1px, transparent 1px)',
              backgroundSize: '18px 18px',
            }}
          />

          <button
            type="button"
            aria-label="Close brochure"
            onClick={() => dialogRef.current?.close()}
            className="absolute top-4 right-4 z-10 h-8 w-8 rounded-full bg-white/10 hover:bg-white/20 text-white/90 flex items-center justify-center cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>

          <div className="relative z-10 grid grid-cols-1 md:grid-cols-[1.25fr_1fr] gap-6 items-center">
            <div className="space-y-3.5">
              <div className="inline-flex items-center gap-2.5">
                <BrandLogo className="w-9 h-9 shadow-lg rounded-xl" />
                <span className="text-xl">
                  <BrandWordmark dark />
                </span>
                <span className="px-2.5 py-0.5 rounded-full bg-blue-500/20 border border-blue-400/30 text-[10.5px] font-semibold tracking-wide text-sky-200 uppercase">
                  UI Middleware
                </span>
              </div>

              <h1
                id={titleId}
                className="text-2xl sm:text-[28px] font-bold leading-tight tracking-tight text-white"
              >
                Where Shapes, Ink &amp; Live Flexible Wires Come Alive.
              </h1>

              <p className="text-xs sm:text-[13px] leading-relaxed text-slate-300 max-w-md">
                A zero-dependency HTML5 Canvas 2D engine paired with an intuitive studio UI—engineered for fluid diagramming, shape-masked media, independent nested containers, and tactile spring-physics cables.
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-sky-200">
                <span className="px-2.5 py-1 rounded-lg bg-white/10 border border-white/10 font-medium">
                  60fps Canvas 2D Core
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-white/10 border border-white/10 font-medium">
                  Framework-Agnostic Engine
                </span>
                <span className="px-2.5 py-1 rounded-lg bg-white/10 border border-white/10 font-medium">
                  IndexedDB + PNG/WebP
                </span>
              </div>
            </div>

            {/* Illustrated Miniature Canvas Showcase */}
            <div className="relative rounded-2xl border border-white/15 bg-slate-900/70 backdrop-blur-sm p-3 shadow-inner">
              <svg
                viewBox="0 0 320 200"
                className="w-full h-auto block"
                role="img"
                aria-label="Illustration of canvasC masked image orb, nested container, iPen ink wave, and glowing flexible wires"
              >
                <defs>
                  <linearGradient id="brochure-orb" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#38bdf8" />
                    <stop offset="100%" stopColor="#a855f7" />
                  </linearGradient>
                  <linearGradient id="brochure-wire1" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#38bdf8" />
                    <stop offset="100%" stopColor="#818cf8" />
                  </linearGradient>
                </defs>

                {/* Masked media circle */}
                <circle cx="52" cy="76" r="32" fill="url(#brochure-orb)" stroke="#e0f2fe" strokeWidth="2.5" />
                <circle cx="62" cy="64" r="7" fill="#fde047" opacity="0.9" />
                <path d="M24 88 Q42 70 58 84 T82 80 A32 32 0 0 1 24 88 Z" fill="#0f172a" opacity="0.45" />
                <rect x="26" y="100" width="52" height="16" rx="8" fill="#ffffff" />
                <text x="52" y="111" textAnchor="middle" fontSize="8" fontWeight="700" fill="#0f172a">
                  Masked
                </text>

                {/* Nested container */}
                <rect
                  x="136"
                  y="24"
                  width="156"
                  height="118"
                  rx="14"
                  fill="#1e3a8a"
                  fillOpacity="0.45"
                  stroke="#60a5fa"
                  strokeWidth="2"
                />
                {/* Edge-straddling label on top border */}
                <rect x="176" y="15" width="76" height="17" rx="8.5" fill="#ffffff" />
                <text x="214" y="26.5" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#0f172a">
                  Container
                </text>

                {/* Nested child rect & circle */}
                <rect
                  x="154"
                  y="48"
                  width="58"
                  height="38"
                  rx="8"
                  fill="#ffffff"
                  stroke="#38bdf8"
                  strokeWidth="2"
                />
                <text x="183" y="70" textAnchor="middle" fontSize="8" fontWeight="700" fill="#1e293b">
                  Node A
                </text>
                <circle cx="252" cy="100" r="24" fill="#fef3c7" stroke="#f59e0b" strokeWidth="2" />
                <text x="252" y="103" textAnchor="middle" fontSize="8" fontWeight="700" fill="#92400e">
                  Orb B
                </text>

                {/* iPen ink stroke */}
                <path
                  d="M 36 164 Q 78 136, 118 164 T 198 160"
                  fill="none"
                  stroke="#34d399"
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
                <circle cx="198" cy="160" r="3.5" fill="#34d399" />

                {/* Flexible sagging Bezier wires */}
                <path
                  d="M 84 76 C 118 76, 118 106, 154 67"
                  fill="none"
                  stroke="url(#brochure-wire1)"
                  strokeWidth="3"
                  strokeLinecap="round"
                />
                <path
                  d="M 212 67 C 245 67, 252 60, 252 76"
                  fill="none"
                  stroke="#f472b6"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                {/* Port dots */}
                <circle cx="84" cy="76" r="4" fill="#38bdf8" stroke="#ffffff" strokeWidth="1.5" />
                <circle cx="154" cy="67" r="4" fill="#818cf8" stroke="#ffffff" strokeWidth="1.5" />
                <circle cx="212" cy="67" r="3.5" fill="#f472b6" stroke="#ffffff" strokeWidth="1.5" />
                <circle cx="252" cy="76" r="3.5" fill="#f472b6" stroke="#ffffff" strokeWidth="1.5" />
              </svg>
            </div>
          </div>
        </section>

        {/* Feature Bento Grid */}
        <section className="px-6 py-5 sm:px-8 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Core Superpowers
            </h2>
            <span className="text-[11px] text-slate-400">
              Built for diagrams, flow builders &amp; visual canvases
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {FEATURES.map((feat) => {
              const Icon = feat.icon;
              return (
                <article
                  key={feat.title}
                  className="rounded-2xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-2 hover:bg-white hover:shadow-sm transition-all"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div
                      className={`h-8 w-8 rounded-xl border flex items-center justify-center ${feat.accent}`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white border border-slate-200 text-slate-600">
                      {feat.badge}
                    </span>
                  </div>
                  <h3 className="text-xs font-bold text-slate-900">{feat.title}</h3>
                  <p className="text-[11px] leading-relaxed text-slate-600">
                    {feat.description}
                  </p>
                </article>
              );
            })}
          </div>

          {/* Shortcuts & Architecture Strip */}
          <div className="grid grid-cols-1 md:grid-cols-[1.5fr_1fr] gap-3 pt-1">
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 space-y-2">
              <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                <Box className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                <span>Quick Gestures &amp; Shortcuts</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {SHORTCUTS.map((s) => (
                  <span
                    key={s.label}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-50 border border-slate-200 text-[10.5px] text-slate-700"
                  >
                    <kbd className="font-mono font-semibold text-blue-700">{s.keys}</kbd>
                    <span className="text-slate-500">{s.label}</span>
                  </span>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-3.5 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-blue-950">
                <Cpu className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                <span>Middleware Ready</span>
              </div>
              <p className="text-[11px] leading-relaxed text-blue-900/80">
                The <code className="font-mono font-semibold">src/engine/</code> core has zero UI-framework dependencies—mount <code className="font-mono font-semibold">CanvasMiddleware</code> anywhere with your own persistence adapter.
              </p>
            </div>
          </div>
        </section>
      </div>

      {/* Footer CTAs */}
      <div className="shrink-0 px-6 py-3 border-t border-slate-100 bg-slate-50/90 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-[11px] text-slate-500">
          <BrandWordmark /> · Press <kbd className="px-1 py-0.5 rounded bg-white border border-slate-200 font-mono text-[10px]">Esc</kbd> anytime to close
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onPluckDemo}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-blue-200 bg-blue-50 hover:bg-blue-100 text-blue-700 font-semibold cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            Pluck Live Wires
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => dialogRef.current?.close()}
            className="px-4 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold shadow-2xs cursor-pointer"
          >
            Start Creating
          </button>
        </div>
      </div>
    </dialog>
  );
}
