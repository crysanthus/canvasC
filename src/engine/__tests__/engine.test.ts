import { describe, expect, it } from 'vitest';
import {
  applyNodeAnchorResize,
  CanvasMiddleware,
  circleShape,
  clampLabelPos,
  computeExportContentBounds,
  computeImageDrawRect,
  computeRestControlPoints,
  computeSafeExportScale,
  containsFreehandPoint,
  createEmptyDocument,
  getDirectChildren,
  getNodeLabelLayout,
  getPortWorldInfo,
  getWorldPosition,
  getWorldRect,
  hitTestNode,
  hitTestNodeLabel,
  MemoryPersistenceAdapter,
  normalizeFreehandPoints,
  processFreehandStroke,
  rectShape,
  reparentNodePreservingWorld,
  snapPoint,
  WirePhysicsEngine,
} from '../index';

describe('canvasC Middleware Engine', () => {
  it('snaps objects to grid while keeping flexible wire bendOffset and control points un-snapped', () => {
    const adapter = new MemoryPersistenceAdapter();
    const engine = new CanvasMiddleware({
      initialDocument: createEmptyDocument(),
      persistence: adapter,
    });

    engine.setGridConfig({ size: 20, snap: true });

    const a = engine.addNode({
      id: 'a',
      type: 'rect',
      x: 13,
      y: 27,
      width: 100,
      height: 80,
    });
    const b = engine.addNode({
      id: 'b',
      type: 'circle',
      x: 317,
      y: 149,
      width: 100,
      height: 100,
    });

    // Objects snapped cleanly to 20px grid
    expect(a.x).toBe(20);
    expect(a.y).toBe(20);
    expect(b.x).toBe(320);
    expect(b.y).toBe(140);

    // Wire bendOffset & endpoints NEVER snap to grid
    const wire = engine.connect({
      id: 'w1',
      sourceNodeId: 'a',
      sourcePort: 'right',
      targetNodeId: 'b',
      targetPort: 'left',
      bendOffset: { x: 13.45, y: -7.82 },
    });

    expect(wire).not.toBeNull();
    expect(wire!.bendOffset).toEqual({ x: 13.45, y: -7.82 });

    const doc = engine.getSnapshot().document;
    const p0 = getPortWorldInfo(doc, 'a', 'right')!;
    const p3 = getPortWorldInfo(doc, 'b', 'left')!;
    const rest = computeRestControlPoints(
      p0.point,
      p0.normal,
      p3.point,
      p3.normal,
      wire!.sag,
      wire!.tension,
      wire!.bendOffset
    );
    // Control points retain continuous sub-pixel precision (not grid-multiples)
    expect(rest.cp1.x % 20).not.toBe(0);
    expect(rest.cp1.y % 20).not.toBe(0);

    // Verify snapPoint helper works for nodes
    expect(snapPoint({ x: 31, y: 49 }, 20)).toEqual({ x: 40, y: 40 });
  });

  it('accurately hit-tests rect (including rounded corners) and circle shapes and computes ports', () => {
    expect(rectShape.containsPoint(50, 40, 100, 80, 12)).toBe(true);
    // Corner outside rounded radius (12px) should miss
    expect(rectShape.containsPoint(1, 1, 100, 80, 12)).toBe(false);
    expect(rectShape.containsPoint(1, 1, 100, 80, 0)).toBe(true);

    // Circle centered at (50, 50) with radius 50
    expect(circleShape.containsPoint(50, 50, 100, 100, 0)).toBe(true);
    expect(circleShape.containsPoint(2, 2, 100, 100, 0)).toBe(false);

    const ports = circleShape.getPorts(120, 80);
    expect(ports.top.local).toEqual({ x: 60, y: 0 });
    expect(ports.right.local).toEqual({ x: 120, y: 40 });
    expect(ports.bottom.local).toEqual({ x: 60, y: 80 });
    expect(ports.left.local).toEqual({ x: 0, y: 40 });
  });

  it('computes shape-masked image draw rects for cover, contain, and fill', () => {
    // 200x100 wide image inside 100x100 square
    const cover = computeImageDrawRect(200, 100, 100, 100, 'cover');
    expect(cover).toEqual({ sx: 50, sy: 0, sw: 100, sh: 100, dx: 0, dy: 0, dw: 100, dh: 100 });

    const contain = computeImageDrawRect(200, 100, 100, 100, 'contain');
    expect(contain).toEqual({ sx: 0, sy: 0, sw: 200, sh: 100, dx: 0, dy: 25, dw: 100, dh: 50 });

    const fill = computeImageDrawRect(200, 100, 100, 100, 'fill');
    expect(fill).toEqual({ sx: 0, sy: 0, sw: 200, sh: 100, dx: 0, dy: 0, dw: 100, dh: 100 });
  });

  it('preserves nested child size, shape, and world position when parent moves or resizes from any anchor', () => {
    const doc = createEmptyDocument();
    doc.nodes.parent = {
      id: 'parent',
      type: 'rect',
      parentId: null,
      x: 100,
      y: 100,
      width: 300,
      height: 240,
      rotation: 0,
      zIndex: 1,
      fill: '#fff',
      stroke: '#000',
      strokeWidth: 2,
      cornerRadius: 12,
      label: 'Parent',
      image: null,
    };
    doc.nodes.child = {
      id: 'child',
      type: 'circle',
      parentId: 'parent',
      x: 60,
      y: 80,
      width: 90,
      height: 70,
      rotation: 0,
      zIndex: 1,
      fill: '#eee',
      stroke: '#333',
      strokeWidth: 2,
      cornerRadius: 0,
      label: 'Child Orb',
      image: null,
    };

    const initialChildWorld = getWorldRect(doc, 'child');
    expect(initialChildWorld).toEqual({ x: 160, y: 180, width: 90, height: 70 });

    // Resize parent from top-left ('nw') handle by (-40, -20)
    const initialChildrenLocal = new Map(
      getDirectChildren(doc, 'parent').map((c) => [c.id, { x: c.x, y: c.y }])
    );
    applyNodeAnchorResize(
      doc,
      'parent',
      'nw',
      getWorldRect(doc, 'parent'),
      initialChildrenLocal,
      { x: -40, y: -20 },
      { snap: true, gridSize: 20, lockAspect: false }
    );

    expect(getWorldRect(doc, 'parent')).toEqual({ x: 60, y: 80, width: 340, height: 260 });

    // Child MUST remain at its exact original world position, size, and circle shape!
    expect(getWorldRect(doc, 'child')).toEqual({ x: 160, y: 180, width: 90, height: 70 });
    expect(doc.nodes.child.type).toBe('circle');

    // Now move parent by +40, +20 -> child moves with parent
    doc.nodes.parent.x += 40;
    doc.nodes.parent.y += 20;
    expect(getWorldPosition(doc, 'child')).toEqual({ x: 200, y: 200 });

    // Hit-testing inside child picks child over parent
    const hit = hitTestNode(doc, { x: 245, y: 235 });
    expect(hit?.id).toBe('child');
  });

  it('prevents nesting cycles and preserves world coordinates when reparenting', () => {
    const doc = createEmptyDocument();
    doc.nodes.a = {
      id: 'a',
      type: 'rect',
      parentId: null,
      x: 100,
      y: 100,
      width: 260,
      height: 220,
      rotation: 0,
      zIndex: 1,
      fill: '#fff',
      stroke: '#000',
      strokeWidth: 2,
      cornerRadius: 8,
      label: 'A',
      image: null,
    };
    doc.nodes.b = {
      id: 'b',
      type: 'rect',
      parentId: null,
      x: 150,
      y: 140,
      width: 80,
      height: 60,
      rotation: 0,
      zIndex: 2,
      fill: '#fff',
      stroke: '#000',
      strokeWidth: 2,
      cornerRadius: 8,
      label: 'B',
      image: null,
    };

    expect(reparentNodePreservingWorld(doc, 'b', 'a')).toBe(true);
    expect(doc.nodes.b.parentId).toBe('a');
    expect(doc.nodes.b.x).toBe(50);
    expect(doc.nodes.b.y).toBe(40);
    expect(getWorldPosition(doc, 'b')).toEqual({ x: 150, y: 140 });

    // Cycle attempt: cannot nest parent 'a' inside its child 'b'
    expect(reparentNodePreservingWorld(doc, 'a', 'b')).toBe(false);
    expect(doc.nodes.a.parentId).toBeNull();
  });

  it('simulates flexible wire spring physics and wakes wires on ancestor move', () => {
    const doc = createEmptyDocument();
    doc.nodes.parent = {
      id: 'parent',
      type: 'rect',
      parentId: null,
      x: 0,
      y: 0,
      width: 200,
      height: 200,
      rotation: 0,
      zIndex: 1,
      fill: '#fff',
      stroke: '#000',
      strokeWidth: 2,
      cornerRadius: 8,
      label: 'Parent',
      image: null,
    };
    doc.nodes.child = {
      id: 'child',
      type: 'circle',
      parentId: 'parent',
      x: 20,
      y: 20,
      width: 80,
      height: 80,
      rotation: 0,
      zIndex: 1,
      fill: '#fff',
      stroke: '#000',
      strokeWidth: 2,
      cornerRadius: 0,
      label: 'Child',
      image: null,
    };
    doc.nodes.target = {
      id: 'target',
      type: 'rect',
      parentId: null,
      x: 400,
      y: 100,
      width: 120,
      height: 80,
      rotation: 0,
      zIndex: 2,
      fill: '#fff',
      stroke: '#000',
      strokeWidth: 2,
      cornerRadius: 8,
      label: 'Target',
      image: null,
    };
    doc.wires.w1 = {
      id: 'w1',
      sourceNodeId: 'child',
      sourcePort: 'right',
      targetNodeId: 'target',
      targetPort: 'left',
      color: '#2563eb',
      strokeWidth: 2.5,
      dashed: false,
      startArrow: 'dot',
      endArrow: 'arrow',
      sag: 0.6,
      tension: 0.5,
      bendOffset: { x: 0, y: 0 },
    };

    const physics = new WirePhysicsEngine();
    const initial = physics.getLiveCurve(doc, doc.wires.w1)!;
    // Sag pulls cp1.y below endpoint average
    expect(initial.cp1.y).toBeGreaterThan(initial.p0.y);

    // Move ancestor 'parent' -> wire attached to 'child' must wake & settle cleanly
    doc.nodes.parent.x = 120;
    doc.nodes.parent.y = 80;
    physics.wakeWiresForNodes(doc, ['parent']);

    let active = true;
    let frames = 0;
    while (active && frames < 240) {
      active = physics.step(doc, 0.016);
      frames++;
    }

    expect(active).toBe(false);
    expect(frames).toBeGreaterThan(1);
    const settled = physics.getLiveCurve(doc, doc.wires.w1)!;
    expect(settled.p0).toEqual({ x: 220, y: 140 });
  });

  it('supports JSON serialization round-trip and persistence adapter', async () => {
    const adapter = new MemoryPersistenceAdapter();
    const engine = new CanvasMiddleware({
      initialDocument: createEmptyDocument(),
      persistence: adapter,
    });

    const node = engine.addNode({
      type: 'circle',
      x: 100,
      y: 100,
      width: 140,
      height: 140,
      rotation: 45,
      label: 'Photo Orb',
      image: { src: 'data:image/png;base64,AAAA', fit: 'cover' },
    });

    await engine.save();
    const json = engine.toJSON();

    const engine2 = new CanvasMiddleware({
      initialDocument: createEmptyDocument(),
      persistence: adapter,
    });
    const loadedFromPersistence = await engine2.load();
    expect(loadedFromPersistence).toBe(true);
    expect(engine2.getSnapshot().document.nodes[node.id]?.image?.fit).toBe('cover');
    expect(engine2.getSnapshot().document.nodes[node.id]?.rotation).toBe(45);

    engine2.clearCanvas();
    expect(Object.keys(engine2.getSnapshot().document.nodes)).toHaveLength(0);
    engine2.fromJSON(json);
    expect(engine2.getSnapshot().document.nodes[node.id]?.label).toBe('Photo Orb');
    expect(engine2.getSnapshot().document.nodes[node.id]?.rotation).toBe(45);
  });

  it('supports fixed (45, 90, 180) and arbitrary object rotation with rotated ports, hit-testing, and wire wake', () => {
    const adapter = new MemoryPersistenceAdapter();
    const engine = new CanvasMiddleware({
      initialDocument: createEmptyDocument(),
      persistence: adapter,
    });

    const box = engine.addNode({
      id: 'box',
      type: 'rect',
      x: 100,
      y: 100,
      width: 200,
      height: 80,
      cornerRadius: 0,
      snap: false,
    });
    engine.addNode({
      id: 'target',
      type: 'circle',
      x: 400,
      y: 100,
      width: 80,
      height: 80,
      snap: false,
    });
    engine.connect({
      id: 'w-rot',
      sourceNodeId: 'box',
      sourcePort: 'right',
      targetNodeId: 'target',
      targetPort: 'left',
    });

    expect(box.rotation).toBe(0);

    // Relative step +45, then +45 -> 90
    engine.rotateNodeBy('box', 45);
    expect(engine.getSnapshot().document.nodes.box.rotation).toBe(45);
    engine.rotateNodeBy('box', 45);
    expect(engine.getSnapshot().document.nodes.box.rotation).toBe(90);

    // At 90° clockwise around center (200, 140), 'right' port (100, 0) moves to (200, 240) with normal (0, 1)
    let doc = engine.getSnapshot().document;
    const rightPortAt90 = getPortWorldInfo(doc, 'box', 'right')!;
    expect(rightPortAt90.point.x).toBeCloseTo(200, 5);
    expect(rightPortAt90.point.y).toBeCloseTo(240, 5);
    expect(rightPortAt90.normal.x).toBeCloseTo(0, 5);
    expect(rightPortAt90.normal.y).toBeCloseTo(1, 5);

    // At 180°, 'right' port points left (-1, 0) at (100, 140)
    engine.setNodeRotation('box', 180);
    doc = engine.getSnapshot().document;
    const rightPortAt180 = getPortWorldInfo(doc, 'box', 'right')!;
    expect(rightPortAt180.point.x).toBeCloseTo(100, 5);
    expect(rightPortAt180.point.y).toBeCloseTo(140, 5);
    expect(rightPortAt180.normal.x).toBeCloseTo(-1, 5);
    expect(rightPortAt180.normal.y).toBeCloseTo(0, 5);

    // Arbitrary & negative angle normalization
    engine.setNodeRotation('box', -45);
    expect(engine.getSnapshot().document.nodes.box.rotation).toBe(315);
    engine.setNodeRotation('box', 37.5);
    expect(engine.getSnapshot().document.nodes.box.rotation).toBe(37.5);

    // Rotated hit-testing at 90°: 200x80 box centered at (200,140) spans x=[160..240], y=[40..240]
    engine.setNodeRotation('box', 90);
    doc = engine.getSnapshot().document;
    // Point (200, 60) was outside unrotated top (y=100), now INSIDE rotated box!
    expect(hitTestNode(doc, { x: 200, y: 60 })?.id).toBe('box');
    // Point (120, 140) was inside unrotated left, now OUTSIDE rotated box!
    expect(hitTestNode(doc, { x: 120, y: 140 })).toBeNull();
  });

  it('preserves nested child size, shape, and world position when resizing a rotated parent', () => {
    const doc = createEmptyDocument();
    doc.nodes.parent = {
      id: 'parent',
      type: 'rect',
      parentId: null,
      x: 100,
      y: 100,
      width: 200,
      height: 160,
      rotation: 90,
      zIndex: 1,
      fill: '#fff',
      stroke: '#000',
      strokeWidth: 2,
      cornerRadius: 8,
      label: 'Rotated Container',
      image: null,
    };
    doc.nodes.child = {
      id: 'child',
      type: 'circle',
      parentId: 'parent',
      x: 40,
      y: 30,
      width: 60,
      height: 60,
      rotation: 15,
      zIndex: 1,
      fill: '#eee',
      stroke: '#333',
      strokeWidth: 2,
      cornerRadius: 0,
      label: 'Nested Child',
      image: null,
    };

    const initialChildRect = getWorldRect(doc, 'child');
    const initialChildrenLocal = new Map(
      getDirectChildren(doc, 'parent').map((c) => [c.id, { x: c.x, y: c.y }])
    );

    // Drag 'e' handle on 90°-rotated parent downward (+40 in Y = +40 in parent's local +X)
    applyNodeAnchorResize(
      doc,
      'parent',
      'e',
      getWorldRect(doc, 'parent'),
      initialChildrenLocal,
      { x: 0, y: 40 },
      { snap: false, gridSize: 20, lockAspect: false }
    );

    expect(doc.nodes.parent.width).toBeCloseTo(240, 5);
    expect(doc.nodes.parent.height).toBeCloseTo(160, 5);

    // Child keeps exact world rect, size, shape, and own rotation!
    const afterChildRect = getWorldRect(doc, 'child');
    expect(afterChildRect.x).toBeCloseTo(initialChildRect.x, 5);
    expect(afterChildRect.y).toBeCloseTo(initialChildRect.y, 5);
    expect(afterChildRect.width).toBe(60);
    expect(afterChildRect.height).toBe(60);
    expect(doc.nodes.child.type).toBe('circle');
    expect(doc.nodes.child.rotation).toBe(15);
  });

  it('supports clamped object background opacity (fillOpacity) and preserves it across JSON round-trip', () => {
    const adapter = new MemoryPersistenceAdapter();
    const engine = new CanvasMiddleware({
      initialDocument: createEmptyDocument(),
      persistence: adapter,
    });

    const node = engine.addNode({
      id: 'translucent',
      type: 'rect',
      x: 40,
      y: 40,
      width: 140,
      height: 100,
    });
    expect(node.fillOpacity).toBe(1);

    engine.updateNode('translucent', { fillOpacity: 0.35 });
    expect(engine.getSnapshot().document.nodes.translucent.fillOpacity).toBeCloseTo(0.35, 5);

    // Clamp out-of-range values
    engine.updateNode('translucent', { fillOpacity: -0.25 });
    expect(engine.getSnapshot().document.nodes.translucent.fillOpacity).toBe(0);

    engine.updateNode('translucent', { fillOpacity: 1.8 });
    expect(engine.getSnapshot().document.nodes.translucent.fillOpacity).toBe(1);

    engine.updateNode('translucent', { fillOpacity: 0.5 });
    const json = engine.toJSON();
    engine.clearCanvas();
    engine.fromJSON(json);
    expect(engine.getSnapshot().document.nodes.translucent.fillOpacity).toBeCloseTo(0.5, 5);
  });

  it('clamps draggable labels to max 50% overhang past edges and supports rotated hit-testing + JSON round-trip', () => {
    // Rectangle clamping: normalized [0, 1] x [0, 1] keeps label center on edge (max 50% overhang)
    expect(clampLabelPos({ x: -0.5, y: 1.8 }, 'rect')).toEqual({ x: 0, y: 1 });

    // Circle clamping: projects corners onto the circular rim
    const circleEdge = clampLabelPos({ x: 1, y: 1 }, 'circle');
    expect(circleEdge.x).toBeCloseTo(0.5 + Math.SQRT1_2 * 0.5, 5);
    expect(circleEdge.y).toBeCloseTo(0.5 + Math.SQRT1_2 * 0.5, 5);

    const adapter = new MemoryPersistenceAdapter();
    const engine = new CanvasMiddleware({
      initialDocument: createEmptyDocument(),
      persistence: adapter,
    });

    engine.addNode({
      id: 'tag-box',
      type: 'rect',
      x: 100,
      y: 100,
      width: 200,
      height: 120,
      label: 'Service Node',
      snap: false,
    });

    let doc = engine.getSnapshot().document;
    const centered = getNodeLabelLayout(doc, 'tag-box')!;
    expect(centered.straddlesEdge).toBe(false);

    // Move beyond top edge -> clamped to y = 0 (50% of label height sits above top edge)
    engine.setNodeLabelPosition('tag-box', { x: 0.5, y: -0.4 });
    doc = engine.getSnapshot().document;
    expect(doc.nodes['tag-box'].labelPos).toEqual({ x: 0.5, y: 0 });

    const topEdge = getNodeLabelLayout(doc, 'tag-box')!;
    expect(topEdge.centerY).toBe(0);
    expect(topEdge.rect.y).toBe(-topEdge.height / 2);
    expect(topEdge.straddlesEdge).toBe(true);

    // Hit-testing succeeds on the overhanging 50% portion above the top edge
    expect(hitTestNodeLabel(doc, 'tag-box', { x: 200, y: 95 })).toBe(true);
    expect(hitTestNodeLabel(doc, 'tag-box', { x: 200, y: 40 })).toBe(false);

    // Hit-testing also works when rotated 90° (top edge moves to right side at x = 260, y = 160)
    engine.setNodeRotation('tag-box', 90);
    doc = engine.getSnapshot().document;
    expect(hitTestNodeLabel(doc, 'tag-box', { x: 265, y: 160 })).toBe(true);

    // JSON round-trip preserves labelPos, and reset restores default
    const json = engine.toJSON();
    engine.resetNodeLabelPosition('tag-box');
    expect(engine.getSnapshot().document.nodes['tag-box'].labelPos).toBeNull();

    engine.fromJSON(json);
    expect(engine.getSnapshot().document.nodes['tag-box'].labelPos).toEqual({ x: 0.5, y: 0 });
  });

  it('computes export bounds including rotated nodes, overhanging labels, sagging wires, and safe scale caps', () => {
    const adapter = new MemoryPersistenceAdapter();
    const engine = new CanvasMiddleware({
      initialDocument: createEmptyDocument(),
      persistence: adapter,
    });

    engine.addNode({
      id: 'parent',
      type: 'rect',
      x: 100,
      y: 100,
      width: 200,
      height: 160,
      label: 'Container',
      labelPos: { x: 0.5, y: 0 }, // 50% overhangs above y=100 (11px above y=100)
      snap: false,
    });
    engine.addNode({
      id: 'child',
      type: 'circle',
      parentId: 'parent',
      x: 40,
      y: 50,
      width: 80,
      height: 80,
      snap: false,
    });
    engine.addNode({
      id: 'other',
      type: 'rect',
      x: 500,
      y: 200,
      width: 120,
      height: 80,
      rotation: 45,
      snap: false,
    });
    engine.connect({
      id: 'w-exp',
      sourceNodeId: 'parent',
      sourcePort: 'bottom',
      targetNodeId: 'other',
      targetPort: 'bottom',
      sag: 1.0,
    });

    // Full canvas bounds include overhanging top label (y < 100 - padding) and sagging bottom wire
    const fullBounds = engine.getExportBounds({ scope: 'full', padding: 20 });
    expect(fullBounds.y).toBeLessThan(100 - 20);
    expect(fullBounds.x).toBeLessThanOrEqual(80);
    expect(fullBounds.x + fullBounds.width).toBeGreaterThan(620);

    // Area scope returns exact selected area rect
    const areaRect = { x: 150, y: 120, width: 240, height: 180 };
    expect(engine.getExportBounds({ scope: 'area', areaRect })).toEqual(areaRect);

    // Selection scope includes selected node + nested descendants only
    engine.selectNodes(['parent']);
    const selBounds = engine.getExportBounds({ scope: 'selection', padding: 10 });
    expect(selBounds.x + selBounds.width).toBeLessThan(400);

    // Safe export scale caps oversized dimensions within maxCanvasDim
    const capped = computeSafeExportScale({ x: 0, y: 0, width: 4000, height: 2000 }, 3, 8192);
    expect(capped.pixelWidth).toBeLessThanOrEqual(8192);
    expect(capped.pixelHeight).toBeLessThanOrEqual(8192);
    expect(capped.scale).toBeCloseTo(8192 / 4000, 4);

    // Direct computeExportContentBounds returns null on empty doc
    expect(computeExportContentBounds(createEmptyDocument(), new WirePhysicsEngine())).toBeNull();
  });

  it('processes iPen freehand strokes with optional edge correction (line, circle, rect, raw) and hit-testing', () => {
    // 1. Wobbly horizontal stroke -> straightened 2-point horizontal line when edgeCorrection is true
    const wobblyLine = [
      { x: 100, y: 100 },
      { x: 150, y: 102 },
      { x: 210, y: 98 },
      { x: 270, y: 101 },
      { x: 320, y: 99 },
    ];
    const lineResult = processFreehandStroke(wobblyLine, {
      smoothness: 0.5,
      edgeCorrection: true,
      autoClose: true,
    });
    expect(lineResult.correctedKind).toBe('line');
    expect(lineResult.closed).toBe(false);
    expect(lineResult.sharpCorners).toBe(true);
    expect(lineResult.worldPoints).toHaveLength(2);
    expect(lineResult.worldPoints[1].y).toBeCloseTo(100, 4);

    // Same stroke with edgeCorrection: false preserves freehand points
    const rawLineResult = processFreehandStroke(wobblyLine, {
      smoothness: 0.5,
      edgeCorrection: false,
      autoClose: true,
    });
    expect(rawLineResult.correctedKind).toBe('none');
    expect(rawLineResult.worldPoints.length).toBeGreaterThan(2);

    // 2. Rough circular loop -> corrected to smooth closed circle
    const roughCircle = Array.from({ length: 24 }, (_, i) => {
      const a = (i / 24) * Math.PI * 2;
      const wobble = (i % 2 === 0 ? 1 : -1) * 2;
      return { x: 200 + Math.cos(a) * (60 + wobble), y: 200 + Math.sin(a) * (60 - wobble) };
    });
    roughCircle.push({ x: roughCircle[0].x + 2, y: roughCircle[0].y + 1 });
    const circleResult = processFreehandStroke(roughCircle, {
      smoothness: 0.5,
      edgeCorrection: true,
      autoClose: true,
    });
    expect(circleResult.correctedKind).toBe('circle');
    expect(circleResult.closed).toBe(true);

    // 3. Rough 4-corner box loop -> corrected to clean closed rectangle
    const roughBox = [
      { x: 100, y: 100 },
      { x: 150, y: 101 },
      { x: 220, y: 99 },
      { x: 222, y: 140 },
      { x: 219, y: 180 },
      { x: 160, y: 181 },
      { x: 101, y: 179 },
      { x: 99, y: 135 },
      { x: 100, y: 102 },
    ];
    const boxResult = processFreehandStroke(roughBox, {
      smoothness: 0.5,
      edgeCorrection: true,
      autoClose: true,
    });
    expect(boxResult.correctedKind).toBe('rect');
    expect(boxResult.closed).toBe(true);
    expect(boxResult.sharpCorners).toBe(true);
    expect(boxResult.worldPoints).toHaveLength(4);

    // 4. Open stroke hit-test vs closed hit-test
    const normOpen = normalizeFreehandPoints([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ]);
    expect(
      containsFreehandPoint({ x: 50, y: 2 }, normOpen.normalized, normOpen.rect.width, normOpen.rect.height, false, 4)
    ).toBe(true);
    expect(
      containsFreehandPoint({ x: 25, y: 75 }, normOpen.normalized, normOpen.rect.width, normOpen.rect.height, false, 4)
    ).toBe(false);

    // 5. Middleware toggleFreehandEdgeCorrection + JSON round-trip
    const engine = new CanvasMiddleware({
      initialDocument: createEmptyDocument(),
      persistence: new MemoryPersistenceAdapter(),
    });
    const norm = normalizeFreehandPoints(lineResult.worldPoints, lineResult.rawSmoothWorldPoints);
    const inkNode = engine.addNode({
      id: 'ink-1',
      type: 'freehand',
      x: norm.rect.x,
      y: norm.rect.y,
      width: norm.rect.width,
      height: norm.rect.height,
      snap: false,
      freehandPoints: norm.normalized,
      freehandRawPoints: norm.normalizedExtra,
      freehandClosed: false,
      freehandSharpCorners: true,
      freehandEdgeCorrected: true,
    });

    expect(inkNode.freehandEdgeCorrected).toBe(true);
    engine.toggleFreehandEdgeCorrection('ink-1', false);
    const toggled = engine.getSnapshot().document.nodes['ink-1'];
    expect(toggled.freehandEdgeCorrected).toBe(false);
    expect(toggled.freehandSharpCorners).toBe(false);

    const json = engine.toJSON();
    engine.clearCanvas();
    engine.fromJSON(json);
    expect(engine.getSnapshot().document.nodes['ink-1'].type).toBe('freehand');
  });
});
