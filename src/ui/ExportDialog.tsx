import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ClipboardCopy, Crop, Download, FileJson, Image as ImageIcon, X } from 'lucide-react';
import type {
  CanvasMiddleware,
  EngineSnapshot,
  ExportBackground,
  ExportFormat,
  ExportOptions,
  ExportScope,
  Rect,
} from '../engine';

type SaveFormat = ExportFormat | 'json';

interface ExportDialogProps {
  open: boolean;
  initialScope: ExportScope;
  areaRect: Rect | null;
  engine: CanvasMiddleware;
  snapshot: EngineSnapshot;
  onClose: () => void;
  onStartSelectArea: () => void;
}

export function ExportDialog({
  open,
  initialScope,
  areaRect,
  engine,
  snapshot,
  onClose,
  onStartSelectArea,
}: ExportDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();

  const [scope, setScope] = useState<ExportScope>(initialScope);
  const [format, setFormat] = useState<SaveFormat>('png');
  const [scale, setScale] = useState<number>(2);
  const [background, setBackground] = useState<ExportBackground>('white');
  const [includeGrid, setIncludeGrid] = useState<boolean>(false);
  const [quality, setQuality] = useState<number>(92);
  const [filename, setFilename] = useState<string>('canvasc-diagram');
  const [statusMsg, setStatusMsg] = useState<string>('');
  const [busy, setBusy] = useState<boolean>(false);

  const selectedCount = snapshot.selectedNodeIds.length;

  useEffect(() => {
    if (!open) return;
    setScope(initialScope);
    setFilename(initialScope === 'area' ? 'canvasc-area' : 'canvasc-diagram');
    setStatusMsg('');
  }, [open, initialScope]);

  // Open/close native <dialog> via showModal() / close()
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Sync React state when native dialog closes (Esc, close button, or light dismiss)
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

  // Light-dismiss fallback ONLY when closedBy is unsupported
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

  const imageOptions: ExportOptions = useMemo(
    () => ({
      scope: scope === 'area' && !areaRect ? 'full' : scope,
      format: format === 'webp' ? 'webp' : 'png',
      scale,
      background,
      includeGrid,
      quality: quality / 100,
      padding: 32,
      areaRect,
    }),
    [scope, format, scale, background, includeGrid, quality, areaRect]
  );

  const preview = useMemo(() => {
    if (!open || format === 'json') return null;
    try {
      return engine.exportImageDataUrl(imageOptions);
    } catch {
      return null;
    }
  }, [open, format, engine, imageOptions]);

  const jsonBytes = useMemo(() => {
    if (!open || format !== 'json') return 0;
    return new Blob([engine.toJSON()]).size;
  }, [open, format, engine, snapshot.document]);

  const handleScopeSelect = (nextScope: ExportScope) => {
    if (nextScope === 'area' && !areaRect) {
      dialogRef.current?.close();
      onStartSelectArea();
      return;
    }
    setScope(nextScope);
    if (nextScope === 'area') setFilename('canvasc-area');
    else if (nextScope === 'selection') setFilename('canvasc-selection');
    else setFilename('canvasc-diagram');
  };

  const handleDownload = async () => {
    const cleanName = (filename.trim() || 'canvasc-diagram').replace(/\.(png|webp|json)$/i, '');
    if (format === 'json') {
      const json = engine.toJSON();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${cleanName}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg(`Saved ${cleanName}.json`);
      return;
    }

    setBusy(true);
    try {
      const result = await engine.exportImageBlob(imageOptions);
      const url = URL.createObjectURL(result.blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${cleanName}.${result.extension}`;
      a.click();
      URL.revokeObjectURL(url);
      setStatusMsg(
        `Saved ${cleanName}.${result.extension} (${result.width} × ${result.height} px)`
      );
    } catch {
      setStatusMsg('Export failed. Try lowering export scale.');
    } finally {
      setBusy(false);
    }
  };

  const handleCopyPng = async () => {
    setBusy(true);
    try {
      const result = await engine.exportImageBlob({
        ...imageOptions,
        format: 'png',
      });
      if (typeof ClipboardItem === 'undefined' || !navigator.clipboard?.write) {
        setStatusMsg('Clipboard image copy is not supported in this browser.');
        return;
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': result.blob })]);
      setStatusMsg(`Copied PNG (${result.width} × ${result.height} px) to clipboard`);
    } catch {
      setStatusMsg('Could not copy image to clipboard (browser permission denied).');
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      {...({ closedby: 'any' } as Record<string, string>)}
      aria-labelledby={titleId}
      className="export-modal m-auto w-[min(94vw,680px)] max-h-[90dvh] rounded-2xl border border-slate-200 bg-white p-0 text-slate-900 shadow-2xl overflow-hidden"
    >
      {/* Header */}
      <div className="shrink-0 px-5 py-3.5 border-b border-slate-100 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="h-7 w-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
            <ImageIcon className="w-4 h-4" aria-hidden="true" />
          </div>
          <h1 id={titleId} className="text-sm font-semibold text-slate-900">
            Export &amp; Save As
          </h1>
        </div>
        <button
          type="button"
          aria-label="Close export dialog"
          onClick={() => dialogRef.current?.close()}
          className="h-8 w-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-5 grid grid-cols-1 md:grid-cols-[1.15fr_1fr] gap-5 text-xs">
        {/* Left: Live Preview */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-slate-600">
            <span className="font-semibold text-slate-700">Preview</span>
            {format !== 'json' && preview ? (
              <span className="font-mono text-[11px] text-slate-500">
                {preview.width} × {preview.height} px
              </span>
            ) : format === 'json' ? (
              <span className="font-mono text-[11px] text-slate-500">
                {(jsonBytes / 1024).toFixed(1)} KB
              </span>
            ) : null}
          </div>

          <div className="export-checkerboard flex-1 min-h-52 max-h-72 rounded-xl border border-slate-200 flex items-center justify-center p-3 overflow-hidden">
            {format === 'json' ? (
              <div className="bg-white/95 border border-slate-200 rounded-xl p-4 text-center space-y-1.5 max-w-xs shadow-2xs">
                <FileJson className="w-8 h-8 text-blue-600 mx-auto" />
                <div className="font-semibold text-slate-800">canvasC Project JSON</div>
                <p className="text-[11px] text-slate-500">
                  Saves all objects, nested hierarchy, masked images, rotations, and flexible wire settings.
                </p>
              </div>
            ) : preview ? (
              <img
                src={preview.dataUrl}
                alt="Export preview"
                className="max-w-full max-h-64 object-contain rounded shadow-sm"
              />
            ) : (
              <span className="text-slate-400">Preview unavailable</span>
            )}
          </div>

          {scope === 'area' && areaRect && (
            <div className="flex items-center justify-between bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1.5 text-[11px] text-blue-900">
              <span>
                Selected area: {Math.round(areaRect.width)} × {Math.round(areaRect.height)} world px
              </span>
              <button
                type="button"
                onClick={() => {
                  dialogRef.current?.close();
                  onStartSelectArea();
                }}
                className="font-semibold text-blue-700 hover:underline cursor-pointer"
              >
                Redraw Area
              </button>
            </div>
          )}
        </div>

        {/* Right: Options */}
        <div className="space-y-3.5">
          {/* Format */}
          <div className="space-y-1.5">
            <span className="block font-semibold text-slate-700">Format</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(['png', 'webp', 'json'] as SaveFormat[]).map((fmt) => (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setFormat(fmt)}
                  className={`py-1.5 rounded-lg border font-semibold uppercase tracking-wide cursor-pointer ${
                    format === fmt
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {fmt}
                </button>
              ))}
            </div>
          </div>

          {/* Scope (for PNG / WebP) */}
          {format !== 'json' && (
            <div className="space-y-1.5">
              <span className="block font-semibold text-slate-700">Export Area</span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => handleScopeSelect('full')}
                  className={`py-1.5 px-2 rounded-lg border font-medium cursor-pointer ${
                    scope === 'full'
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Full Canvas
                </button>
                <button
                  type="button"
                  onClick={() => handleScopeSelect('area')}
                  className={`flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg border font-medium cursor-pointer ${
                    scope === 'area'
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Crop className="w-3.5 h-3.5" />
                  {areaRect ? 'Selected Area' : 'Select Area…'}
                </button>
              </div>
              {selectedCount > 0 && (
                <button
                  type="button"
                  onClick={() => handleScopeSelect('selection')}
                  className={`w-full py-1.5 px-2 rounded-lg border font-medium cursor-pointer ${
                    scope === 'selection'
                      ? 'border-blue-600 bg-blue-50 text-blue-700'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Selected Objects Only ({selectedCount})
                </button>
              )}
            </div>
          )}

          {/* Scale & Background */}
          {format !== 'json' && (
            <>
              <div className="space-y-1.5">
                <span className="block font-semibold text-slate-700">Resolution Scale</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {[1, 2, 3].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setScale(s)}
                      className={`py-1 rounded-lg border font-mono font-medium cursor-pointer ${
                        scale === s
                          ? 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {s}×
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block font-semibold text-slate-700">Background</span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'white', label: 'White' },
                      { id: 'canvas', label: 'Canvas' },
                      { id: 'transparent', label: 'Transparent' },
                    ] as Array<{ id: ExportBackground; label: string }>
                  ).map((bg) => (
                    <button
                      key={bg.id}
                      type="button"
                      onClick={() => setBackground(bg.id)}
                      className={`py-1 rounded-lg border font-medium cursor-pointer ${
                        background === bg.id
                          ? 'border-blue-600 bg-blue-50 text-blue-700'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {bg.label}
                    </button>
                  ))}
                </div>

                <label className="flex items-center justify-between pt-1 cursor-pointer">
                  <span className="text-slate-600 font-medium">Include Grid</span>
                  <input
                    type="checkbox"
                    checked={includeGrid}
                    onChange={(e) => setIncludeGrid(e.target.checked)}
                    className="accent-blue-600 h-4 w-4"
                  />
                </label>
              </div>

              {format === 'webp' && (
                <label className="block space-y-1">
                  <div className="flex justify-between text-slate-600">
                    <span className="font-semibold text-slate-700">WebP Quality</span>
                    <span className="font-mono">{quality}%</span>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={100}
                    step={1}
                    value={quality}
                    onChange={(e) => setQuality(Number(e.target.value))}
                    className="w-full accent-blue-600"
                  />
                </label>
              )}
            </>
          )}

          {/* Filename */}
          <label className="block space-y-1">
            <span className="block font-semibold text-slate-700">File Name</span>
            <div className="flex items-center border border-slate-200 rounded-lg overflow-hidden bg-slate-50">
              <input
                type="text"
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                className="flex-1 min-w-0 px-2.5 py-1.5 bg-white text-slate-800 outline-none"
              />
              <span className="px-2.5 text-slate-500 font-mono text-[11px]">.{format}</span>
            </div>
          </label>
        </div>
      </div>

      {/* Footer */}
      <div className="shrink-0 px-5 py-3 border-t border-slate-100 bg-slate-50/80 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div role="status" className="text-[11px] text-slate-600 flex items-center gap-1.5">
          {statusMsg && (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
              <span>{statusMsg}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2">
          {format !== 'json' && (
            <button
              type="button"
              disabled={busy}
              onClick={handleCopyPng}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 font-medium text-slate-700 cursor-pointer"
            >
              <ClipboardCopy className="w-3.5 h-3.5" />
              Copy PNG
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            autoFocus
            onClick={handleDownload}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-2xs cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Save {format.toUpperCase()}
          </button>
        </div>
      </div>
    </dialog>
  );
}
