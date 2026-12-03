import {
  canvasToBlob,
  computeExportContentBounds,
  renderDocumentToCanvas,
} from './export';
import {
  denormalizeFreehandPoints,
  filterFreehandPoint,
  normalizeFreehandPoints,
  processFreehandStroke,
} from './freehand';
import { cloneDocument, HistoryManager } from './history';
import { fileToOptimizedDataUrl, ImageCache } from './images';
import {
  clamp,
  dist,
  normalizeAngle,
  normalizeRect,
  radToDeg,
  rectsIntersect,
  snapPoint,
  snapValue,
} from './math';
import { createDefaultPersistenceAdapter } from './persistence';
import { CanvasRenderer, type RenderOverlayState } from './renderer';
import {
  applyNodeAnchorResize,
  clampLabelPos,
  findDropParent,
  getAllPortsWorldInfo,
  getDirectChildren,
  getNodeLabelLayout,
  getResizeHandles,
  getRotatedBoundingBox,
  getRotationHandlePosition,
  getWorldPosition,
  getWorldRect,
  hitTestNode,
  hitTestNodeLabel,
  LABEL_FONT,
  reparentNodePreservingWorld,
  worldToLocal,
  worldToNodeLocal,
} from './scene';
import { createEmptyDocument, createStarterDocument } from './starterDocument';
import type {
  AddNodeOptions,
  CanvasDocument,
  CanvasNode,
  CanvasWire,
  ConnectWireOptions,
  EngineEvents,
  EngineSnapshot,
  ExportOptions,
  FreehandConfig,
  GridConfig,
  NodeImage,
  PersistenceAdapter,
  PersistenceStatus,
  Point,
  PortSide,
  Rect,
  ResizeHandle,
  ShapeType,
  ToolMode,
  Viewport,
  WirePhysicsConfig,
} from './types';
import { oppositeNormalForCursor, WirePhysicsEngine } from './wires';

type Listener<K extends keyof EngineEvents> = (payload: EngineEvents[K]) => void;

type InteractionState =
  | { kind: 'idle' }
  | {
      kind: 'pan';
      startScreen: Point;
      startViewport: Viewport;
    }
  | {
      kind: 'dragNodes';
      nodeIds: string[];
      startWorld: Point;
      initialLocalPositions: Map<string, Point>;
      initialWorldPositions: Map<string, Point>;
      dropTargetParentId: string | null;
      moved: boolean;
    }
  | {
      kind: 'resizeNode';
      nodeId: string;
      handle: ResizeHandle;
      startWorld: Point;
      initialRect: Rect;
      initialChildrenLocal: Map<string, Point>;
      moved: boolean;
    }
  | {
      kind: 'rotateNode';
      nodeId: string;
      centerWorld: Point;
      startRotation: number;
      currentAngle: number;
      snapped: boolean;
      moved: boolean;
    }
  | {
      kind: 'dragLabel';
      nodeId: string;
      grabOffsetLocal: Point;
      moved: boolean;
    }
  | {
      kind: 'drawWire';
      sourceNodeId: string;
      sourcePort: PortSide;
      sourcePoint: Point;
      sourceNormal: Point;
      cursorPoint: Point;
      snapTarget: { nodeId: string; port: PortSide; point: Point; normal: Point } | null;
    }
  | {
      kind: 'bendWire';
      wireId: string;
      startWorld: Point;
      initialBendOffset: Point;
      moved: boolean;
    }
  | {
      kind: 'marquee';
      startWorld: Point;
      currentWorld: Point;
      additive: boolean;
    }
  | {
      kind: 'createShape';
      shapeType: ShapeType;
      startWorld: Point;
      currentWorld: Point;
      createdId: string | null;
    }
  | {
      kind: 'selectExportArea';
      startWorld: Point;
      currentWorld: Point;
    }
  | {
      kind: 'drawFreehand';
      rawPoints: Point[];
      smoothedPoints: Point[];
    };

function generateId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

export class CanvasMiddleware {
  private doc: CanvasDocument;
  private viewport: Viewport = { x: 80, y: 60, zoom: 1 };
  private tool: ToolMode = 'select';
  private selectedNodeIds = new Set<string>();
  private selectedWireId: string | null = null;
  private hoveredNodeId: string | null = null;
  private hoveredWireId: string | null = null;
  private hoveredPort: { nodeId: string; port: PortSide } | null = null;
  private hoveredLabelNodeId: string | null = null;
  private imageDropTargetId: string | null = null;

  private history = new HistoryManager(80);
  private wirePhysics = new WirePhysicsEngine();
  private imageCache: ImageCache;
  private persistence: PersistenceAdapter;
  private persistenceStatus: PersistenceStatus = 'idle';
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  private canvas: HTMLCanvasElement | null = null;
  private renderer: CanvasRenderer | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private needsRender = true;
  private interaction: InteractionState = { kind: 'idle' };
  private spacePressed = false;
  private freehandConfig: FreehandConfig = {
    strokeColor: '#1e293b',
    strokeWidth: 3,
    smoothness: 0.55,
    edgeCorrection: true,
    autoClose: true,
  };

  private listeners: { [K in keyof EngineEvents]: Set<Listener<K>> } = {
    change: new Set(),
    selectionChanged: new Set(),
    toolChanged: new Set(),
    historyChanged: new Set(),
    persistenceChanged: new Set(),
    exportAreaSelected: new Set(),
  };

  constructor(options?: {
    initialDocument?: CanvasDocument;
    persistence?: PersistenceAdapter;
  }) {
    this.doc = options?.initialDocument
      ? cloneDocument(options.initialDocument)
      : createStarterDocument();
    this.persistence = options?.persistence ?? createDefaultPersistenceAdapter();
    this.imageCache = new ImageCache(() => {
      this.requestRender();
    });
  }

  // ---------------------------------------------------------------------------
  // Lifecycle & DOM Mounting
  // ---------------------------------------------------------------------------

  mount(canvas: HTMLCanvasElement): void {
    if (this.canvas === canvas) return;
    this.unmountCanvas();

    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context');
    }

    this.renderer = new CanvasRenderer(ctx, this.imageCache, this.wirePhysics);
    this.syncCanvasSize();

    this.resizeObserver = new ResizeObserver(() => {
      this.syncCanvasSize();
      this.requestRender();
    });
    this.resizeObserver.observe(canvas);

    canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    canvas.addEventListener('dblclick', this.handleDoubleClick);
    canvas.addEventListener('dragover', this.handleDragOver);
    canvas.addEventListener('dragleave', this.handleDragLeave);
    canvas.addEventListener('drop', this.handleDrop);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);

    this.requestRender();
  }

  destroy(): void {
    this.unmountCanvas();
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.imageCache.clear();
    this.wirePhysics.clear();
  }

  private unmountCanvas(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
    if (this.canvas) {
      this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
      this.canvas.removeEventListener('wheel', this.handleWheel);
      this.canvas.removeEventListener('dblclick', this.handleDoubleClick);
      this.canvas.removeEventListener('dragover', this.handleDragOver);
      this.canvas.removeEventListener('dragleave', this.handleDragLeave);
      this.canvas.removeEventListener('drop', this.handleDrop);
    }
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    this.canvas = null;
    this.renderer = null;
  }

  private syncCanvasSize(): void {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const targetW = Math.max(1, Math.round(rect.width * dpr));
    const targetH = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
  }

  // ---------------------------------------------------------------------------
  // Event Subscription & Snapshots
  // ---------------------------------------------------------------------------

  on<K extends keyof EngineEvents>(event: K, listener: Listener<K>): () => void {
    this.listeners[event].add(listener);
    return () => {
      this.listeners[event].delete(listener);
    };
  }

  private emit<K extends keyof EngineEvents>(event: K, payload: EngineEvents[K]): void {
    for (const listener of this.listeners[event]) {
      listener(payload);
    }
  }

  getSnapshot(): EngineSnapshot {
    return {
      document: this.doc,
      viewport: { ...this.viewport },
      tool: this.tool,
      selectedNodeIds: Array.from(this.selectedNodeIds),
      selectedWireId: this.selectedWireId,
      hoveredNodeId: this.hoveredNodeId,
      hoveredWireId: this.hoveredWireId,
      canUndo: this.history.canUndo,
      canRedo: this.history.canRedo,
      persistenceStatus: this.persistenceStatus,
      freehandConfig: { ...this.freehandConfig },
    };
  }

  private notifyChange(scheduleSave = true): void {
    if (scheduleSave) {
      this.scheduleAutoSave();
    }
    this.emit('change', this.getSnapshot());
    this.requestRender();
  }

  // ---------------------------------------------------------------------------
  // Coordinate Transforms
  // ---------------------------------------------------------------------------

  screenToWorld(screenPt: Point): Point {
    return {
      x: (screenPt.x - this.viewport.x) / this.viewport.zoom,
      y: (screenPt.y - this.viewport.y) / this.viewport.zoom,
    };
  }

  worldToScreen(worldPt: Point): Point {
    return {
      x: worldPt.x * this.viewport.zoom + this.viewport.x,
      y: worldPt.y * this.viewport.zoom + this.viewport.y,
    };
  }

  private getCanvasLocalPoint(e: { clientX: number; clientY: number }): Point {
    if (!this.canvas) return { x: e.clientX, y: e.clientY };
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  }

  // ---------------------------------------------------------------------------
  // Public Middleware API: Nodes
  // ---------------------------------------------------------------------------

  addNode(opts: AddNodeOptions): CanvasNode {
    this.history.record(this.doc);

    const id = opts.id ?? generateId('node');
    const width = Math.max(24, opts.width ?? (opts.type === 'circle' ? 120 : 160));
    const height = Math.max(24, opts.height ?? (opts.type === 'circle' ? 120 : 100));
    const parentId = opts.parentId && this.doc.nodes[opts.parentId] ? opts.parentId : null;

    let x = opts.x;
    let y = opts.y;
    const shouldSnap = opts.snap ?? this.doc.grid.snap;
    if (shouldSnap) {
      const snapped = snapPoint({ x, y }, this.doc.grid.size);
      x = snapped.x;
      y = snapped.y;
    }

    const siblings = getDirectChildren(this.doc, parentId);
    const maxZ = siblings.reduce((m, s) => Math.max(m, s.zIndex), 0);

    const node: CanvasNode = {
      id,
      type: opts.type,
      parentId,
      x,
      y,
      width,
      height,
      rotation: normalizeAngle(opts.rotation ?? 0),
      zIndex: maxZ + 1,
      fill: opts.fill ?? '#ffffff',
      fillOpacity: clamp(opts.fillOpacity ?? 1, 0, 1),
      stroke: opts.stroke ?? '#3b82f6',
      strokeWidth: opts.strokeWidth ?? 2,
      cornerRadius: opts.cornerRadius ?? (opts.type === 'rect' ? 10 : 0),
      label: opts.label ?? (opts.type === 'circle' ? 'Circle' : opts.type === 'freehand' ? '' : 'Rectangle'),
      labelPos: opts.labelPos ? clampLabelPos(opts.labelPos, opts.type) : null,
      image: opts.image ? { ...opts.image } : null,
      opacity: opts.opacity,
      freehandPoints: opts.freehandPoints?.map((p) => ({ ...p })),
      freehandRawPoints: opts.freehandRawPoints?.map((p) => ({ ...p })),
      freehandClosed: opts.freehandClosed,
      freehandSharpCorners: opts.freehandSharpCorners,
      freehandEdgeCorrected: opts.freehandEdgeCorrected,
    };

    this.doc.nodes[id] = node;
    this.selectNodes([id]);
    this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
    this.notifyChange(true);
    return node;
  }

  updateNode(
    nodeId: string,
    patch: Partial<Omit<CanvasNode, 'id' | 'parentId'>>,
    recordHistory = true
  ): CanvasNode | null {
    const node = this.doc.nodes[nodeId];
    if (!node) return null;

    if (recordHistory) {
      this.history.record(this.doc);
    }

    const prevX = node.x;
    const prevY = node.y;

    Object.assign(node, patch);
    node.width = Math.max(24, node.width);
    node.height = Math.max(24, node.height);
    if (node.fillOpacity !== undefined) {
      node.fillOpacity = clamp(node.fillOpacity, 0, 1);
    }

    // If node moved/resized via inspector, wake wires on this node & all nested descendants
    this.wirePhysics.wakeWiresForNodes(this.doc, [nodeId]);

    if (prevX !== node.x || prevY !== node.y) {
      this.wirePhysics.wakeWiresForNodes(this.doc, [nodeId]);
    }

    if (recordHistory) {
      this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
    }
    this.notifyChange(true);
    return node;
  }

  changeNodeShape(nodeId: string, type: ShapeType): CanvasNode | null {
    const node = this.doc.nodes[nodeId];
    if (!node) return null;
    this.history.record(this.doc);
    node.type = type;
    if (type === 'rect' && node.cornerRadius === 0) {
      node.cornerRadius = 10;
    }
    this.wirePhysics.wakeWiresForNodes(this.doc, [nodeId]);
    this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
    this.notifyChange(true);
    return node;
  }

  setNodeRotation(nodeId: string, degrees: number, recordHistory = true): CanvasNode | null {
    const node = this.doc.nodes[nodeId];
    if (!node) return null;
    const normalized = normalizeAngle(degrees);
    if (recordHistory) {
      this.history.record(this.doc);
    }
    node.rotation = normalized;
    this.wirePhysics.wakeWiresForNodes(this.doc, [nodeId]);
    if (recordHistory) {
      this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
    }
    this.notifyChange(true);
    return node;
  }

  rotateNodeBy(nodeId: string, deltaDegrees: number): CanvasNode | null {
    const node = this.doc.nodes[nodeId];
    if (!node) return null;
    return this.setNodeRotation(nodeId, (node.rotation ?? 0) + deltaDegrees, true);
  }

  setNodeImage(nodeId: string, image: NodeImage | null): CanvasNode | null {
    const node = this.doc.nodes[nodeId];
    if (!node) return null;
    this.history.record(this.doc);
    node.image = image ? { ...image } : null;
    this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
    this.notifyChange(true);
    return node;
  }

  setNodeLabelPosition(
    nodeId: string,
    pos: Point | null,
    recordHistory = true
  ): CanvasNode | null {
    const node = this.doc.nodes[nodeId];
    if (!node) return null;
    if (recordHistory) {
      this.history.record(this.doc);
    }
    node.labelPos = pos ? clampLabelPos(pos, node.type) : null;
    if (recordHistory) {
      this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
    }
    this.notifyChange(true);
    return node;
  }

  resetNodeLabelPosition(nodeId: string): CanvasNode | null {
    return this.setNodeLabelPosition(nodeId, null, true);
  }

  nestNode(nodeId: string, newParentId: string | null): boolean {
    const node = this.doc.nodes[nodeId];
    if (!node || node.parentId === newParentId) return false;

    this.history.record(this.doc);
    const ok = reparentNodePreservingWorld(this.doc, nodeId, newParentId);
    if (!ok) {
      this.history.undo(this.doc);
      return false;
    }

    // Snap local coordinates to grid cleanly if grid snap is active
    if (this.doc.grid.snap) {
      const snappedWorld = snapPoint(getWorldPosition(this.doc, nodeId), this.doc.grid.size);
      const local = worldToLocal(this.doc, node.parentId, snappedWorld);
      node.x = local.x;
      node.y = local.y;
    }

    this.wirePhysics.wakeWiresForNodes(this.doc, [nodeId]);
    this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
    this.notifyChange(true);
    return true;
  }

  bringToFront(nodeId: string): void {
    const node = this.doc.nodes[nodeId];
    if (!node) return;
    this.history.record(this.doc);
    const siblings = getDirectChildren(this.doc, node.parentId);
    const maxZ = siblings.reduce((m, s) => Math.max(m, s.zIndex), 0);
    node.zIndex = maxZ + 1;
    this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
    this.notifyChange(true);
  }

  sendToBack(nodeId: string): void {
    const node = this.doc.nodes[nodeId];
    if (!node) return;
    this.history.record(this.doc);
    const siblings = getDirectChildren(this.doc, node.parentId);
    const minZ = siblings.reduce((m, s) => Math.min(m, s.zIndex), 1);
    node.zIndex = minZ - 1;
    this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
    this.notifyChange(true);
  }

  // ---------------------------------------------------------------------------
  // Public Middleware API: Flexible Wires (NO Grid Snapping)
  // ---------------------------------------------------------------------------

  connect(opts: ConnectWireOptions): CanvasWire | null {
    if (!this.doc.nodes[opts.sourceNodeId] || !this.doc.nodes[opts.targetNodeId]) {
      return null;
    }
    if (opts.sourceNodeId === opts.targetNodeId && opts.sourcePort === opts.targetPort) {
      return null;
    }

    this.history.record(this.doc);
    const id = opts.id ?? generateId('wire');
    const wire: CanvasWire = {
      id,
      sourceNodeId: opts.sourceNodeId,
      sourcePort: opts.sourcePort,
      targetNodeId: opts.targetNodeId,
      targetPort: opts.targetPort,
      color: opts.color ?? '#2563eb',
      strokeWidth: opts.strokeWidth ?? 2.5,
      dashed: opts.dashed ?? false,
      startArrow: opts.startArrow ?? 'dot',
      endArrow: opts.endArrow ?? 'arrow',
      sag: opts.sag ?? this.doc.wirePhysics.defaultSag,
      tension: opts.tension ?? this.doc.wirePhysics.defaultTension,
      bendOffset: opts.bendOffset ? { ...opts.bendOffset } : { x: 0, y: 0 },
    };

    this.doc.wires[id] = wire;
    // Give the newly attached flexible cable a subtle tactile pluck
    this.wirePhysics.pluckWire(this.doc, id, { x: 0, y: 120 });
    this.selectWire(id);
    this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
    this.notifyChange(true);
    return wire;
  }

  updateWire(
    wireId: string,
    patch: Partial<Omit<CanvasWire, 'id'>>,
    recordHistory = true
  ): CanvasWire | null {
    const wire = this.doc.wires[wireId];
    if (!wire) return null;

    if (recordHistory) {
      this.history.record(this.doc);
    }

    Object.assign(wire, patch);
    this.wirePhysics.wakeWire(wireId);

    if (recordHistory) {
      this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
    }
    this.notifyChange(true);
    return wire;
  }

  resetWireBend(wireId: string): void {
    const wire = this.doc.wires[wireId];
    if (!wire) return;
    this.history.record(this.doc);
    wire.bendOffset = { x: 0, y: 0 };
    this.wirePhysics.wakeWire(wireId);
    this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
    this.notifyChange(true);
  }

  pluckAllWires(): void {
    this.wirePhysics.pluckAll(this.doc, { x: 25, y: 210 });
    this.requestRender();
  }

  // ---------------------------------------------------------------------------
  // Public Middleware API: Selection, Deletion, Duplication
  // ---------------------------------------------------------------------------

  selectNodes(ids: string[]): void {
    this.selectedNodeIds = new Set(ids.filter((id) => Boolean(this.doc.nodes[id])));
    this.selectedWireId = null;
    this.emit('selectionChanged', {
      selectedNodeIds: Array.from(this.selectedNodeIds),
      selectedWireId: null,
    });
    this.notifyChange(false);
  }

  selectWire(id: string | null): void {
    this.selectedNodeIds.clear();
    this.selectedWireId = id && this.doc.wires[id] ? id : null;
    this.emit('selectionChanged', {
      selectedNodeIds: [],
      selectedWireId: this.selectedWireId,
    });
    this.notifyChange(false);
  }

  clearSelection(): void {
    if (this.selectedNodeIds.size === 0 && this.selectedWireId === null) return;
    this.selectedNodeIds.clear();
    this.selectedWireId = null;
    this.emit('selectionChanged', { selectedNodeIds: [], selectedWireId: null });
    this.notifyChange(false);
  }

  deleteSelected(): void {
    if (this.selectedNodeIds.size === 0 && !this.selectedWireId) return;
    this.history.record(this.doc);

    if (this.selectedWireId) {
      delete this.doc.wires[this.selectedWireId];
      this.selectedWireId = null;
    }

    if (this.selectedNodeIds.size > 0) {
      const toDelete = new Set<string>();
      const queue = Array.from(this.selectedNodeIds);
      while (queue.length > 0) {
        const id = queue.pop()!;
        if (toDelete.has(id)) continue;
        toDelete.add(id);
        for (const child of getDirectChildren(this.doc, id)) {
          queue.push(child.id);
        }
      }

      for (const id of toDelete) {
        delete this.doc.nodes[id];
      }

      for (const [wireId, wire] of Object.entries(this.doc.wires)) {
        if (toDelete.has(wire.sourceNodeId) || toDelete.has(wire.targetNodeId)) {
          delete this.doc.wires[wireId];
        }
      }

      this.selectedNodeIds.clear();
    }

    this.wirePhysics.prune(this.doc);
    this.emit('selectionChanged', { selectedNodeIds: [], selectedWireId: null });
    this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
    this.notifyChange(true);
  }

  duplicateSelected(): void {
    if (this.selectedNodeIds.size === 0) return;
    this.history.record(this.doc);

    const idMap = new Map<string, string>();
    const offset = this.doc.grid.snap ? this.doc.grid.size : 24;
    const rootsToClone = Array.from(this.selectedNodeIds).filter((id) => {
      const n = this.doc.nodes[id];
      return n && (!n.parentId || !this.selectedNodeIds.has(n.parentId));
    });

    const cloneSubtree = (nodeId: string, newParentId: string | null, isRootClone: boolean): void => {
      const orig = this.doc.nodes[nodeId];
      if (!orig) return;
      const newId = generateId('node');
      idMap.set(nodeId, newId);
      const copy: CanvasNode = {
        ...orig,
        id: newId,
        parentId: newParentId,
        x: orig.x + (isRootClone ? offset : 0),
        y: orig.y + (isRootClone ? offset : 0),
        labelPos: orig.labelPos ? { ...orig.labelPos } : null,
        image: orig.image ? { ...orig.image } : null,
        freehandPoints: orig.freehandPoints?.map((p) => ({ ...p })),
        freehandRawPoints: orig.freehandRawPoints?.map((p) => ({ ...p })),
      };
      this.doc.nodes[newId] = copy;

      for (const child of getDirectChildren(this.doc, nodeId)) {
        cloneSubtree(child.id, newId, false);
      }
    };

    const newSelection: string[] = [];
    for (const rootId of rootsToClone) {
      const orig = this.doc.nodes[rootId];
      if (!orig) continue;
      cloneSubtree(rootId, orig.parentId, true);
      const clonedRootId = idMap.get(rootId);
      if (clonedRootId) newSelection.push(clonedRootId);
    }

    // Clone internal wires between duplicated nodes
    for (const wire of Object.values(this.doc.wires)) {
      const newSrc = idMap.get(wire.sourceNodeId);
      const newDst = idMap.get(wire.targetNodeId);
      if (newSrc && newDst) {
        const newWireId = generateId('wire');
        this.doc.wires[newWireId] = {
          ...wire,
          id: newWireId,
          sourceNodeId: newSrc,
          targetNodeId: newDst,
          bendOffset: { ...wire.bendOffset },
        };
      }
    }

    this.selectNodes(newSelection);
    this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
    this.notifyChange(true);
  }

  // ---------------------------------------------------------------------------
  // Public Middleware API: Tools, Grid, Physics, Camera
  // ---------------------------------------------------------------------------

  setTool(tool: ToolMode): void {
    if (this.tool === tool) return;
    this.tool = tool;
    this.emit('toolChanged', tool);
    this.notifyChange(false);
  }

  setFreehandConfig(patch: Partial<FreehandConfig>): void {
    this.freehandConfig = {
      ...this.freehandConfig,
      ...patch,
      strokeWidth: clamp(patch.strokeWidth ?? this.freehandConfig.strokeWidth, 1, 16),
      smoothness: clamp(patch.smoothness ?? this.freehandConfig.smoothness, 0, 1),
    };
    this.emit('change', this.getSnapshot());
  }

  toggleFreehandEdgeCorrection(nodeId: string, enabled: boolean): CanvasNode | null {
    const node = this.doc.nodes[nodeId];
    if (!node || node.type !== 'freehand') return null;
    const sourceNorm = node.freehandRawPoints?.length ? node.freehandRawPoints : node.freehandPoints;
    if (!sourceNorm || sourceNorm.length === 0) return null;

    this.history.record(this.doc);
    const localPts = denormalizeFreehandPoints(sourceNorm, node.width, node.height);
    const worldPts = localPts.map((p) => ({ x: node.x + p.x, y: node.y + p.y }));
    const processed = processFreehandStroke(worldPts, {
      smoothness: this.freehandConfig.smoothness,
      edgeCorrection: enabled,
      autoClose: Boolean(node.freehandClosed ?? this.freehandConfig.autoClose),
    });

    const norm = normalizeFreehandPoints(processed.worldPoints, processed.rawSmoothWorldPoints);
    node.x = norm.rect.x;
    node.y = norm.rect.y;
    node.width = norm.rect.width;
    node.height = norm.rect.height;
    node.freehandPoints = norm.normalized;
    node.freehandRawPoints = norm.normalizedExtra;
    node.freehandClosed = processed.closed;
    node.freehandSharpCorners = processed.sharpCorners;
    node.freehandEdgeCorrected = enabled;

    this.wirePhysics.wakeWiresForNodes(this.doc, [nodeId]);
    this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
    this.notifyChange(true);
    return node;
  }

  setGridConfig(patch: Partial<GridConfig>): void {
    this.doc.grid = {
      ...this.doc.grid,
      ...patch,
      size: clamp(patch.size ?? this.doc.grid.size, 8, 80),
    };
    this.notifyChange(true);
  }

  setWirePhysics(patch: Partial<WirePhysicsConfig>): void {
    this.doc.wirePhysics = {
      ...this.doc.wirePhysics,
      ...patch,
    };
    this.wirePhysics.wakeAll(this.doc);
    this.notifyChange(true);
  }

  zoomTo(newZoom: number, anchorScreen?: Point): void {
    const clamped = clamp(newZoom, 0.2, 3.0);
    if (Math.abs(clamped - this.viewport.zoom) < 1e-4) return;

    const anchor = anchorScreen ?? this.getCanvasCenterScreen();
    const worldBefore = this.screenToWorld(anchor);
    this.viewport.zoom = clamped;
    this.viewport.x = anchor.x - worldBefore.x * clamped;
    this.viewport.y = anchor.y - worldBefore.y * clamped;
    this.notifyChange(false);
  }

  zoomIn(): void {
    this.zoomTo(this.viewport.zoom * 1.18);
  }

  zoomOut(): void {
    this.zoomTo(this.viewport.zoom / 1.18);
  }

  zoomToFit(padding = 64): void {
    const nodes = Object.values(this.doc.nodes);
    if (nodes.length === 0) {
      this.viewport = { x: 80, y: 60, zoom: 1 };
      this.notifyChange(false);
      return;
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const node of nodes) {
      const r = getRotatedBoundingBox(this.doc, node.id);
      minX = Math.min(minX, r.x);
      minY = Math.min(minY, r.y);
      maxX = Math.max(maxX, r.x + r.width);
      maxY = Math.max(maxY, r.y + r.height);
    }

    const rect = this.canvas?.getBoundingClientRect();
    const viewW = rect?.width || 960;
    const viewH = rect?.height || 640;

    const contentW = Math.max(1, maxX - minX);
    const contentH = Math.max(1, maxY - minY);
    const zoom = clamp(
      Math.min((viewW - padding * 2) / contentW, (viewH - padding * 2) / contentH),
      0.25,
      1.6
    );

    this.viewport = {
      zoom,
      x: (viewW - contentW * zoom) / 2 - minX * zoom,
      y: (viewH - contentH * zoom) / 2 - minY * zoom,
    };
    this.notifyChange(false);
  }

  getViewportCenterWorld(): Point {
    return this.screenToWorld(this.getCanvasCenterScreen());
  }

  private getCanvasCenterScreen(): Point {
    const rect = this.canvas?.getBoundingClientRect();
    if (!rect) return { x: 480, y: 320 };
    return { x: rect.width / 2, y: rect.height / 2 };
  }

  // ---------------------------------------------------------------------------
  // History, Serialization & Persistence
  // ---------------------------------------------------------------------------

  undo(): boolean {
    const prev = this.history.undo(this.doc);
    if (!prev) return false;
    this.doc = prev;
    this.wirePhysics.prune(this.doc);
    this.wirePhysics.wakeAll(this.doc);
    this.selectedNodeIds = new Set(
      Array.from(this.selectedNodeIds).filter((id) => Boolean(this.doc.nodes[id]))
    );
    if (this.selectedWireId && !this.doc.wires[this.selectedWireId]) {
      this.selectedWireId = null;
    }
    this.emit('selectionChanged', {
      selectedNodeIds: Array.from(this.selectedNodeIds),
      selectedWireId: this.selectedWireId,
    });
    this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
    this.notifyChange(true);
    return true;
  }

  redo(): boolean {
    const next = this.history.redo(this.doc);
    if (!next) return false;
    this.doc = next;
    this.wirePhysics.prune(this.doc);
    this.wirePhysics.wakeAll(this.doc);
    this.selectedNodeIds = new Set(
      Array.from(this.selectedNodeIds).filter((id) => Boolean(this.doc.nodes[id]))
    );
    if (this.selectedWireId && !this.doc.wires[this.selectedWireId]) {
      this.selectedWireId = null;
    }
    this.emit('selectionChanged', {
      selectedNodeIds: Array.from(this.selectedNodeIds),
      selectedWireId: this.selectedWireId,
    });
    this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
    this.notifyChange(true);
    return true;
  }

  toJSON(): string {
    return JSON.stringify(this.doc, null, 2);
  }

  getExportBounds(options: Pick<ExportOptions, 'scope' | 'padding' | 'areaRect'>): Rect {
    const padding = options.padding ?? 32;
    if (options.scope === 'area' && options.areaRect && options.areaRect.width >= 4 && options.areaRect.height >= 4) {
      return { ...options.areaRect };
    }
    if (options.scope === 'selection' && this.selectedNodeIds.size > 0) {
      const selBounds = computeExportContentBounds(this.doc, this.wirePhysics, {
        nodeIds: this.selectedNodeIds,
        padding,
      });
      if (selBounds) return selBounds;
    }
    const fullBounds = computeExportContentBounds(this.doc, this.wirePhysics, { padding });
    if (fullBounds) return fullBounds;

    // Fallback to current visible viewport when canvas is empty
    const rect = this.canvas?.getBoundingClientRect();
    const viewW = rect?.width || 960;
    const viewH = rect?.height || 640;
    const topLeft = this.screenToWorld({ x: 0, y: 0 });
    return {
      x: topLeft.x,
      y: topLeft.y,
      width: viewW / this.viewport.zoom,
      height: viewH / this.viewport.zoom,
    };
  }

  exportImageDataUrl(options: ExportOptions): { dataUrl: string; width: number; height: number } {
    const bounds = this.getExportBounds(options);
    const canvas = renderDocumentToCanvas(
      this.doc,
      this.imageCache,
      this.wirePhysics,
      bounds,
      options
    );
    const mimeType = options.format === 'webp' ? 'image/webp' : 'image/png';
    const dataUrl = canvas.toDataURL(
      mimeType,
      options.format === 'webp' ? options.quality ?? 0.92 : undefined
    );
    return {
      dataUrl,
      width: canvas.width,
      height: canvas.height,
    };
  }

  async exportImageBlob(
    options: ExportOptions
  ): Promise<{ blob: Blob; width: number; height: number; mimeType: string; extension: string }> {
    const bounds = this.getExportBounds(options);
    const canvas = renderDocumentToCanvas(
      this.doc,
      this.imageCache,
      this.wirePhysics,
      bounds,
      options
    );
    const blob = await canvasToBlob(canvas, options.format, options.quality ?? 0.92);
    return {
      blob,
      width: canvas.width,
      height: canvas.height,
      mimeType: options.format === 'webp' ? 'image/webp' : 'image/png',
      extension: options.format,
    };
  }

  fromJSON(json: string | CanvasDocument): void {
    const parsed =
      typeof json === 'string' ? (JSON.parse(json) as CanvasDocument) : cloneDocument(json);
    if (!parsed || parsed.version !== 1 || typeof parsed.nodes !== 'object') {
      throw new Error('Invalid canvasC document format');
    }
    this.history.record(this.doc);
    this.doc = parsed;
    this.wirePhysics.clear();
    this.selectedNodeIds.clear();
    this.selectedWireId = null;
    this.emit('selectionChanged', { selectedNodeIds: [], selectedWireId: null });
    this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
    this.notifyChange(true);
  }

  setPersistenceAdapter(adapter: PersistenceAdapter): void {
    this.persistence = adapter;
  }

  async save(): Promise<void> {
    this.persistenceStatus = 'saving';
    this.emit('persistenceChanged', 'saving');
    try {
      await this.persistence.save(cloneDocument(this.doc));
      this.persistenceStatus = 'saved';
      this.emit('persistenceChanged', 'saved');
      this.emit('change', this.getSnapshot());
    } catch {
      this.persistenceStatus = 'error';
      this.emit('persistenceChanged', 'error');
      this.emit('change', this.getSnapshot());
    }
  }

  async load(): Promise<boolean> {
    try {
      const loaded = await this.persistence.load();
      if (loaded && loaded.version === 1) {
        this.doc = cloneDocument(loaded);
        this.history.clear();
        this.wirePhysics.clear();
        this.selectedNodeIds.clear();
        this.selectedWireId = null;
        this.persistenceStatus = 'saved';
        this.emit('persistenceChanged', 'saved');
        this.emit('historyChanged', { canUndo: false, canRedo: false });
        this.notifyChange(false);
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  resetToStarter(): void {
    this.history.record(this.doc);
    this.doc = createStarterDocument();
    this.wirePhysics.clear();
    this.selectedNodeIds.clear();
    this.selectedWireId = null;
    this.emit('selectionChanged', { selectedNodeIds: [], selectedWireId: null });
    this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
    this.notifyChange(true);
    this.zoomToFit(72);
  }

  clearCanvas(): void {
    this.history.record(this.doc);
    const grid = { ...this.doc.grid };
    const physics = { ...this.doc.wirePhysics };
    this.doc = createEmptyDocument();
    this.doc.grid = grid;
    this.doc.wirePhysics = physics;
    this.wirePhysics.clear();
    this.selectedNodeIds.clear();
    this.selectedWireId = null;
    this.emit('selectionChanged', { selectedNodeIds: [], selectedWireId: null });
    this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
    this.notifyChange(true);
  }

  private scheduleAutoSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.persistenceStatus = 'saving';
    this.emit('persistenceChanged', 'saving');
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      void this.save();
    }, 400);
  }

  // ---------------------------------------------------------------------------
  // Pointer, Drag-Drop & Keyboard Interaction Engine
  // ---------------------------------------------------------------------------

  private findPortAtPoint(worldPt: Point): { nodeId: string; port: PortSide; point: Point; normal: Point } | null {
    const tol = 10 / this.viewport.zoom;

    // Prioritize hovered or single-selected node ports
    const candidates = new Set<string>();
    if (this.hoveredNodeId) candidates.add(this.hoveredNodeId);
    if (this.selectedNodeIds.size === 1) {
      for (const id of this.selectedNodeIds) candidates.add(id);
    }

    for (const nodeId of candidates) {
      for (const p of getAllPortsWorldInfo(this.doc, nodeId)) {
        if (dist(worldPt, p.point) <= tol) {
          return { nodeId, port: p.side, point: p.point, normal: p.normal };
        }
      }
    }
    return null;
  }

  private findSnapTargetPort(
    worldPt: Point,
    excludeNodeId: string
  ): { nodeId: string; port: PortSide; point: Point; normal: Point } | null {
    const snapRadius = 18 / this.viewport.zoom;
    let best: { nodeId: string; port: PortSide; point: Point; normal: Point } | null = null;
    let bestDist = snapRadius;

    for (const node of Object.values(this.doc.nodes)) {
      if (node.id === excludeNodeId) continue;
      for (const p of getAllPortsWorldInfo(this.doc, node.id)) {
        const d = dist(worldPt, p.point);
        if (d < bestDist) {
          bestDist = d;
          best = { nodeId: node.id, port: p.side, point: p.point, normal: p.normal };
        }
      }
    }
    return best;
  }

  private findResizeHandleAtPoint(
    worldPt: Point
  ): { nodeId: string; handle: ResizeHandle } | null {
    if (this.selectedNodeIds.size !== 1) return null;
    const nodeId = Array.from(this.selectedNodeIds)[0];
    const node = this.doc.nodes[nodeId];
    if (!node) return null;
    const rect = getWorldRect(this.doc, nodeId);
    const tol = 9 / this.viewport.zoom;
    for (const h of getResizeHandles(rect, node.rotation ?? 0)) {
      if (dist(worldPt, h) <= tol) {
        return { nodeId, handle: h.handle };
      }
    }
    return null;
  }

  private findRotationHandleAtPoint(worldPt: Point): string | null {
    if (this.selectedNodeIds.size !== 1) return null;
    const nodeId = Array.from(this.selectedNodeIds)[0];
    const node = this.doc.nodes[nodeId];
    if (!node) return null;
    const rect = getWorldRect(this.doc, nodeId);
    const rotPos = getRotationHandlePosition(rect, node.rotation ?? 0, this.viewport.zoom);
    if (dist(worldPt, rotPos.handle) <= 11 / this.viewport.zoom) {
      return nodeId;
    }
    return null;
  }

  private measureLabelText = (text: string): number => {
    const ctx = this.canvas?.getContext('2d');
    if (!ctx) return text.length * 7.6;
    ctx.save();
    ctx.font = LABEL_FONT;
    const width = ctx.measureText(text).width;
    ctx.restore();
    return width;
  };

  private findSelectedNodeLabelAtPoint(worldPt: Point): string | null {
    if (this.selectedNodeIds.size !== 1) return null;
    const nodeId = Array.from(this.selectedNodeIds)[0];
    if (hitTestNodeLabel(this.doc, nodeId, worldPt, this.measureLabelText, 4 / this.viewport.zoom)) {
      return nodeId;
    }
    return null;
  }

  private isOnSelectedWireBendHandle(worldPt: Point): string | null {
    if (!this.selectedWireId) return null;
    const wire = this.doc.wires[this.selectedWireId];
    if (!wire) return null;
    const curve = this.wirePhysics.getLiveCurve(this.doc, wire);
    if (!curve) return null;
    const mid = this.wirePhysics.getWireMidpoint(curve);
    if (dist(worldPt, mid) <= 12 / this.viewport.zoom) {
      return wire.id;
    }
    return null;
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (!this.canvas) return;
    this.canvas.setPointerCapture?.(e.pointerId);

    const screenPt = this.getCanvasLocalPoint(e);
    const worldPt = this.screenToWorld(screenPt);

    // Middle mouse or Space+click or pan tool starts panning
    if (e.button === 1 || this.spacePressed || this.tool === 'pan') {
      this.interaction = {
        kind: 'pan',
        startScreen: screenPt,
        startViewport: { ...this.viewport },
      };
      this.updateCursor();
      return;
    }

    if (e.button !== 0) return;

    // Freehand iPen drawing tool (NO grid snap!)
    if (this.tool === 'freehand') {
      this.interaction = {
        kind: 'drawFreehand',
        rawPoints: [{ ...worldPt }],
        smoothedPoints: [{ ...worldPt }],
      };
      this.requestRender();
      return;
    }

    // Export area selection tool
    if (this.tool === 'exportArea') {
      this.interaction = {
        kind: 'selectExportArea',
        startWorld: worldPt,
        currentWorld: worldPt,
      };
      this.requestRender();
      return;
    }

    // Shape creation tools
    if (this.tool === 'rect' || this.tool === 'circle') {
      this.interaction = {
        kind: 'createShape',
        shapeType: this.tool,
        startWorld: worldPt,
        currentWorld: worldPt,
        createdId: null,
      };
      return;
    }

    // 1. Check bend handle of selected wire (NO grid snap!)
    const bendWireId = this.isOnSelectedWireBendHandle(worldPt);
    if (bendWireId) {
      const wire = this.doc.wires[bendWireId];
      this.history.beginTransaction(this.doc);
      this.interaction = {
        kind: 'bendWire',
        wireId: bendWireId,
        startWorld: worldPt,
        initialBendOffset: { ...wire.bendOffset },
        moved: false,
      };
      this.updateCursor();
      return;
    }

    // 2. Check top rotation handle on single selected object
    const rotateHitId = this.findRotationHandleAtPoint(worldPt);
    if (rotateHitId) {
      const node = this.doc.nodes[rotateHitId];
      const rect = getWorldRect(this.doc, rotateHitId);
      const centerWorld = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
      const currentAngle = normalizeAngle(node?.rotation ?? 0);
      this.history.beginTransaction(this.doc);
      this.interaction = {
        kind: 'rotateNode',
        nodeId: rotateHitId,
        centerWorld,
        startRotation: currentAngle,
        currentAngle,
        snapped: false,
        moved: false,
      };
      this.updateCursor();
      return;
    }

    // 3. Check port dot to start drawing a flexible wire (NO grid snap!)
    const portHit = this.findPortAtPoint(worldPt);
    if (portHit) {
      this.interaction = {
        kind: 'drawWire',
        sourceNodeId: portHit.nodeId,
        sourcePort: portHit.port,
        sourcePoint: portHit.point,
        sourceNormal: portHit.normal,
        cursorPoint: worldPt,
        snapTarget: null,
      };
      this.updateCursor();
      return;
    }

    // 3. Check 8 resize anchor handles on single selected object
    const handleHit = this.findResizeHandleAtPoint(worldPt);
    if (handleHit) {
      const rect = getWorldRect(this.doc, handleHit.nodeId);
      const initialChildrenLocal = new Map<string, Point>();
      for (const child of getDirectChildren(this.doc, handleHit.nodeId)) {
        initialChildrenLocal.set(child.id, { x: child.x, y: child.y });
      }
      this.history.beginTransaction(this.doc);
      this.interaction = {
        kind: 'resizeNode',
        nodeId: handleHit.nodeId,
        handle: handleHit.handle,
        startWorld: worldPt,
        initialRect: rect,
        initialChildrenLocal,
        moved: false,
      };
      this.updateCursor();
      return;
    }

    // 4. Check draggable label on single selected object (supports up to 50% edge overhang)
    const labelNodeId = this.findSelectedNodeLabelAtPoint(worldPt);
    if (labelNodeId) {
      const layout = getNodeLabelLayout(this.doc, labelNodeId, this.measureLabelText);
      if (layout) {
        const localPt = worldToNodeLocal(this.doc, labelNodeId, worldPt);
        this.history.beginTransaction(this.doc);
        this.interaction = {
          kind: 'dragLabel',
          nodeId: labelNodeId,
          grabOffsetLocal: {
            x: localPt.x - layout.centerX,
            y: localPt.y - layout.centerY,
          },
          moved: false,
        };
        this.updateCursor();
        return;
      }
    }

    // 4. Check node hit (deepest nested child wins first)
    const hitNode = hitTestNode(this.doc, worldPt);
    if (hitNode) {
      if (e.shiftKey) {
        if (this.selectedNodeIds.has(hitNode.id)) {
          this.selectedNodeIds.delete(hitNode.id);
        } else {
          this.selectedNodeIds.add(hitNode.id);
        }
        this.selectedWireId = null;
        this.emit('selectionChanged', {
          selectedNodeIds: Array.from(this.selectedNodeIds),
          selectedWireId: null,
        });
      } else if (!this.selectedNodeIds.has(hitNode.id)) {
        this.selectNodes([hitNode.id]);
      }

      // Drag only selected roots (don't double-move child if parent is also selected)
      const draggedIds = Array.from(this.selectedNodeIds).filter((id) => {
        const n = this.doc.nodes[id];
        return n && (!n.parentId || !this.selectedNodeIds.has(n.parentId));
      });

      const initialLocalPositions = new Map<string, Point>();
      const initialWorldPositions = new Map<string, Point>();
      for (const id of draggedIds) {
        const n = this.doc.nodes[id];
        initialLocalPositions.set(id, { x: n.x, y: n.y });
        initialWorldPositions.set(id, getWorldPosition(this.doc, id));
      }

      this.history.beginTransaction(this.doc);
      this.interaction = {
        kind: 'dragNodes',
        nodeIds: draggedIds,
        startWorld: worldPt,
        initialLocalPositions,
        initialWorldPositions,
        dropTargetParentId: null,
        moved: false,
      };
      this.updateCursor();
      return;
    }

    // 5. Check wire hit
    const hitWire = this.wirePhysics.hitTestWire(this.doc, worldPt, 9 / this.viewport.zoom);
    if (hitWire) {
      this.selectWire(hitWire.id);
      this.updateCursor();
      return;
    }

    // 6. Empty canvas: start marquee selection
    if (!e.shiftKey) {
      this.clearSelection();
    }
    this.interaction = {
      kind: 'marquee',
      startWorld: worldPt,
      currentWorld: worldPt,
      additive: e.shiftKey,
    };
    this.updateCursor();
  };

  private handlePointerMove = (e: PointerEvent): void => {
    const screenPt = this.getCanvasLocalPoint(e);
    const worldPt = this.screenToWorld(screenPt);

    if (this.interaction.kind === 'pan') {
      this.viewport.x = this.interaction.startViewport.x + (screenPt.x - this.interaction.startScreen.x);
      this.viewport.y = this.interaction.startViewport.y + (screenPt.y - this.interaction.startScreen.y);
      this.requestRender();
      return;
    }

    if (this.interaction.kind === 'dragNodes') {
      const dx = worldPt.x - this.interaction.startWorld.x;
      const dy = worldPt.y - this.interaction.startWorld.y;
      if (Math.hypot(dx, dy) > 2) {
        this.interaction.moved = true;
      }

      const useSnap = this.doc.grid.snap && !e.altKey;

      for (const id of this.interaction.nodeIds) {
        const node = this.doc.nodes[id];
        const initWorld = this.interaction.initialWorldPositions.get(id);
        if (!node || !initWorld) continue;

        let nextWorldX = initWorld.x + dx;
        let nextWorldY = initWorld.y + dy;
        if (useSnap) {
          nextWorldX = snapValue(nextWorldX, this.doc.grid.size);
          nextWorldY = snapValue(nextWorldY, this.doc.grid.size);
        }

        const local = worldToLocal(this.doc, node.parentId, { x: nextWorldX, y: nextWorldY });
        node.x = local.x;
        node.y = local.y;
      }

      // Highlight potential drop parent when dragging a single object
      if (this.interaction.nodeIds.length === 1 && this.interaction.moved) {
        const draggedId = this.interaction.nodeIds[0];
        const r = getWorldRect(this.doc, draggedId);
        const center = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        const candidate = findDropParent(this.doc, new Set(this.interaction.nodeIds), center);
        this.interaction.dropTargetParentId =
          candidate && candidate.id !== this.doc.nodes[draggedId]?.parentId ? candidate.id : null;
      } else {
        this.interaction.dropTargetParentId = null;
      }

      this.wirePhysics.wakeWiresForNodes(this.doc, this.interaction.nodeIds);
      this.requestRender();
      return;
    }

    if (this.interaction.kind === 'resizeNode') {
      const { nodeId, handle, startWorld, initialRect, initialChildrenLocal } = this.interaction;
      const dx = worldPt.x - startWorld.x;
      const dy = worldPt.y - startWorld.y;
      if (Math.hypot(dx, dy) > 1.5) {
        this.interaction.moved = true;
      }

      applyNodeAnchorResize(this.doc, nodeId, handle, initialRect, initialChildrenLocal, { x: dx, y: dy }, {
        snap: this.doc.grid.snap && !e.altKey,
        gridSize: this.doc.grid.size,
        lockAspect: e.shiftKey,
      });

      this.wirePhysics.wakeWiresForNodes(this.doc, [nodeId]);
      this.requestRender();
      return;
    }

    if (this.interaction.kind === 'rotateNode') {
      const { nodeId, centerWorld } = this.interaction;
      const node = this.doc.nodes[nodeId];
      if (!node) return;

      const rawDeg = normalizeAngle(
        radToDeg(Math.atan2(worldPt.y - centerWorld.y, worldPt.x - centerWorld.x)) + 90
      );
      const snapped = e.shiftKey;
      const angle = snapped
        ? normalizeAngle(Math.round(rawDeg / 15) * 15)
        : normalizeAngle(Math.round(rawDeg));

      if (Math.abs(angle - this.interaction.startRotation) > 0.25) {
        this.interaction.moved = true;
      }
      this.interaction.currentAngle = angle;
      this.interaction.snapped = snapped;
      node.rotation = angle;
      this.wirePhysics.wakeWiresForNodes(this.doc, [nodeId]);
      this.requestRender();
      return;
    }

    if (this.interaction.kind === 'dragLabel') {
      const { nodeId, grabOffsetLocal } = this.interaction;
      const node = this.doc.nodes[nodeId];
      if (!node) return;
      const localPt = worldToNodeLocal(this.doc, nodeId, worldPt);
      const targetX = localPt.x - grabOffsetLocal.x;
      const targetY = localPt.y - grabOffsetLocal.y;
      node.labelPos = clampLabelPos(
        {
          x: targetX / Math.max(1, node.width),
          y: targetY / Math.max(1, node.height),
        },
        node.type
      );
      this.interaction.moved = true;
      this.requestRender();
      return;
    }

    if (this.interaction.kind === 'drawWire') {
      // NO grid snap on wires!
      this.interaction.cursorPoint = worldPt;
      this.interaction.snapTarget = this.findSnapTargetPort(worldPt, this.interaction.sourceNodeId);
      this.requestRender();
      return;
    }

    if (this.interaction.kind === 'bendWire') {
      const wire = this.doc.wires[this.interaction.wireId];
      if (!wire) return;
      const dx = worldPt.x - this.interaction.startWorld.x;
      const dy = worldPt.y - this.interaction.startWorld.y;
      if (Math.hypot(dx, dy) > 1.5) {
        this.interaction.moved = true;
      }
      // NO grid snap on bend handles! Scale by ~1.33 so midpoint tracks cursor intuitively.
      wire.bendOffset = {
        x: this.interaction.initialBendOffset.x + dx * 1.33,
        y: this.interaction.initialBendOffset.y + dy * 1.33,
      };
      this.wirePhysics.snapSpringDuringSculpt(this.doc, wire);
      this.requestRender();
      return;
    }

    if (this.interaction.kind === 'marquee') {
      this.interaction.currentWorld = worldPt;
      this.requestRender();
      return;
    }

    if (this.interaction.kind === 'createShape') {
      this.interaction.currentWorld = worldPt;
      const r = normalizeRect(this.interaction.startWorld, worldPt);
      if (r.width > 6 || r.height > 6) {
        const useSnap = this.doc.grid.snap && !e.altKey;
        const x = useSnap ? snapValue(r.x, this.doc.grid.size) : r.x;
        const y = useSnap ? snapValue(r.y, this.doc.grid.size) : r.y;
        const w = Math.max(32, useSnap ? snapValue(r.width, this.doc.grid.size) : r.width);
        const h = Math.max(32, useSnap ? snapValue(r.height, this.doc.grid.size) : r.height);
        if (!this.interaction.createdId) {
          this.history.beginTransaction(this.doc);
          const id = generateId('node');
          const siblings = getDirectChildren(this.doc, null);
          const maxZ = siblings.reduce((m, s) => Math.max(m, s.zIndex), 0);
          this.doc.nodes[id] = {
            id,
            type: this.interaction.shapeType,
            parentId: null,
            x,
            y,
            width: w,
            height: h,
            rotation: 0,
            zIndex: maxZ + 1,
            fill: '#ffffff',
            fillOpacity: 1,
            stroke: this.interaction.shapeType === 'circle' ? '#6366f1' : '#3b82f6',
            strokeWidth: 2,
            cornerRadius: this.interaction.shapeType === 'rect' ? 10 : 0,
            label: this.interaction.shapeType === 'circle' ? 'Circle' : 'Rectangle',
            image: null,
          };
          this.interaction.createdId = id;
          this.selectNodes([id]);
        } else {
          const node = this.doc.nodes[this.interaction.createdId];
          if (node) {
            node.x = x;
            node.y = y;
            node.width = w;
            node.height = h;
          }
        }
        this.requestRender();
      }
      return;
    }

    if (this.interaction.kind === 'selectExportArea') {
      this.interaction.currentWorld = worldPt;
      this.requestRender();
      return;
    }

    if (this.interaction.kind === 'drawFreehand') {
      const minDist = 2.5 / Math.max(0.2, this.viewport.zoom);
      const filtered = filterFreehandPoint(
        this.interaction.rawPoints,
        this.interaction.smoothedPoints,
        worldPt,
        this.freehandConfig.smoothness,
        minDist
      );
      if (filtered.accepted) {
        this.interaction.rawPoints.push({ ...worldPt });
        this.interaction.smoothedPoints.push(filtered.smoothed);
        this.requestRender();
      }
      return;
    }

    // Idle hover updates
    this.updateHoverState(worldPt);
  };

  private handlePointerUp = (): void => {
    const state = this.interaction;
    if (state.kind === 'idle') return;
    this.interaction = { kind: 'idle' };

    if (state.kind === 'dragNodes') {
      // Handle drag-in nesting or drag-out unnesting
      if (state.moved && state.nodeIds.length === 1) {
        const draggedId = state.nodeIds[0];
        const draggedNode = this.doc.nodes[draggedId];
        if (draggedNode) {
          const r = getWorldRect(this.doc, draggedId);
          const center = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
          const dropTarget = findDropParent(this.doc, new Set([draggedId]), center);

          if (dropTarget && dropTarget.id !== draggedNode.parentId) {
            reparentNodePreservingWorld(this.doc, draggedId, dropTarget.id);
          } else if (!dropTarget && draggedNode.parentId) {
            // Dragged outside current parent's bounds -> un-nest to parent's parent (or root)
            const currentParent = this.doc.nodes[draggedNode.parentId];
            reparentNodePreservingWorld(this.doc, draggedId, currentParent?.parentId ?? null);
          }
        }
      }

      if (this.history.commitTransaction(this.doc)) {
        this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
        this.notifyChange(true);
      } else {
        this.requestRender();
      }
    } else if (state.kind === 'resizeNode') {
      if (this.history.commitTransaction(this.doc)) {
        this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
        this.notifyChange(true);
      } else {
        this.requestRender();
      }
    } else if (state.kind === 'rotateNode') {
      if (this.history.commitTransaction(this.doc)) {
        this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
        this.notifyChange(true);
      } else {
        this.requestRender();
      }
    } else if (state.kind === 'dragLabel') {
      if (this.history.commitTransaction(this.doc)) {
        this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
        this.notifyChange(true);
      } else {
        this.requestRender();
      }
    } else if (state.kind === 'drawWire') {
      if (state.snapTarget) {
        this.connect({
          sourceNodeId: state.sourceNodeId,
          sourcePort: state.sourcePort,
          targetNodeId: state.snapTarget.nodeId,
          targetPort: state.snapTarget.port,
        });
      }
      this.wirePhysics.clearPreview();
      this.requestRender();
    } else if (state.kind === 'bendWire') {
      if (this.history.commitTransaction(this.doc)) {
        this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
        this.notifyChange(true);
      }
    } else if (state.kind === 'marquee') {
      const box = normalizeRect(state.startWorld, state.currentWorld);
      if (box.width > 4 || box.height > 4) {
        const picked = state.additive ? new Set(this.selectedNodeIds) : new Set<string>();
        for (const node of Object.values(this.doc.nodes)) {
          const wr = getRotatedBoundingBox(this.doc, node.id);
          if (rectsIntersect(box, wr)) {
            picked.add(node.id);
          }
        }
        this.selectNodes(Array.from(picked));
      }
      this.requestRender();
    } else if (state.kind === 'createShape') {
      if (!state.createdId) {
        const w = state.shapeType === 'circle' ? 120 : 160;
        const h = state.shapeType === 'circle' ? 120 : 100;
        this.addNode({
          type: state.shapeType,
          x: state.startWorld.x - w / 2,
          y: state.startWorld.y - h / 2,
          width: w,
          height: h,
        });
      } else {
        this.history.commitTransaction(this.doc);
        this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
        this.notifyChange(true);
      }
      this.setTool('select');
    } else if (state.kind === 'selectExportArea') {
      const box = normalizeRect(state.startWorld, state.currentWorld);
      this.setTool('select');
      this.requestRender();
      if (box.width >= 10 && box.height >= 10) {
        this.emit('exportAreaSelected', box);
      }
    } else if (state.kind === 'drawFreehand') {
      const processed = processFreehandStroke(state.rawPoints, {
        smoothness: this.freehandConfig.smoothness,
        edgeCorrection: this.freehandConfig.edgeCorrection,
        autoClose: this.freehandConfig.autoClose,
      });
      const norm = normalizeFreehandPoints(
        processed.worldPoints,
        processed.rawSmoothWorldPoints
      );
      this.addNode({
        type: 'freehand',
        x: norm.rect.x,
        y: norm.rect.y,
        width: norm.rect.width,
        height: norm.rect.height,
        fill: '#eff6ff',
        fillOpacity: processed.closed ? 0.25 : 0,
        stroke: this.freehandConfig.strokeColor,
        strokeWidth: this.freehandConfig.strokeWidth,
        cornerRadius: 0,
        label: '',
        snap: false,
        freehandPoints: norm.normalized,
        freehandRawPoints: norm.normalizedExtra,
        freehandClosed: processed.closed,
        freehandSharpCorners: processed.sharpCorners,
        freehandEdgeCorrected: this.freehandConfig.edgeCorrection,
      });
      // Keep freehand pen active for continuous sketching like iPen apps
      this.requestRender();
    }

    this.updateCursor();
  };

  private updateHoverState(worldPt: Point): void {
    const prevNode = this.hoveredNodeId;
    const prevWire = this.hoveredWireId;
    const prevPort = this.hoveredPort;
    const prevLabel = this.hoveredLabelNodeId;

    const portHit = this.findPortAtPoint(worldPt);
    this.hoveredPort = portHit ? { nodeId: portHit.nodeId, port: portHit.port } : null;
    this.hoveredLabelNodeId = portHit ? null : this.findSelectedNodeLabelAtPoint(worldPt);

    if (portHit) {
      this.hoveredNodeId = portHit.nodeId;
      this.hoveredWireId = null;
    } else {
      const nodeHit = hitTestNode(this.doc, worldPt);
      this.hoveredNodeId = nodeHit?.id ?? null;
      if (!nodeHit) {
        const wireHit = this.wirePhysics.hitTestWire(this.doc, worldPt, 8 / this.viewport.zoom);
        this.hoveredWireId = wireHit?.id ?? null;
      } else {
        this.hoveredWireId = null;
      }
    }

    const changed =
      prevNode !== this.hoveredNodeId ||
      prevWire !== this.hoveredWireId ||
      prevPort?.nodeId !== this.hoveredPort?.nodeId ||
      prevPort?.port !== this.hoveredPort?.port ||
      prevLabel !== this.hoveredLabelNodeId;

    if (changed) {
      this.updateCursor(worldPt);
      this.requestRender();
    }
  }

  private updateCursor(worldPt?: Point): void {
    if (!this.canvas) return;
    if (this.interaction.kind === 'pan' || this.spacePressed || this.tool === 'pan') {
      this.canvas.style.cursor = this.interaction.kind === 'pan' ? 'grabbing' : 'grab';
      return;
    }
    if (
      this.tool === 'rect' ||
      this.tool === 'circle' ||
      this.tool === 'freehand' ||
      this.tool === 'exportArea'
    ) {
      this.canvas.style.cursor = 'crosshair';
      return;
    }
    if (this.interaction.kind === 'drawWire' || this.hoveredPort) {
      this.canvas.style.cursor = 'crosshair';
      return;
    }
    if (
      this.interaction.kind === 'bendWire' ||
      this.interaction.kind === 'rotateNode' ||
      this.interaction.kind === 'dragLabel'
    ) {
      this.canvas.style.cursor = 'grabbing';
      return;
    }
    if (worldPt) {
      if (this.findRotationHandleAtPoint(worldPt)) {
        this.canvas.style.cursor = 'grab';
        return;
      }
      if (this.findSelectedNodeLabelAtPoint(worldPt)) {
        this.canvas.style.cursor = 'grab';
        return;
      }
      const handle = this.findResizeHandleAtPoint(worldPt);
      if (handle) {
        const node = this.doc.nodes[handle.nodeId];
        const baseAngleMap: Record<ResizeHandle, number> = {
          n: 0,
          ne: 45,
          e: 90,
          se: 135,
          s: 180,
          sw: 225,
          w: 270,
          nw: 315,
        };
        const totalAngle = normalizeAngle(baseAngleMap[handle.handle] + (node?.rotation ?? 0));
        const sector = Math.round(totalAngle / 45) % 4;
        const rotatedCursors = ['ns-resize', 'nesw-resize', 'ew-resize', 'nwse-resize'];
        this.canvas.style.cursor = rotatedCursors[sector];
        return;
      }
      if (this.isOnSelectedWireBendHandle(worldPt)) {
        this.canvas.style.cursor = 'grab';
        return;
      }
    }
    if (this.hoveredNodeId || this.hoveredWireId) {
      this.canvas.style.cursor = 'pointer';
      return;
    }
    this.canvas.style.cursor = 'default';
  }

  private handleWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const screenPt = this.getCanvasLocalPoint(e);
    if (e.ctrlKey || e.metaKey || Math.abs(e.deltaX) < 1) {
      const factor = Math.exp(-e.deltaY * 0.0016);
      this.zoomTo(this.viewport.zoom * factor, screenPt);
    } else {
      this.viewport.x -= e.deltaX;
      this.viewport.y -= e.deltaY;
      this.notifyChange(false);
    }
  };

  private handleDoubleClick = (e: MouseEvent): void => {
    const screenPt = this.getCanvasLocalPoint(e);
    const worldPt = this.screenToWorld(screenPt);

    const bendWireId = this.isOnSelectedWireBendHandle(worldPt);
    if (bendWireId) {
      this.resetWireBend(bendWireId);
      return;
    }

    const rotateNodeId = this.findRotationHandleAtPoint(worldPt);
    if (rotateNodeId) {
      this.setNodeRotation(rotateNodeId, 0, true);
      return;
    }

    const labelNodeId = this.findSelectedNodeLabelAtPoint(worldPt);
    if (labelNodeId) {
      this.resetNodeLabelPosition(labelNodeId);
    }
  };

  private handleDragOver = (e: DragEvent): void => {
    e.preventDefault();
    const hasFiles = e.dataTransfer?.types.includes('Files');
    const worldPt = this.screenToWorld(this.getCanvasLocalPoint(e));

    if (hasFiles) {
      const hit = hitTestNode(this.doc, worldPt);
      if (this.imageDropTargetId !== (hit?.id ?? null)) {
        this.imageDropTargetId = hit?.id ?? null;
        this.requestRender();
      }
    }
  };

  private handleDragLeave = (): void => {
    if (this.imageDropTargetId !== null) {
      this.imageDropTargetId = null;
      this.requestRender();
    }
  };

  private handleDrop = async (e: DragEvent): Promise<void> => {
    e.preventDefault();
    this.imageDropTargetId = null;
    const worldPt = this.screenToWorld(this.getCanvasLocalPoint(e));

    // 1. Shape dragged from Left Palette
    const palettePayload = e.dataTransfer?.getData('application/x-canvasc-shape');
    if (palettePayload) {
      try {
        const parsed = JSON.parse(palettePayload) as Partial<AddNodeOptions>;
        const w = parsed.width ?? 160;
        const h = parsed.height ?? 100;
        const dropTarget = hitTestNode(this.doc, worldPt);
        const parentId = dropTarget ? dropTarget.id : null;
        const worldPos = { x: worldPt.x - w / 2, y: worldPt.y - h / 2 };
        const snappedWorld = this.doc.grid.snap
          ? snapPoint(worldPos, this.doc.grid.size)
          : worldPos;
        const localPos = worldToLocal(this.doc, parentId, snappedWorld);

        this.addNode({
          type: parsed.type ?? 'rect',
          parentId,
          x: localPos.x,
          y: localPos.y,
          width: w,
          height: h,
          fill: parsed.fill,
          stroke: parsed.stroke,
          cornerRadius: parsed.cornerRadius,
          label: parsed.label,
          snap: false,
        });
      } catch {
        // Ignore malformed drag payload
      }
      this.requestRender();
      return;
    }

    // 2. Image file dropped from OS onto a shape or empty canvas
    const file = e.dataTransfer?.files?.[0];
    if (file && file.type.startsWith('image/')) {
      try {
        const imgData = await fileToOptimizedDataUrl(file);
        const hit = hitTestNode(this.doc, worldPt);
        if (hit) {
          this.setNodeImage(hit.id, {
            src: imgData.src,
            fit: 'cover',
            naturalWidth: imgData.naturalWidth,
            naturalHeight: imgData.naturalHeight,
          });
          this.selectNodes([hit.id]);
        } else {
          const w = 160;
          const h = 160;
          this.addNode({
            type: 'circle',
            x: worldPt.x - w / 2,
            y: worldPt.y - h / 2,
            width: w,
            height: h,
            label: file.name.replace(/\.[^.]+$/, ''),
            image: {
              src: imgData.src,
              fit: 'cover',
              naturalWidth: imgData.naturalWidth,
              naturalHeight: imgData.naturalHeight,
            },
          });
        }
      } catch {
        // Ignore invalid image file
      }
    }
    this.requestRender();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
    ) {
      return;
    }

    if (e.code === 'Space') {
      this.spacePressed = true;
      this.updateCursor();
      return;
    }

    const mod = e.metaKey || e.ctrlKey;
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) this.redo();
      else this.undo();
      return;
    }
    if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      this.redo();
      return;
    }
    if (mod && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      this.duplicateSelected();
      return;
    }

    if (!mod && !e.altKey && !e.shiftKey) {
      const lower = e.key.toLowerCase();
      if (lower === 'p') {
        this.setTool('freehand');
        return;
      }
      if (lower === 'v') {
        this.setTool('select');
        return;
      }
    }

    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      this.deleteSelected();
      return;
    }

    if (e.key === 'Escape') {
      if (this.interaction.kind !== 'idle') {
        this.interaction = { kind: 'idle' };
        this.wirePhysics.clearPreview();
        this.history.cancelTransaction();
      } else {
        this.clearSelection();
      }
      this.setTool('select');
      this.requestRender();
      return;
    }

    if (
      this.selectedNodeIds.size > 0 &&
      (e.key === '[' || e.key === ']' || e.key === '{' || e.key === '}')
    ) {
      e.preventDefault();
      const step = e.shiftKey ? 90 : 45;
      const delta = e.key === '[' || e.key === '{' ? -step : step;
      this.history.record(this.doc);
      for (const id of this.selectedNodeIds) {
        const node = this.doc.nodes[id];
        if (!node) continue;
        node.rotation = normalizeAngle((node.rotation ?? 0) + delta);
      }
      this.wirePhysics.wakeWiresForNodes(this.doc, this.selectedNodeIds);
      this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
      this.notifyChange(true);
      return;
    }

    // Arrow key nudging for selected nodes (snapped to grid step unless Alt is held)
    if (
      this.selectedNodeIds.size > 0 &&
      (e.key === 'ArrowLeft' ||
        e.key === 'ArrowRight' ||
        e.key === 'ArrowUp' ||
        e.key === 'ArrowDown')
    ) {
      e.preventDefault();
      const step = this.doc.grid.snap && !e.altKey ? this.doc.grid.size : 2;
      const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
      const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;

      this.history.record(this.doc);
      for (const id of this.selectedNodeIds) {
        const node = this.doc.nodes[id];
        if (!node) continue;
        if (node.parentId && this.selectedNodeIds.has(node.parentId)) continue;
        node.x += dx;
        node.y += dy;
      }
      this.wirePhysics.wakeWiresForNodes(this.doc, this.selectedNodeIds);
      this.emit('historyChanged', { canUndo: this.history.canUndo, canRedo: this.history.canRedo });
      this.notifyChange(true);
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    if (e.code === 'Space') {
      this.spacePressed = false;
      this.updateCursor();
    }
  };

  // ---------------------------------------------------------------------------
  // Render Loop (On-Demand + Spring Physics Wake)
  // ---------------------------------------------------------------------------

  requestRender(): void {
    this.needsRender = true;
    if (this.rafId === null && typeof requestAnimationFrame === 'function') {
      this.lastFrameTime = performance.now();
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private tick = (now: number): void => {
    this.rafId = null;
    const dt = Math.min(0.032, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;

    if (this.interaction.kind === 'drawWire') {
      const dw = this.interaction;
      const targetPt = dw.snapTarget ? dw.snapTarget.point : dw.cursorPoint;
      const targetNormal = dw.snapTarget
        ? dw.snapTarget.normal
        : oppositeNormalForCursor(dw.sourcePoint, targetPt);
      this.wirePhysics.stepPreview(
        dw.sourcePoint,
        dw.sourceNormal,
        targetPt,
        targetNormal,
        this.doc,
        dt
      );
    }

    const springsActive = this.wirePhysics.step(this.doc, dt);

    if ((this.needsRender || springsActive) && this.canvas && this.renderer) {
      const rect = this.canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      const overlay: RenderOverlayState = {
        selectedNodeIds: this.selectedNodeIds,
        selectedWireId: this.selectedWireId,
        hoveredNodeId: this.hoveredNodeId,
        hoveredWireId: this.hoveredWireId,
        hoveredPort: this.hoveredPort,
        dropTargetParentId:
          this.interaction.kind === 'dragNodes' ? this.interaction.dropTargetParentId : null,
        imageDropTargetId: this.imageDropTargetId,
        marqueeRect:
          this.interaction.kind === 'marquee'
            ? normalizeRect(this.interaction.startWorld, this.interaction.currentWorld)
            : null,
        rotatingInfo:
          this.interaction.kind === 'rotateNode'
            ? {
                nodeId: this.interaction.nodeId,
                angle: this.interaction.currentAngle,
                snapped: this.interaction.snapped,
              }
            : null,
        hoveredLabelNodeId: this.hoveredLabelNodeId,
        draggingLabelNodeId:
          this.interaction.kind === 'dragLabel' ? this.interaction.nodeId : null,
        exportAreaRect:
          this.interaction.kind === 'selectExportArea'
            ? normalizeRect(this.interaction.startWorld, this.interaction.currentWorld)
            : null,
        drawingFreehand:
          this.interaction.kind === 'drawFreehand'
            ? (() => {
                const pts = this.interaction.smoothedPoints;
                let closedPreview = false;
                if (this.freehandConfig.autoClose && pts.length >= 6) {
                  let minX = Infinity;
                  let minY = Infinity;
                  let maxX = -Infinity;
                  let maxY = -Infinity;
                  for (const p of pts) {
                    minX = Math.min(minX, p.x);
                    minY = Math.min(minY, p.y);
                    maxX = Math.max(maxX, p.x);
                    maxY = Math.max(maxY, p.y);
                  }
                  const diag = Math.hypot(maxX - minX, maxY - minY);
                  closedPreview = dist(pts[0], pts[pts.length - 1]) <= Math.max(18, diag * 0.14);
                }
                return {
                  points: pts,
                  color: this.freehandConfig.strokeColor,
                  strokeWidth: this.freehandConfig.strokeWidth,
                  closedPreview,
                };
              })()
            : null,
        drawingWire:
          this.interaction.kind === 'drawWire'
            ? {
                sourceNodeId: this.interaction.sourceNodeId,
                sourcePort: this.interaction.sourcePort,
                sourcePoint: this.interaction.sourcePoint,
                sourceNormal: this.interaction.sourceNormal,
                cursorPoint: this.interaction.cursorPoint,
                snapTarget: this.interaction.snapTarget,
              }
            : null,
      };
      this.renderer.render(rect.width, rect.height, dpr, this.doc, this.viewport, overlay);
      this.needsRender = false;
    }

    if (springsActive || this.interaction.kind === 'drawWire') {
      this.rafId = requestAnimationFrame(this.tick);
    }
  };
}
