import type { Point, PortSide, ShapeType } from './types';

export interface PortLocalInfo {
  local: Point;
  normal: Point;
}

export interface ShapeDefinition {
  type: ShapeType;
  label: string;
  buildPath(width: number, height: number, cornerRadius: number): Path2D;
  getPorts(width: number, height: number): Record<PortSide, PortLocalInfo>;
  containsPoint(localX: number, localY: number, width: number, height: number, cornerRadius: number): boolean;
}

function buildRoundedRectPath(width: number, height: number, cornerRadius: number): Path2D {
  const path = new Path2D();
  const r = Math.max(0, Math.min(cornerRadius, width / 2, height / 2));

  if (typeof path.roundRect === 'function') {
    path.roundRect(0, 0, width, height, r);
    return path;
  }

  // Fallback for environments where Path2D.roundRect is unavailable
  path.moveTo(r, 0);
  path.lineTo(width - r, 0);
  path.quadraticCurveTo(width, 0, width, r);
  path.lineTo(width, height - r);
  path.quadraticCurveTo(width, height, width - r, height);
  path.lineTo(r, height);
  path.quadraticCurveTo(0, height, 0, height - r);
  path.lineTo(0, r);
  path.quadraticCurveTo(0, 0, r, 0);
  path.closePath();
  return path;
}

function standardCardinalPorts(width: number, height: number): Record<PortSide, PortLocalInfo> {
  return {
    top: { local: { x: width / 2, y: 0 }, normal: { x: 0, y: -1 } },
    right: { local: { x: width, y: height / 2 }, normal: { x: 1, y: 0 } },
    bottom: { local: { x: width / 2, y: height }, normal: { x: 0, y: 1 } },
    left: { local: { x: 0, y: height / 2 }, normal: { x: -1, y: 0 } },
  };
}

export const rectShape: ShapeDefinition = {
  type: 'rect',
  label: 'Rectangle',
  buildPath(width: number, height: number, cornerRadius: number): Path2D {
    return buildRoundedRectPath(width, height, cornerRadius);
  },
  getPorts: standardCardinalPorts,
  containsPoint(localX: number, localY: number, width: number, height: number, cornerRadius: number): boolean {
    if (localX < 0 || localX > width || localY < 0 || localY > height) return false;
    const r = Math.max(0, Math.min(cornerRadius, width / 2, height / 2));
    if (r <= 0) return true;

    // Check rounded corners
    const inLeft = localX < r;
    const inRight = localX > width - r;
    const inTop = localY < r;
    const inBottom = localY > height - r;

    if (inLeft && inTop) {
      return Math.hypot(localX - r, localY - r) <= r;
    }
    if (inRight && inTop) {
      return Math.hypot(localX - (width - r), localY - r) <= r;
    }
    if (inLeft && inBottom) {
      return Math.hypot(localX - r, localY - (height - r)) <= r;
    }
    if (inRight && inBottom) {
      return Math.hypot(localX - (width - r), localY - (height - r)) <= r;
    }
    return true;
  },
};

export const circleShape: ShapeDefinition = {
  type: 'circle',
  label: 'Circle / Ellipse',
  buildPath(width: number, height: number): Path2D {
    const path = new Path2D();
    const rx = Math.max(0.5, width / 2);
    const ry = Math.max(0.5, height / 2);
    path.ellipse(width / 2, height / 2, rx, ry, 0, 0, Math.PI * 2);
    return path;
  },
  getPorts: standardCardinalPorts,
  containsPoint(localX: number, localY: number, width: number, height: number): boolean {
    const rx = width / 2;
    const ry = height / 2;
    if (rx <= 0 || ry <= 0) return false;
    const nx = (localX - rx) / rx;
    const ny = (localY - ry) / ry;
    return nx * nx + ny * ny <= 1;
  },
};

export const freehandShape: ShapeDefinition = {
  type: 'freehand',
  label: 'Freehand Ink',
  buildPath(width: number, height: number, cornerRadius: number): Path2D {
    return buildRoundedRectPath(width, height, cornerRadius);
  },
  getPorts: standardCardinalPorts,
  containsPoint(localX: number, localY: number, width: number, height: number): boolean {
    return localX >= 0 && localX <= width && localY >= 0 && localY <= height;
  },
};

const registry = new Map<ShapeType, ShapeDefinition>([
  ['rect', rectShape],
  ['circle', circleShape],
  ['freehand', freehandShape],
]);

export function registerShape(definition: ShapeDefinition): void {
  registry.set(definition.type, definition);
}

export function getShapeDefinition(type: ShapeType): ShapeDefinition {
  return registry.get(type) ?? rectShape;
}
