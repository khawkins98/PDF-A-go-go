# PDF-A-go-go documentation

For a first embed, use [README](README.md#embed-a-pdf); for task examples and hosting constraints, use [Embedding recipes](EMBEDDING.md). This page is the architecture, API and configuration reference.

## Table of contents

1. [Overview](#overview)
2. [Architecture overview](#architecture-overview)
3. [Core modules](#core-modules)
4. [API reference](#api-reference)
5. [Configuration options](#configuration-options)
6. [CSS theming](#css-theming)
7. [Multi-instance support](#multi-instance-support)
8. [Memory management](#memory-management)
9. [Performance](#performance)
10. [Accessibility](#accessibility)
11. [Testing](#testing)
12. [Build & deployment](#build--deployment)

## Overview

PDF-A-go-go is a PDF viewer built on PDF.js. Include one JS file and one CSS file, configure via `data-*` attributes on a container element, and it works. No init code needed.

### What it does

- Vertical scroll viewing with momentum scrolling
- Tile-based rendering at multiple resolution tiers (saves memory)
- Pinch-to-zoom, keyboard shortcuts, mouse wheel zoom (25%-500%)
- Full-text search with highlighting and match navigation
- Multiple independent viewer instances on one page
- Text layer with copy/paste
- Keyboard and screen reader accessible (ARIA labels, focus management)
- CSS custom property theming (dark theme included)
- Handles HTML redirect pages (common in academic repositories)
- Debug overlay for performance monitoring
- Shareable page links via URL fragments
- Touch-optimized for mobile

### Technology

- **Core**: Vanilla JavaScript (ES6+), no framework
- **PDF Engine**: `pdfjs-dist` v6.5.438 (Mozilla PDF.js)
- **Build**: Webpack 5
- **Tests**: Playwright (E2E)
- **Styling**: CSS with Grid/Flexbox and custom properties

## Architecture overview

```
PDF-A-go-go Application Architecture

┌─────────────────────────────────────────────────────────────────┐
│                    Entry Point (pdfagogo.js)                    │
│  • Auto-init on DOM load                                       │
│  • Config parsing from data-* attributes                       │
│  • ViewerRegistry for multi-instance management                │
└──────────────┬─────────────────────────────────────┬────────────┘
               │                                     │
┌──────────────▼──────────────┐    ┌─────────────────▼────────────┐
│   ViewerInstance             │    │   pdfLoader.js               │
│   • Per-viewer state         │    │   • PDF loading + progress   │
│   • PDF, viewer, book refs   │    │   • Content-type detection   │
│   • SearchController         │    │   • Configurable worker URL  │
│   • Theme management         │    │   • HTMLDownloadHandler       │
└──────────────┬──────────────┘    └──────────────────────────────┘
               │
┌──────────────▼──────────────────────────────────────────────────┐
│              ScrollablePdfViewer                                 │
│  • Core rendering + interaction engine                          │
│  • RenderQueue (priority-based, RAF)                            │
│  • Zoom, navigation, scroll, touch/mouse events                 │
│  • Text layer management with LRU cache                         │
│  • Performance monitoring + debug overlay                       │
└──────────────┬──────────────────────────────────────────────────┘
               │
┌──────────────▼──────────────┐    ┌──────────────────────────────┐
│   TileRenderer               │    │   UI Controls (ui.js)        │
│   • Page → tile grid          │    │   • Toolbar (search, share,  │
│   • Resolution tier rendering │    │     download, fullscreen,    │
│   • Tile compositing          │    │     page selector)           │
└──────────────┬──────────────┘    │   • Loading progress          │
               │                    │   • Resize grip               │
┌──────────────▼──────────────┐    │   • Accessibility controls    │
│   TileManager                │    └──────────────────────────────┘
│   • LRU tile cache           │
│   • Resolution tier defs     │    ┌──────────────────────────────┐
│   • Full-page cache           │    │   SearchController           │
│   • Highlight management     │    │   • Instance-scoped search   │
└──────────────────────────────┘    │   • Batch page processing    │
                                    │   • Highlight coordinates     │
                                    └──────────────────────────────┘
```

**Data Flow**: `pdfagogo.js` → `pdfLoader.js` loads PDF → creates book object → `ScrollablePdfViewer` → `TileRenderer` → `TileManager` for rendering. UI controls in `ui.js` interact with the viewer instance. Search is managed per-instance by `SearchController`.

## Core modules

All modules are located in `src/assets/js/`.

### 1. `pdfagogo.js` -- Entry Point

Entry point. Contains `ViewerRegistry` for managing multiple viewer instances. Auto-initializes all `.pdfagogo-container` elements on DOM load. Parses `data-*` attributes into typed config via `getOptionsFromDataAttrs()`.

**Exports**: `registry`, `initializeContainer()`, `ViewerInstance`, `SearchController`

### 2. `scrollablePdfViewer.js` -- Core Viewer

The main rendering and interaction engine. Extends `EventEmitter`.

Does the heavy lifting: page rendering via `TileRenderer`, priority-based `RenderQueue` (using `requestAnimationFrame`), zoom (pinch, keyboard, mouse wheel), scroll handling, page navigation, text layer rendering with LRU caching, and the debug overlay.

### 3. `tileRenderer.js` -- Tile-Based Page Renderer

Divides PDF pages into a grid of tiles and renders only the visible ones at the appropriate resolution tier. Composites tiles onto display canvases. Handles four resolution tiers (0.5x, 1.0x, 2.0x, 4.0x) with smooth transitions between them.

### 4. `tileManager.js` -- Tile Cache Management

LRU cache for rendered tiles, with per-tier storage.

**Exports**: `TileManager`, `getTierForZoom()`, `getTileKey()`, `parseTileKey()`, `RESOLUTION_TIERS`

**Resolution tiers**:
| Tier | Min Zoom | Max Zoom | Render Scale |
|------|----------|----------|-------------|
| 0    | 0.25     | 0.5      | 0.5x        |
| 1    | 0.5      | 1.0      | 1.0x        |
| 2    | 1.0      | 2.0      | 2.0x        |
| 3    | 2.0      | 5.0      | 4.0x        |

### 5. `ui.js` -- UI Controls

Builds the toolbar (search, share, download, fullscreen, page selector), loading progress bar, resize grip, error display, and accessibility instructions. Screen reader announcements go through ARIA live regions.

**Key exports**: `createLoadingBar()`, `updateLoadingBar()`, `removeLoadingBar()`, `showError()`, `setupControls()`

### 6. `pdfLoader.js` -- PDF Loading

Loads PDFs via PDF.js with progress callbacks. Checks the response content-type and routes HTML responses to `HTMLDownloadHandler` automatically. Worker URL is configurable via `setWorkerUrl()` / `getWorkerUrl()`, defaulting to the bundled worker (`pdf-a-go-go.worker.js`).

### 7. `search.js` -- Search UI Setup

Sets up the search UI controls in the toolbar (input field, navigation buttons, result count) and wires them to the viewer instance's `SearchController`. This module contains no search logic of its own — it only reflects controller state into the DOM and forwards user intent (typing, Enter/Shift+Enter, button clicks, Escape) to the controller. The result count is an ARIA live region (`role="status"`) that stays in the DOM so updates are announced to screen readers.

On long documents, the toolbar shows search progress and jumps to the first
match as soon as its batch finishes. A count such as `2 / 12+` means that at
least 12 matches are available. Enter and Shift+Enter move through those
matches. When the scan finishes, navigation wraps and the selected match
can be shared. Escape cancels the search. If a search fails, press Enter to retry.

### 8. `searchController.js` -- Instance-Scoped Search

Each viewer searches its own document in batches of ten pages. The controller
computes match positions and tracks the selected occurrence. The renderer
paints its highlight over the cached tiles on the display canvas, so moving
between matches on a cached page reuses the original PDF pixels.

### 9. `viewerInstance.js` -- Per-Viewer State

Holds all state for one PDF viewer instance, so multiple viewers on a page don't share globals.

**Manages**: PDF document, `ScrollablePdfViewer`, book object, `SearchController`, theme, page navigation source tracking.

### 10. `htmlDownloadHandler.js` -- HTML Redirect Handling

Handles PDFs served through HTML redirect pages (common in academic repositories and document management systems). Detects meta refresh tags, uses an iframe-based proxy for safe redirect interception, checks content types before downloading, preserves cookies for authenticated downloads, and supports configurable timeouts.

## API reference

### ViewerRegistry

The global registry manages all viewer instances. Accessed via `pdfagogo.default.registry`.

> The UMD bundle exposes the library's default export under `.default`, so the
> public API is reached as `pdfagogo.default.*` (e.g.
> `pdfagogo.default.initializeContainer(...)`, `pdfagogo.default.registry`).

```javascript
class ViewerRegistry {
  instances: Map<string, ViewerInstance>  // Map of ID → instance
  size: number                           // Number of registered instances

  createInstance(container, options): ViewerInstance
  getInstance(containerOrId): ViewerInstance | undefined
  destroyInstance(instanceOrId): void
  getAllInstances(): ViewerInstance[]
  destroyAll(): void
}
```

### ViewerInstance

Each PDF viewer is wrapped in a `ViewerInstance` that encapsulates all state.

```javascript
class ViewerInstance {
  // Properties
  id: string                    // Unique instance identifier
  container: HTMLElement         // Container element
  pdf: Object                    // PDF.js document
  viewer: ScrollablePdfViewer    // Viewer instance
  book: Object                   // Book abstraction for page access
  searchController: SearchController
  theme: string | null           // Current theme name
  options: Object                // Configuration options

  // Methods
  setPdf(pdf): void
  setViewer(viewer): void
  setBook(book): void
  setSearchController(controller): void
  setTheme(themeName): void      // 'dark', 'default', or custom
  getTheme(): string | null
  setPageSource(source): void    // Track navigation source ('hash', 'user', etc.)
  getPageSource(): string | null
  destroy(): void                // Clean up all resources
  isValid(): boolean             // Check if not destroyed
  getPageCount(): number
  getCurrentPage(): number       // 1-based
  goToPage(pageNum): void        // 1-based
}
```

### SearchController

Each instance has its own `SearchController`. Counts and navigation indexes refer to individual, non-overlapping occurrences in document order, including repeated text on one page. Queries are literal and case-insensitive, and whitespace in a phrase can span line breaks. The toolbar brings the first region of the selected occurrence into view at the current zoom. Regions within a PDF text item use estimated character advances.

`matchPages` still lists distinct matching pages. `getHighlights(pageIndex)` returns all matching regions on that page. Navigation returns and paints only the selected occurrence’s regions, plus a normalized page position for scrolling. Clearing or replacing a search discards pending results.

```javascript
class SearchController {
  // Properties
  pdf: Object                    // PDF.js document
  viewer: Object                 // Viewer instance
  tileManager: Object            // For highlight rendering
  matchPages: number[]           // Pages with matches (0-based)
  currentMatchIdx: number        // Current match index
  matchHighlights: Object        // { pageIndex: [{ x, y, width, height }] }
  lastQuery: string

  // Methods
  setPdf(pdf): void
  setViewer(viewer): void
  setTileManager(tileManager): void
  search(query): Promise<void>              // Full-text search
  getMatchCount(): number
  getCurrentMatchNumber(): number           // 1-based for display
  goToMatch(idx): { pageNum, highlights, position } | null
  nextMatch(): { pageNum, highlights, position } | null
  prevMatch(): { pageNum, highlights, position } | null
  clearSearch(): void
  getHighlights(pageIndex): Array
  setHighlights(pageIndex, highlights): void
  clearHighlights(): void
  hasMatches(): boolean
  getLastQuery(): string
}
```

### ScrollablePdfViewer

The core viewer class. Extends `EventEmitter`.

```javascript
// Navigation
viewer.flip_forward()           // Go to next page
viewer.flip_back()              // Go to previous page
viewer.go_to_page(pageNum)      // Go to specific page (0-based, internal)
viewer.goToPage(pageNum)        // Go to specific page (1-based)
viewer.scrollBy(pages)          // Scroll by number of pages

// Zoom
viewer.setZoom(level, animate)  // Set zoom level (0.25-5.0)
viewer.zoomIn()                 // Zoom in by 10%
viewer.zoomOut()                // Zoom out by 10%
viewer.resetZoom()              // Reset to 100%
viewer.fitPage()                // Center the whole current page
viewer.fitPage('width')         // Fit its width and start at the top
viewer.getZoom()                // Get current zoom level

// Rendering
viewer.rerenderPage(ndx)        // Force re-render of specific page

// Performance (returns null unless debug mode is enabled)
viewer.getPerformanceMetrics()
```

**Events**:

```javascript
// First set of visible pages finished rendering
viewer.on('initialRenderComplete', () => {})

// Most visible page changed (1-based page number)
viewer.on('seen', (pageNumber) => {})

// Set of visible pages changed (array of 1-based page numbers)
viewer.on('visiblePages', (pages) => {})

// Zoom level changed
viewer.on('zoom', ({ level, percentage }) => {})
```

### Accessing viewer instances

For a script-tag embed, use the container ID to look up the viewer. Destroy
the instance before removing its container from the page.

```javascript
const { registry } = pdfagogo.default;
const instance = registry.getInstance('viewer1');
const allInstances = registry.getAllInstances();

// When unmounting this viewer
registry.destroyInstance('viewer1');
```

Calling `initializeContainer` again on the same element or ID replaces the
previous viewer. If you destroy or replace a viewer while it loads, its pending
initialization promise rejects with `AbortError`. Handle that cancellation
separately from a document load failure. Use `registry.destroyAll()` to
remove all viewers.

## Configuration options

Set via `data-*` attributes on the container element. No JavaScript initialization needed.

### URL & Content

| Attribute | Type | Default | Description |
|-----------|------|---------|-------------|
| `data-pdf-url` | string | `"./example.pdf"` | URL of the PDF to load |
| `data-loading` | string | `"eager"` | Set [`lazy`](EMBEDDING.md#defer-an-offscreen-pdf) to delay automatic PDF loading until within 300 CSS pixels of the viewport |
| `data-default-page` | number | `1` | Initial page to display |
| `data-remember-page` | boolean | `false` | [Resume reading](EMBEDDING.md#resume-reading-on-this-device) on this device (`rememberPage` in JavaScript) |

### UI feature toggles

| Attribute | Type | Default | Description |
|-----------|------|---------|-------------|
| `data-show-toolbar` | boolean | `true` | Toggle entire toolbar visibility |
| `data-show-page-selector` | boolean | `true` | Show page number input field |
| `data-show-current-page` | boolean | `true` | Show current page indicator |
| `data-show-search` | boolean | `true` | Show search controls |
| `data-show-outline` | boolean | `true` | Show the table-of-contents (outline) toggle. The button only appears when the PDF contains an outline/bookmarks; clicking an entry navigates to that page. |
| `data-show-share` | boolean | `true` | Show share button |
| `data-show-download` | boolean | `true` | Show download button |
| `data-show-fullscreen` | boolean | `true` | Show fullscreen button |
| `data-show-resize-grip` | boolean | `true` | Show resize handle at bottom of viewer |
| `data-show-accessibility-controls-visibly` | boolean | `true` | Show visible accessibility instructions below viewer |

### Appearance

| Attribute | Type | Default | Description |
|-----------|------|---------|-------------|
| `data-theme` | string | (none) | Theme name (e.g., `"dark"`) |
| `data-background-color` | string | -- | Page background color |
| `data-box-border` | integer | -- | Border width around pages (px) |
| `data-margin` | float | -- | General page margin |
| `data-margin-top` | float | -- | Top margin override |
| `data-margin-left` | float | -- | Left margin override |

### Behavior

| Attribute | Type | Default | Description |
|-----------|------|---------|-------------|
| `data-momentum` | float | `1.5` | Scroll momentum factor |
| `data-disable-webgl` | boolean | `true` | Disable WebGL rendering in PDF.js |
| `data-debug` | boolean | `false` | Enable debug mode with performance overlay |

### Memory & performance

| Attribute | Type | Default | Description |
|-----------|------|---------|-------------|
| `data-max-canvas-pixels` | integer | 8388608 | [Pixel limit per page canvas](#display-canvases) |
| `data-fullpage-cache-size` | number | 10 (desktop) / 5 (mobile) | Max full-page canvases to cache |
| `data-text-layer-cache-size` | number | 10 (desktop) / 5 (mobile) | Max text layers to keep in DOM |

### Worker & downloads

| Attribute | Type | Default | Description |
|-----------|------|---------|-------------|
| `data-worker-url` | string | (bundled) | Custom PDF.js worker URL |
| `data-download-timeout` | number | `30000` | HTML download handler timeout in ms |

### Internationalization (i18n)

| Attribute | Type | Default | Description |
|-----------|------|---------|-------------|
| `data-locale` | string | -- | Bundled locale pack to apply (e.g. `de`); unknown codes warn and stay English |
| `data-strings` | JSON string | -- | Object of UI string overrides; omitted keys fall back to the locale pack, then English |

Every user-facing label — toolbar tooltips/aria-labels, page and zoom
announcements, search UI, error and loading text, the keyboard-shortcuts panel,
and the outline panel — is translatable.

**Bundled locales.** Set `data-locale` (or the `locale` option) to switch the
whole UI to a curated language pack in one step. Available: `de` (German). Add
more in `src/assets/js/locales.js`. Per-key `data-strings`/`strings` overrides
still apply on top.

Supply overrides two ways:

- **Attribute:** `data-strings='{"nextPage":"Page suivante"}'` (a JSON object).
  Invalid JSON is ignored (with a console warning); the selected locale pack, or English defaults when no pack applies, remains in effect.
- **JS API:** `pdfagogo.default.initializeContainer(el, { locale: 'de', strings: { nextPage: 'Page suivante' } })`.

Overrides layer, later winning: **English defaults → `data-locale`/`locale`
pack → `data-strings` → the JS `strings` option**. So you can start from a
bundled locale and adjust individual strings, and the `strings` option wins over
everything.

> **Apostrophes in `data-strings`:** the attribute holds JSON inside single
> quotes, so a value containing an apostrophe (`L'aperçu`, `Aller à l'accueil`)
> closes the attribute early and the whole object is ignored (the instance
> retains the selected locale pack or English defaults). Escape apostrophes as `&#39;`, or pass those strings
> via the JavaScript `strings` option, which has no such quoting constraint.

Some strings interpolate values via `{token}` placeholders — keep the tokens in
your translation:

| Key | English default | Tokens |
|-----|-----------------|--------|
| `pageAnnouncement` | `Page {current} of {total}` | `{current}`, `{total}` |
| `searchCounter` | `{current} / {total}` | `{current}`, `{total}` |
| `zoomLevel` | `{percent}%` | `{percent}` |
| `loading` | `Loading {percent}` | `{percent}` (renders the live percentage) |

The complete key list with English defaults lives in
[`src/assets/js/strings.js`](src/assets/js/strings.js). Key glyphs (Tab, arrow
keys, Ctrl, etc.) and PDF document content are not part of the string table.

### Example

```html
<div class="pdfagogo-container"
     data-pdf-url="./document.pdf"
     data-show-search="true"
     data-show-share="true"
     data-show-page-selector="true"
     data-show-download="true"
     data-show-fullscreen="true"
     data-show-resize-grip="true"
     data-show-accessibility-controls-visibly="false"
     data-default-page="1"
     data-theme="dark"
     data-debug="false"
     data-worker-url="./custom-pdf.worker.js"
     data-fullpage-cache-size="10"
     data-text-layer-cache-size="10"></div>
```

## CSS theming

All visual properties use CSS custom properties, so you can retheme the whole viewer from your own stylesheet.

### CSS variables

```css
:root {
  /* Primary colors */
  --pdfagogo-primary: #1976d2;
  --pdfagogo-primary-light: #e3f2fd;
  --pdfagogo-primary-rgb: 25, 118, 210;

  /* Text colors */
  --pdfagogo-text-primary: #333;
  --pdfagogo-text-secondary: #555;
  --pdfagogo-text-muted: #666;
  --pdfagogo-text-hint: #999;
  --pdfagogo-text-light: #fff;

  /* Background colors */
  --pdfagogo-bg-page: #fff;
  --pdfagogo-bg-container: #e4e4e4;
  --pdfagogo-bg-toolbar: #fff;
  --pdfagogo-bg-hover: #e8e8e8;
  --pdfagogo-bg-active: #e0e0e0;
  --pdfagogo-bg-subtle: #f5f5f5;
  --pdfagogo-bg-input: #fff;
  --pdfagogo-bg-overlay: rgba(0, 0, 0, 0.7);
  --pdfagogo-bg-overlay-light: rgba(255, 255, 255, 0.9);

  /* Border colors */
  --pdfagogo-border: #ccc;
  --pdfagogo-border-light: #ddd;
  --pdfagogo-border-active: #bbb;
  --pdfagogo-border-input: #aaa;

  /* State colors */
  --pdfagogo-success: #4caf50;
  --pdfagogo-error: #d32f2f;
  --pdfagogo-error-light: #ffebee;
  --pdfagogo-error-bg: rgba(255, 0, 0, 0.15);
  --pdfagogo-error-border: rgba(255, 0, 0, 0.35);
  --pdfagogo-warning: #ff9800;

  /* Selection colors */
  --pdfagogo-selection: rgba(0, 100, 255, 0.35);

  /* Shadow colors */
  --pdfagogo-shadow: rgba(0, 0, 0, 0.18);
  --pdfagogo-shadow-strong: rgba(0, 0, 0, 0.2);

  /* Progress bar */
  --pdfagogo-progress-bg: rgba(255, 255, 255, 0.2);
  --pdfagogo-progress-fill: #4CAF50;

  /* Resize grip */
  --pdfagogo-grip-bg-start: #e0e0e0;
  --pdfagogo-grip-bg-end: #bdbdbd;
  --pdfagogo-grip-handle: #888;

  /* Debug panel */
  --pdfagogo-debug-bg: rgba(0, 0, 0, 0.8);
  --pdfagogo-debug-text: #00ff00;
  --pdfagogo-debug-timing: #00ffff;
  --pdfagogo-debug-memory: #ff9900;
  --pdfagogo-debug-border: #444;

  /* Scrollbar */
  --pdfagogo-scrollbar-thumb: rgba(0, 0, 0, 0.2);

  /* Fullscreen */
  --pdfagogo-bg-fullscreen: #111;

  /* Error text */
  --pdfagogo-error-text: #ffd2d2;
}
```

### Built-in dark theme

Activate via `data-theme="dark"` on the container element:

```css
[data-theme="dark"] {
  --pdfagogo-primary: #64b5f6;
  --pdfagogo-primary-light: #1e3a5f;
  --pdfagogo-primary-rgb: 100, 181, 246;

  --pdfagogo-text-primary: #e0e0e0;
  --pdfagogo-text-secondary: #bdbdbd;
  --pdfagogo-text-muted: #9e9e9e;
  --pdfagogo-text-hint: #757575;
  --pdfagogo-text-light: #fff;

  --pdfagogo-bg-page: #2d2d2d;
  --pdfagogo-bg-container: #1a1a1a;
  --pdfagogo-bg-toolbar: #2d2d2d;
  --pdfagogo-bg-hover: #3d3d3d;
  --pdfagogo-bg-active: #4d4d4d;
  --pdfagogo-bg-subtle: #252525;
  --pdfagogo-bg-input: #3d3d3d;
  --pdfagogo-bg-overlay: rgba(0, 0, 0, 0.85);
  --pdfagogo-bg-overlay-light: rgba(45, 45, 45, 0.95);

  --pdfagogo-border: #4d4d4d;
  --pdfagogo-border-light: #3d3d3d;
  --pdfagogo-border-active: #5d5d5d;
  --pdfagogo-border-input: #5d5d5d;

  --pdfagogo-shadow: rgba(0, 0, 0, 0.4);
  --pdfagogo-shadow-strong: rgba(0, 0, 0, 0.5);

  --pdfagogo-grip-bg-start: #3d3d3d;
  --pdfagogo-grip-bg-end: #2d2d2d;
  --pdfagogo-grip-handle: #666;

  --pdfagogo-debug-border: #666;
  --pdfagogo-scrollbar-thumb: rgba(255, 255, 255, 0.25);
  --pdfagogo-bg-fullscreen: #000;
  --pdfagogo-error-text: #ffa8a8;
}
```

### Custom themes

Override CSS custom properties in your own stylesheet:

```css
/* Custom "sepia" theme */
[data-theme="sepia"] {
  --pdfagogo-bg-page: #f4ecd8;
  --pdfagogo-bg-container: #e8dcc8;
  --pdfagogo-bg-toolbar: #f4ecd8;
  --pdfagogo-text-primary: #5b4636;
  --pdfagogo-text-secondary: #7a6652;
}
```

### Applying themes

Via HTML:
```html
<div class="pdfagogo-container" data-theme="dark" data-pdf-url="./doc.pdf"></div>
```

Via JavaScript:
```javascript
const instance = container._pdfagogoInstance;
instance.setTheme('dark');
instance.setTheme('default'); // remove theme
```

## Multi-instance support

You can put multiple PDF viewers on one page. Each one has its own state.

### Usage

```html
<div class="pdfagogo-container" id="viewer1" data-pdf-url="./doc1.pdf"></div>
<div class="pdfagogo-container" id="viewer2" data-pdf-url="./doc2.pdf" data-theme="dark"></div>
```

Each viewer has its own:
- PDF document
- Search state and highlights
- Page navigation state
- Memory caches (tiles, full-page canvases, text layers)
- Theme settings

### Registry API


```javascript
import pdfagogo from 'pdf-a-go-go';

// Get a specific instance
const instance = pdfagogo.default.registry.getInstance('viewer1');

// Get all instances
const all = pdfagogo.default.registry.getAllInstances();

// Destroy a specific instance (cleans up all resources)
pdfagogo.default.registry.destroyInstance('viewer1');

// Destroy all instances
pdfagogo.default.registry.destroyAll();
```

### Container access

```javascript
// Direct access via container element
const container = document.getElementById('viewer1');
const instance = container._pdfagogoInstance;  // ViewerInstance
const viewer = container.pdfViewer;            // ScrollablePdfViewer (backward compat)
```

## Memory management

### Display canvases

After scrolling stops, distant pages release their canvas backing storage.
Their layout stays in place. Returning to a page repaints it at the current zoom.

For memory-constrained embeds, set `data-max-canvas-pixels="4194304"`
(or `maxCanvasPixels: 4194304` in JavaScript) to limit each page canvas to
about 16 MiB of RGBA pixels. Choose an integer from 262,144 to 8,388,608.
Other values use the default of 8,388,608 pixels (32 MiB). Each axis is
also limited to 8,192 pixels.

Zoom still enlarges the page once it reaches the limit, but fine details may
look softer. The viewer applies the same resolution to the displayed page,
the cached full page and its tiles. Each consumes storage separately, and
several pages and zoom levels can coexist in memory.

### Tile cache

`TileManager` keeps an LRU cache of rendered tiles:

- **Desktop**: 100 tiles, 512px tile size
- **Mobile**: 50 tiles, 256px tile size

Tiles are cached per resolution tier for smooth zoom transitions. When the cache fills up, the least recently used tiles get evicted.

### Full-page cache

Full-page canvases cached for fast display while scrolling:

- **Desktop default**: 10 pages
- **Mobile default**: 5 pages
- **Configurable via**: `data-fullpage-cache-size`

### Text layer cache

`ScrollablePdfViewer` caps text layers in the DOM with LRU eviction:

- **Desktop default**: 10 text layers
- **Mobile default**: 5 text layers
- **Configurable via**: `data-text-layer-cache-size`

When the limit is hit, the oldest text layer is removed from the DOM and re-rendered if the page becomes visible again.

## Performance

### Tile-based rendering

Pages are divided into fixed-size tiles, and only visible ones get rendered at a resolution matching the current zoom level. Off-screen content isn't rendered, which keeps memory usage low. Tiles at adjacent resolution tiers are pre-cached for smooth zooming, and lower-res tiles act as fallbacks while high-res tiles render.

### Render queue

The `RenderQueue` uses `requestAnimationFrame` with two priority levels: visible page tiles render first, then off-screen pages get pre-rendered. Race condition guards prevent issues during rapid navigation.

### Zoom performance

Zoom applies a CSS transform immediately for visual feedback, then re-renders tiles at the right resolution tier in the background:

1. User initiates zoom (pinch/keyboard/wheel)
2. CSS `transform: scale()` applied immediately for visual feedback
3. Resolution tier is determined from new zoom level
4. Tiles rendered at new tier in background
5. Display canvases composited with high-res tiles

Zoom changes are debounced so rapid pinching or scrolling doesn't trigger a pile of re-renders.

### Performance metrics

Enable `data-debug="true"` for a floating metrics overlay:

```javascript
const metrics = viewer.getPerformanceMetrics();
// Returns:
{
  canvasBytes: { display: 12582912, tiles: 4194304, fullPages: 4194304, total: 20971520 },
  requestedPage: 1,                  // One-based startup destination
  requestedPagePaintMs: 305,         // From navigation time origin, null while pending
  initialRenderTime: 72,             // Placeholder setup and queuing duration in ms
  averageHighResRenderTime: 120,     // ms
  totalPagesRendered: 10,
  totalHighResUpgrades: 8,
  pageRenderTimes: { ... },
  highResUpgradeTimes: { ... }
}
// Returns null when debug mode is disabled
```

Use `canvasBytes.total` to compare retained canvas storage across page jumps
or zoom levels. This estimate counts each display, tile and cached full-page
canvas once at four bytes per backing pixel. Temporary render buffers, browser
overhead and GPU allocations are outside the estimate.

Performance thresholds for tests: Desktop < 5s initial render, Mobile < 10s (with CPU throttling).

#### First visible PDF content on the requested page

Read `document.querySelector('.pdfagogo-container').pdfViewer.getPerformanceMetrics()`
after initialization with debugging enabled. The startup destination follows the viewer’s
initial fragment, saved page when enabled, configured default page, then page 1. The measurement stays pending
until a rendered PDF tile from that destination is drawn with positive opacity and
overlaps both the viewer’s scroll area and the browser viewport in a foreground tab.
The sample is taken on the next animation frame after observing that overlap,
allowing a paint opportunity. It estimates the first visible PDF content. A tile
may contain whitespace, and the browser does not report physical screen presentation
or whether another element obscures the tile. The recorded value stays fixed as
the reader navigates. Times use the host navigation’s performance time origin,
including time spent before initializing a dynamically added viewer.

The 827-page demo produced these baseline timings in milliseconds. Each sample
used a fresh Playwright browser context, the production build on localhost,
a 1280 × 720 viewport at DPR 1 and no CPU or network throttling. Measurements
were taken on Apple M5, macOS 27.0, headless Chromium 151.0.7922.34,
Playwright 1.62.1 and Node 24.18.0 against v2 commit `b583cbe` plus instrumentation.

| Requested page | Navigation to first visible PDF tile, five runs (ms) | Median (ms) | Median placeholder setup and queue duration (ms) |
| --- | --- | ---: | ---: |
| 1 | 284, 319, 326, 278, 304 | 304 | 72 |
| 600 | 10704, 9491, 9405, 10501, 9374 | 9491 | 72 |

A second five-run series used the same fixture, machine, browser, viewport,
fresh contexts and sequential execution. It combined the same instrumentation
with v2 `ffbf8fb` and the page-sharing changes at `db36a72`. Those changes
restore deep links with immediate scrolling to the target.

| Requested page | Navigation to first visible PDF tile, five runs (ms) | Median (ms) | Median placeholder setup and queue duration (ms) |
| --- | --- | ---: | ---: |
| 1 | 375, 292, 342, 281, 324 | 324 | 74 |
| 600 | 583, 479, 530, 431, 450 | 479 | 74 |

The page-600 median fell from 9.49 s to 0.48 s (95%). Page 1 took 0.32 s
in the second series, compared with 0.30 s in the first. The multi-second
deep-link delay disappeared with the combined navigation changes. This
comparison does not isolate individual code changes. Keep eager placeholders
on this evidence. Retain the requested-page measurement to catch regressions.

To repeat, run `yarn build`, start `yarn test:serve` and run
`yarn playwright test requested-page-paint --repeat-each=5 --workers=1`.
The two large-document tests print the timing samples. A third test verifies
that an offscreen viewer stays pending until it enters the viewport. The scoped-link
test checks that the target viewer measures the linked page while its offscreen
sibling stays pending on its own default page.

## Accessibility

### Keyboard navigation

| Key | Action |
|-----|--------|
| `Tab` | Focus the viewer |
| `Left Arrow` | Previous page |
| `Right Arrow` | Next page |
| `Ctrl/Cmd +` | Zoom in |
| `Ctrl/Cmd -` | Zoom out |
| `Ctrl/Cmd 0` | Reset zoom to 100% |
| `Enter` | Activate focused element |

Focus the viewer before using keyboard zoom. At any zoom level other than
100%, activate the percentage button in the toolbar to reset zoom. Hosts can
also [fit the current page or its width](#api-reference) after the page loads.
Fit uses the current viewport and the same 25% to 500% range as manual zoom.

With reduced motion enabled, page navigation and zoom are immediate and
new tiles appear without fading in.

### Screen reader support

- Canvas elements have page numbers via `data-page` attributes
- A live region (`aria-live="polite"`) announces page changes: "Page X of Y"
- Search results get their own live region
- Loading progress is announced as a percentage

### Visible accessibility controls

On rendered PDF pages, the viewer exposes numbered PDF heading tags (H1–H6)
and paragraphs in the order of the document's structure tree. It links each
structure entry to the corresponding selectable text using PDF marked-content
IDs. The same text spans support selection and screen-reader navigation.
Untagged pages and pages with incompletely mapped text retain PDF extraction
order. Heading navigation covers pages whose text layers are currently loaded.

To check the two-column sample with a screen reader, open
`/tests/tagged-headings.html` on the local viewer server. Jump to “Upper reach”
using heading navigation. Reading forward should give “Rain fills the channel.”
then “Alder roots hold the soil.” before the heading “Lower reach”. The right
column should continue with “Tides shape the banks.” and “Reeds shelter small
fish.” Open `/tests/untagged-headings.html` for the visually identical sample without tags.
Its PDF text should remain readable in drawing order, without PDF headings.

When `data-show-accessibility-controls-visibly="true"` (default), a collapsible `<details>` element below the viewer lists keyboard shortcuts. You can hide it without affecting keyboard or screen reader support.

### Focus management

The container gets `tabindex="0"` and shows a focus ring (`outline: 3px solid var(--pdfagogo-primary)`) on keyboard focus.

## Testing

Tests use Playwright and are located in `src/tests/*.spec.ts`.

### Test suites

| File | Description |
|------|-------------|
| `zoom.spec.ts` | Pinch, keyboard, mouse wheel zoom |
| `performance.spec.ts` | Desktop/mobile render times, scroll behavior |
| `memory-performance.spec.ts` | Tile cache efficiency, memory usage patterns |
| `stress-test.spec.ts` | Large document handling (827-page PDF) |
| `fullscreen.spec.ts` | Fullscreen UI behavior |
| `text-selection.spec.ts` | Text layer rendering and copy/paste |
| `playground.spec.ts` | Full integration tests (navigation, search, toolbar, clipboard, download, share, fullscreen) |

### Test HTML pages

Located in `src/examples/` and `src/tests/`:

| Page | Purpose |
|------|---------|
| `index.html` | Basic viewer with standard PDF |
| `double-spread.html` | Large 12MB PDF for spread testing |
| `stress-test-large-pdf.html` | 827-page document. Append `?debug` to show rendering metrics and tile boundaries. |
| `html-download-example.html` | HTML redirect/proxy handling |
| `html-download-example-iframe.html` | Simulated institutional repository redirect |
| `remote-pdf-allowed.html` | CORS-enabled remote PDF loading |
| `remote-pdf-cors-fail.html` | CORS failure error handling |
| `test-small.html` | Small-format viewer for focused tests |

### Running tests

```bash
# Run all tests (builds first, starts server, runs Playwright)
yarn test

# Debug tests interactively
yarn test:debug

# Run specific test file (requires dev server running separately)
yarn test:serve  # Terminal 1
yarn playwright test src/tests/zoom.spec.ts  # Terminal 2
```

## Build & deployment

### Build commands

Complete [local setup](CONTRIBUTING.md#local-setup) first.

```bash
yarn dev              # Dev server on port 9000 with live reload
yarn dev --allowed-hosts preview.example.com  # Allow a specific development proxy
yarn build            # Production build to /dist
```

### Webpack config

- **Entry**: `src/assets/js/pdfagogo.js` (UMD library, global name `pdfagogo`)
- **Output**: `dist/pdf-a-go-go.js` (main bundle) + `dist/pdf-a-go-go.css` (styles) + `dist/pdf-a-go-go.worker.js` (PDF.js worker)
- **HTML**: Example pages are copied to dist with nav/head partial injection
- **Dev server**: Port 9000, live reload, no HMR, write files to disk

### Output files

For a [self-hosted embed](EMBEDDING.md#hosting-and-content-security-policy), use `dist/viewer/`. It includes the three files below and their license notices.

| File | Description |
|------|-------------|
| `dist/pdf-a-go-go.js` | Main viewer bundle (UMD) |
| `dist/pdf-a-go-go.css` | Styles with CSS custom properties |
| `dist/pdf-a-go-go.worker.js` | PDF.js worker (loaded automatically) |

### GitHub Pages CI

The `gh-pages.yml` workflow checks PRs targeting `main` or `v2` and deploys to GitHub Pages on pushes to `main`:

1. Checkout repository
2. Install dependencies (`yarn install --frozen-lockfile`)
3. Type-check tests with `yarn tsc` and install Chromium, Firefox and WebKit
4. Build and test (`yarn test` -- builds, starts server, runs Playwright)
5. Check bundle size (`yarn size`)
6. On pushes to `main`, pass the tested `dist/` files to a separate job that
   publishes them to the `gh-pages` branch. Only that job has write access.

### Release checks and rollback

1. Record the candidate SHA and the current `main` SHA on the cutover PR. At
   release preparation, `main` was `2596d3f2aaabdb76626c72b77e58f71130d1175c`
   (v1.9.0). The successful Pages build used `gh-pages` commit `98ff399b`,
   whose deployment message identifies that source revision. Refresh these
   references before approving a cutover.
2. From a clean checkout run `yarn install --frozen-lockfile`,
   `yarn playwright install --with-deps chromium firefox webkit`, `yarn test` and
   `yarn size`. Record test counts and both gzip measurements for that SHA.
   Check the README embed and open an existing single-viewer page link in a
   fresh tab. On a two-viewer host, copy a link to the second occurrence of
   a phrase and open it in a fresh tab. Confirm the selected passage and sibling
   viewer state, then exercise the changed-PDF fallback. Record actual browser and screen-reader coverage, including
   pending manual checks, in the [release tracker](https://github.com/khawkins98/PDF-A-go-go/issues/37).
3. If rollback is needed, branch from current `origin/main` and revert the
   cutover commit. Use `git revert -m 1 <merge-sha>` for a merge commit whose
   first parent is the previous `main`, or `git revert <squash-sha>` for a
   squash commit. Open a PR to `main` for review. For an immediate rollback,
   `git diff --exit-code <pre-cutover-main-sha> HEAD` should report an identical
   tree. If later changes landed, review the differences to preserve them.
4. Verify the rollback build, browser tests and size budgets. After approval
   and merge, confirm the Pages deployment references the revert revision and
   reopen a legacy link on the deployed site. If readers received v2 passage or
   multi-viewer links, provide the single-viewer host URL with a legacy
   `#pdf-page-N` fragment for the duration of a v1 rollback. Self-hosted embedders can restore
   the previous JS, CSS and worker together from their saved release artifacts.

### File structure

```
src/
├── index.html                          # Main demo page
├── assets/
│   ├── css/
│   │   └── pdf-a-go-go.css            # Styles + CSS custom properties
│   └── js/
│       ├── pdfagogo.js                 # Entry point, ViewerRegistry, auto-init
│       ├── scrollablePdfViewer.js      # Core viewer + RenderQueue
│       ├── tileRenderer.js             # Tile-based page rendering
│       ├── tileManager.js              # LRU tile cache + resolution tiers
│       ├── ui.js                       # Toolbar, controls, accessibility
│       ├── pdfLoader.js                # PDF loading + progress + worker config
│       ├── search.js                   # Search UI setup
│       ├── searchController.js         # Instance-scoped search logic
│       ├── viewerInstance.js           # Per-viewer state encapsulation
│       └── htmlDownloadHandler.js      # HTML redirect handling
├── examples/
│   ├── *.html                          # Example/demo pages
│   └── *.pdf                           # Example PDF files
├── partials/
│   ├── nav.html                        # Navigation partial (injected at build)
│   └── head.html                       # Head partial (injected at build)
└── tests/
    ├── *.spec.ts                       # Playwright test files
    └── test-small.html                 # Small-format test page
```
