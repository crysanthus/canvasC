<div align="center">

<img src="public/logo.svg" alt="canvasC logo" width="72" height="72" />

<h1>canvasC</h1>

<p><strong>Flexible Canvas &amp; Wire-Flow UI Middleware</strong></p>

<p>
  <a href="https://www.typescriptlang.org/"><img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white" alt="TypeScript 5.8" /></a>
  <a href="https://react.dev/"><img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=0f172a" alt="React 19" /></a>
  <a href="https://vite.dev/"><img src="https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white" alt="Vite 6" /></a>
  <a href="https://tailwindcss.com/"><img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" /></a>
  <a href="https://vitest.dev/"><img src="https://img.shields.io/badge/Vitest-3-6E9F18?logo=vitest&logoColor=white" alt="Vitest 3" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg" alt="License: MIT" /></a>
</p>

<p>
  <a href="#features">Features</a> ·
  <a href="#getting-started">Getting Started</a> ·
  <a href="#keyboard-shortcuts--canvas-gestures">Shortcuts</a> ·
  <a href="#architecture--project-structure">Architecture</a> ·
  <a href="#middleware-usage">Middleware API</a> ·
  <a href="#testing">Testing</a> ·
  <a href="#contributing">Contributing</a> ·
  <a href="#license">License</a>
</p>

</div>

---

**canvasC** is an open-source, framework-agnostic HTML5 Canvas 2D UI middleware paired with a modern React studio workspace. Built for interactive diagrams, visual workflows, and node-graph editors, it combines a 60 fps Canvas 2D engine with spring-physics flexible wires, `Path2D` shape-masked images, true nested containers, iPen smooth freehand drawing with Edge Fix, and high-DPI PNG/WebP/JSON export.

> [!NOTE]
> The core engine in [`src/engine/`](src/engine/index.ts) has **zero UI-framework dependencies**. Mount `CanvasMiddleware` directly into React, Vue, Svelte, or plain TypeScript/JavaScript applications, or use the bundled studio shell in [`src/ui/`](src/ui/useCanvasEngine.ts) as a ready-to-run editor.

---

## Features

- **Spring-Physics Flexible Wires (`WirePhysicsEngine`)**
  - Damped 2D cubic Bézier spring simulation with configurable `stiffness`, `damping`, cable `sag`, and `tension`.
  - Continuous sub-pixel routing—wires and `bendOffset` curves never snap to the grid even when object snapping is enabled.
  - Orthogonal port-normal tangents (`top`, `right`, `bottom`, `left`), live midpoint sculpting, pluck impulses (`pluckAllWires`), endpoint markers (`none`, `arrow`, `dot`), dashed strokes, and automatic spring wake when connected nodes or ancestor containers move, resize, or rotate.
- **Shape-Masked Images**
  - Clip uploaded, drag-and-dropped, or `https://` URL images directly inside rectangles, rounded cards, circles, or closed freehand silhouettes via `Path2D`.
  - Live-adapting `cover`, `contain`, and `fill` fit modes (`computeImageDrawRect`), `ImageBitmap` decoding (`ImageCache`), and automatic raster optimization (`fileToOptimizedDataUrl`, capped at `1400` px while preserving SVG vectors and PNG/WebP alpha).
- **True Object Nesting (Containers)**
  - Drop objects inside container shapes to build hierarchical workflows (`nestNode`) with cycle-prevention checks.
  - Moving or resizing a parent container from any of its 8 handles—even when rotated—preserves every nested child's independent size, shape, and world-space coordinates.
- **iPen Freehand Drawing & Edge Correction**
  - Real-time EMA pointer stabilization (`filterFreehandPoint`), Ramer-Douglas-Peucker simplification (`simplifyRDP`), Chaikin curve smoothing (`smoothPolyline`), $C^1$ quadratic Bézier paths (`buildFreehandPath`), and optional auto-closing.
  - Toggleable **Edge Fix** converts rough strokes into angle-snapped straight lines, fitted circles/ellipses, crisp rectangles, or clean polygons while preserving `freehandRawPoints` so Edge Fix can be toggled non-destructively.
- **Precision Geometry, Rotation & Edge-Straddling Labels**
  - Toggleable grid and snapping at `10`, `20`, or `40` px intervals (hold <kbd>Alt</kbd> to bypass snapping).
  - Fixed (`±45°`, `±90°`) and arbitrary rotation with rotated port coordinates and rotated hit-testing.
  - Customizable fill color, clamped background fill opacity (`fillOpacity`), stroke color/width, corner radius, overall opacity, z-ordering (`bringToFront` / `sendToBack`), and draggable labels clamped to a maximum 50% overhang past any shape edge.
- **High-DPI Export, Clipboard & Auto-Save**
  - Export the full canvas, selected objects, or a dragged crop region (`exportArea`) as **PNG** or **WebP** at `1×`, `2×`, or `3×` resolution (safely capped at `8192` px).
  - Choose `white`, `canvas`, or `transparent` backgrounds, toggle grid visibility in exports, tune WebP quality (`60–100%`), copy PNGs straight to the clipboard, or import/export full project JSON.
  - Automatic local persistence via **IndexedDB** (`canvasc-db`) with `localStorage` and in-memory fallbacks.
- **Studio UI & Accessibility**
  - Collapsible shape palette and nested object tree (`LeftPalette`), property & wire-physics inspector (`RightInspector`), snap/zoom HUD (`CanvasHud`), and an interactive feature showcase (`PromoBrochureDialog`).
  - Accessible toolbar (`TopToolbar`) with native `focusgroup` support and roving-tabindex keyboard navigation fallback, native `<dialog>` modals, and 80-step undo/redo history (`HistoryManager`).

---

## Getting Started

### Prerequisites

- **Node.js** 18+ and **npm**

### Quick Start

```bash
git clone https://github.com/<your-org>/canvasC.git
cd canvasC
npm install
npm run dev
```

### Available Scripts

| Script | Command | Description |
| :--- | :--- | :--- |
| `npm run dev` | `vite` | Start the local Vite development server with HMR |
| `npm run build` | `tsc --noEmit && vite build` | Type-check with TypeScript and build production bundle to `dist/` |
| `npm run preview` | `vite preview` | Preview the production build locally |
| `npm test` | `vitest run` | Run the Vitest unit test suite |

---

## Keyboard Shortcuts & Canvas Gestures

| Shortcut / Gesture | Action |
| :--- | :--- |
| <kbd>V</kbd> | Switch to **Select & Move** tool |
| <kbd>P</kbd> | Switch to **iPen Freehand Draw** tool |
| <kbd>Space</kbd> + Drag | Pan the canvas viewport |
| Scroll Wheel | Zoom in / out anchored at cursor |
| <kbd>Alt</kbd> + Drag | Bypass grid snapping while moving objects |
| <kbd>[</kbd> / <kbd>]</kbd> | Rotate selected objects `-45°` / `+45°` |
| <kbd>Shift</kbd> + <kbd>[</kbd> / <kbd>]</kbd> | Rotate selected objects `-90°` / `+90°` |
| <kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd> | Nudge selected objects by grid size (`2` px when snap is off or while holding <kbd>Alt</kbd>) |
| <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + <kbd>Z</kbd> | Undo |
| <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + <kbd>Shift</kbd> + <kbd>Z</kbd> or <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + <kbd>Y</kbd> | Redo |
| <kbd>Ctrl</kbd>/<kbd>Cmd</kbd> + <kbd>D</kbd> | Duplicate selected objects |
| <kbd>Delete</kbd> / <kbd>Backspace</kbd> | Delete selected objects or selected wire |
| <kbd>Esc</kbd> | Cancel active interaction, or clear selection and return to Select tool |
| Drag Port Handle | Draw a flexible spring-physics wire between shape ports |
| Drag Wire Midpoint | Sculpt wire curve (`bendOffset`) |
| Drag Node Label | Reposition label (up to 50% overhang past shape edges) |
| Drag &amp; Drop Image | Drop an image file directly onto any shape to mask it |
| Double-Click | Reset a wire's bend offset, a node label's position, or a rotation handle angle |

> [!TIP]
> You can drop any local image onto an existing rectangle, circle, or closed iPen shape to mask it immediately, or double-click a wire's midpoint handle to snap its curve back to its natural resting sag.

---

## Architecture & Project Structure

```mermaid
flowchart LR
  UI["Studio UI (src/ui/)"] --> Engine["CanvasMiddleware (src/engine/engine.ts)"]
  Engine --> Renderer["CanvasRenderer"]
  Engine --> Wires["WirePhysicsEngine"]
  Engine --> Scene["Scene & Shapes"]
  Engine --> Freehand["iPen Freehand"]
  Engine --> Images["ImageCache"]
  Engine --> Export["Offscreen Export"]
  Engine --> Persistence["PersistenceAdapter"]
  Engine --> History["HistoryManager"]
```

<details>
<summary><strong>Repository Directory Tree</strong></summary>

```text
canvasC/
├── index.html                        # App entry HTML & OpenGraph/meta tags
├── LICENSE                           # MIT open-source license
├── package.json                      # Scripts and dependencies
├── tsconfig.json                     # Strict TypeScript config (ES2022)
├── vite.config.ts                    # Vite + React + Tailwind CSS 4 plugins
├── public/
│   ├── favicon.svg                   # Browser tab icon
│   └── logo.svg                      # canvasC brand mark
└── src/
    ├── main.tsx                      # React DOM mount
    ├── index.css                     # Tailwind CSS 4 styles & dialog/surface helpers
    ├── App.tsx                       # Studio layout, floating iPen/export bars & dialogs
    ├── engine/                       # Framework-agnostic Canvas 2D middleware core
    │   ├── index.ts                  # Public barrel exports
    │   ├── types.ts                  # Document, Node, Wire, Export, and Snapshot types
    │   ├── engine.ts                 # CanvasMiddleware controller, input & render loop
    │   ├── renderer.ts               # Canvas 2D rendering pipeline & selection overlays
    │   ├── wires.ts                  # Cubic Bézier rest curves & WirePhysicsEngine springs
    │   ├── scene.ts                  # Hierarchy, world transforms, rotated bounds & labels
    │   ├── shapes.ts                 # Path2D geometry, hit-testing & port placement
    │   ├── freehand.ts               # iPen EMA filter, RDP, Chaikin smooth & Edge Fix
    │   ├── images.ts                 # ImageCache (ImageBitmap) & fileToOptimizedDataUrl
    │   ├── export.ts                 # Offscreen PNG/WebP rendering & tight bounds calc
    │   ├── persistence.ts            # IndexedDB, localStorage & Memory adapters
    │   ├── history.ts                # Document cloning & 80-step undo/redo stack
    │   ├── math.ts                   # Vector, Bézier, rotation, rect & snapping math
    │   ├── starterDocument.ts        # Default interactive demo & empty document factories
    │   └── __tests__/
    │       └── engine.test.ts        # 13 unit tests covering engine behavior
    └── ui/                           # React 19 studio interface
        ├── useCanvasEngine.ts        # React hook binding CanvasMiddleware lifecycle
        ├── TopToolbar.tsx            # Mode tools, history, grid, import/export & status
        ├── LeftPalette.tsx           # Draggable shape presets, iPen, image & layer tree
        ├── RightInspector.tsx        # Node, image-mask, iPen, wire & physics controls
        ├── CanvasHud.tsx             # Snap status badge & zoom controls
        ├── ExportDialog.tsx          # Live-preview PNG/WebP/JSON export modal
        ├── PromoBrochureDialog.tsx   # Interactive feature showcase & shortcut guide
        └── BrandLogo.tsx             # SVG brand logo and wordmark components
```

</details>

---

## Middleware Usage

### Quick Example

```ts
import {
  CanvasMiddleware,
  LocalStoragePersistenceAdapter,
} from './engine';

const engine = new CanvasMiddleware({
  persistence: new LocalStoragePersistenceAdapter('my-diagram'),
});

const canvas = document.getElementById('my-canvas') as HTMLCanvasElement;
engine.mount(canvas);

// Subscribe to live state snapshots
const unsubscribe = engine.on('change', (snapshot) => {
  console.log('Nodes:', Object.keys(snapshot.document.nodes).length);
});

// Create a container, a nested child node, and a shape-masked circle
const container = engine.addNode({
  type: 'rect',
  x: 80,
  y: 80,
  width: 300,
  height: 220,
  cornerRadius: 16,
  label: 'Workflow Container',
});

const stepA = engine.addNode({
  type: 'rect',
  parentId: container.id,
  x: 110,
  y: 130,
  width: 140,
  height: 80,
  cornerRadius: 10,
  label: 'Step A',
});

const orbB = engine.addNode({
  type: 'circle',
  x: 480,
  y: 120,
  width: 120,
  height: 120,
  label: 'Masked Orb',
  image: { src: 'https://example.com/photo.jpg', fit: 'cover' },
});

// Connect with a flexible spring-physics wire
engine.connect({
  sourceNodeId: stepA.id,
  sourcePort: 'right',
  targetNodeId: orbB.id,
  targetPort: 'left',
  endArrow: 'arrow',
  sag: 0.45,
  tension: 0.5,
});

// Export a 2x transparent PNG Blob
const { blob } = await engine.exportImageBlob({
  scope: 'full',
  format: 'png',
  scale: 2,
  background: 'transparent',
  includeGrid: false,
});

// Clean up when unmounting
unsubscribe();
engine.destroy();
```

<details>
<summary><strong>Full <code>CanvasMiddleware</code> API Reference</strong></summary>

| Category | Methods &amp; Signatures |
| :--- | :--- |
| **Lifecycle &amp; Events** | `mount(canvas)`, `destroy()`, `on(event, listener)`, `getSnapshot()`, `requestRender()` |
| **Nodes &amp; Hierarchy** | `addNode(opts)`, `updateNode(id, patch, recordHistory?)`, `changeNodeShape(id, type)`, `setNodeRotation(id, deg, recordHistory?)`, `rotateNodeBy(id, deltaDeg)`, `setNodeImage(id, image)`, `setNodeLabelPosition(id, pos, recordHistory?)`, `resetNodeLabelPosition(id)`, `nestNode(id, newParentId)`, `bringToFront(id)`, `sendToBack(id)` |
| **Wires &amp; Physics** | `connect(opts)`, `updateWire(id, patch, recordHistory?)`, `resetWireBend(id)`, `pluckAllWires()`, `setWirePhysics(patch)` |
| **Tools &amp; Freehand** | `setTool(tool)`, `setFreehandConfig(patch)`, `toggleFreehandEdgeCorrection(id, enabled)`, `setGridConfig(patch)` |
| **Selection &amp; Editing** | `selectNodes(ids)`, `selectWire(id)`, `clearSelection()`, `duplicateSelected()`, `deleteSelected()` |
| **Viewport &amp; History** | `screenToWorld(pt)`, `worldToScreen(pt)`, `zoomTo(zoom, anchor?)`, `zoomIn()`, `zoomOut()`, `zoomToFit(padding?)`, `getViewportCenterWorld()`, `undo()`, `redo()` |
| **Export &amp; Persistence** | `getExportBounds(opts)`, `exportImageDataUrl(opts)`, `exportImageBlob(opts)`, `toJSON()`, `fromJSON(jsonOrDoc)`, `setPersistenceAdapter(adapter)`, `save()`, `load()`, `resetToStarter()`, `clearCanvas()` |

</details>

### Persistence Adapters

`CanvasMiddleware` accepts any implementation of `PersistenceAdapter` (`load()`, `save(doc)`, `clear()`):

- **`IndexedDBPersistenceAdapter`** *(default in browsers)*: Persists the active document in IndexedDB (`canvasc-db`, store `documents`, key `active`).
- **`LocalStoragePersistenceAdapter`**: Stores serialized JSON in `localStorage` (`canvasc-active-doc` by default).
- **`MemoryPersistenceAdapter`**: In-memory store suited for SSR, tests, or ephemeral canvases.

<details>
<summary><strong>Document Schema (<code>CanvasDocument</code> v1)</strong></summary>

```json
{
  "version": 1,
  "nodes": {},
  "wires": {},
  "grid": {
    "enabled": true,
    "snap": true,
    "size": 20
  },
  "wirePhysics": {
    "stiffness": 210,
    "damping": 16,
    "defaultSag": 0.45,
    "defaultTension": 0.5
  }
}
```

- **`nodes`**: Map of `CanvasNode` records keyed by ID, storing local coordinates (`x`, `y` relative to `parentId`), dimensions, `rotation`, `zIndex`, fill/stroke styling, `fillOpacity`, `label` / `labelPos`, `image` (`src`, `fit`), and optional normalized `freehandPoints` / `freehandRawPoints`.
- **`wires`**: Map of `CanvasWire` records keyed by ID, referencing `sourceNodeId` / `sourcePort` and `targetNodeId` / `targetPort`, styling (`color`, `strokeWidth`, `dashed`, `startArrow`, `endArrow`), `sag`, `tension`, and sub-pixel `bendOffset`.

</details>

---

## Testing

Run the unit test suite with:

```bash
npm test
```

The test suite in [`src/engine/__tests__/engine.test.ts`](src/engine/__tests__/engine.test.ts) covers 13 tests across:
- Object grid snapping vs. continuous un-snapped wire control points and `bendOffset`
- Hit-testing for rectangles, rounded corners, circles, rotated nodes, and freehand strokes
- Shape-masked image draw rects (`cover`, `contain`, `fill`)
- Nested child preservation on parent move, multi-anchor resize, and rotated parent resize
- Cycle prevention and world-coordinate preservation during reparenting
- Damped wire spring physics and ancestor-move wire wake
- JSON serialization round-trips, persistence adapters, clamped `fillOpacity`, and clamped 50% overhang labels
- Export bounds calculation (rotated nodes, overhanging labels, sagging wires) and `8192` px safe scale capping
- iPen freehand stroke smoothing and Edge Correction (`line`, `circle`, `rect`, `raw`)

---

## Contributing

Contributions, issues, and feature requests are welcome!

1. Fork the repository and create a feature branch (`git checkout -b feat/my-feature`).
2. Make your changes and ensure tests and type-checking pass:
   ```bash
   npm test
   npm run build
   ```
3. Commit your changes and open a Pull Request.

---

## License

This project is open source and licensed under the **[MIT License](LICENSE)**.

You are free to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of this software in personal, academic, or commercial projects, provided that the copyright notice and permission notice in [`LICENSE`](LICENSE) are included in all copies or substantial portions of the Software.
