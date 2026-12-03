import { containsFreehandPoint } from './freehand';
import { clamp, degToRad, normalizeAngle, rotatePoint, rotateVector, snapValue } from './math';
import { getShapeDefinition } from './shapes';
import type { CanvasDocument, CanvasNode, Point, PortSide, Rect, ResizeHandle, ShapeType } from './types';

export function getWorldPosition(doc: CanvasDocument, nodeId: string): Point {
  let x = 0;
  let y = 0;
  let currentId: string | null = nodeId;
  const visited = new Set<string>();

  while (currentId) {
    if (visited.has(currentId)) break;
    visited.add(currentId);
    const node: CanvasNode | undefined = doc.nodes[currentId];
    if (!node) break;
    x += node.x;
    y += node.y;
    currentId = node.parentId;
  }

  return { x, y };
}

export function getWorldRect(doc: CanvasDocument, nodeId: string): Rect {
  const node = doc.nodes[nodeId];
  if (!node) return { x: 0, y: 0, width: 0, height: 0 };
  const pos = getWorldPosition(doc, nodeId);
  return {
    x: pos.x,
    y: pos.y,
    width: node.width,
    height: node.height,
  };
}

export function worldToLocal(doc: CanvasDocument, parentId: string | null, worldPt: Point): Point {
  if (!parentId) return { x: worldPt.x, y: worldPt.y };
  const parentPos = getWorldPosition(doc, parentId);
  return {
    x: worldPt.x - parentPos.x,
    y: worldPt.y - parentPos.y,
  };
}

/**
 * Converts a world point into a node's own local (0..width, 0..height) coordinate space,
 * taking the node's rotation around its world center into account.
 */
export function worldToNodeLocal(doc: CanvasDocument, nodeId: string, worldPt: Point): Point {
  const rect = getWorldRect(doc, nodeId);
  const node = doc.nodes[nodeId];
  const rot = normalizeAngle(node?.rotation ?? 0);
  if (rot === 0) {
    return { x: worldPt.x - rect.x, y: worldPt.y - rect.y };
  }
  const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  const unrotated = rotatePoint(worldPt, center, -rot);
  return { x: unrotated.x - rect.x, y: unrotated.y - rect.y };
}

/**
 * Returns the axis-aligned bounding box enclosing a rotated node in world space.
 */
export function getRotatedBoundingBox(doc: CanvasDocument, nodeId: string): Rect {
  const rect = getWorldRect(doc, nodeId);
  const rot = normalizeAngle(doc.nodes[nodeId]?.rotation ?? 0);
  if (rot === 0) return rect;

  const center = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  const corners = [
    rotatePoint({ x: rect.x, y: rect.y }, center, rot),
    rotatePoint({ x: rect.x + rect.width, y: rect.y }, center, rot),
    rotatePoint({ x: rect.x + rect.width, y: rect.y + rect.height }, center, rot),
    rotatePoint({ x: rect.x, y: rect.y + rect.height }, center, rot),
  ];

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const c of corners) {
    minX = Math.min(minX, c.x);
    minY = Math.min(minY, c.y);
    maxX = Math.max(maxX, c.x);
    maxY = Math.max(maxY, c.y);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function isDescendantOf(doc: CanvasDocument, candidateId: string, ancestorId: string): boolean {
  let currentId: string | null = candidateId;
  const visited = new Set<string>();

  while (currentId) {
    if (currentId === ancestorId) return true;
    if (visited.has(currentId)) break;
    visited.add(currentId);
    const node: CanvasNode | undefined = doc.nodes[currentId];
    if (!node) break;
    currentId = node.parentId;
  }

  return false;
}

export function getDirectChildren(doc: CanvasDocument, parentId: string | null): CanvasNode[] {
  return Object.values(doc.nodes)
    .filter((n) => n.parentId === parentId)
    .sort((a, b) => a.zIndex - b.zIndex);
}

export function getDescendants(doc: CanvasDocument, nodeId: string): string[] {
  const result: string[] = [];
  const stack = getDirectChildren(doc, nodeId).map((c) => c.id);
  const visited = new Set<string>([nodeId]);

  while (stack.length > 0) {
    const id = stack.pop()!;
    if (visited.has(id)) continue;
    visited.add(id);
    result.push(id);
    for (const child of getDirectChildren(doc, id)) {
      stack.push(child.id);
    }
  }

  return result;
}

/**
 * Returns nodes in deterministic paint order:
 * roots sorted by zIndex, each followed immediately by its children sorted by zIndex recursively.
 * Nested objects always render cleanly on top of their parent without being clipped or resized.
 */
export function getRenderOrder(doc: CanvasDocument): CanvasNode[] {
  const childrenMap = new Map<string | null, CanvasNode[]>();
  for (const node of Object.values(doc.nodes)) {
    const key = node.parentId && doc.nodes[node.parentId] ? node.parentId : null;
    const list = childrenMap.get(key);
    if (list) list.push(node);
    else childrenMap.set(key, [node]);
  }

  for (const list of childrenMap.values()) {
    list.sort((a, b) => a.zIndex - b.zIndex);
  }

  const ordered: CanvasNode[] = [];
  const visited = new Set<string>();

  function visit(parentId: string | null): void {
    const kids = childrenMap.get(parentId);
    if (!kids) return;
    for (const child of kids) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      ordered.push(child);
      visit(child.id);
    }
  }

  visit(null);
  return ordered;
}

export function nodeContainsLocalPoint(
  node: CanvasNode,
  localX: number,
  localY: number
): boolean {
  if (node.type === 'freehand' && node.freehandPoints && node.freehandPoints.length > 0) {
    return containsFreehandPoint(
      { x: localX, y: localY },
      node.freehandPoints,
      node.width,
      node.height,
      Boolean(node.freehandClosed),
      node.strokeWidth
    );
  }
  const def = getShapeDefinition(node.type);
  return def.containsPoint(localX, localY, node.width, node.height, node.cornerRadius);
}

export function hitTestNode(
  doc: CanvasDocument,
  worldPt: Point,
  excludeIds?: Set<string>
): CanvasNode | null {
  const order = getRenderOrder(doc);
  for (let i = order.length - 1; i >= 0; i--) {
    const node = order[i];
    if (excludeIds?.has(node.id)) continue;
    const local = worldToNodeLocal(doc, node.id, worldPt);
    if (nodeContainsLocalPoint(node, local.x, local.y)) {
      return node;
    }
  }
  return null;
}

export function findDropParent(
  doc: CanvasDocument,
  draggedIds: Set<string>,
  worldCenter: Point
): CanvasNode | null {
  const order = getRenderOrder(doc);
  for (let i = order.length - 1; i >= 0; i--) {
    const candidate = order[i];
    if (draggedIds.has(candidate.id)) continue;

    // Prevent cycles: candidate cannot be a descendant of any dragged node
    let isChildOfDragged = false;
    for (const draggedId of draggedIds) {
      if (isDescendantOf(doc, candidate.id, draggedId)) {
        isChildOfDragged = true;
        break;
      }
    }
    if (isChildOfDragged) continue;

    const local = worldToNodeLocal(doc, candidate.id, worldCenter);
    if (nodeContainsLocalPoint(candidate, local.x, local.y)) {
      return candidate;
    }
  }
  return null;
}

export function getPortWorldInfo(
  doc: CanvasDocument,
  nodeId: string,
  port: PortSide
): { point: Point; normal: Point } | null {
  const node = doc.nodes[nodeId];
  if (!node) return null;
  const pos = getWorldPosition(doc, nodeId);
  const def = getShapeDefinition(node.type);
  const ports = def.getPorts(node.width, node.height);
  const info = ports[port];
  const unrotatedPt = {
    x: pos.x + info.local.x,
    y: pos.y + info.local.y,
  };
  const rot = normalizeAngle(node.rotation ?? 0);
  if (rot === 0) {
    return {
      point: unrotatedPt,
      normal: info.normal,
    };
  }
  const center = {
    x: pos.x + node.width / 2,
    y: pos.y + node.height / 2,
  };
  return {
    point: rotatePoint(unrotatedPt, center, rot),
    normal: rotateVector(info.normal, rot),
  };
}

export function getAllPortsWorldInfo(
  doc: CanvasDocument,
  nodeId: string
): Array<{ side: PortSide; point: Point; normal: Point }> {
  const sides: PortSide[] = ['top', 'right', 'bottom', 'left'];
  const results: Array<{ side: PortSide; point: Point; normal: Point }> = [];
  for (const side of sides) {
    const info = getPortWorldInfo(doc, nodeId, side);
    if (info) results.push({ side, ...info });
  }
  return results;
}

/**
 * Reparents a node while keeping its exact world position, width, height, and shape unchanged.
 * Returns false if reparenting would create a cycle or node doesn't exist.
 */
export function reparentNodePreservingWorld(
  doc: CanvasDocument,
  nodeId: string,
  newParentId: string | null
): boolean {
  const node = doc.nodes[nodeId];
  if (!node) return false;
  if (newParentId === nodeId) return false;
  if (newParentId && (!doc.nodes[newParentId] || isDescendantOf(doc, newParentId, nodeId))) {
    return false;
  }

  const currentWorld = getWorldPosition(doc, nodeId);
  node.parentId = newParentId;
  const newLocal = worldToLocal(doc, newParentId, currentWorld);
  node.x = newLocal.x;
  node.y = newLocal.y;

  // Put newly nested/unnested node at top of its sibling group
  const siblings = getDirectChildren(doc, newParentId).filter((s) => s.id !== nodeId);
  const maxZ = siblings.reduce((m, s) => Math.max(m, s.zIndex), 0);
  node.zIndex = maxZ + 1;
  return true;
}

export function getResizeHandles(
  worldRect: Rect,
  rotation = 0
): Array<{ handle: ResizeHandle; x: number; y: number }> {
  const { x, y, width, height } = worldRect;
  const cx = x + width / 2;
  const cy = y + height / 2;
  const raw: Array<{ handle: ResizeHandle; x: number; y: number }> = [
    { handle: 'nw', x, y },
    { handle: 'n', x: cx, y },
    { handle: 'ne', x: x + width, y },
    { handle: 'e', x: x + width, y: cy },
    { handle: 'se', x: x + width, y: y + height },
    { handle: 's', x: cx, y: y + height },
    { handle: 'sw', x, y: y + height },
    { handle: 'w', x, y: cy },
  ];

  const rot = normalizeAngle(rotation);
  if (rot === 0) return raw;

  const center = { x: cx, y: cy };
  return raw.map((h) => {
    const p = rotatePoint({ x: h.x, y: h.y }, center, rot);
    return { handle: h.handle, x: p.x, y: p.y };
  });
}

export function getRotationHandlePosition(
  worldRect: Rect,
  rotation = 0,
  zoom = 1
): { stemStart: Point; handle: Point } {
  const cx = worldRect.x + worldRect.width / 2;
  const cy = worldRect.y + worldRect.height / 2;
  const center = { x: cx, y: cy };
  const offset = 28 / Math.max(0.1, zoom);
  const rawStem = { x: cx, y: worldRect.y };
  const rawHandle = { x: cx, y: worldRect.y - offset };
  const rot = normalizeAngle(rotation);

  if (rot === 0) {
    return { stemStart: rawStem, handle: rawHandle };
  }
  return {
    stemStart: rotatePoint(rawStem, center, rot),
    handle: rotatePoint(rawHandle, center, rot),
  };
}

/**
 * Resizes a node from one of its 8 anchor handles while keeping all nested children
 * at their exact original world position, size, and shape.
 */
export function applyNodeAnchorResize(
  doc: CanvasDocument,
  nodeId: string,
  handle: ResizeHandle,
  initialRect: Rect,
  initialChildrenLocal: Map<string, Point>,
  delta: Point,
  options: { snap: boolean; gridSize: number; lockAspect: boolean; minSize?: number }
): boolean {
  const node = doc.nodes[nodeId];
  if (!node) return false;

  const minSize = options.minSize ?? 32;
  const rot = normalizeAngle(node.rotation ?? 0);

  let left = initialRect.x;
  let top = initialRect.y;
  let newWidth = initialRect.width;
  let newHeight = initialRect.height;

  if (rot === 0) {
    let right = initialRect.x + initialRect.width;
    let bottom = initialRect.y + initialRect.height;

    if (handle.includes('w')) {
      const rawLeft = Math.min(right - minSize, initialRect.x + delta.x);
      left = options.snap ? Math.min(right - minSize, snapValue(rawLeft, options.gridSize)) : rawLeft;
    }
    if (handle.includes('e')) {
      const rawRight = Math.max(left + minSize, initialRect.x + initialRect.width + delta.x);
      right = options.snap ? Math.max(left + minSize, snapValue(rawRight, options.gridSize)) : rawRight;
    }
    if (handle.includes('n')) {
      const rawTop = Math.min(bottom - minSize, initialRect.y + delta.y);
      top = options.snap ? Math.min(bottom - minSize, snapValue(rawTop, options.gridSize)) : rawTop;
    }
    if (handle.includes('s')) {
      const rawBottom = Math.max(top + minSize, initialRect.y + initialRect.height + delta.y);
      bottom = options.snap
        ? Math.max(top + minSize, snapValue(rawBottom, options.gridSize))
        : rawBottom;
    }

    newWidth = right - left;
    newHeight = bottom - top;

    if (options.lockAspect && handle.length === 2) {
      const side = Math.max(newWidth, newHeight);
      if (handle.includes('w')) left = right - side;
      if (handle.includes('n')) top = bottom - side;
      newWidth = side;
      newHeight = side;
    }
  } else {
    const rad = degToRad(rot);
    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    // Project world delta into node's rotated local space
    const localDx = delta.x * cos + delta.y * sin;
    const localDy = -delta.x * sin + delta.y * cos;

    let l = -initialRect.width / 2;
    let r = initialRect.width / 2;
    let t = -initialRect.height / 2;
    let b = initialRect.height / 2;

    if (handle.includes('w')) {
      l = Math.min(r - minSize, l + localDx);
      if (options.snap) {
        const w = Math.max(minSize, snapValue(r - l, options.gridSize));
        l = r - w;
      }
    }
    if (handle.includes('e')) {
      r = Math.max(l + minSize, r + localDx);
      if (options.snap) {
        const w = Math.max(minSize, snapValue(r - l, options.gridSize));
        r = l + w;
      }
    }
    if (handle.includes('n')) {
      t = Math.min(b - minSize, t + localDy);
      if (options.snap) {
        const h = Math.max(minSize, snapValue(b - t, options.gridSize));
        t = b - h;
      }
    }
    if (handle.includes('s')) {
      b = Math.max(t + minSize, b + localDy);
      if (options.snap) {
        const h = Math.max(minSize, snapValue(b - t, options.gridSize));
        b = t + h;
      }
    }

    newWidth = r - l;
    newHeight = b - t;

    if (options.lockAspect && handle.length === 2) {
      const side = Math.max(newWidth, newHeight);
      if (handle.includes('w')) l = r - side;
      else r = l + side;
      if (handle.includes('n')) t = b - side;
      else b = t + side;
      newWidth = side;
      newHeight = side;
    }

    const lcx = (l + r) / 2;
    const lcy = (t + b) / 2;
    const cx0 = initialRect.x + initialRect.width / 2;
    const cy0 = initialRect.y + initialRect.height / 2;
    const newCx = cx0 + lcx * cos - lcy * sin;
    const newCy = cy0 + lcx * sin + lcy * cos;

    left = newCx - newWidth / 2;
    top = newCy - newHeight / 2;
  }

  const deltaWorldX = left - initialRect.x;
  const deltaWorldY = top - initialRect.y;

  const newLocal = worldToLocal(doc, node.parentId, { x: left, y: top });
  node.x = newLocal.x;
  node.y = newLocal.y;
  node.width = newWidth;
  node.height = newHeight;

  // Compensate direct children's local (x, y) so nested objects stay stationary at original size & shape
  for (const [childId, initChildLocal] of initialChildrenLocal.entries()) {
    const child = doc.nodes[childId];
    if (!child) continue;
    child.x = initChildLocal.x - deltaWorldX;
    child.y = initChildLocal.y - deltaWorldY;
  }

  return true;
}

export const LABEL_FONT = '600 13px Inter, -apple-system, BlinkMacSystemFont, sans-serif';
export const LABEL_HEIGHT = 22;

export interface NodeLabelLayout {
  text: string;
  centerX: number;
  centerY: number;
  width: number;
  height: number;
  rect: Rect;
  straddlesEdge: boolean;
}

/**
 * Clamps a normalized label center coordinate (0..1 of object width/height)
 * so the label stays within the shape and overhangs any edge by at most 50% of its size.
 */
export function clampLabelPos(pos: Point, shapeType: ShapeType): Point {
  let x = clamp(pos.x, 0, 1);
  let y = clamp(pos.y, 0, 1);

  if (shapeType === 'circle') {
    const dx = (x - 0.5) / 0.5;
    const dy = (y - 0.5) / 0.5;
    const d = Math.hypot(dx, dy);
    if (d > 1) {
      x = 0.5 + (dx / d) * 0.5;
      y = 0.5 + (dy / d) * 0.5;
    }
  }

  return { x, y };
}

export function getNodeLabelLayout(
  doc: CanvasDocument,
  nodeId: string,
  measureTextWidth?: (text: string) => number
): NodeLabelLayout | null {
  const node = doc.nodes[nodeId];
  if (!node) return null;
  const trimmed = node.label.trim();
  if (!trimmed) return null;

  const measure = measureTextWidth ?? ((t: string) => t.length * 7.6);
  const maxTextW = Math.max(48, Math.max(node.width - 16, 180));

  let text = trimmed;
  if (measure(text) > maxTextW) {
    while (text.length > 1 && measure(`${text}…`) > maxTextW) {
      text = text.slice(0, -1);
    }
    text = `${text}…`;
  }

  const textW = measure(text);
  const pillW = Math.max(32, textW + 18);
  const pillH = LABEL_HEIGHT;

  let centerX: number;
  let centerY: number;

  if (node.labelPos) {
    const clamped = clampLabelPos(node.labelPos, node.type);
    centerX = clamped.x * node.width;
    centerY = clamped.y * node.height;
  } else if (node.image?.src) {
    centerX = node.width / 2;
    centerY = Math.max(pillH / 2 + 6, node.height - pillH / 2 - 10);
  } else if (getDirectChildren(doc, node.id).length > 0) {
    centerX = Math.min(node.width / 2, 14 + pillW / 2);
    centerY = Math.min(node.height / 2, 20);
  } else {
    centerX = node.width / 2;
    centerY = node.height / 2;
  }

  const rect: Rect = {
    x: centerX - pillW / 2,
    y: centerY - pillH / 2,
    width: pillW,
    height: pillH,
  };

  const corners: Point[] = [
    { x: rect.x, y: rect.y },
    { x: rect.x + rect.width, y: rect.y },
    { x: rect.x + rect.width, y: rect.y + rect.height },
    { x: rect.x, y: rect.y + rect.height },
  ];
  const straddlesEdge = corners.some((c) => !nodeContainsLocalPoint(node, c.x, c.y));

  return {
    text,
    centerX,
    centerY,
    width: pillW,
    height: pillH,
    rect,
    straddlesEdge,
  };
}

export function hitTestNodeLabel(
  doc: CanvasDocument,
  nodeId: string,
  worldPt: Point,
  measureTextWidth?: (text: string) => number,
  padding = 4
): boolean {
  const layout = getNodeLabelLayout(doc, nodeId, measureTextWidth);
  if (!layout) return false;
  const local = worldToNodeLocal(doc, nodeId, worldPt);
  return (
    local.x >= layout.rect.x - padding &&
    local.x <= layout.rect.x + layout.rect.width + padding &&
    local.y >= layout.rect.y - padding &&
    local.y <= layout.rect.y + layout.rect.height + padding
  );
}
