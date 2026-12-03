import { clamp, dist, lerp } from './math';
import type { Point, Rect } from './types';

export type CorrectedStrokeKind = 'none' | 'line' | 'circle' | 'rect' | 'polygon' | 'smooth';

export interface ProcessedFreehandStroke {
  worldPoints: Point[];
  rawSmoothWorldPoints: Point[];
  closed: boolean;
  sharpCorners: boolean;
  correctedKind: CorrectedStrokeKind;
}

/**
 * Filters incoming pointer samples to remove jitter and apply real-time EMA smoothing
 * like iPen / Apple Pencil ink engines.
 */
export function filterFreehandPoint(
  rawPoints: Point[],
  smoothedPoints: Point[],
  nextPoint: Point,
  smoothness: number,
  minDist = 2.5
): { accepted: boolean; smoothed: Point } {
  if (rawPoints.length === 0 || smoothedPoints.length === 0) {
    return { accepted: true, smoothed: { ...nextPoint } };
  }
  const lastRaw = rawPoints[rawPoints.length - 1];
  if (dist(lastRaw, nextPoint) < minDist) {
    return { accepted: false, smoothed: nextPoint };
  }

  const alpha = clamp(1 - smoothness * 0.65, 0.25, 1);
  const prev = smoothedPoints[smoothedPoints.length - 1];
  return {
    accepted: true,
    smoothed: {
      x: lerp(prev.x, nextPoint.x, alpha),
      y: lerp(prev.y, nextPoint.y, alpha),
    },
  };
}

function pointToSegmentDist(pt: Point, a: Point, b: Point): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-8) return dist(pt, a);
  const t = clamp(((pt.x - a.x) * abx + (pt.y - a.y) * aby) / lenSq, 0, 1);
  return Math.hypot(pt.x - (a.x + t * abx), pt.y - (a.y + t * aby));
}

export function simplifyRDP(points: Point[], epsilon: number): Point[] {
  if (points.length <= 2) return points.map((p) => ({ ...p }));

  let maxDist = 0;
  let maxIndex = 0;
  const start = points[0];
  const end = points[points.length - 1];

  for (let i = 1; i < points.length - 1; i++) {
    const d = pointToSegmentDist(points[i], start, end);
    if (d > maxDist) {
      maxDist = d;
      maxIndex = i;
    }
  }

  if (maxDist > epsilon) {
    const left = simplifyRDP(points.slice(0, maxIndex + 1), epsilon);
    const right = simplifyRDP(points.slice(maxIndex), epsilon);
    return [...left.slice(0, -1), ...right];
  }

  return [{ ...start }, { ...end }];
}

export function smoothPolyline(points: Point[], iterations = 1, closed = false): Point[] {
  if (points.length <= 2 || iterations <= 0) {
    return points.map((p) => ({ ...p }));
  }

  let current = points.map((p) => ({ ...p }));
  for (let iter = 0; iter < iterations; iter++) {
    const next: Point[] = [];
    const n = current.length;

    if (closed) {
      for (let i = 0; i < n; i++) {
        const p0 = current[i];
        const p1 = current[(i + 1) % n];
        next.push(
          { x: lerp(p0.x, p1.x, 0.25), y: lerp(p0.y, p1.y, 0.25) },
          { x: lerp(p0.x, p1.x, 0.75), y: lerp(p0.y, p1.y, 0.75) }
        );
      }
    } else {
      next.push({ ...current[0] });
      for (let i = 0; i < n - 1; i++) {
        const p0 = current[i];
        const p1 = current[i + 1];
        if (i > 0) {
          next.push({ x: lerp(p0.x, p1.x, 0.25), y: lerp(p0.y, p1.y, 0.25) });
        }
        if (i < n - 2) {
          next.push({ x: lerp(p0.x, p1.x, 0.75), y: lerp(p0.y, p1.y, 0.75) });
        }
      }
      next.push({ ...current[n - 1] });
    }
    current = next;
  }
  return current;
}

function getBounds(points: Point[]): { minX: number; minY: number; maxX: number; maxY: number; diag: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    diag: Math.hypot(maxX - minX, maxY - minY),
  };
}

function snapLineEndAngle(start: Point, end: Point, snapToleranceDeg = 7): Point {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-3) return { ...end };

  const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const candidates = [0, 45, 90, 135, 180, -180, -135, -90, -45];
  for (const target of candidates) {
    if (Math.abs(angleDeg - target) <= snapToleranceDeg) {
      const rad = (target * Math.PI) / 180;
      return {
        x: start.x + Math.cos(rad) * len,
        y: start.y + Math.sin(rad) * len,
      };
    }
  }
  return { ...end };
}

function tryDetectEllipse(points: Point[]): Point[] | null {
  const b = getBounds(points);
  const rx = (b.maxX - b.minX) / 2;
  const ry = (b.maxY - b.minY) / 2;
  if (rx < 10 || ry < 10) return null;
  if (Math.max(rx / ry, ry / rx) > 2.2) return null;

  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;

  let errSum = 0;
  let quadrants = 0;
  for (const p of points) {
    const nx = (p.x - cx) / rx;
    const ny = (p.y - cy) / ry;
    const r = Math.hypot(nx, ny);
    errSum += Math.abs(r - 1);
    if (nx >= 0 && ny >= 0) quadrants |= 1;
    else if (nx < 0 && ny >= 0) quadrants |= 2;
    else if (nx < 0 && ny < 0) quadrants |= 4;
    else quadrants |= 8;
  }

  if (quadrants !== 15) return null;
  const meanErr = errSum / points.length;
  if (meanErr > 0.16) return null;

  const steps = 36;
  const fitted: Point[] = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    fitted.push({
      x: cx + Math.cos(a) * rx,
      y: cy + Math.sin(a) * ry,
    });
  }
  return fitted;
}

function tryBuildCleanRectangle(verts: Point[]): Point[] | null {
  if (verts.length !== 4) return null;

  // Check all 4 interior angles are roughly 90 deg (65..115 deg)
  for (let i = 0; i < 4; i++) {
    const prev = verts[(i + 3) % 4];
    const curr = verts[i];
    const next = verts[(i + 1) % 4];
    const v1 = { x: prev.x - curr.x, y: prev.y - curr.y };
    const v2 = { x: next.x - curr.x, y: next.y - curr.y };
    const l1 = Math.hypot(v1.x, v1.y);
    const l2 = Math.hypot(v2.x, v2.y);
    if (l1 < 8 || l2 < 8) return null;
    const cos = clamp((v1.x * v2.x + v1.y * v2.y) / (l1 * l2), -1, 1);
    const angleDeg = (Math.acos(cos) * 180) / Math.PI;
    if (angleDeg < 65 || angleDeg > 115) return null;
  }

  // Primary edge angle
  const edgeDx = verts[1].x - verts[0].x;
  const edgeDy = verts[1].y - verts[0].y;
  let angle = Math.atan2(edgeDy, edgeDx);
  const deg = (angle * 180) / Math.PI;

  // Snap nearly axis-aligned rectangles cleanly to 0 / 90 deg
  const nearest90 = Math.round(deg / 90) * 90;
  if (Math.abs(deg - nearest90) <= 12) {
    angle = (nearest90 * Math.PI) / 180;
  }

  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const cx = (verts[0].x + verts[1].x + verts[2].x + verts[3].x) / 4;
  const cy = (verts[0].y + verts[1].y + verts[2].y + verts[3].y) / 4;

  let minU = Infinity;
  let minV = Infinity;
  let maxU = -Infinity;
  let maxV = -Infinity;
  for (const p of verts) {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const u = dx * cos - dy * sin;
    const v = dx * sin + dy * cos;
    minU = Math.min(minU, u);
    minV = Math.min(minV, v);
    maxU = Math.max(maxU, u);
    maxV = Math.max(maxV, v);
  }

  const rCos = Math.cos(angle);
  const rSin = Math.sin(angle);
  const toWorld = (u: number, v: number): Point => ({
    x: cx + u * rCos - v * rSin,
    y: cy + u * rSin + v * rCos,
  });

  return [
    toWorld(minU, minV),
    toWorld(maxU, minV),
    toWorld(maxU, maxV),
    toWorld(minU, maxV),
  ];
}

function tryDetectPolygonOrRect(
  points: Point[],
  bboxDiag: number
): { points: Point[]; kind: 'rect' | 'polygon' } | null {
  if (points.length < 4 || bboxDiag < 20) return null;

  const ring = points.map((p) => ({ ...p }));
  if (dist(ring[0], ring[ring.length - 1]) < 4) {
    ring.pop();
  }
  if (ring.length < 4) return null;

  // Rotate ring to start at farthest point from centroid so start/end doesn't cut a corner
  let cx = 0;
  let cy = 0;
  for (const p of ring) {
    cx += p.x;
    cy += p.y;
  }
  cx /= ring.length;
  cy /= ring.length;

  let startIdx = 0;
  let maxR = -1;
  for (let i = 0; i < ring.length; i++) {
    const r = Math.hypot(ring[i].x - cx, ring[i].y - cy);
    if (r > maxR) {
      maxR = r;
      startIdx = i;
    }
  }
  const rotated = [...ring.slice(startIdx), ...ring.slice(0, startIdx), { ...ring[startIdx] }];
  const eps = clamp(bboxDiag * 0.055, 6, 22);
  const simplified = simplifyRDP(rotated, eps);
  if (simplified.length > 1) simplified.pop();

  if (simplified.length < 3 || simplified.length > 6) return null;

  // Verify points stay reasonably tight to simplified polygon edges
  let errSum = 0;
  for (const p of ring) {
    let minD = Infinity;
    for (let i = 0; i < simplified.length; i++) {
      const d = pointToSegmentDist(p, simplified[i], simplified[(i + 1) % simplified.length]);
      if (d < minD) minD = d;
    }
    errSum += minD;
  }
  if (errSum / ring.length > Math.max(7, bboxDiag * 0.038)) return null;

  const rectVerts = tryBuildCleanRectangle(simplified);
  if (rectVerts) {
    return { points: rectVerts, kind: 'rect' };
  }
  return { points: simplified, kind: 'polygon' };
}

/**
 * Processes a raw freehand stroke into smooth curves and optional iPen-style Edge Correction
 * (straight lines, clean circles/ellipses, crisp rectangles/polygons, or stabilized smooth strokes).
 */
export function processFreehandStroke(
  rawInput: Point[],
  options: { smoothness: number; edgeCorrection: boolean; autoClose: boolean }
): ProcessedFreehandStroke {
  const input =
    rawInput.length >= 2
      ? rawInput.map((p) => ({ ...p }))
      : rawInput.length === 1
        ? [{ ...rawInput[0] }, { x: rawInput[0].x + 2, y: rawInput[0].y }]
        : [
            { x: 0, y: 0 },
            { x: 10, y: 0 },
          ];

  const bounds = getBounds(input);
  const closed =
    options.autoClose &&
    input.length >= 6 &&
    dist(input[0], input[input.length - 1]) <= Math.max(18, bounds.diag * 0.14);

  // Preserve light-smoothed original stroke for toggling edge correction off later
  const rawEps = 0.8 + options.smoothness * 1.2;
  const rawSimplified = simplifyRDP(input, rawEps);
  const rawSmoothWorldPoints =
    options.smoothness > 0.25
      ? smoothPolyline(rawSimplified, 1, closed)
      : rawSimplified;

  if (!options.edgeCorrection) {
    return {
      worldPoints: rawSmoothWorldPoints,
      rawSmoothWorldPoints,
      closed,
      sharpCorners: false,
      correctedKind: 'none',
    };
  }

  // 1. Straight line detection (open strokes)
  if (!closed) {
    const start = input[0];
    const end = input[input.length - 1];
    const chord = dist(start, end);
    if (chord >= 16) {
      let maxDev = 0;
      for (const p of input) {
        const d = pointToSegmentDist(p, start, end);
        if (d > maxDev) maxDev = d;
      }
      if (maxDev <= Math.max(7, chord * 0.055)) {
        const snappedEnd = snapLineEndAngle(start, end);
        return {
          worldPoints: [{ ...start }, snappedEnd],
          rawSmoothWorldPoints,
          closed: false,
          sharpCorners: true,
          correctedKind: 'line',
        };
      }
    }
  }

  // 2. Closed geometric shape correction: Circle/Ellipse -> Rect -> Polygon
  if (closed) {
    const ellipsePts = tryDetectEllipse(input);
    if (ellipsePts) {
      return {
        worldPoints: ellipsePts,
        rawSmoothWorldPoints,
        closed: true,
        sharpCorners: false,
        correctedKind: 'circle',
      };
    }

    const poly = tryDetectPolygonOrRect(input, bounds.diag);
    if (poly) {
      return {
        worldPoints: poly.points,
        rawSmoothWorldPoints,
        closed: true,
        sharpCorners: true,
        correctedKind: poly.kind,
      };
    }
  }

  // 3. Smooth freeform fallback (hand-jitter cleanup + curve smoothing)
  const smoothEps = clamp(2 + options.smoothness * 4, 2, 6);
  const simplified = simplifyRDP(input, smoothEps);
  const smoothed = smoothPolyline(simplified, 1, closed);
  return {
    worldPoints: smoothed,
    rawSmoothWorldPoints,
    closed,
    sharpCorners: false,
    correctedKind: 'smooth',
  };
}

export function normalizeFreehandPoints(
  worldPoints: Point[],
  extraPointsForBounds?: Point[]
): { rect: Rect; normalized: Point[]; normalizedExtra?: Point[] } {
  const all = extraPointsForBounds ? [...worldPoints, ...extraPointsForBounds] : worldPoints;
  const b = getBounds(all);
  const rawW = b.maxX - b.minX;
  const rawH = b.maxY - b.minY;
  const width = Math.max(20, rawW);
  const height = Math.max(20, rawH);
  const padX = (width - rawW) / 2;
  const padY = (height - rawH) / 2;

  const rect: Rect = {
    x: b.minX - padX,
    y: b.minY - padY,
    width,
    height,
  };

  const normFn = (p: Point): Point => ({
    x: (p.x - rect.x) / rect.width,
    y: (p.y - rect.y) / rect.height,
  });

  return {
    rect,
    normalized: worldPoints.map(normFn),
    normalizedExtra: extraPointsForBounds ? extraPointsForBounds.map(normFn) : undefined,
  };
}

export function denormalizeFreehandPoints(
  normalized: Point[],
  width: number,
  height: number
): Point[] {
  return normalized.map((p) => ({
    x: p.x * width,
    y: p.y * height,
  }));
}

/**
 * Builds a C1-smooth quadratic Bezier Path2D (or crisp polyline for sharp edge-corrected corners).
 */
export function buildFreehandPath(
  localPoints: Point[],
  closed: boolean,
  sharpCorners: boolean
): Path2D {
  const path = new Path2D();
  if (localPoints.length === 0) return path;

  if (localPoints.length === 1) {
    path.arc(localPoints[0].x, localPoints[0].y, 1.5, 0, Math.PI * 2);
    return path;
  }

  if (sharpCorners || localPoints.length === 2) {
    path.moveTo(localPoints[0].x, localPoints[0].y);
    for (let i = 1; i < localPoints.length; i++) {
      path.lineTo(localPoints[i].x, localPoints[i].y);
    }
    if (closed) path.closePath();
    return path;
  }

  if (closed) {
    const n = localPoints.length;
    const startMid = {
      x: (localPoints[n - 1].x + localPoints[0].x) / 2,
      y: (localPoints[n - 1].y + localPoints[0].y) / 2,
    };
    path.moveTo(startMid.x, startMid.y);
    for (let i = 0; i < n; i++) {
      const curr = localPoints[i];
      const next = localPoints[(i + 1) % n];
      const mid = {
        x: (curr.x + next.x) / 2,
        y: (curr.y + next.y) / 2,
      };
      path.quadraticCurveTo(curr.x, curr.y, mid.x, mid.y);
    }
    path.closePath();
    return path;
  }

  path.moveTo(localPoints[0].x, localPoints[0].y);
  for (let i = 1; i < localPoints.length - 1; i++) {
    const mid = {
      x: (localPoints[i].x + localPoints[i + 1].x) / 2,
      y: (localPoints[i].y + localPoints[i + 1].y) / 2,
    };
    path.quadraticCurveTo(localPoints[i].x, localPoints[i].y, mid.x, mid.y);
  }
  const last = localPoints[localPoints.length - 1];
  path.lineTo(last.x, last.y);
  return path;
}

function pointInPolygon(pt: Point, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > pt.y !== yj > pt.y &&
      pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function containsFreehandPoint(
  localPt: Point,
  normalizedPoints: Point[],
  width: number,
  height: number,
  closed: boolean,
  strokeWidth: number
): boolean {
  if (normalizedPoints.length === 0) return false;
  const pts = denormalizeFreehandPoints(normalizedPoints, width, height);

  if (closed && pts.length >= 3 && pointInPolygon(localPt, pts)) {
    return true;
  }

  const tol = closed
    ? Math.max(8, strokeWidth / 2 + 5)
    : Math.max(10, strokeWidth / 2 + 6);

  for (let i = 0; i < pts.length - 1; i++) {
    if (pointToSegmentDist(localPt, pts[i], pts[i + 1]) <= tol) {
      return true;
    }
  }
  if (closed && pts.length >= 2) {
    if (pointToSegmentDist(localPt, pts[pts.length - 1], pts[0]) <= tol) {
      return true;
    }
  }
  return false;
}
