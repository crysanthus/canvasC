import type { CanvasDocument } from './types';

const SAMPLE_AVATAR_SVG =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#38bdf8"/>
      <stop offset="55%" stop-color="#6366f1"/>
      <stop offset="100%" stop-color="#a855f7"/>
    </linearGradient>
    <linearGradient id="hill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#0f172a" stop-opacity="0.25"/>
      <stop offset="100%" stop-color="#0f172a" stop-opacity="0.72"/>
    </linearGradient>
  </defs>
  <rect width="320" height="320" fill="url(#bg)"/>
  <circle cx="235" cy="85" r="40" fill="#fde047" opacity="0.92"/>
  <path d="M0 220 Q85 155 170 205 T320 185 L320 320 L0 320 Z" fill="url(#hill)"/>
  <path d="M0 255 Q115 210 225 250 T320 235 L320 320 L0 320 Z" fill="#0f172a" opacity="0.45"/>
</svg>`);

export function createEmptyDocument(): CanvasDocument {
  return {
    version: 1,
    nodes: {},
    wires: {},
    grid: {
      enabled: true,
      snap: true,
      size: 20,
    },
    wirePhysics: {
      stiffness: 210,
      damping: 16,
      defaultSag: 0.45,
      defaultTension: 0.5,
    },
  };
}

export function createStarterDocument(): CanvasDocument {
  return {
    version: 1,
    grid: {
      enabled: true,
      snap: true,
      size: 20,
    },
    wirePhysics: {
      stiffness: 210,
      damping: 16,
      defaultSag: 0.45,
      defaultTension: 0.5,
    },
    nodes: {
      'node-image-circle': {
        id: 'node-image-circle',
        type: 'circle',
        parentId: null,
        x: 80,
        y: 160,
        width: 140,
        height: 140,
        rotation: 0,
        zIndex: 1,
        fill: '#ffffff',
        stroke: '#4f46e5',
        strokeWidth: 2.5,
        cornerRadius: 0,
        label: 'Masked Media',
        image: {
          src: SAMPLE_AVATAR_SVG,
          fit: 'cover',
          naturalWidth: 320,
          naturalHeight: 320,
        },
      },
      'node-container': {
        id: 'node-container',
        type: 'rect',
        parentId: null,
        x: 340,
        y: 100,
        width: 320,
        height: 260,
        rotation: 0,
        zIndex: 2,
        fill: '#eff6ff',
        stroke: '#3b82f6',
        strokeWidth: 2,
        cornerRadius: 16,
        label: 'Module Container',
        image: null,
      },
      'node-child-rect': {
        id: 'node-child-rect',
        type: 'rect',
        parentId: 'node-container',
        x: 40,
        y: 60,
        width: 120,
        height: 80,
        rotation: 0,
        zIndex: 1,
        fill: '#ffffff',
        stroke: '#0284c7',
        strokeWidth: 2,
        cornerRadius: 10,
        label: 'Nested Rect',
        image: null,
      },
      'node-child-circle': {
        id: 'node-child-circle',
        type: 'circle',
        parentId: 'node-container',
        x: 180,
        y: 140,
        width: 100,
        height: 80,
        rotation: 0,
        zIndex: 2,
        fill: '#fef3c7',
        stroke: '#d97706',
        strokeWidth: 2,
        cornerRadius: 0,
        label: 'Nested Orb',
        image: null,
      },
      'node-output': {
        id: 'node-output',
        type: 'rect',
        parentId: null,
        x: 780,
        y: 180,
        width: 160,
        height: 100,
        rotation: 0,
        zIndex: 3,
        fill: '#ffffff',
        stroke: '#0f766e',
        strokeWidth: 2,
        cornerRadius: 14,
        label: 'Output Stage',
        image: null,
      },
    },
    wires: {
      'wire-1': {
        id: 'wire-1',
        sourceNodeId: 'node-image-circle',
        sourcePort: 'right',
        targetNodeId: 'node-child-rect',
        targetPort: 'left',
        color: '#2563eb',
        strokeWidth: 2.5,
        dashed: false,
        startArrow: 'dot',
        endArrow: 'arrow',
        sag: 0.45,
        tension: 0.5,
        bendOffset: { x: 0, y: 0 },
      },
      'wire-2': {
        id: 'wire-2',
        sourceNodeId: 'node-child-rect',
        sourcePort: 'right',
        targetNodeId: 'node-child-circle',
        targetPort: 'top',
        color: '#0284c7',
        strokeWidth: 2,
        dashed: false,
        startArrow: 'none',
        endArrow: 'arrow',
        sag: 0.35,
        tension: 0.45,
        bendOffset: { x: 0, y: 0 },
      },
      'wire-3': {
        id: 'wire-3',
        sourceNodeId: 'node-child-circle',
        sourcePort: 'right',
        targetNodeId: 'node-output',
        targetPort: 'left',
        color: '#7c3aed',
        strokeWidth: 2.5,
        dashed: false,
        startArrow: 'dot',
        endArrow: 'arrow',
        sag: 0.55,
        tension: 0.55,
        bendOffset: { x: 0, y: 0 },
      },
    },
  };
}
