import { useRef, type ChangeEvent, type DragEvent, type ReactNode } from 'react';
import {
  Box,
  Circle,
  ImagePlus,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  PenTool,
  Square,
  Unlink,
} from 'lucide-react';
import {
  fileToOptimizedDataUrl,
  getDirectChildren,
  type AddNodeOptions,
  type CanvasMiddleware,
  type CanvasNode,
  type EngineSnapshot,
} from '../engine';

interface LeftPaletteProps {
  engine: CanvasMiddleware;
  snapshot: EngineSnapshot;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

interface PalettePreset {
  id: string;
  title: string;
  subtitle: string;
  options: Omit<AddNodeOptions, 'x' | 'y'>;
}

const PRESETS: PalettePreset[] = [
  {
    id: 'rect',
    title: 'Rectangle',
    subtitle: 'Sharp box',
    options: {
      type: 'rect',
      width: 160,
      height: 100,
      cornerRadius: 4,
      fill: '#ffffff',
      stroke: '#3b82f6',
      label: 'Rectangle',
    },
  },
  {
    id: 'rounded',
    title: 'Rounded',
    subtitle: 'Soft card',
    options: {
      type: 'rect',
      width: 160,
      height: 100,
      cornerRadius: 16,
      fill: '#ffffff',
      stroke: '#0284c7',
      label: 'Process',
    },
  },
  {
    id: 'circle',
    title: 'Circle',
    subtitle: 'Orb / Node',
    options: {
      type: 'circle',
      width: 120,
      height: 120,
      cornerRadius: 0,
      fill: '#ffffff',
      stroke: '#6366f1',
      label: 'Circle',
    },
  },
  {
    id: 'container',
    title: 'Container',
    subtitle: 'Drop objects in',
    options: {
      type: 'rect',
      width: 280,
      height: 220,
      cornerRadius: 16,
      fill: '#eff6ff',
      stroke: '#2563eb',
      label: 'Container',
    },
  },
];

interface RailIconButtonProps {
  label: string;
  onClick: () => void;
  draggable?: boolean;
  onDragStart?: (e: DragEvent<HTMLButtonElement>) => void;
  children: ReactNode;
}

function RailIconButton({
  label,
  onClick,
  draggable,
  onDragStart,
  children,
}: RailIconButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      draggable={draggable}
      onDragStart={onDragStart}
      onClick={onClick}
      className={`relative group h-8 w-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-600 hover:text-slate-900 transition-colors ${
        draggable ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'
      }`}
    >
      {children}
      <span
        role="tooltip"
        className="pointer-events-none absolute left-full top-1/2 -translate-y-1/2 ml-2 px-2 py-1 rounded-md bg-slate-900 text-white text-[11px] font-medium whitespace-nowrap shadow-md opacity-0 invisible group-hover:opacity-100 group-hover:visible group-focus-visible:opacity-100 group-focus-visible:visible transition-opacity z-30"
      >
        {label}
      </span>
    </button>
  );
}

export function LeftPalette({
  engine,
  snapshot,
  collapsed,
  onToggleCollapse,
}: LeftPaletteProps) {
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const handleDragStart = (e: DragEvent<HTMLButtonElement>, preset: PalettePreset) => {
    e.dataTransfer.setData('application/x-canvasc-shape', JSON.stringify(preset.options));
    e.dataTransfer.effectAllowed = 'copy';
  };

  const handleAddPresetAtCenter = (preset: PalettePreset) => {
    const center = engine.getViewportCenterWorld();
    const w = preset.options.width ?? 160;
    const h = preset.options.height ?? 100;
    engine.addNode({
      ...preset.options,
      x: center.x - w / 2,
      y: center.y - h / 2,
    });
  };

  const handleQuickImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = await fileToOptimizedDataUrl(file);
      const selectedId =
        snapshot.selectedNodeIds.length === 1 ? snapshot.selectedNodeIds[0] : null;
      if (selectedId) {
        engine.setNodeImage(selectedId, {
          src: data.src,
          fit: 'cover',
          naturalWidth: data.naturalWidth,
          naturalHeight: data.naturalHeight,
        });
      } else {
        const center = engine.getViewportCenterWorld();
        engine.addNode({
          type: 'circle',
          x: center.x - 80,
          y: center.y - 80,
          width: 160,
          height: 160,
          label: file.name.replace(/\.[^.]+$/, ''),
          image: {
            src: data.src,
            fit: 'cover',
            naturalWidth: data.naturalWidth,
            naturalHeight: data.naturalHeight,
          },
        });
      }
    } catch {
      // Ignore invalid image
    }
  };

  const doc = snapshot.document;
  const nodeCount = Object.keys(doc.nodes).length;
  const rootNodes = getDirectChildren(doc, null);

  if (collapsed) {
    const imageActionLabel =
      snapshot.selectedNodeIds.length === 1
        ? 'Mask Image to Selected'
        : 'Add Image Shape';

    return (
      <aside className="w-11 h-full min-h-0 shrink-0 bg-white border-r border-slate-200 flex flex-col items-center py-2.5 gap-1.5 z-20 overflow-visible">
        <RailIconButton label="Expand Shapes & Layers" onClick={onToggleCollapse}>
          <PanelLeftOpen className="w-4 h-4" />
        </RailIconButton>

        <div className="w-6 h-px bg-slate-200 my-0.5" />

        {PRESETS.map((preset) => (
          <RailIconButton
            key={preset.id}
            label={`${preset.title} (click or drag)`}
            draggable
            onDragStart={(e) => handleDragStart(e, preset)}
            onClick={() => handleAddPresetAtCenter(preset)}
          >
            {preset.id === 'rect' ? (
              <Square className="w-4 h-4 text-blue-600" />
            ) : preset.id === 'rounded' ? (
              <span className="w-4 h-3.5 rounded-[4px] border-[1.75px] border-sky-600 block" />
            ) : preset.id === 'circle' ? (
              <Circle className="w-4 h-4 text-indigo-600" />
            ) : (
              <Box className="w-4 h-4 text-blue-600" />
            )}
          </RailIconButton>
        ))}

        <div className="w-6 h-px bg-slate-200 my-0.5" />

        <RailIconButton
          label="Freehand Draw (P)"
          onClick={() =>
            engine.setTool(snapshot.tool === 'freehand' ? 'select' : 'freehand')
          }
        >
          <PenTool
            className={`w-4 h-4 ${
              snapshot.tool === 'freehand' ? 'text-blue-600' : 'text-slate-600'
            }`}
          />
        </RailIconButton>

        <RailIconButton
          label={imageActionLabel}
          onClick={() => imageInputRef.current?.click()}
        >
          <ImagePlus className="w-4 h-4 text-blue-600" />
        </RailIconButton>

        <RailIconButton
          label={`Objects (${nodeCount}) — Expand`}
          onClick={onToggleCollapse}
        >
          <div className="relative">
            <Layers className="w-4 h-4 text-slate-600" />
            {nodeCount > 0 && (
              <span className="absolute -top-1.5 -right-2 min-w-3.5 h-3.5 px-0.5 rounded-full bg-blue-600 text-white text-[9px] font-semibold leading-none flex items-center justify-center">
                {nodeCount}
              </span>
            )}
          </div>
        </RailIconButton>

        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleQuickImageUpload}
        />
      </aside>
    );
  }

  const renderTree = (nodes: CanvasNode[], depth = 0) =>
    nodes.map((node) => {
      const children = getDirectChildren(doc, node.id);
      const isSelected = snapshot.selectedNodeIds.includes(node.id);
      return (
        <div key={node.id}>
          <div
            className={`group flex items-center justify-between gap-1.5 rounded-lg px-2 py-1.5 text-xs cursor-pointer transition-colors ${
              isSelected
                ? 'bg-blue-50 text-blue-700 font-medium'
                : 'text-slate-700 hover:bg-slate-100'
            }`}
            style={{ paddingLeft: `${8 + depth * 14}px` }}
            onClick={() => engine.selectNodes([node.id])}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              {node.type === 'circle' ? (
                <Circle className="w-3.5 h-3.5 shrink-0 text-indigo-500" />
              ) : node.type === 'freehand' ? (
                <PenTool className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
              ) : (
                <Square className="w-3.5 h-3.5 shrink-0 text-blue-500" />
              )}
              <span className="truncate">
                {node.label || (node.type === 'freehand' ? 'Freehand Ink' : node.type)}
              </span>
            </div>
            {node.parentId && (
              <button
                type="button"
                title="Detach from parent"
                aria-label={`Detach ${node.label} from parent`}
                onClick={(ev) => {
                  ev.stopPropagation();
                  const parent = doc.nodes[node.parentId!];
                  engine.nestNode(node.id, parent?.parentId ?? null);
                }}
                className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-white text-slate-500 hover:text-blue-600 cursor-pointer"
              >
                <Unlink className="w-3 h-3" />
              </button>
            )}
          </div>
          {children.length > 0 && renderTree(children, depth + 1)}
        </div>
      );
    });

  return (
    <aside className="w-60 h-full min-h-0 shrink-0 bg-white border-r border-slate-200 flex flex-col overflow-hidden z-10">
      <div className="h-10 shrink-0 px-3 border-b border-slate-100 flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Shapes &amp; Layers
        </span>
        <button
          type="button"
          onClick={onToggleCollapse}
          title="Collapse panel"
          aria-label="Collapse panel"
          className="h-7 w-7 rounded-md hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-5">
        {/* Basic Shapes Stencils */}
        <section>
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-xs font-semibold text-slate-700">Basic Shapes</h2>
            <span className="text-[10px] text-slate-400">Drag or click</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                draggable
                onDragStart={(e) => handleDragStart(e, preset)}
                onClick={() => handleAddPresetAtCenter(preset)}
                className="flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 hover:bg-blue-50/60 hover:border-blue-300 transition-colors cursor-grab active:cursor-grabbing text-center"
              >
                {preset.options.type === 'circle' ? (
                  <div className="w-8 h-8 rounded-full border-2 border-indigo-500 bg-white shadow-2xs" />
                ) : preset.id === 'container' ? (
                  <div className="w-9 h-7 rounded-md border-2 border-dashed border-blue-500 bg-blue-50/80 flex items-center justify-center">
                    <Box className="w-3.5 h-3.5 text-blue-500" />
                  </div>
                ) : (
                  <div
                    className="w-9 h-7 border-2 border-blue-500 bg-white shadow-2xs"
                    style={{ borderRadius: `${preset.options.cornerRadius ?? 4}px` }}
                  />
                )}
                <div>
                  <div className="text-[11px] font-semibold text-slate-800">{preset.title}</div>
                  <div className="text-[10px] text-slate-400">{preset.subtitle}</div>
                </div>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              engine.setTool(snapshot.tool === 'freehand' ? 'select' : 'freehand')
            }
            className={`mt-2 w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border text-xs font-medium transition-colors cursor-pointer ${
              snapshot.tool === 'freehand'
                ? 'border-blue-600 bg-blue-50 text-blue-700'
                : 'border-slate-200 bg-slate-50/70 hover:bg-blue-50/60 hover:border-blue-300 text-slate-700'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            <span>Freehand Pen (P)</span>
          </button>
        </section>

        {/* Quick Shape-Clipped Image Button */}
        <section>
          <button
            type="button"
            onClick={() => imageInputRef.current?.click()}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 hover:border-blue-400 hover:bg-blue-50/50 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
          >
            <ImagePlus className="w-4 h-4 text-blue-600" />
            <span>
              {snapshot.selectedNodeIds.length === 1
                ? 'Mask Image to Selected'
                : 'Add Image Shape'}
            </span>
          </button>
          <p className="mt-1.5 text-[10.5px] text-slate-400 leading-relaxed">
            Tip: Drag any image file directly onto a shape on the canvas to mask it.
          </p>
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleQuickImageUpload}
          />
        </section>

        {/* Hierarchy Tree */}
        <section>
          <div className="flex items-center gap-1.5 mb-2">
            <Layers className="w-3.5 h-3.5 text-slate-500" />
            <h2 className="text-xs font-semibold text-slate-700">
              Objects ({Object.keys(doc.nodes).length})
            </h2>
          </div>
          {rootNodes.length === 0 ? (
            <p className="text-xs text-slate-400 italic py-2">No objects on canvas</p>
          ) : (
            <div className="space-y-0.5">{renderTree(rootNodes)}</div>
          )}
        </section>
      </div>
    </aside>
  );
}
