import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Circle,
  Crop,
  Download,
  Grid3x3,
  Hand,
  HelpCircle,
  Magnet,
  MousePointer2,
  PenTool,
  Redo2,
  RotateCcw,
  Square,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import type { CanvasMiddleware, EngineSnapshot, ToolMode } from '../engine';
import { BrandLogo, BrandWordmark } from './BrandLogo';

interface TopToolbarProps {
  engine: CanvasMiddleware;
  snapshot: EngineSnapshot;
  onOpenExport: () => void;
  onOpenHelp: () => void;
}

const GRID_SIZES = [10, 20, 40];

function ToolbarTip({ text, align = 'center' }: { text: string; align?: 'center' | 'right' }) {
  return (
    <span
      role="tooltip"
      className={`pointer-events-none absolute top-full mt-2 px-2 py-1 rounded-md bg-slate-900 text-white text-[11px] font-medium whitespace-nowrap shadow-md opacity-0 invisible group-hover:opacity-100 group-hover:visible group-focus-visible:opacity-100 group-focus-visible:visible transition-opacity z-40 ${
        align === 'right' ? 'right-0' : 'left-1/2 -translate-x-1/2'
      }`}
    >
      {text}
    </span>
  );
}

export function TopToolbar({
  engine,
  snapshot,
  onOpenExport,
  onOpenHelp,
}: TopToolbarProps) {
  const toolbarRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [statusMessage, setStatusMessage] = useState('');

  // Roving-tabindex fallback ONLY when native focusgroup is unsupported
  useEffect(() => {
    const bar = toolbarRef.current;
    if (!bar) return;
    if ('focusGroup' in HTMLElement.prototype) return;

    const getItems = () =>
      Array.from(bar.querySelectorAll<HTMLButtonElement>('button[type="button"]'));

    const items = getItems();
    items.forEach((btn, idx) => {
      btn.tabIndex = idx === 0 ? 0 : -1;
    });

    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || target.tagName !== 'BUTTON') return;
      for (const btn of getItems()) {
        btn.tabIndex = btn === target ? 0 : -1;
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const currentItems = getItems();
      const active = document.activeElement as HTMLButtonElement | null;
      const idx = active ? currentItems.indexOf(active) : -1;
      if (idx === -1) return;

      const rtl = getComputedStyle(bar).direction === 'rtl';
      let nextIdx: number | null = null;

      if (e.key === 'ArrowRight') {
        nextIdx = (idx + (rtl ? -1 : 1) + currentItems.length) % currentItems.length;
      } else if (e.key === 'ArrowLeft') {
        nextIdx = (idx + (rtl ? 1 : -1) + currentItems.length) % currentItems.length;
      } else if (e.key === 'Home') {
        nextIdx = 0;
      } else if (e.key === 'End') {
        nextIdx = currentItems.length - 1;
      }

      if (nextIdx !== null) {
        e.preventDefault();
        currentItems.forEach((b, i) => {
          b.tabIndex = i === nextIdx ? 0 : -1;
        });
        currentItems[nextIdx]?.focus();
      }
    };

    bar.addEventListener('focusin', onFocusIn);
    bar.addEventListener('keydown', onKeyDown);
    return () => {
      bar.removeEventListener('focusin', onFocusIn);
      bar.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const announce = (msg: string) => {
    setStatusMessage('');
    requestAnimationFrame(() => setStatusMessage(msg));
  };

  const handleImport = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      engine.fromJSON(text);
      engine.zoomToFit(72);
      announce('Diagram imported from JSON');
    } catch {
      announce('Failed to import JSON file');
    }
  };

  const cycleGridSize = () => {
    const current = snapshot.document.grid.size;
    const idx = GRID_SIZES.indexOf(current);
    const next = GRID_SIZES[(idx + 1) % GRID_SIZES.length];
    engine.setGridConfig({ size: next });
    announce(`Grid spacing set to ${next} pixels`);
  };

  const tools: Array<{ mode: ToolMode; label: string; icon: typeof MousePointer2; tip: string }> = [
    { mode: 'select', label: 'Select tool', icon: MousePointer2, tip: 'Select & Move (V)' },
    { mode: 'pan', label: 'Pan tool', icon: Hand, tip: 'Pan Canvas (Space + Drag)' },
    { mode: 'rect', label: 'Draw rectangle', icon: Square, tip: 'Draw Rectangle' },
    { mode: 'circle', label: 'Draw circle', icon: Circle, tip: 'Draw Circle' },
    { mode: 'freehand', label: 'Freehand pen tool', icon: PenTool, tip: 'Freehand Draw (P)' },
  ];

  const persistenceLabel =
    snapshot.persistenceStatus === 'saving'
      ? 'Saving…'
      : snapshot.persistenceStatus === 'saved'
        ? 'Saved locally'
        : snapshot.persistenceStatus === 'error'
          ? 'Save failed'
          : 'Ready';

  return (
    <header className="h-13 shrink-0 bg-white border-b border-slate-200 px-3 flex items-center justify-between gap-3 z-30">
      {/* Brand */}
      <div className="flex items-center gap-2.5 min-w-0">
        <BrandLogo className="w-8 h-8 shrink-0 shadow-xs rounded-lg" />
        <div className="leading-tight hidden sm:block">
          <div className="text-sm">
            <BrandWordmark />
          </div>
          <div className="text-[11px] text-slate-500">Flexible Canvas Middleware</div>
        </div>
      </div>

      {/* Main Accessible Toolbar (Icon-only with hover text) */}
      <div
        ref={toolbarRef}
        role="toolbar"
        {...({ focusgroup: 'toolbar wrap' } as Record<string, string>)}
        aria-label="Canvas editor tools"
        aria-controls="canvas-viewport"
        className="flex items-center gap-1.5 bg-slate-50/90 border border-slate-200 rounded-xl px-1.5 py-1 shadow-2xs"
      >
        {/* Mode Tools */}
        <div role="group" aria-label="Drawing tools" className="flex items-center gap-1">
          {tools.map((t) => {
            const Icon = t.icon;
            const active = snapshot.tool === t.mode;
            return (
              <button
                key={t.mode}
                type="button"
                aria-pressed={active}
                aria-label={t.tip}
                onClick={() => engine.setTool(t.mode)}
                className="relative group h-8 w-8 rounded-lg flex items-center justify-center text-slate-700 cursor-pointer"
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
                <ToolbarTip text={t.tip} />
              </button>
            );
          })}
        </div>

        <span
          role="separator"
          aria-orientation="vertical"
          className="h-5 w-px bg-slate-200 mx-0.5"
        />

        {/* History */}
        <div role="group" aria-label="History" className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Undo (Ctrl/Cmd+Z)"
            aria-disabled={!snapshot.canUndo}
            onClick={() => {
              if (!snapshot.canUndo) return;
              engine.undo();
            }}
            className="relative group h-8 w-8 rounded-lg flex items-center justify-center text-slate-700 cursor-pointer"
          >
            <Undo2 className="w-4 h-4" aria-hidden="true" />
            <ToolbarTip text="Undo (Ctrl/Cmd+Z)" />
          </button>
          <button
            type="button"
            aria-label="Redo (Ctrl/Cmd+Shift+Z)"
            aria-disabled={!snapshot.canRedo}
            onClick={() => {
              if (!snapshot.canRedo) return;
              engine.redo();
            }}
            className="relative group h-8 w-8 rounded-lg flex items-center justify-center text-slate-700 cursor-pointer"
          >
            <Redo2 className="w-4 h-4" aria-hidden="true" />
            <ToolbarTip text="Redo (Ctrl/Cmd+Shift+Z)" />
          </button>
        </div>

        <span
          role="separator"
          aria-orientation="vertical"
          className="h-5 w-px bg-slate-200 mx-0.5"
        />

        {/* Grid Controls (Objects snap; wires stay free) */}
        <div role="group" aria-label="Grid and snapping" className="flex items-center gap-1">
          <button
            type="button"
            aria-pressed={snapshot.document.grid.enabled}
            aria-label="Show/Hide Grid"
            onClick={() =>
              engine.setGridConfig({ enabled: !snapshot.document.grid.enabled })
            }
            className="relative group h-8 w-8 rounded-lg flex items-center justify-center text-slate-700 cursor-pointer"
          >
            <Grid3x3 className="w-4 h-4" aria-hidden="true" />
            <ToolbarTip text="Show/Hide Grid" />
          </button>
          <button
            type="button"
            aria-pressed={snapshot.document.grid.snap}
            aria-label="Snap Objects to Grid (Connectors remain free)"
            onClick={() => engine.setGridConfig({ snap: !snapshot.document.grid.snap })}
            className="relative group h-8 w-8 rounded-lg flex items-center justify-center text-slate-700 cursor-pointer"
          >
            <Magnet className="w-4 h-4" aria-hidden="true" />
            <ToolbarTip text="Snap Objects to Grid" />
          </button>
          <button
            type="button"
            aria-label={`Grid spacing ${snapshot.document.grid.size} pixels, click to cycle`}
            onClick={cycleGridSize}
            className="relative group h-8 px-2 rounded-lg text-xs font-mono font-medium text-slate-600 cursor-pointer"
          >
            <span>{snapshot.document.grid.size}px</span>
            <ToolbarTip text="Cycle Grid Size (10 / 20 / 40px)" />
          </button>
        </div>

        <span
          role="separator"
          aria-orientation="vertical"
          className="h-5 w-px bg-slate-200 mx-0.5"
        />

        {/* File & Export Actions */}
        <div role="group" aria-label="Document and export actions" className="flex items-center gap-1">
          <button
            type="button"
            aria-pressed={snapshot.tool === 'exportArea'}
            aria-label="Select Area to Export (PNG / WebP)"
            onClick={() =>
              engine.setTool(snapshot.tool === 'exportArea' ? 'select' : 'exportArea')
            }
            className="relative group h-8 w-8 rounded-lg flex items-center justify-center text-slate-700 cursor-pointer"
          >
            <Crop className="w-4 h-4" aria-hidden="true" />
            <ToolbarTip text="Select Area to Export" />
          </button>
          <button
            type="button"
            aria-label="Export / Save As (PNG, WebP, JSON)"
            onClick={onOpenExport}
            className="relative group h-8 w-8 rounded-lg flex items-center justify-center text-slate-700 cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <ToolbarTip text="Export / Save As (PNG, WebP, JSON)" />
          </button>
          <button
            type="button"
            aria-label="Import Diagram JSON"
            onClick={() => fileInputRef.current?.click()}
            className="relative group h-8 w-8 rounded-lg flex items-center justify-center text-slate-700 cursor-pointer"
          >
            <Upload className="w-4 h-4" aria-hidden="true" />
            <ToolbarTip text="Import JSON" />
          </button>
          <button
            type="button"
            aria-label="Reset to Demo Diagram"
            onClick={() => {
              engine.resetToStarter();
              announce('Demo diagram restored');
            }}
            className="relative group h-8 w-8 rounded-lg flex items-center justify-center text-slate-700 cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            <ToolbarTip text="Reset Demo Diagram" />
          </button>
          <button
            type="button"
            aria-label="Clear Canvas"
            onClick={() => {
              engine.clearCanvas();
              announce('Canvas cleared');
            }}
            className="relative group h-8 w-8 rounded-lg flex items-center justify-center text-rose-600 cursor-pointer"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />
            <ToolbarTip text="Clear Canvas" align="right" />
          </button>
        </div>
      </div>

      {/* Help Brochure + Persistence Status Dot */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label="About canvasC & Feature Brochure"
          onClick={onOpenHelp}
          className="relative group h-8 w-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-600 hover:text-blue-600 cursor-pointer transition-colors"
        >
          <HelpCircle className="w-4 h-4" aria-hidden="true" />
          <ToolbarTip text="About canvasC & Brochure" align="right" />
        </button>

        <div
          role="status"
          aria-label={persistenceLabel}
          tabIndex={0}
          className="relative group h-8 w-8 rounded-lg flex items-center justify-center cursor-default"
        >
          <span
            className={`inline-block w-2.5 h-2.5 rounded-full ring-2 ring-white shadow-2xs ${
              snapshot.persistenceStatus === 'saving'
                ? 'bg-amber-400 animate-pulse'
                : snapshot.persistenceStatus === 'error'
                  ? 'bg-rose-500'
                  : 'bg-emerald-500'
            }`}
          />
          <ToolbarTip text={persistenceLabel} align="right" />
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={handleImport}
      />

      {/* Live region outside the toolbar for screen reader feedback */}
      <p role="status" className="sr-only">
        {statusMessage}
      </p>
    </header>
  );
}
