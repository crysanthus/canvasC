import type { Point, Rect } from './types';

export function add(a: Point, b: Point): Point {
  return { x: a.x + b.x, y: a.y + b.y };
}

export function sub(a: Point, b: Point): Point {
  return { x: a.x - b.x, y: a.y - b.y };
}

export function scale(p: Point, s: number): Point {
  return { x: p.x * s, y: p.y * s };
}

export function len(p: Point): number {
  return Math.hypot(p.x, p.y);
}

export function dist(a: Point, b: Point): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function dot(a: Point, b: Point): number {
  return a.x * b.x + a.y * b.y;
}

export function normalize(p: Point): Point {
  const l = Math.hypot(p.x, p.y);
  if (l < 1e-6) return { x: 0, y: 0 };
  return { x: p.x / l, y: p.y / l };
}

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

/**
 * Normalizes any angle in degrees to [0, 360), keeping 0 cleanly unsigned.
 */
export function normalizeAngle(deg: number): number {
  if (!Number.isFinite(deg)) return 0;
  const mod = ((deg % 360) + 360) % 360;
  return mod === 0 || Math.abs(mod - 360) < 1e-9 ? 0 : mod;
}

/**
 * Rotates a point clockwise around a center by angleDeg degrees.
 */
export function rotatePoint(pt: Point, center: Point, angleDeg: number): Point {
  const norm = normalizeAngle(angleDeg);
  if (norm === 0) return { x: pt.x, y: pt.y };
  const rad = degToRad(norm);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = pt.x - center.x;
  const dy = pt.y - center.y;
  return {
    x: center.x + dx * cos - dy * sin,
    y: center.y + dx * sin + dy * cos,
  };
}

/**
 * Rotates a 2D vector clockwise by angleDeg degrees.
 */
export function rotateVector(vec: Point, angleDeg: number): Point {
  const norm = normalizeAngle(angleDeg);
  if (norm === 0) return { x: vec.x, y: vec.y };
  const rad = degToRad(norm);
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: vec.x * cos - vec.y * sin,
    y: vec.x * sin + vec.y * cos,
  };
}

/**
 * Snap a scalar coordinate or dimension to the grid.
 * STRICTLY for nodes (objects) — connectors/wires must NEVER call grid snapping.
 */
export function snapValue(value: number, gridSize: number): number {
  if (gridSize <= 0) return value;
  return Math.round(value / gridSize) * gridSize;
}

/**
 * Snap a 2D point to the grid.
 * STRICTLY for nodes (objects) — connectors/wires must NEVER call grid snapping.
 */
export function snapPoint(point: Point, gridSize: number): Point {
  return {
    x: snapValue(point.x, gridSize),
    y: snapValue(point.y, gridSize),
  };
}

export function evalCubicBezier(p0: Point, cp1: Point, cp2: Point, p3: Point, t: number): Point {
  const u = 1 - t;
  const uu = u * u;
  const tt = t * t;
  const uuu = uu * u;
  const ttt = tt * t;
  return {
    x: uuu * p0.x + 3 * uu * t * cp1.x + 3 * u * tt * cp2.x + ttt * p3.x,
    y: uuu * p0.y + 3 * uu * t * cp1.y + 3 * u * tt * cp2.y + ttt * p3.y,
  };
}

export function evalCubicBezierTangent(p0: Point, cp1: Point, cp2: Point, p3: Point, t: number): Point {
  const u = 1 - t;
  const dx =
    3 * u * u * (cp1.x - p0.x) +
    6 * u * t * (cp2.x - cp1.x) +
    3 * t * t * (p3.x - cp2.x);
  const dy =
    3 * u * u * (cp1.y - p0.y) +
    6 * u * t * (cp2.y - cp1.y) +
    3 * t * t * (p3.y - cp2.y);
  return { x: dx, y: dy };
}

function closestPointOnSegment(pt: Point, a: Point, b: Point): { point: Point; distSq: number; segT: number } {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const abLenSq = abx * abx + aby * aby;
  if (abLenSq < 1e-8) {
    const dx = pt.x - a.x;
    const dy = pt.y - a.y;
    return { point: { x: a.x, y: a.y }, distSq: dx * dx + dy * dy, segT: 0 };
  }
  const segT = clamp(((pt.x - a.x) * abx + (pt.y - a.y) * aby) / abLenSq, 0, 1);
  const cx = a.x + segT * abx;
  const cy = a.y + segT * aby;
  const dx = pt.x - cx;
  const dy = pt.y - cy;
  return { point: { x: cx, y: cy }, distSq: dx * dx + dy * dy, segT };
}

export function distanceToCubicBezier(
  pt: Point,
  p0: Point,
  cp1: Point,
  cp2: Point,
  p3: Point,
  steps = 36
): { distance: number; t: number; closest: Point } {
  let minDistSq = Infinity;
  let bestT = 0;
  let bestPt = p0;
  let prev = p0;

  for (let i = 1; i <= steps; i++) {
    const tCurr = i / steps;
    const curr = evalCubicBezier(p0, cp1, cp2, p3, tCurr);
    const seg = closestPointOnSegment(pt, prev, curr);
    if (seg.distSq < minDistSq) {
      minDistSq = seg.distSq;
      bestPt = seg.point;
      bestT = ((i - 1) + seg.segT) / steps;
    }
    prev = curr;
  }

  return {
    distance: Math.sqrt(minDistSq),
    t: bestT,
    closest: bestPt,
  };
}

export function rectContainsPoint(rect: Rect, pt: Point): boolean {
  return (
    pt.x >= rect.x &&
    pt.x <= rect.x + rect.width &&
    pt.y >= rect.y &&
    pt.y <= rect.y + rect.height
  );
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.x <= b.x + b.width &&
    a.x + a.width >= b.x &&
    a.y <= b.y + b.height &&
    a.y + a.height >= b.y
  );
}

export function normalizeRect(p1: Point, p2: Point): Rect {
  const x = Math.min(p1.x, p2.x);
  const y = Math.min(p1.y, p2.y);
  return {
    x,
    y,
    width: Math.abs(p2.x - p1.x),
    height: Math.abs(p2.y - p1.y),
  };
}
