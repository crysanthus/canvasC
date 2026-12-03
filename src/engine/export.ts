import type { ImageCache } from './images';
import { evalCubicBezier, rotatePoint } from './math';
import { CanvasRenderer, type RenderOverlayState } from './renderer';
import {
  getDescendants,
  getNodeLabelLayout,
  getRotatedBoundingBox,
  getWorldRect,
} from './scene';
import type {
  CanvasDocument,
  ExportBackground,
  ExportFormat,
  ExportOptions,
  Point,
  Rect,
} from './types';
import type { WirePhysicsEngine } from './wires';

const EMPTY_OVERLAY: RenderOverlayState = {
  selectedNodeIds: new Set(),
  selectedWireId: null,
  hoveredNodeId: null,
  hoveredWireId: null,
  hoveredPort: null,
  dropTargetParentId: null,
  imageDropTargetId: null,
  marqueeRect: null,
  rotatingInfo: null,
  hoveredLabelNodeId: null,
  draggingLabelNodeId: null,
  exportAreaRect: null,
  drawingWire: null,
};

/**
 * Computes tight world-space bounding box of the requested nodes (and all their nested descendants),
 * including rotated node corners, overhanging labels (up to 50% off edges), and live sagging wires.
 */
export function computeExportContentBounds(
  doc: CanvasDocument,
  wirePhysics: WirePhysicsEngine,
  options?: { nodeIds?: Set<string>; padding?: number }
): Rect | null {
  const padding = Math.max(0, options?.padding ?? 32);

  const targetIds = new Set<string>();
  if (options?.nodeIds && options.nodeIds.size > 0) {
    for (const id of options.nodeIds) {
      if (!doc.nodes[id]) continue;
      targetIds.add(id);
      for (const descId of getDescendants(doc, id)) {
        targetIds.add(descId);
      }
    }
  } else {
    for (const id of Object.keys(doc.nodes)) {
      targetIds.add(id);
    }
  }

  if (targetIds.size === 0) return null;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const includePoint = (pt: Point) => {
    minX = Math.min(minX, pt.x);
    minY = Math.min(minY, pt.y);
    maxX = Math.max(maxX, pt.x);
    maxY = Math.max(maxY, pt.y);
  };

  for (const id of targetIds) {
    const node = doc.nodes[id];
    if (!node) continue;

    // 1. Rotated shape bounding box
    const box = getRotatedBoundingBox(doc, id);
    includePoint({ x: box.x, y: box.y });
    includePoint({ x: box.x + box.width, y: box.y + box.height });

    // 2. Overhanging label bounds (rotated around node center)
    const labelLayout = getNodeLabelLayout(doc, id);
    if (labelLayout) {
      const worldRect = getWorldRect(doc, id);
      const center = {
        x: worldRect.x + worldRect.width / 2,
        y: worldRect.y + worldRect.height / 2,
      };
      const rot = node.rotation ?? 0;
      const lr = labelLayout.rect;
      const corners: Point[] = [
        { x: worldRect.x + lr.x, y: worldRect.y + lr.y },
        { x: worldRect.x + lr.x + lr.width, y: worldRect.y + lr.y },
        { x: worldRect.x + lr.x + lr.width, y: worldRect.y + lr.y + lr.height },
        { x: worldRect.x + lr.x, y: worldRect.y + lr.y + lr.height },
      ];
      for (const c of corners) {
        includePoint(rotatePoint(c, center, rot));
      }
    }
  }

  // 3. Attached flexible wires (include curve sag)
  for (const wire of Object.values(doc.wires)) {
    const touchesIncluded =
      targetIds.has(wire.sourceNodeId) &&
      (options?.nodeIds ? targetIds.has(wire.targetNodeId) : true);
    if (!touchesIncluded && options?.nodeIds) continue;
    if (!options?.nodeIds || (targetIds.has(wire.sourceNodeId) && targetIds.has(wire.targetNodeId))) {
      const curve = wirePhysics.getLiveCurve(doc, wire);
      if (!curve) continue;
      for (let i = 0; i <= 16; i++) {
        includePoint(evalCubicBezier(curve.p0, curve.cp1, curve.cp2, curve.p3, i / 16));
      }
    }
  }

  if (!Number.isFinite(minX)) return null;

  return {
    x: minX - padding,
    y: minY - padding,
    width: Math.max(1, maxX - minX + padding * 2),
    height: Math.max(1, maxY - minY + padding * 2),
  };
}

export function computeSafeExportScale(
  bounds: Rect,
  requestedScale: number,
  maxCanvasDim = 8192
): { scale: number; pixelWidth: number; pixelHeight: number } {
  const safeW = Math.max(1, bounds.width);
  const safeH = Math.max(1, bounds.height);
  const maxAllowedScale = Math.min(maxCanvasDim / safeW, maxCanvasDim / safeH);
  const scale = Math.max(0.1, Math.min(requestedScale, maxAllowedScale));
  return {
    scale,
    pixelWidth: Math.max(1, Math.round(safeW * scale)),
    pixelHeight: Math.max(1, Math.round(safeH * scale)),
  };
}

export function resolveExportBackgroundColor(bg: ExportBackground): string | 'transparent' {
  switch (bg) {
    case 'white':
      return '#ffffff';
    case 'canvas':
      return '#f8fafc';
    case 'transparent':
      return 'transparent';
  }
}

export function renderDocumentToCanvas(
  doc: CanvasDocument,
  imageCache: ImageCache,
  wirePhysics: WirePhysicsEngine,
  bounds: Rect,
  options: Pick<ExportOptions, 'scale' | 'background' | 'includeGrid'>
): HTMLCanvasElement {
  const { scale, pixelWidth, pixelHeight } = computeSafeExportScale(bounds, options.scale);
  const canvas = document.createElement('canvas');
  canvas.width = pixelWidth;
  canvas.height = pixelHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not create offscreen 2D canvas for export');
  }

  const renderer = new CanvasRenderer(ctx, imageCache, wirePhysics);
  renderer.render(
    pixelWidth,
    pixelHeight,
    1,
    doc,
    {
      x: -bounds.x * scale,
      y: -bounds.y * scale,
      zoom: scale,
    },
    EMPTY_OVERLAY,
    {
      background: resolveExportBackgroundColor(options.background),
      showGrid: options.includeGrid,
    }
  );

  return canvas;
}

export function canvasToBlob(
  canvas: HTMLCanvasElement,
  format: ExportFormat,
  quality = 0.92
): Promise<Blob> {
  const mimeType = format === 'webp' ? 'image/webp' : 'image/png';
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error(`Failed to encode ${format.toUpperCase()} image`));
      },
      mimeType,
      format === 'webp' ? quality : undefined
    );
  });
}
