import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  ArrowDownToLine,
  ArrowUpToLine,
  Circle,
  Copy,
  ImagePlus,
  Layers,
  PanelRightClose,
  PanelRightOpen,
  PenTool,
  RotateCcw,
  RotateCw,
  Sparkles,
  Square,
  Trash2,
  Unlink,
  Wand2,
  Waves,
} from 'lucide-react';
import {
  fileToOptimizedDataUrl,
  getDirectChildren,
  type CanvasMiddleware,
  type EngineSnapshot,
  type ImageFit,
  type WireArrow,
} from '../engine';

interface RightInspectorProps {
  engine: CanvasMiddleware;
  snapshot: EngineSnapshot;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

const COLOR_SWATCHES = [
  '#ffffff',
  '#eff6ff',
  '#eef2ff',
  '#ecfdf5',
  '#fef3c7',
  '#fce7f3',
  '#f1f5f9',
];

const STROKE_SWATCHES = [
  '#2563eb',
  '#4f46e5',
  '#0284c7',
  '#0f766e',
  '#d97706',
  '#dc2626',
  '#334155',
];

export function RightInspector({
  engine,
  snapshot,
  collapsed,
  onToggleCollapse,
}: RightInspectorProps) {
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const [imageUrlInput, setImageUrlInput] = useState('');

  const selectedNode =
    snapshot.selectedNodeIds.length === 1
      ? snapshot.document.nodes[snapshot.selectedNodeIds[0]] ?? null
      : null;

  const selectedWire = snapshot.selectedWireId
    ? snapshot.document.wires[snapshot.selectedWireId] ?? null
    : null;

  useEffect(() => {
    if (selectedNode?.image?.src && /^https?:\/\//i.test(selectedNode.image.src)) {
      setImageUrlInput(selectedNode.image.src);
    } else {
      setImageUrlInput('');
    }
  }, [selectedNode?.id, selectedNode?.image?.src]);

  const handleImageFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedNode) return;
    try {
      const data = await fileToOptimizedDataUrl(file);
      engine.setNodeImage(selectedNode.id, {
        src: data.src,
        fit: selectedNode.image?.fit ?? 'cover',
        naturalWidth: data.naturalWidth,
        naturalHeight: data.naturalHeight,
      });
    } catch {
      // Ignore invalid image
    }
  };

  const handleApplyImageUrl = () => {
    if (!selectedNode || !imageUrlInput.trim()) return;
    engine.setNodeImage(selectedNode.id, {
      src: imageUrlInput.trim(),
      fit: selectedNode.image?.fit ?? 'cover',
    });
  };

  if (collapsed) {
    return (
      <aside className="w-11 h-full min-h-0 shrink-0 bg-white border-l border-slate-200 flex flex-col items-center py-2.5 gap-2 z-10">
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Expand Inspector"
          aria-label="Expand Inspector"
          className="h-8 w-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer"
        >
          <PanelRightOpen className="w-4 h-4" />
        </button>
      </aside>
    );
  }

  return (
    <aside className="w-72 h-full min-h-0 shrink-0 bg-white border-l border-slate-200 flex flex-col overflow-hidden z-10">
      <div className="h-9 shrink-0 px-3 border-b border-slate-100 flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500 truncate">
          {selectedNode
            ? 'Object Inspector'
            : selectedWire
              ? 'Flexible Wire'
              : snapshot.selectedNodeIds.length > 1
                ? `${snapshot.selectedNodeIds.length} Objects Selected`
                : 'Canvas & Wire Physics'}
        </span>
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Collapse Inspector"
          aria-label="Collapse Inspector"
          className="h-7 w-7 rounded-md hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer shrink-0"
        >
          <PanelRightClose className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-2.5 space-y-2.5 text-xs">
        {/* ------------------------------------------------------------------ */}
        {/* Single Node Inspector                                              */}
        {/* ------------------------------------------------------------------ */}
        {selectedNode && (() => {
          const parent = selectedNode.parentId
            ? snapshot.document.nodes[selectedNode.parentId]
            : null;
          const children = getDirectChildren(snapshot.document, selectedNode.id);

          return (
            <>
              {/* Shape Type Switcher or Freehand Ink Options */}
              {selectedNode.type === 'freehand' ? (
                <section className="space-y-1.5">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                    <PenTool className="w-3.5 h-3.5 text-blue-600" />
                    <span>Freehand Ink</span>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        engine.updateNode(selectedNode.id, {
                          freehandClosed: !selectedNode.freehandClosed,
                          fillOpacity:
                            !selectedNode.freehandClosed && (selectedNode.fillOpacity ?? 0) === 0
                              ? 0.25
                              : selectedNode.fillOpacity,
                        })
                      }
                      className={`py-1.5 px-2 rounded-lg border font-medium cursor-pointer ${
                        selectedNode.freehandClosed
                          ? 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {selectedNode.freehandClosed ? 'Closed Shape' : 'Open Stroke'}
                    </button>
                    <button
                      type="button"
                      disabled={!selectedNode.freehandRawPoints?.length}
                      onClick={() =>
                        engine.toggleFreehandEdgeCorrection(
                          selectedNode.id,
                          !selectedNode.freehandEdgeCorrected
                        )
                      }
                      className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border font-medium cursor-pointer ${
                        selectedNode.freehandEdgeCorrected
                          ? 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Wand2 className="w-3 h-3" />
                      Edge Fix: {selectedNode.freehandEdgeCorrected ? 'On' : 'Off'}
                    </button>
                  </div>
                </section>
              ) : (
                <section className="space-y-1.5">
                  <label className="block font-semibold text-slate-700">Shape</label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => engine.changeNodeShape(selectedNode.id, 'rect')}
                      className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg border font-medium cursor-pointer ${
                        selectedNode.type === 'rect'
                          ? 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Square className="w-3.5 h-3.5" />
                      Rectangle
                    </button>
                    <button
                      type="button"
                      onClick={() => engine.changeNodeShape(selectedNode.id, 'circle')}
                      className={`flex items-center justify-center gap-1.5 py-1.5 rounded-lg border font-medium cursor-pointer ${
                        selectedNode.type === 'circle'
                          ? 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <Circle className="w-3.5 h-3.5" />
                      Circle
                    </button>
                  </div>
                </section>
              )}

              {/* Label */}
              <section className="space-y-1.5">
                <label htmlFor="node-label-input" className="block font-semibold text-slate-700">
                  Label
                </label>
                <input
                  id="node-label-input"
                  type="text"
                  value={selectedNode.label}
                  onChange={(e) =>
                    engine.updateNode(selectedNode.id, { label: e.target.value }, false)
                  }
                  className="w-full px-2.5 py-1 rounded-lg border border-slate-200 text-slate-800 focus:border-blue-500"
                />
                {selectedNode.label.trim().length > 0 && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10.5px] text-slate-500">
                      <span>Label Position</span>
                      <span>Drag on canvas (max 50% edge)</span>
                    </div>
                    <div className="grid grid-cols-4 gap-1">
                      <button
                        type="button"
                        onClick={() =>
                          engine.setNodeLabelPosition(selectedNode.id, { x: 0.5, y: 0 })
                        }
                        className={`py-0.5 rounded-md border text-[10.5px] font-medium cursor-pointer ${
                          selectedNode.labelPos &&
                          Math.abs(selectedNode.labelPos.x - 0.5) < 0.05 &&
                          selectedNode.labelPos.y < 0.05
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        Top
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          engine.setNodeLabelPosition(selectedNode.id, { x: 0.5, y: 0.5 })
                        }
                        className={`py-0.5 rounded-md border text-[10.5px] font-medium cursor-pointer ${
                          selectedNode.labelPos &&
                          Math.abs(selectedNode.labelPos.x - 0.5) < 0.05 &&
                          Math.abs(selectedNode.labelPos.y - 0.5) < 0.05
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        Center
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          engine.setNodeLabelPosition(selectedNode.id, { x: 0.5, y: 1 })
                        }
                        className={`py-0.5 rounded-md border text-[10.5px] font-medium cursor-pointer ${
                          selectedNode.labelPos &&
                          Math.abs(selectedNode.labelPos.x - 0.5) < 0.05 &&
                          selectedNode.labelPos.y > 0.95
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        Bottom
                      </button>
                      <button
                        type="button"
                        onClick={() => engine.resetNodeLabelPosition(selectedNode.id)}
                        className="py-0.5 rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 text-[10.5px] font-medium cursor-pointer"
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Geometry */}
              <section className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700">Dimensions</span>
                  <span className="text-[10px] text-slate-400">Or drag 8 handles</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <label className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-0.5">
                    <span className="text-slate-400 font-medium w-3.5">X</span>
                    <input
                      type="number"
                      value={Math.round(selectedNode.x)}
                      onChange={(e) =>
                        engine.updateNode(selectedNode.id, { x: Number(e.target.value) || 0 })
                      }
                      className="w-full bg-transparent text-slate-800 outline-none"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-0.5">
                    <span className="text-slate-400 font-medium w-3.5">Y</span>
                    <input
                      type="number"
                      value={Math.round(selectedNode.y)}
                      onChange={(e) =>
                        engine.updateNode(selectedNode.id, { y: Number(e.target.value) || 0 })
                      }
                      className="w-full bg-transparent text-slate-800 outline-none"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-0.5">
                    <span className="text-slate-400 font-medium w-3.5">W</span>
                    <input
                      type="number"
                      min={24}
                      value={Math.round(selectedNode.width)}
                      onChange={(e) =>
                        engine.updateNode(selectedNode.id, {
                          width: Math.max(24, Number(e.target.value) || 24),
                        })
                      }
                      className="w-full bg-transparent text-slate-800 outline-none"
                    />
                  </label>
                  <label className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-lg px-2 py-0.5">
                    <span className="text-slate-400 font-medium w-3.5">H</span>
                    <input
                      type="number"
                      min={24}
                      value={Math.round(selectedNode.height)}
                      onChange={(e) =>
                        engine.updateNode(selectedNode.id, {
                          height: Math.max(24, Number(e.target.value) || 24),
                        })
                      }
                      className="w-full bg-transparent text-slate-800 outline-none"
                    />
                  </label>
                </div>

                {selectedNode.type === 'rect' && (
                  <label className="flex items-center gap-2 pt-0.5">
                    <span className="text-slate-600 shrink-0">Radius</span>
                    <input
                      type="range"
                      min={0}
                      max={48}
                      value={selectedNode.cornerRadius}
                      onChange={(e) =>
                        engine.updateNode(
                          selectedNode.id,
                          { cornerRadius: Number(e.target.value) },
                          false
                        )
                      }
                      className="flex-1 accent-blue-600"
                    />
                    <span className="font-mono text-slate-600 w-9 text-right">
                      {selectedNode.cornerRadius}px
                    </span>
                  </label>
                )}
              </section>

              {/* Rotation (Fixed & Arbitrary Angles) */}
              <section className="space-y-1.5 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                    <RotateCw className="w-3.5 h-3.5 text-blue-600" />
                    <span>Rotation</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-slate-600">
                      {Math.round((selectedNode.rotation ?? 0) * 10) / 10}°
                    </span>
                    {(selectedNode.rotation ?? 0) !== 0 && (
                      <button
                        type="button"
                        onClick={() => engine.setNodeRotation(selectedNode.id, 0)}
                        className="text-blue-600 hover:underline font-medium cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                </div>

                {/* Arbitrary Angle Input + Slider */}
                <div className="flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={360}
                    step={1}
                    aria-label="Rotation angle slider"
                    value={Math.round(selectedNode.rotation ?? 0)}
                    onChange={(e) =>
                      engine.setNodeRotation(selectedNode.id, Number(e.target.value), false)
                    }
                    className="flex-1 accent-blue-600"
                  />
                  <label className="w-18 flex items-center gap-1 bg-slate-50 border border-slate-200 rounded-lg px-2 py-0.5">
                    <input
                      type="number"
                      step="any"
                      aria-label="Arbitrary rotation angle in degrees"
                      value={Math.round((selectedNode.rotation ?? 0) * 10) / 10}
                      onChange={(e) =>
                        engine.setNodeRotation(selectedNode.id, Number(e.target.value) || 0)
                      }
                      className="w-full bg-transparent text-slate-800 outline-none font-mono"
                    />
                    <span className="text-slate-400">°</span>
                  </label>
                </div>

                {/* Quick Relative Step Buttons */}
                <div className="grid grid-cols-4 gap-1">
                  {[-90, -45, 45, 90].map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() => engine.rotateNodeBy(selectedNode.id, delta)}
                      className="py-0.5 rounded-md border border-slate-200 hover:bg-slate-50 text-slate-700 font-mono text-[10.5px] font-medium cursor-pointer"
                    >
                      {delta > 0 ? `+${delta}°` : `${delta}°`}
                    </button>
                  ))}
                </div>

                {/* Fixed Angle Presets */}
                <div className="grid grid-cols-5 gap-1">
                  {[0, 45, 90, 180, 270].map((preset) => {
                    const isActive = Math.abs((selectedNode.rotation ?? 0) - preset) < 0.1;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => engine.setNodeRotation(selectedNode.id, preset)}
                        className={`py-0.5 rounded-md border font-mono text-[10.5px] font-medium cursor-pointer ${
                          isActive
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {preset}°
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Colors & Opacity */}
              <section className="space-y-2 pt-2 border-t border-slate-100">
                {(selectedNode.type !== 'freehand' || selectedNode.freehandClosed) && (
                  <>
                    <div>
                      <span className="block font-semibold text-slate-700 mb-1">Fill Color</span>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {COLOR_SWATCHES.map((c) => (
                          <button
                            key={c}
                            type="button"
                            aria-label={`Fill ${c}`}
                            onClick={() => engine.updateNode(selectedNode.id, { fill: c })}
                            className={`w-5.5 h-5.5 rounded-md border cursor-pointer ${
                              selectedNode.fill.toLowerCase() === c
                                ? 'ring-2 ring-blue-600 border-white'
                                : 'border-slate-300'
                            }`}
                            style={{ backgroundColor: c }}
                          />
                        ))}
                        <input
                          type="color"
                          aria-label="Custom fill color"
                          value={selectedNode.fill}
                          onChange={(e) =>
                            engine.updateNode(selectedNode.id, { fill: e.target.value }, false)
                          }
                          className="w-5.5 h-5.5 rounded cursor-pointer border-0 p-0 bg-transparent"
                        />
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-700 shrink-0">BG Opacity</span>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          aria-label="Background opacity percentage"
                          value={Math.round((selectedNode.fillOpacity ?? 1) * 100)}
                          onChange={(e) =>
                            engine.updateNode(
                              selectedNode.id,
                              { fillOpacity: Number(e.target.value) / 100 },
                              false
                            )
                          }
                          className="flex-1 accent-blue-600"
                        />
                        <span className="font-mono text-slate-600 w-9 text-right">
                          {Math.round((selectedNode.fillOpacity ?? 1) * 100)}%
                        </span>
                      </div>
                      <div className="grid grid-cols-5 gap-1">
                        {[0, 25, 50, 75, 100].map((pct) => {
                          const currentPct = Math.round((selectedNode.fillOpacity ?? 1) * 100);
                          const isActive = currentPct === pct;
                          return (
                            <button
                              key={pct}
                              type="button"
                              onClick={() =>
                                engine.updateNode(
                                  selectedNode.id,
                                  { fillOpacity: pct / 100 },
                                  true
                                )
                              }
                              className={`py-0.5 rounded-md border font-mono text-[10.5px] font-medium cursor-pointer ${
                                isActive
                                  ? 'border-blue-600 bg-blue-50 text-blue-700'
                                  : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                              }`}
                            >
                              {pct}%
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <span className="block font-semibold text-slate-700 mb-1">Border</span>
                  <div className="flex items-center gap-1.5 flex-wrap mb-1.5">
                    {STROKE_SWATCHES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        aria-label={`Stroke ${c}`}
                        onClick={() => engine.updateNode(selectedNode.id, { stroke: c })}
                        className={`w-5.5 h-5.5 rounded-md border cursor-pointer ${
                          selectedNode.stroke.toLowerCase() === c
                            ? 'ring-2 ring-blue-600 border-white'
                            : 'border-slate-200'
                        }`}
                        style={{ backgroundColor: c }}
                      />
                    ))}
                    <input
                      type="color"
                      aria-label="Custom stroke color"
                      value={selectedNode.stroke}
                      onChange={(e) =>
                        engine.updateNode(selectedNode.id, { stroke: e.target.value }, false)
                      }
                      className="w-5.5 h-5.5 rounded cursor-pointer border-0 p-0 bg-transparent"
                    />
                  </div>
                  <label className="flex items-center gap-2">
                    <span className="text-slate-600 shrink-0">Width</span>
                    <input
                      type="range"
                      min={0}
                      max={8}
                      step={0.5}
                      value={selectedNode.strokeWidth}
                      onChange={(e) =>
                        engine.updateNode(
                          selectedNode.id,
                          { strokeWidth: Number(e.target.value) },
                          false
                        )
                      }
                      className="flex-1 accent-blue-600"
                    />
                    <span className="font-mono text-slate-600 w-8 text-right">
                      {selectedNode.strokeWidth}px
                    </span>
                  </label>
                </div>
              </section>

              {/* Shape-Masked Image */}
              {(selectedNode.type !== 'freehand' || selectedNode.freehandClosed) && (
              <section className="space-y-1.5 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-700">Shape-Masked Image</span>
                  {selectedNode.image && (
                    <button
                      type="button"
                      onClick={() => engine.setNodeImage(selectedNode.id, null)}
                      className="text-rose-600 hover:underline font-medium cursor-pointer"
                    >
                      Remove
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 font-medium text-slate-700 cursor-pointer"
                >
                  <ImagePlus className="w-3.5 h-3.5 text-blue-600" />
                  {selectedNode.image ? 'Replace Image File' : 'Upload Image File'}
                </button>
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={handleImageFile}
                />

                <div className="flex gap-1.5">
                  <input
                    type="url"
                    placeholder="Or paste image URL..."
                    value={imageUrlInput}
                    onChange={(e) => setImageUrlInput(e.target.value)}
                    className="flex-1 min-w-0 px-2 py-1 rounded-lg border border-slate-200 text-slate-700"
                  />
                  <button
                    type="button"
                    onClick={handleApplyImageUrl}
                    className="px-2.5 py-1 rounded-lg bg-slate-900 text-white font-medium hover:bg-slate-800 cursor-pointer"
                  >
                    Set
                  </button>
                </div>

                {selectedNode.image && (
                  <div className="grid grid-cols-3 gap-1 pt-0.5">
                    {(['cover', 'contain', 'fill'] as ImageFit[]).map((fit) => (
                      <button
                        key={fit}
                        type="button"
                        onClick={() =>
                          engine.setNodeImage(selectedNode.id, {
                            ...selectedNode.image!,
                            fit,
                          })
                        }
                        className={`py-0.5 rounded-md border capitalize font-medium cursor-pointer ${
                          selectedNode.image?.fit === fit
                            ? 'border-blue-600 bg-blue-50 text-blue-700'
                            : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        {fit}
                      </button>
                    ))}
                  </div>
                )}
              </section>
              )}

              {/* Nesting Info */}
              <section className="space-y-1.5 pt-2 border-t border-slate-100">
                <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                  <Layers className="w-3.5 h-3.5 text-slate-500" />
                  <span>Nesting</span>
                </div>
                {parent ? (
                  <div className="flex items-center justify-between bg-blue-50/70 border border-blue-200 rounded-lg px-2.5 py-1.5">
                    <span className="text-blue-900 truncate">
                      Inside <strong>{parent.label || parent.type}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => engine.nestNode(selectedNode.id, parent.parentId ?? null)}
                      className="flex items-center gap-1 text-blue-700 hover:underline font-medium shrink-0 ml-2 cursor-pointer"
                    >
                      <Unlink className="w-3 h-3" />
                      Detach
                    </button>
                  </div>
                ) : (
                  <p className="text-[11px] text-slate-500">
                    Top-level object. Drag it over another shape to nest inside.
                  </p>
                )}

                {children.length > 0 && (
                  <div className="bg-slate-50 border border-slate-200 rounded-lg p-2 space-y-0.5">
                    <div className="text-[11px] font-medium text-slate-700">
                      Contains {children.length} nested object{children.length > 1 ? 's' : ''}
                    </div>
                    <p className="text-[10.5px] text-slate-500">
                      Nested objects keep their own independent size and shape when this container resizes.
                    </p>
                  </div>
                )}
              </section>
            </>
          );
        })()}

        {/* ------------------------------------------------------------------ */}
        {/* Wire Inspector                                                     */}
        {/* ------------------------------------------------------------------ */}
        {selectedWire && (
          <>
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-2.5 text-[11px] text-blue-900">
              Flexible wires run in continuous sub-pixel space and <strong>never snap to grid</strong>. Drag the midpoint handle on the wire to drape it.
            </div>

            <section className="space-y-2">
              <span className="block font-semibold text-slate-700">Wire Color</span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {STROKE_SWATCHES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Wire color ${c}`}
                    onClick={() => engine.updateWire(selectedWire.id, { color: c })}
                    className={`w-6 h-6 rounded-md border cursor-pointer ${
                      selectedWire.color.toLowerCase() === c
                        ? 'ring-2 ring-blue-600 border-white'
                        : 'border-slate-200'
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
                <input
                  type="color"
                  aria-label="Custom wire color"
                  value={selectedWire.color}
                  onChange={(e) =>
                    engine.updateWire(selectedWire.id, { color: e.target.value }, false)
                  }
                  className="w-6 h-6 rounded cursor-pointer border-0 p-0 bg-transparent"
                />
              </div>
            </section>

            <section className="space-y-2.5">
              <label className="block space-y-1">
                <div className="flex justify-between text-slate-600">
                  <span>Thickness</span>
                  <span className="font-mono">{selectedWire.strokeWidth}px</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={6}
                  step={0.5}
                  value={selectedWire.strokeWidth}
                  onChange={(e) =>
                    engine.updateWire(
                      selectedWire.id,
                      { strokeWidth: Number(e.target.value) },
                      false
                    )
                  }
                  className="w-full accent-blue-600"
                />
              </label>

              <label className="flex items-center justify-between py-1 cursor-pointer">
                <span className="font-medium text-slate-700">Dashed Flow</span>
                <input
                  type="checkbox"
                  checked={selectedWire.dashed}
                  onChange={(e) =>
                    engine.updateWire(selectedWire.id, { dashed: e.target.checked })
                  }
                  className="accent-blue-600 h-4 w-4"
                />
              </label>
            </section>

            <section className="grid grid-cols-2 gap-2">
              <label className="space-y-1">
                <span className="block text-slate-600 font-medium">Start Cap</span>
                <select
                  value={selectedWire.startArrow}
                  onChange={(e) =>
                    engine.updateWire(selectedWire.id, {
                      startArrow: e.target.value as WireArrow,
                    })
                  }
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white"
                >
                  <option value="none">None</option>
                  <option value="dot">Dot</option>
                  <option value="arrow">Arrow</option>
                </select>
              </label>
              <label className="space-y-1">
                <span className="block text-slate-600 font-medium">End Cap</span>
                <select
                  value={selectedWire.endArrow}
                  onChange={(e) =>
                    engine.updateWire(selectedWire.id, {
                      endArrow: e.target.value as WireArrow,
                    })
                  }
                  className="w-full px-2 py-1.5 rounded-lg border border-slate-200 bg-white"
                >
                  <option value="none">None</option>
                  <option value="dot">Dot</option>
                  <option value="arrow">Arrow</option>
                </select>
              </label>
            </section>

            <section className="space-y-2.5 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                <Waves className="w-3.5 h-3.5 text-blue-600" />
                <span>Cable Flexibility</span>
              </div>
              <label className="block space-y-1">
                <div className="flex justify-between text-slate-600">
                  <span>Cable Sag (Gravity)</span>
                  <span className="font-mono">{selectedWire.sag.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.4}
                  step={0.05}
                  value={selectedWire.sag}
                  onChange={(e) =>
                    engine.updateWire(
                      selectedWire.id,
                      { sag: Number(e.target.value) },
                      false
                    )
                  }
                  className="w-full accent-blue-600"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-slate-600">
                  <span>Tangent Tension</span>
                  <span className="font-mono">{selectedWire.tension.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.1}
                  max={1.4}
                  step={0.05}
                  value={selectedWire.tension}
                  onChange={(e) =>
                    engine.updateWire(
                      selectedWire.id,
                      { tension: Number(e.target.value) },
                      false
                    )
                  }
                  className="w-full accent-blue-600"
                />
              </label>
            </section>
          </>
        )}

        {/* ------------------------------------------------------------------ */}
        {/* Multi-Selection Inspector                                          */}
        {/* ------------------------------------------------------------------ */}
        {!selectedNode && !selectedWire && snapshot.selectedNodeIds.length > 1 && (
          <div className="space-y-3">
            <p className="text-slate-600">
              {snapshot.selectedNodeIds.length} objects selected. Drag to move together with grid snap.
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => engine.duplicateSelected()}
                className="flex items-center justify-center gap-1.5 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 font-medium text-slate-700 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                Duplicate
              </button>
              <button
                type="button"
                onClick={() => engine.deleteSelected()}
                className="flex items-center justify-center gap-1.5 py-2 rounded-lg border border-rose-200 bg-rose-50/50 hover:bg-rose-50 font-medium text-rose-700 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete
              </button>
            </div>
          </div>
        )}

        {/* ------------------------------------------------------------------ */}
        {/* Global Canvas & Wire Physics Settings                              */}
        {/* ------------------------------------------------------------------ */}
        {!selectedNode && !selectedWire && snapshot.selectedNodeIds.length <= 1 && (
          <>
            <section className="space-y-2.5">
              <div className="flex items-center gap-1.5 font-semibold text-slate-700">
                <Waves className="w-3.5 h-3.5 text-blue-600" />
                <span>Flexible Wire Physics</span>
              </div>

              <label className="block space-y-1">
                <div className="flex justify-between text-slate-600">
                  <span>Spring Stiffness</span>
                  <span className="font-mono">{snapshot.document.wirePhysics.stiffness}</span>
                </div>
                <input
                  type="range"
                  min={80}
                  max={420}
                  step={10}
                  value={snapshot.document.wirePhysics.stiffness}
                  onChange={(e) =>
                    engine.setWirePhysics({ stiffness: Number(e.target.value) })
                  }
                  className="w-full accent-blue-600"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-slate-600">
                  <span>Damping</span>
                  <span className="font-mono">{snapshot.document.wirePhysics.damping}</span>
                </div>
                <input
                  type="range"
                  min={6}
                  max={32}
                  step={1}
                  value={snapshot.document.wirePhysics.damping}
                  onChange={(e) =>
                    engine.setWirePhysics({ damping: Number(e.target.value) })
                  }
                  className="w-full accent-blue-600"
                />
              </label>

              <label className="block space-y-1">
                <div className="flex justify-between text-slate-600">
                  <span>Default Cable Sag</span>
                  <span className="font-mono">
                    {snapshot.document.wirePhysics.defaultSag.toFixed(2)}
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1.2}
                  step={0.05}
                  value={snapshot.document.wirePhysics.defaultSag}
                  onChange={(e) =>
                    engine.setWirePhysics({ defaultSag: Number(e.target.value) })
                  }
                  className="w-full accent-blue-600"
                />
              </label>

              <button
                type="button"
                onClick={() => engine.pluckAllWires()}
                className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 font-medium hover:bg-blue-100 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Test Pluck Wires
              </button>
            </section>

            <section className="space-y-2 pt-3 border-t border-slate-100 text-[11px] text-slate-600">
              <div className="font-semibold text-slate-700">Quick Interactions</div>
              <ul className="space-y-1.5 list-disc pl-4">
                <li>
                  <strong>Connect:</strong> Hover any shape &amp; drag from a blue edge port dot.
                </li>
                <li>
                  <strong>Nest objects:</strong> Drag any object over another until it highlights blue.
                </li>
                <li>
                  <strong>Shape-mask image:</strong> Drop an image file onto any rectangle or circle.
                </li>
                <li>
                  <strong>Free resize:</strong> Drag any of the 8 anchors around an object (Shift locks 1:1).
                </li>
                <li>
                  <strong>Rotate:</strong> Drag the top handle (hold Shift for 15°/45° snap), or press <kbd className="px-1 py-0.5 bg-slate-100 rounded border border-slate-200">[</kbd> / <kbd className="px-1 py-0.5 bg-slate-100 rounded border border-slate-200">]</kbd>.
                </li>
                <li>
                  <strong>Move label:</strong> Select an object, then drag its label (up to 50% past any edge; double-click to reset).
                </li>
                <li>
                  <strong>Bypass grid snap:</strong> Hold <kbd className="px-1 py-0.5 bg-slate-100 rounded border border-slate-200">Alt</kbd> while dragging.
                </li>
              </ul>
            </section>
          </>
        )}
      </div>

      {/* Pinned Footer Actions so action buttons never go off-screen */}
      {selectedNode && (
        <div className="shrink-0 border-t border-slate-100 bg-slate-50/80 p-2 grid grid-cols-4 gap-1 text-[11px]">
          <button
            type="button"
            title="Bring to Front"
            onClick={() => engine.bringToFront(selectedNode.id)}
            className="flex flex-col items-center justify-center gap-0.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
          >
            <ArrowUpToLine className="w-3.5 h-3.5" />
            <span>Front</span>
          </button>
          <button
            type="button"
            title="Send to Back"
            onClick={() => engine.sendToBack(selectedNode.id)}
            className="flex flex-col items-center justify-center gap-0.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
          >
            <ArrowDownToLine className="w-3.5 h-3.5" />
            <span>Back</span>
          </button>
          <button
            type="button"
            title="Duplicate Object"
            onClick={() => engine.duplicateSelected()}
            className="flex flex-col items-center justify-center gap-0.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            <span>Copy</span>
          </button>
          <button
            type="button"
            title="Delete Object"
            onClick={() => engine.deleteSelected()}
            className="flex flex-col items-center justify-center gap-0.5 py-1 rounded-lg border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-700 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>
        </div>
      )}

      {selectedWire && (
        <div className="shrink-0 border-t border-slate-100 bg-slate-50/80 p-2 grid grid-cols-2 gap-1.5 text-xs">
          <button
            type="button"
            onClick={() => engine.resetWireBend(selectedWire.id)}
            className="flex items-center justify-center gap-1 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Bend
          </button>
          <button
            type="button"
            onClick={() => engine.deleteSelected()}
            className="flex items-center justify-center gap-1 py-1.5 rounded-lg border border-rose-200 bg-rose-50/70 hover:bg-rose-100 text-rose-700 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            Delete
          </button>
        </div>
      )}
    </aside>
  );
}
