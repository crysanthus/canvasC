import { Maximize2, Minus, Plus } from 'lucide-react';
import type { CanvasMiddleware, EngineSnapshot } from '../engine';

interface CanvasHudProps {
  engine: CanvasMiddleware;
  snapshot: EngineSnapshot;
}

export function CanvasHud({ engine, snapshot }: CanvasHudProps) {
  const zoomPercent = Math.round(snapshot.viewport.zoom * 100);

  return (
    <div className="absolute bottom-4 right-4 flex items-center gap-2 z-10 pointer-events-none">
      <div className="pointer-events-auto hidden md:flex items-center gap-2 bg-white/95 backdrop-blur-sm border border-slate-200 rounded-full px-3 py-1.5 shadow-sm text-[11px] text-slate-600">
        <span>
          Objects:{' '}
          <strong className="text-slate-800">
            {snapshot.document.grid.snap
              ? `Snap ${snapshot.document.grid.size}px`
              : 'Free'}
          </strong>
        </span>
        <span className="text-slate-300">·</span>
        <span>
          Wires: <strong className="text-blue-700">Free</strong>
        </span>
      </div>

      <div className="pointer-events-auto flex items-center bg-white/95 backdrop-blur-sm border border-slate-200 rounded-full p-1 shadow-sm">
        <button
          type="button"
          onClick={() => engine.zoomOut()}
          title="Zoom Out"
          aria-label="Zoom Out"
          className="h-7 w-7 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => engine.zoomTo(1)}
          title="Reset Zoom to 100%"
          aria-label={`Zoom ${zoomPercent} percent, click to reset`}
          className="px-2 h-7 rounded-full hover:bg-slate-100 text-xs font-mono font-medium text-slate-700 cursor-pointer"
        >
          {zoomPercent}%
        </button>
        <button
          type="button"
          onClick={() => engine.zoomIn()}
          title="Zoom In"
          aria-label="Zoom In"
          className="h-7 w-7 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
        <span className="h-4 w-px bg-slate-200 mx-0.5" />
        <button
          type="button"
          onClick={() => engine.zoomToFit(72)}
          title="Fit Diagram to View"
          aria-label="Fit Diagram to View"
          className="h-7 w-7 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
