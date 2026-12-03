import { useEffect, useState } from 'react';
import { Crop, PenTool, Wand2, X } from 'lucide-react';
import type { ExportScope, Rect } from './engine';
import { CanvasHud } from './ui/CanvasHud';
import { ExportDialog } from './ui/ExportDialog';
import { LeftPalette } from './ui/LeftPalette';
import { PromoBrochureDialog } from './ui/PromoBrochureDialog';
import { RightInspector } from './ui/RightInspector';
import { TopToolbar } from './ui/TopToolbar';
import { useCanvasEngine } from './ui/useCanvasEngine';

export function App() {
  const { canvasRef, engine, snapshot } = useCanvasEngine();
  const [paletteCollapsed, setPaletteCollapsed] = useState(false);
  const [inspectorCollapsed, setInspectorCollapsed] = useState(false);
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [exportInitialScope, setExportInitialScope] = useState<ExportScope>('full');
  const [exportAreaRect, setExportAreaRect] = useState<Rect | null>(null);
  const [brochureOpen, setBrochureOpen] = useState(false);

  useEffect(() => {
    return engine.on('exportAreaSelected', (rect) => {
      setExportAreaRect(rect);
      setExportInitialScope('area');
      setExportDialogOpen(true);
    });
  }, [engine]);

  return (
    <div className="h-dvh w-screen overflow-hidden flex flex-col bg-slate-50 text-slate-900">
      <TopToolbar
        engine={engine}
        snapshot={snapshot}
        onOpenExport={() => {
          setExportInitialScope('full');
          setExportDialogOpen(true);
        }}
        onOpenHelp={() => setBrochureOpen(true)}
      />

      <div className="flex-1 min-h-0 flex overflow-hidden">
        <LeftPalette
          engine={engine}
          snapshot={snapshot}
          collapsed={paletteCollapsed}
          onToggleCollapse={() => setPaletteCollapsed((v) => !v)}
        />

        <main className="relative flex-1 min-w-0 min-h-0 overflow-hidden bg-slate-50">
          {snapshot.tool === 'freehand' && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center gap-2.5 bg-white/95 backdrop-blur-sm border border-slate-200 text-slate-800 text-xs px-3 py-1.5 rounded-full shadow-lg">
              <div className="flex items-center gap-1.5 font-semibold text-slate-700 pr-1 border-r border-slate-200">
                <PenTool className="w-3.5 h-3.5 text-blue-600" />
                <span>iPen</span>
              </div>

              {/* Ink color swatches */}
              <div className="flex items-center gap-1">
                {['#1e293b', '#2563eb', '#4f46e5', '#0f766e', '#d97706', '#dc2626'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Pen color ${c}`}
                    onClick={() => engine.setFreehandConfig({ strokeColor: c })}
                    className={`w-4.5 h-4.5 rounded-full border cursor-pointer ${
                      snapshot.freehandConfig.strokeColor.toLowerCase() === c
                        ? 'ring-2 ring-blue-600 ring-offset-1 border-white'
                        : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>

              <span className="h-4 w-px bg-slate-200" />

              {/* Stroke Width */}
              <div className="flex items-center gap-1">
                {[2, 3.5, 6].map((w) => (
                  <button
                    key={w}
                    type="button"
                    aria-label={`Pen thickness ${w}px`}
                    onClick={() => engine.setFreehandConfig({ strokeWidth: w })}
                    className={`h-6 w-6 rounded-full flex items-center justify-center cursor-pointer ${
                      Math.abs(snapshot.freehandConfig.strokeWidth - w) < 0.25
                        ? 'bg-blue-50 ring-1 ring-blue-600'
                        : 'hover:bg-slate-100'
                    }`}
                  >
                    <span
                      className="rounded-full bg-slate-800 block"
                      style={{ width: `${Math.min(12, w * 2)}px`, height: `${Math.min(12, w * 2)}px` }}
                    />
                  </button>
                ))}
              </div>

              <span className="h-4 w-px bg-slate-200" />

              {/* Smoothness */}
              <label className="hidden sm:flex items-center gap-1.5 text-[11px] text-slate-600">
                <span>Smooth</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={Math.round(snapshot.freehandConfig.smoothness * 100)}
                  onChange={(e) =>
                    engine.setFreehandConfig({ smoothness: Number(e.target.value) / 100 })
                  }
                  className="w-16 accent-blue-600"
                />
              </label>

              {/* Edge Correction Option */}
              <button
                type="button"
                aria-pressed={snapshot.freehandConfig.edgeCorrection}
                onClick={() =>
                  engine.setFreehandConfig({
                    edgeCorrection: !snapshot.freehandConfig.edgeCorrection,
                  })
                }
                className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer transition-colors ${
                  snapshot.freehandConfig.edgeCorrection
                    ? 'bg-blue-50 border-blue-300 text-blue-700'
                    : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                }`}
              >
                <Wand2 className="w-3 h-3" />
                <span>Edge Fix: {snapshot.freehandConfig.edgeCorrection ? 'On' : 'Off'}</span>
              </button>

              <button
                type="button"
                onClick={() => engine.setTool('select')}
                className="px-2.5 py-1 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-medium cursor-pointer"
              >
                Done
              </button>
            </div>
          )}

          {snapshot.tool === 'exportArea' && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5 bg-slate-900/95 text-white text-xs font-medium px-3.5 py-2 rounded-full shadow-lg">
              <Crop className="w-3.5 h-3.5 text-blue-400" />
              <span>Drag on the canvas to select an area to export (PNG / WebP)</span>
              <button
                type="button"
                aria-label="Cancel area export"
                onClick={() => engine.setTool('select')}
                className="ml-1 px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-[11px] flex items-center gap-1 cursor-pointer"
              >
                <X className="w-3 h-3" />
                Cancel
              </button>
            </div>
          )}

          <canvas
            id="canvas-viewport"
            ref={canvasRef}
            aria-label="Interactive diagram canvas"
            className="canvas-surface block w-full h-full"
          />
          <CanvasHud engine={engine} snapshot={snapshot} />
        </main>

        <RightInspector
          engine={engine}
          snapshot={snapshot}
          collapsed={inspectorCollapsed}
          onToggleCollapse={() => setInspectorCollapsed((v) => !v)}
        />
      </div>

      <ExportDialog
        open={exportDialogOpen}
        initialScope={exportInitialScope}
        areaRect={exportAreaRect}
        engine={engine}
        snapshot={snapshot}
        onClose={() => setExportDialogOpen(false)}
        onStartSelectArea={() => {
          setExportDialogOpen(false);
          engine.setTool('exportArea');
        }}
      />

      <PromoBrochureDialog
        open={brochureOpen}
        onClose={() => setBrochureOpen(false)}
        onPluckDemo={() => {
          setBrochureOpen(false);
          engine.pluckAllWires();
        }}
      />
    </div>
  );
}

export default App;
