export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ShapeType = 'rect' | 'circle' | 'freehand';

export type PortSide = 'top' | 'right' | 'bottom' | 'left';

export type ImageFit = 'cover' | 'contain' | 'fill';

export interface NodeImage {
  src: string;
  fit: ImageFit;
  naturalWidth?: number;
  naturalHeight?: number;
}

export interface CanvasNode {
  id: string;
  type: ShapeType;
  parentId: string | null;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  zIndex: number;
  fill: string;
  fillOpacity?: number;
  stroke: string;
  strokeWidth: number;
  cornerRadius: number;
  label: string;
  labelPos?: Point | null;
  image: NodeImage | null;
  opacity?: number;
  freehandPoints?: Point[];
  freehandRawPoints?: Point[];
  freehandClosed?: boolean;
  freehandSharpCorners?: boolean;
  freehandEdgeCorrected?: boolean;
}

export type WireArrow = 'none' | 'arrow' | 'dot';

export interface CanvasWire {
  id: string;
  sourceNodeId: string;
  sourcePort: PortSide;
  targetNodeId: string;
  targetPort: PortSide;
  color: string;
  strokeWidth: number;
  dashed: boolean;
  startArrow: WireArrow;
  endArrow: WireArrow;
  sag: number;
  tension: number;
  bendOffset: Point;
}

export interface Viewport {
  x: number;
  y: number;
  zoom: number;
}

export interface GridConfig {
  enabled: boolean;
  snap: boolean;
  size: number;
}

export interface WirePhysicsConfig {
  stiffness: number;
  damping: number;
  defaultSag: number;
  defaultTension: number;
}

export interface CanvasDocument {
  version: 1;
  nodes: Record<string, CanvasNode>;
  wires: Record<string, CanvasWire>;
  grid: GridConfig;
  wirePhysics: WirePhysicsConfig;
}

export type ToolMode = 'select' | 'pan' | 'rect' | 'circle' | 'freehand' | 'exportArea';

export interface FreehandConfig {
  strokeColor: string;
  strokeWidth: number;
  smoothness: number;
  edgeCorrection: boolean;
  autoClose: boolean;
}

export type ExportFormat = 'png' | 'webp';

export type ExportScope = 'full' | 'area' | 'selection';

export type ExportBackground = 'white' | 'canvas' | 'transparent';

export interface ExportOptions {
  scope: ExportScope;
  format: ExportFormat;
  scale: number;
  background: ExportBackground;
  includeGrid: boolean;
  quality?: number;
  padding?: number;
  areaRect?: Rect | null;
}

export type ResizeHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export interface PersistenceAdapter {
  load(): Promise<CanvasDocument | null>;
  save(doc: CanvasDocument): Promise<void>;
  clear(): Promise<void>;
}

export type PersistenceStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface EngineSnapshot {
  document: CanvasDocument;
  viewport: Viewport;
  tool: ToolMode;
  selectedNodeIds: string[];
  selectedWireId: string | null;
  hoveredNodeId: string | null;
  hoveredWireId: string | null;
  canUndo: boolean;
  canRedo: boolean;
  persistenceStatus: PersistenceStatus;
  freehandConfig: FreehandConfig;
}

export interface EngineEvents {
  change: EngineSnapshot;
  selectionChanged: { selectedNodeIds: string[]; selectedWireId: string | null };
  toolChanged: ToolMode;
  historyChanged: { canUndo: boolean; canRedo: boolean };
  persistenceChanged: PersistenceStatus;
  exportAreaSelected: Rect;
}

export interface AddNodeOptions {
  id?: string;
  type: ShapeType;
  parentId?: string | null;
  x: number;
  y: number;
  width?: number;
  height?: number;
  rotation?: number;
  fill?: string;
  fillOpacity?: number;
  stroke?: string;
  strokeWidth?: number;
  cornerRadius?: number;
  label?: string;
  labelPos?: Point | null;
  image?: NodeImage | null;
  opacity?: number;
  snap?: boolean;
  freehandPoints?: Point[];
  freehandRawPoints?: Point[];
  freehandClosed?: boolean;
  freehandSharpCorners?: boolean;
  freehandEdgeCorrected?: boolean;
}

export interface ConnectWireOptions {
  id?: string;
  sourceNodeId: string;
  sourcePort: PortSide;
  targetNodeId: string;
  targetPort: PortSide;
  color?: string;
  strokeWidth?: number;
  dashed?: boolean;
  startArrow?: WireArrow;
  endArrow?: WireArrow;
  sag?: number;
  tension?: number;
  bendOffset?: Point;
}
