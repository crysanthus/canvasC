import { buildFreehandPath, denormalizeFreehandPoints } from './freehand';
import { computeImageDrawRect, type ImageCache } from './images';
import { clamp, degToRad, evalCubicBezierTangent, normalize, normalizeAngle } from './math';
import {
  getAllPortsWorldInfo,
  getDirectChildren,
  getNodeLabelLayout,
  getRenderOrder,
  getResizeHandles,
  getRotationHandlePosition,
  getWorldRect,
  LABEL_FONT,
} from './scene';
import { getShapeDefinition } from './shapes';
import type {
  CanvasDocument,
  CanvasNode,
  CanvasWire,
  Point,
  PortSide,
  Rect,
  Viewport,
  WireArrow,
} from './types';
import type { WireCurve, WirePhysicsEngine } from './wires';

export interface RenderOverlayState {
  selectedNodeIds: Set<string>;
  selectedWireId: string | null;
  hoveredNodeId: string | null;
  hoveredWireId: string | null;
  hoveredPort: { nodeId: string; port: PortSide } | null;
  dropTargetParentId: string | null;
  imageDropTargetId: string | null;
  marqueeRect: Rect | null;
  rotatingInfo: { nodeId: string; angle: number; snapped: boolean } | null;
  hoveredLabelNodeId: string | null;
  draggingLabelNodeId: string | null;
  exportAreaRect?: Rect | null;
  drawingFreehand?: {
    points: Point[];
    color: string;
    strokeWidth: number;
    closedPreview: boolean;
  } | null;
  drawingWire: {
    sourceNodeId: string;
    sourcePort: PortSide;
    sourcePoint: Point;
    sourceNormal: Point;
    cursorPoint: Point;
    snapTarget: { nodeId: string; port: PortSide; point: Point; normal: Point } | null;
  } | null;
}

export interface RenderOptions {
  background?: string | 'transparent';
  showGrid?: boolean;
}

export class CanvasRenderer {
  private ctx: CanvasRenderingContext2D;
  private imageCache: ImageCache;
  private wirePhysics: WirePhysicsEngine;

  constructor(
    ctx: CanvasRenderingContext2D,
    imageCache: ImageCache,
    wirePhysics: WirePhysicsEngine
  ) {
    this.ctx = ctx;
    this.imageCache = imageCache;
    this.wirePhysics = wirePhysics;
  }

  render(
    width: number,
    height: number,
    dpr: number,
    doc: CanvasDocument,
    viewport: Viewport,
    overlay: RenderOverlayState,
    options?: RenderOptions
  ): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const bg = options?.background ?? '#f8fafc';
    if (bg === 'transparent') {
      ctx.clearRect(0, 0, width, height);
    } else {
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);
    }

    const showGrid = options?.showGrid ?? doc.grid.enabled;
    if (showGrid) {
      this.drawGrid(width, height, viewport, doc.grid.size);
    }

    // Apply world-space camera transform
    ctx.translate(viewport.x, viewport.y);
    ctx.scale(viewport.zoom, viewport.zoom);

    const childrenCountMap = new Map<string, number>();
    for (const n of Object.values(doc.nodes)) {
      if (n.parentId && doc.nodes[n.parentId]) {
        childrenCountMap.set(n.parentId, (childrenCountMap.get(n.parentId) ?? 0) + 1);
      }
    }

    // 1. Render all nodes in hierarchical order (children never clipped by parent)
    const orderedNodes = getRenderOrder(doc);
    for (const node of orderedNodes) {
      const worldRect = getWorldRect(doc, node.id);
      const childCount = childrenCountMap.get(node.id) ?? 0;
      this.drawNode(doc, node, worldRect, childCount, overlay);
    }

    // 2. Render flexible wires on top so connections stay readable into/out of containers
    for (const wire of Object.values(doc.wires)) {
      const curve = this.wirePhysics.getLiveCurve(doc, wire);
      if (!curve) continue;
      const isSelected = overlay.selectedWireId === wire.id;
      const isHovered = overlay.hoveredWireId === wire.id;
      this.drawWire(wire, curve, isSelected, isHovered, viewport.zoom, bg === 'transparent');
    }

    // 3. Render active wire drawing preview
    if (overlay.drawingWire) {
      const dw = overlay.drawingWire;
      const targetPt = dw.snapTarget ? dw.snapTarget.point : dw.cursorPoint;
      const targetNormal = dw.snapTarget
        ? dw.snapTarget.normal
        : normalize({ x: dw.sourcePoint.x - targetPt.x, y: dw.sourcePoint.y - targetPt.y });
      const previewCurve = this.wirePhysics.getPreviewCurve(
        dw.sourcePoint,
        dw.sourceNormal,
        targetPt,
        targetNormal,
        doc.wirePhysics.defaultSag,
        doc.wirePhysics.defaultTension
      );
      this.drawPreviewWire(previewCurve, Boolean(dw.snapTarget), viewport.zoom);
    }

    // 3.5 Render active iPen freehand ink stroke preview
    if (overlay.drawingFreehand && overlay.drawingFreehand.points.length > 0) {
      this.drawFreehandPreview(overlay.drawingFreehand, viewport.zoom);
    }

    // 4. Render selection boxes, 8 resize handles, and connection ports
    this.drawSelectionAndPorts(doc, overlay, viewport.zoom);

    // 5. Render marquee selection box
    if (overlay.marqueeRect) {
      this.drawMarquee(overlay.marqueeRect, viewport.zoom);
    }

    ctx.restore();

    // 6. Render export area crop overlay in crisp screen coordinates
    if (overlay.exportAreaRect) {
      ctx.save();
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.drawExportAreaOverlay(overlay.exportAreaRect, width, height, viewport);
      ctx.restore();
    }
  }

  private drawGrid(width: number, height: number, viewport: Viewport, gridSize: number): void {
    const ctx = this.ctx;
    const stepScreen = gridSize * viewport.zoom;
    if (stepScreen < 6) return;

    const startWorldX = Math.floor(-viewport.x / viewport.zoom / gridSize) * gridSize;
    const endWorldX = Math.ceil((width - viewport.x) / viewport.zoom / gridSize) * gridSize;
    const startWorldY = Math.floor(-viewport.y / viewport.zoom / gridSize) * gridSize;
    const endWorldY = Math.ceil((height - viewport.y) / viewport.zoom / gridSize) * gridSize;

    const majorEvery = gridSize * 5;

    ctx.save();
    // Minor grid lines when zoomed in comfortably
    if (stepScreen >= 14) {
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = startWorldX; x <= endWorldX; x += gridSize) {
        if (x % majorEvery === 0) continue;
        const sx = Math.round(x * viewport.zoom + viewport.x) + 0.5;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, height);
      }
      for (let y = startWorldY; y <= endWorldY; y += gridSize) {
        if (y % majorEvery === 0) continue;
        const sy = Math.round(y * viewport.zoom + viewport.y) + 0.5;
        ctx.moveTo(0, sy);
        ctx.lineTo(width, sy);
      }
      ctx.stroke();
    }

    // Major grid lines every 5 cells
    const startMajorX = Math.floor(startWorldX / majorEvery) * majorEvery;
    const startMajorY = Math.floor(startWorldY / majorEvery) * majorEvery;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.30)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = startMajorX; x <= endWorldX; x += majorEvery) {
      const sx = Math.round(x * viewport.zoom + viewport.x) + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, height);
    }
    for (let y = startMajorY; y <= endWorldY; y += majorEvery) {
      const sy = Math.round(y * viewport.zoom + viewport.y) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(width, sy);
    }
    ctx.stroke();

    // Subtle crisp intersection dots
    if (stepScreen >= 12) {
      ctx.fillStyle = 'rgba(100, 116, 139, 0.25)';
      for (let x = startWorldX; x <= endWorldX; x += gridSize) {
        const sx = x * viewport.zoom + viewport.x;
        for (let y = startWorldY; y <= endWorldY; y += gridSize) {
          const sy = y * viewport.zoom + viewport.y;
          ctx.fillRect(sx - 0.75, sy - 0.75, 1.5, 1.5);
        }
      }
    }
    ctx.restore();
  }

  private drawNode(
    doc: CanvasDocument,
    node: CanvasNode,
    worldRect: Rect,
    childCount: number,
    overlay: RenderOverlayState
  ): void {
    const ctx = this.ctx;
    const isFreehand =
      node.type === 'freehand' && Boolean(node.freehandPoints && node.freehandPoints.length > 0);
    const isFreehandClosed = isFreehand ? Boolean(node.freehandClosed) : true;
    const path = isFreehand
      ? buildFreehandPath(
          denormalizeFreehandPoints(node.freehandPoints!, worldRect.width, worldRect.height),
          isFreehandClosed,
          Boolean(node.freehandSharpCorners)
        )
      : getShapeDefinition(node.type).buildPath(
          worldRect.width,
          worldRect.height,
          node.cornerRadius
        );
    const rot = normalizeAngle(node.rotation ?? 0);

    ctx.save();
    ctx.translate(worldRect.x + worldRect.width / 2, worldRect.y + worldRect.height / 2);
    if (rot !== 0) {
      ctx.rotate(degToRad(rot));
    }
    ctx.translate(-worldRect.width / 2, -worldRect.height / 2);
    if (node.opacity !== undefined && node.opacity < 1) {
      ctx.globalAlpha = node.opacity;
    }

    // Soft drop shadow + base fill (only for closed shapes)
    const fillOpacity = clamp(node.fillOpacity ?? 1, 0, 1);
    if (isFreehandClosed && fillOpacity > 0) {
      ctx.save();
      ctx.globalAlpha = ctx.globalAlpha * fillOpacity;
      ctx.shadowColor = 'rgba(15, 23, 42, 0.09)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = node.fill;
      ctx.fill(path);
      ctx.restore();
    }

    // Shape-clipped image ONLY for this node's own image (closed shapes only)
    if (isFreehandClosed && node.image?.src) {
      const entry = this.imageCache.get(node.image.src);
      if (entry && entry.status === 'ready') {
        const drawable = entry.bitmap ?? entry.img;
        if (drawable) {
          const rect = computeImageDrawRect(
            entry.width,
            entry.height,
            worldRect.width,
            worldRect.height,
            node.image.fit
          );
          ctx.save();
          ctx.clip(path);
          ctx.drawImage(
            drawable,
            rect.sx,
            rect.sy,
            rect.sw,
            rect.sh,
            rect.dx,
            rect.dy,
            rect.dw,
            rect.dh
          );
          ctx.restore();
        }
      } else if (entry && entry.status === 'loading') {
        ctx.save();
        ctx.clip(path);
        ctx.fillStyle = 'rgba(148, 163, 184, 0.16)';
        ctx.fillRect(0, 0, worldRect.width, worldRect.height);
        ctx.restore();
      }
    }

    // Crisp outer stroke
    if (node.strokeWidth > 0) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = node.strokeWidth;
      ctx.strokeStyle = node.stroke;
      ctx.stroke(path);
      ctx.restore();
    }

    // Drop-to-nest highlight
    if (overlay.dropTargetParentId === node.id) {
      ctx.save();
      ctx.fillStyle = 'rgba(37, 99, 235, 0.08)';
      ctx.fill(path);
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 4]);
      ctx.stroke(path);
      ctx.restore();
      this.drawFloatingBadge(worldRect.width / 2, -14, 'Drop to nest', '#2563eb');
    }

    // OS image file drop highlight
    if (overlay.imageDropTargetId === node.id) {
      ctx.save();
      ctx.fillStyle = 'rgba(16, 185, 129, 0.12)';
      ctx.fill(path);
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 3;
      ctx.stroke(path);
      ctx.restore();
      this.drawFloatingBadge(worldRect.width / 2, -14, 'Drop image to mask', '#059669');
    }

    // Label rendering (supports free drag within object + up to 50% overhang past edges)
    if (node.label.trim().length > 0) {
      const hasChildren = childCount > 0;
      const hasImage = Boolean(node.image?.src);
      const isHoveredLabel = overlay.hoveredLabelNodeId === node.id;
      const isDraggingLabel = overlay.draggingLabelNodeId === node.id;

      ctx.save();
      ctx.font = LABEL_FONT;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const layout = getNodeLabelLayout(doc, node.id, (t) => ctx.measureText(t).width);
      if (layout) {
        const showPill =
          hasImage || layout.straddlesEdge || isHoveredLabel || isDraggingLabel;

        if (showPill) {
          ctx.fillStyle = layout.straddlesEdge
            ? 'rgba(255, 255, 255, 0.96)'
            : 'rgba(255, 255, 255, 0.88)';
          ctx.beginPath();
          ctx.roundRect(
            layout.rect.x,
            layout.rect.y,
            layout.rect.width,
            layout.rect.height,
            11
          );
          ctx.fill();

          if (isHoveredLabel || isDraggingLabel) {
            ctx.save();
            ctx.strokeStyle = '#2563eb';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([4, 3]);
            ctx.stroke();
            ctx.restore();
          } else if (layout.straddlesEdge) {
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }

        ctx.fillStyle = hasChildren && !hasImage && !layout.straddlesEdge ? '#1e3a8a' : '#0f172a';
        ctx.fillText(layout.text, layout.centerX, layout.centerY + 0.5);
      }
      ctx.restore();
    }

    // Subtle container count chip
    if (childCount > 0) {
      ctx.save();
      const chipText = `${childCount} inside`;
      ctx.font = '500 10.5px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
      const tw = ctx.measureText(chipText).width;
      const cw = tw + 12;
      const cx = worldRect.width - cw - 10;
      const cy = 10;
      ctx.fillStyle = 'rgba(37, 99, 235, 0.12)';
      ctx.beginPath();
      ctx.roundRect(cx, cy, cw, 18, 9);
      ctx.fill();
      ctx.fillStyle = '#1d4ed8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(chipText, cx + cw / 2, cy + 9.5);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawFloatingBadge(x: number, y: number, text: string, color: string): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = '600 11px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    const w = ctx.measureText(text).width + 16;
    const h = 22;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, 11);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y + 0.5);
    ctx.restore();
  }

  private drawWire(
    wire: CanvasWire,
    curve: WireCurve,
    isSelected: boolean,
    isHovered: boolean,
    zoom: number,
    transparentBg = false
  ): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Hover / selection aura
    if (isSelected || isHovered) {
      ctx.beginPath();
      ctx.moveTo(curve.p0.x, curve.p0.y);
      ctx.bezierCurveTo(
        curve.cp1.x,
        curve.cp1.y,
        curve.cp2.x,
        curve.cp2.y,
        curve.p3.x,
        curve.p3.y
      );
      ctx.strokeStyle = isSelected ? 'rgba(37, 99, 235, 0.28)' : 'rgba(59, 130, 246, 0.18)';
      ctx.lineWidth = wire.strokeWidth + 8 / zoom;
      ctx.stroke();
    }

    // Crisp outer halo so crossing wires remain legible (skip on transparent exports)
    if (!transparentBg) {
      ctx.beginPath();
      ctx.moveTo(curve.p0.x, curve.p0.y);
      ctx.bezierCurveTo(
        curve.cp1.x,
        curve.cp1.y,
        curve.cp2.x,
        curve.cp2.y,
        curve.p3.x,
        curve.p3.y
      );
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.88)';
      ctx.lineWidth = wire.strokeWidth + 3;
      ctx.stroke();
    }

    // Primary flexible cable stroke
    ctx.beginPath();
    ctx.moveTo(curve.p0.x, curve.p0.y);
    ctx.bezierCurveTo(
      curve.cp1.x,
      curve.cp1.y,
      curve.cp2.x,
      curve.cp2.y,
      curve.p3.x,
      curve.p3.y
    );
    ctx.strokeStyle = isSelected ? '#2563eb' : wire.color;
    ctx.lineWidth = wire.strokeWidth;
    if (wire.dashed) {
      ctx.setLineDash([8, 6]);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    const capColor = isSelected ? '#2563eb' : wire.color;

    // Start cap (points back along incoming tangent)
    const startTangent = evalCubicBezierTangent(
      curve.p0,
      curve.cp1,
      curve.cp2,
      curve.p3,
      0.01
    );
    this.drawWireCap(
      curve.p0,
      { x: -startTangent.x, y: -startTangent.y },
      wire.startArrow,
      capColor,
      wire.strokeWidth
    );

    // End cap (points along outgoing tangent)
    const endTangent = evalCubicBezierTangent(
      curve.p0,
      curve.cp1,
      curve.cp2,
      curve.p3,
      0.99
    );
    this.drawWireCap(curve.p3, endTangent, wire.endArrow, capColor, wire.strokeWidth);

    // Selected wire midpoint bend handle (free sub-pixel sculpting)
    if (isSelected) {
      const mid = this.wirePhysics.getWireMidpoint(curve);
      const r = 6 / zoom;
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 2 / zoom;
      ctx.beginPath();
      ctx.arc(mid.x, mid.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#2563eb';
      ctx.beginPath();
      ctx.arc(mid.x, mid.y, r * 0.42, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawWireCap(
    tip: Point,
    dirVec: Point,
    cap: WireArrow,
    color: string,
    strokeWidth: number
  ): void {
    if (cap === 'none') return;
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = color;

    if (cap === 'dot') {
      const r = Math.max(4, strokeWidth * 1.65);
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.restore();
      return;
    }

    // Arrowhead
    const angle = Math.atan2(dirVec.y, dirVec.x);
    const size = Math.max(9, strokeWidth * 3.8);
    ctx.translate(tip.x, tip.y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-size, -size * 0.46);
    ctx.lineTo(-size * 0.78, 0);
    ctx.lineTo(-size, size * 0.46);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawPreviewWire(curve: WireCurve, snapped: boolean, zoom: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(curve.p0.x, curve.p0.y);
    ctx.bezierCurveTo(
      curve.cp1.x,
      curve.cp1.y,
      curve.cp2.x,
      curve.cp2.y,
      curve.p3.x,
      curve.p3.y
    );
    ctx.strokeStyle = snapped ? '#2563eb' : '#60a5fa';
    ctx.lineWidth = 2.5 / zoom;
    ctx.setLineDash(snapped ? [] : [6 / zoom, 5 / zoom]);
    ctx.stroke();
    ctx.setLineDash([]);

    const endTangent = evalCubicBezierTangent(curve.p0, curve.cp1, curve.cp2, curve.p3, 0.99);
    this.drawWireCap(curve.p3, endTangent, 'arrow', snapped ? '#2563eb' : '#60a5fa', 2.5);
    ctx.restore();
  }

  private drawSelectionAndPorts(
    doc: CanvasDocument,
    overlay: RenderOverlayState,
    zoom: number
  ): void {
    const ctx = this.ctx;
    const invZoom = 1 / zoom;

    // Hover outline for non-selected hovered node
    if (overlay.hoveredNodeId && !overlay.selectedNodeIds.has(overlay.hoveredNodeId)) {
      const node = doc.nodes[overlay.hoveredNodeId];
      if (node) {
        const rect = getWorldRect(doc, node.id);
        const rot = normalizeAngle(node.rotation ?? 0);
        ctx.save();
        ctx.translate(rect.x + rect.width / 2, rect.y + rect.height / 2);
        if (rot !== 0) ctx.rotate(degToRad(rot));
        ctx.strokeStyle = 'rgba(37, 99, 235, 0.45)';
        ctx.lineWidth = 1.5 * invZoom;
        ctx.strokeRect(-rect.width / 2, -rect.height / 2, rect.width, rect.height);
        ctx.restore();
      }
    }

    // Selected bounding boxes, 8 resize anchors, and rotation handle
    for (const id of overlay.selectedNodeIds) {
      const node = doc.nodes[id];
      if (!node) continue;
      const rect = getWorldRect(doc, id);
      const rot = normalizeAngle(node.rotation ?? 0);

      ctx.save();
      ctx.translate(rect.x + rect.width / 2, rect.y + rect.height / 2);
      if (rot !== 0) ctx.rotate(degToRad(rot));
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 1.5 * invZoom;
      ctx.strokeRect(-rect.width / 2, -rect.height / 2, rect.width, rect.height);
      ctx.restore();

      // Show 8 resize handles + top rotation handle when single-selected
      if (overlay.selectedNodeIds.size === 1) {
        const handles = getResizeHandles(rect, rot);
        const hs = 8 * invZoom;
        const rad = degToRad(rot);
        for (const h of handles) {
          ctx.save();
          ctx.translate(h.x, h.y);
          if (rot !== 0) ctx.rotate(rad);
          ctx.fillStyle = '#ffffff';
          ctx.strokeStyle = '#2563eb';
          ctx.lineWidth = 1.6 * invZoom;
          ctx.fillRect(-hs / 2, -hs / 2, hs, hs);
          ctx.strokeRect(-hs / 2, -hs / 2, hs, hs);
          ctx.restore();
        }

        // Rotation stem & handle above rotated top edge
        const rotPos = getRotationHandlePosition(rect, rot, zoom);
        const isRotatingThis = overlay.rotatingInfo?.nodeId === id;
        ctx.save();
        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 1.5 * invZoom;
        ctx.beginPath();
        ctx.moveTo(rotPos.stemStart.x, rotPos.stemStart.y);
        ctx.lineTo(rotPos.handle.x, rotPos.handle.y);
        ctx.stroke();

        const handleR = (isRotatingThis ? 7 : 5.5) * invZoom;
        ctx.fillStyle = isRotatingThis ? '#2563eb' : '#ffffff';
        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 1.8 * invZoom;
        ctx.beginPath();
        ctx.arc(rotPos.handle.x, rotPos.handle.y, handleR, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Subtle inner rotation dot
        ctx.fillStyle = isRotatingThis ? '#ffffff' : '#2563eb';
        ctx.beginPath();
        ctx.arc(rotPos.handle.x, rotPos.handle.y, 2 * invZoom, 0, Math.PI * 2);
        ctx.fill();

        // Live degree readout pill while rotating
        if (isRotatingThis && overlay.rotatingInfo) {
          const angleText = `${Math.round(overlay.rotatingInfo.angle)}°${
            overlay.rotatingInfo.snapped ? ' (snap)' : ''
          }`;
          ctx.font = '600 11px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
          const tw = ctx.measureText(angleText).width + 14 * invZoom;
          const th = 20 * invZoom;
          const bx = rotPos.handle.x + 14 * invZoom;
          const by = rotPos.handle.y - th / 2;
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.roundRect(bx, by, tw, th, 6 * invZoom);
          ctx.fill();
          ctx.fillStyle = '#f8fafc';
          ctx.textAlign = 'left';
          ctx.textBaseline = 'middle';
          ctx.fillText(angleText, bx + 7 * invZoom, rotPos.handle.y);
        }
        ctx.restore();
      }
    }

    // Decide which nodes show port dots
    const portNodeIds = new Set<string>();
    if (overlay.hoveredNodeId) portNodeIds.add(overlay.hoveredNodeId);
    if (overlay.selectedNodeIds.size === 1) {
      for (const id of overlay.selectedNodeIds) portNodeIds.add(id);
    }
    if (overlay.drawingWire) {
      for (const node of Object.values(doc.nodes)) {
        if (node.id !== overlay.drawingWire.sourceNodeId) {
          portNodeIds.add(node.id);
        }
      }
    }

    for (const nodeId of portNodeIds) {
      if (!doc.nodes[nodeId]) continue;
      // Avoid showing ports if node has zero area
      const ports = getAllPortsWorldInfo(doc, nodeId);
      for (const p of ports) {
        const isHoveredPort =
          overlay.hoveredPort?.nodeId === nodeId && overlay.hoveredPort?.port === p.side;
        const isSnapTarget =
          overlay.drawingWire?.snapTarget?.nodeId === nodeId &&
          overlay.drawingWire?.snapTarget?.port === p.side;
        const isSourcePort =
          overlay.drawingWire?.sourceNodeId === nodeId &&
          overlay.drawingWire?.sourcePort === p.side;

        const radius = (isHoveredPort || isSnapTarget || isSourcePort ? 6.5 : 4.5) * invZoom;

        ctx.save();
        if (isSnapTarget) {
          ctx.fillStyle = 'rgba(37, 99, 235, 0.22)';
          ctx.beginPath();
          ctx.arc(p.point.x, p.point.y, 12 * invZoom, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = isHoveredPort || isSnapTarget || isSourcePort ? '#2563eb' : '#ffffff';
        ctx.strokeStyle = '#2563eb';
        ctx.lineWidth = 1.8 * invZoom;
        ctx.beginPath();
        ctx.arc(p.point.x, p.point.y, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // Subtle breadcrumb indicator if a nested node is selected
    if (overlay.selectedNodeIds.size === 1) {
      const selectedId = Array.from(overlay.selectedNodeIds)[0];
      const node = doc.nodes[selectedId];
      if (node && node.parentId && doc.nodes[node.parentId]) {
        const rect = getWorldRect(doc, selectedId);
        const parent = doc.nodes[node.parentId];
        const kidsCount = getDirectChildren(doc, selectedId).length;
        const tag = kidsCount > 0 ? `Inside ${parent.label} (${kidsCount} nested)` : `Inside ${parent.label}`;
        ctx.save();
        ctx.font = '500 10.5px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
        const w = ctx.measureText(tag).width + 12;
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.roundRect(rect.x, rect.y - 24 * invZoom, w, 18 * invZoom, 5 * invZoom);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, rect.x + 6, rect.y - 15 * invZoom);
        ctx.restore();
      }
    }
  }

  private drawMarquee(rect: Rect, zoom: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(37, 99, 235, 0.08)';
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 1.25 / zoom;
    ctx.setLineDash([5 / zoom, 4 / zoom]);
    ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
    ctx.strokeRect(rect.x, rect.y, rect.width, rect.height);
    ctx.restore();
  }

  private drawExportAreaOverlay(
    worldRect: Rect,
    width: number,
    height: number,
    viewport: Viewport
  ): void {
    const ctx = this.ctx;
    const sx = worldRect.x * viewport.zoom + viewport.x;
    const sy = worldRect.y * viewport.zoom + viewport.y;
    const sw = worldRect.width * viewport.zoom;
    const sh = worldRect.height * viewport.zoom;

    ctx.save();
    // Dark scrim outside selected export area
    ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.beginPath();
    ctx.rect(0, 0, width, height);
    ctx.rect(sx, sy, sw, sh);
    ctx.fill('evenodd');

    // Crisp dashed selection outline
    ctx.strokeStyle = '#2563eb';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.strokeRect(sx, sy, sw, sh);
    ctx.setLineDash([]);

    // Corner brackets
    const b = Math.min(12, Math.max(4, Math.min(sw, sh) / 3));
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(sx, sy + b);
    ctx.lineTo(sx, sy);
    ctx.lineTo(sx + b, sy);

    ctx.moveTo(sx + sw - b, sy);
    ctx.lineTo(sx + sw, sy);
    ctx.lineTo(sx + sw, sy + b);

    ctx.moveTo(sx + sw, sy + sh - b);
    ctx.lineTo(sx + sw, sy + sh);
    ctx.lineTo(sx + sw - b, sy + sh);

    ctx.moveTo(sx + b, sy + sh);
    ctx.lineTo(sx, sy + sh);
    ctx.lineTo(sx, sy + sh - b);
    ctx.stroke();

    // Dimensions pill badge
    const label = `${Math.round(worldRect.width)} × ${Math.round(worldRect.height)}`;
    ctx.font = '600 11px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
    const tw = ctx.measureText(label).width + 14;
    const th = 20;
    const bx = Math.max(8, Math.min(width - tw - 8, sx + sw / 2 - tw / 2));
    const by = sy > th + 12 ? sy - th - 6 : sy + sh + 6;
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(bx, by, tw, th, 6);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, bx + tw / 2, by + th / 2 + 0.5);
    ctx.restore();
  }

  private drawFreehandPreview(
    preview: { points: Point[]; color: string; strokeWidth: number; closedPreview: boolean },
    zoom: number
  ): void {
    const ctx = this.ctx;
    const path = buildFreehandPath(preview.points, preview.closedPreview, false);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = preview.color;
    ctx.lineWidth = preview.strokeWidth;
    ctx.stroke(path);

    if (preview.closedPreview && preview.points.length > 0) {
      const start = preview.points[0];
      ctx.fillStyle = 'rgba(37, 99, 235, 0.18)';
      ctx.strokeStyle = '#2563eb';
      ctx.lineWidth = 1.6 / zoom;
      ctx.beginPath();
      ctx.arc(start.x, start.y, 8 / zoom, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }
}
