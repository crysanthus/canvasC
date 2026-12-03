import { clamp, dist, distanceToCubicBezier, dot, evalCubicBezier, normalize, sub } from './math';
import { getDescendants, getPortWorldInfo } from './scene';
import type { CanvasDocument, CanvasWire, Point, PortSide } from './types';

export interface WireSpringState {
  cp1: Point;
  v1: Point;
  cp2: Point;
  v2: Point;
  sleeping: boolean;
}

export interface WireCurve {
  p0: Point;
  cp1: Point;
  cp2: Point;
  p3: Point;
}

/**
 * Computes resting cubic Bezier control points for a flexible wire.
 * Operates strictly in continuous sub-pixel coordinates (NEVER grid-snapped).
 */
export function computeRestControlPoints(
  p0: Point,
  n0: Point,
  p3: Point,
  n3: Point,
  sag: number,
  tension: number,
  bendOffset: Point
): { cp1: Point; cp2: Point } {
  const d = dist(p0, p3);
  const baseHandle = clamp(d * (0.32 + tension * 0.35), 34, 240);

  const dir01 = d > 1e-3 ? normalize(sub(p3, p0)) : { x: 1, y: 0 };
  const dir10 = { x: -dir01.x, y: -dir01.y };

  // Boost handle length gently when ports face away from target so wires loop organically
  const facing0 = dot(n0, dir01);
  const facing3 = dot(n3, dir10);
  const len1 = facing0 < 0 ? baseHandle * (1 + (-facing0) * 0.45) : baseHandle;
  const len2 = facing3 < 0 ? baseHandle * (1 + (-facing3) * 0.45) : baseHandle;

  const sagY = clamp(d * Math.max(0, sag) * 0.24, 0, 140);

  return {
    cp1: {
      x: p0.x + n0.x * len1 + bendOffset.x,
      y: p0.y + n0.y * len1 + sagY + bendOffset.y,
    },
    cp2: {
      x: p3.x + n3.x * len2 + bendOffset.x,
      y: p3.y + n3.y * len2 + sagY + bendOffset.y,
    },
  };
}

export function getWireEndpoints(
  doc: CanvasDocument,
  wire: CanvasWire
): { p0: Point; n0: Point; p3: Point; n3: Point } | null {
  const src = getPortWorldInfo(doc, wire.sourceNodeId, wire.sourcePort);
  const dst = getPortWorldInfo(doc, wire.targetNodeId, wire.targetPort);
  if (!src || !dst) return null;
  return {
    p0: src.point,
    n0: src.normal,
    p3: dst.point,
    n3: dst.normal,
  };
}

/**
 * Damped 2D spring simulation for flexible wires.
 * Control points chase rest targets smoothly with cable sag and subtle bounce.
 */
export class WirePhysicsEngine {
  private springs = new Map<string, WireSpringState>();
  private previewSpring: WireSpringState | null = null;

  wakeWire(id: string): void {
    const s = this.springs.get(id);
    if (s) s.sleeping = false;
  }

  wakeAll(doc?: CanvasDocument): void {
    for (const s of this.springs.values()) {
      s.sleeping = false;
    }
    if (doc) {
      for (const wire of Object.values(doc.wires)) {
        this.getLiveCurve(doc, wire);
        const s = this.springs.get(wire.id);
        if (s) s.sleeping = false;
      }
    }
  }

  wakeWiresForNodes(doc: CanvasDocument, nodeIds: Iterable<string>): void {
    const affected = new Set<string>();
    for (const id of nodeIds) {
      affected.add(id);
      for (const desc of getDescendants(doc, id)) {
        affected.add(desc);
      }
    }
    for (const wire of Object.values(doc.wires)) {
      if (affected.has(wire.sourceNodeId) || affected.has(wire.targetNodeId)) {
        const s = this.springs.get(wire.id);
        if (s) s.sleeping = false;
      }
    }
  }

  pluckWire(doc: CanvasDocument, wireId: string, impulse: Point = { x: 0, y: 140 }): void {
    const wire = doc.wires[wireId];
    if (!wire) return;
    this.getLiveCurve(doc, wire);
    const s = this.springs.get(wireId);
    if (!s) return;
    s.v1.x += impulse.x;
    s.v1.y += impulse.y;
    s.v2.x += impulse.x;
    s.v2.y += impulse.y;
    s.sleeping = false;
  }

  pluckAll(doc: CanvasDocument, impulse: Point = { x: 0, y: 160 }): void {
    for (const id of Object.keys(doc.wires)) {
      this.pluckWire(doc, id, impulse);
    }
  }

  resetWireToRest(doc: CanvasDocument, wireId: string): void {
    const wire = doc.wires[wireId];
    if (!wire) return;
    const ep = getWireEndpoints(doc, wire);
    if (!ep) return;
    const rest = computeRestControlPoints(
      ep.p0,
      ep.n0,
      ep.p3,
      ep.n3,
      wire.sag,
      wire.tension,
      wire.bendOffset
    );
    this.springs.set(wireId, {
      cp1: { ...rest.cp1 },
      v1: { x: 0, y: 0 },
      cp2: { ...rest.cp2 },
      v2: { x: 0, y: 0 },
      sleeping: true,
    });
  }

  /**
   * Immediately updates a wire's bend offset and snaps its live spring to match
   * while user is actively sculpting the midpoint handle.
   */
  snapSpringDuringSculpt(doc: CanvasDocument, wire: CanvasWire): void {
    const ep = getWireEndpoints(doc, wire);
    if (!ep) return;
    const rest = computeRestControlPoints(
      ep.p0,
      ep.n0,
      ep.p3,
      ep.n3,
      wire.sag,
      wire.tension,
      wire.bendOffset
    );
    this.springs.set(wire.id, {
      cp1: { ...rest.cp1 },
      v1: { x: 0, y: 0 },
      cp2: { ...rest.cp2 },
      v2: { x: 0, y: 0 },
      sleeping: true,
    });
  }

  getLiveCurve(doc: CanvasDocument, wire: CanvasWire): WireCurve | null {
    const ep = getWireEndpoints(doc, wire);
    if (!ep) return null;

    let s = this.springs.get(wire.id);
    if (!s) {
      const rest = computeRestControlPoints(
        ep.p0,
        ep.n0,
        ep.p3,
        ep.n3,
        wire.sag,
        wire.tension,
        wire.bendOffset
      );
      s = {
        cp1: { ...rest.cp1 },
        v1: { x: 0, y: 0 },
        cp2: { ...rest.cp2 },
        v2: { x: 0, y: 0 },
        sleeping: true,
      };
      this.springs.set(wire.id, s);
    }

    return {
      p0: ep.p0,
      cp1: s.cp1,
      cp2: s.cp2,
      p3: ep.p3,
    };
  }

  getPreviewCurve(
    p0: Point,
    n0: Point,
    p3: Point,
    n3: Point,
    sag: number,
    tension: number
  ): WireCurve {
    const rest = computeRestControlPoints(p0, n0, p3, n3, sag, tension, { x: 0, y: 0 });
    if (!this.previewSpring) {
      this.previewSpring = {
        cp1: { ...rest.cp1 },
        v1: { x: 0, y: 0 },
        cp2: { ...rest.cp2 },
        v2: { x: 0, y: 0 },
        sleeping: false,
      };
    } else {
      this.previewSpring.sleeping = false;
    }

    return {
      p0,
      cp1: this.previewSpring.cp1,
      cp2: this.previewSpring.cp2,
      p3,
    };
  }

  clearPreview(): void {
    this.previewSpring = null;
  }

  stepPreview(
    p0: Point,
    n0: Point,
    p3: Point,
    n3: Point,
    doc: CanvasDocument,
    dtSeconds: number
  ): void {
    if (!this.previewSpring) return;
    const rest = computeRestControlPoints(
      p0,
      n0,
      p3,
      n3,
      doc.wirePhysics.defaultSag,
      doc.wirePhysics.defaultTension,
      { x: 0, y: 0 }
    );
    this.integrateSpring(
      this.previewSpring,
      rest.cp1,
      rest.cp2,
      doc.wirePhysics.stiffness,
      doc.wirePhysics.damping,
      dtSeconds
    );
  }

  /**
   * Advances all active wire springs by dtSeconds.
   * Returns true if at least one wire is still animating.
   */
  step(doc: CanvasDocument, dtSeconds: number): boolean {
    let anyAwake = false;
    const stiffness = doc.wirePhysics.stiffness;
    const damping = doc.wirePhysics.damping;

    for (const wire of Object.values(doc.wires)) {
      const s = this.springs.get(wire.id);
      if (!s) continue;

      const ep = getWireEndpoints(doc, wire);
      if (!ep) continue;

      const rest = computeRestControlPoints(
        ep.p0,
        ep.n0,
        ep.p3,
        ep.n3,
        wire.sag,
        wire.tension,
        wire.bendOffset
      );

      // Check if rest moved noticeably while sleeping
      if (s.sleeping) {
        const delta =
          Math.hypot(rest.cp1.x - s.cp1.x, rest.cp1.y - s.cp1.y) +
          Math.hypot(rest.cp2.x - s.cp2.x, rest.cp2.y - s.cp2.y);
        if (delta > 0.15) {
          s.sleeping = false;
        } else {
          continue;
        }
      }

      this.integrateSpring(s, rest.cp1, rest.cp2, stiffness, damping, dtSeconds);
      if (!s.sleeping) {
        anyAwake = true;
      }
    }

    if (this.previewSpring && !this.previewSpring.sleeping) {
      anyAwake = true;
    }

    return anyAwake;
  }

  private integrateSpring(
    s: WireSpringState,
    target1: Point,
    target2: Point,
    stiffness: number,
    damping: number,
    dtSeconds: number
  ): void {
    const clampedDt = Math.min(Math.max(dtSeconds, 0.001), 0.032);
    const subSteps = 2;
    const h = clampedDt / subSteps;

    for (let i = 0; i < subSteps; i++) {
      // Control point 1
      const ax1 = stiffness * (target1.x - s.cp1.x) - damping * s.v1.x;
      const ay1 = stiffness * (target1.y - s.cp1.y) - damping * s.v1.y;
      s.v1.x += ax1 * h;
      s.v1.y += ay1 * h;
      s.cp1.x += s.v1.x * h;
      s.cp1.y += s.v1.y * h;

      // Control point 2
      const ax2 = stiffness * (target2.x - s.cp2.x) - damping * s.v2.x;
      const ay2 = stiffness * (target2.y - s.cp2.y) - damping * s.v2.y;
      s.v2.x += ax2 * h;
      s.v2.y += ay2 * h;
      s.cp2.x += s.v2.x * h;
      s.cp2.y += s.v2.y * h;
    }

    const disp =
      Math.hypot(target1.x - s.cp1.x, target1.y - s.cp1.y) +
      Math.hypot(target2.x - s.cp2.x, target2.y - s.cp2.y);
    const speed = Math.hypot(s.v1.x, s.v1.y) + Math.hypot(s.v2.x, s.v2.y);

    if (disp < 0.08 && speed < 0.08) {
      s.cp1.x = target1.x;
      s.cp1.y = target1.y;
      s.cp2.x = target2.x;
      s.cp2.y = target2.y;
      s.v1.x = 0;
      s.v1.y = 0;
      s.v2.x = 0;
      s.v2.y = 0;
      s.sleeping = true;
    }
  }

  hitTestWire(doc: CanvasDocument, worldPt: Point, toleranceWorld: number): CanvasWire | null {
    let bestWire: CanvasWire | null = null;
    let bestDist = toleranceWorld;

    const wires = Object.values(doc.wires);
    for (let i = wires.length - 1; i >= 0; i--) {
      const wire = wires[i];
      const curve = this.getLiveCurve(doc, wire);
      if (!curve) continue;
      const hit = distanceToCubicBezier(worldPt, curve.p0, curve.cp1, curve.cp2, curve.p3, 36);
      if (hit.distance <= bestDist) {
        bestDist = hit.distance;
        bestWire = wire;
      }
    }

    return bestWire;
  }

  getWireMidpoint(curve: WireCurve): Point {
    return evalCubicBezier(curve.p0, curve.cp1, curve.cp2, curve.p3, 0.5);
  }

  prune(doc: CanvasDocument): void {
    for (const key of this.springs.keys()) {
      if (!doc.wires[key]) {
        this.springs.delete(key);
      }
    }
  }

  clear(): void {
    this.springs.clear();
    this.previewSpring = null;
  }
}

export function oppositeNormalForCursor(sourcePoint: Point, cursorPoint: Point): Point {
  const d = dist(sourcePoint, cursorPoint);
  if (d < 1e-3) return { x: -1, y: 0 };
  return normalize(sub(sourcePoint, cursorPoint));
}

export function inferBestPortTowards(
  fromPt: Point,
  toPt: Point
): PortSide {
  const dx = toPt.x - fromPt.x;
  const dy = toPt.y - fromPt.y;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'right' : 'left';
  }
  return dy >= 0 ? 'bottom' : 'top';
}
