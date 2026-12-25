/**
 * @file SearchController: Encapsulates search state for a PDF viewer instance.
 *
 * This class manages search functionality without polluting the global namespace.
 * Each viewer instance has its own SearchController, enabling independent search
 * across multiple viewers on the same page.
 *
 * @author PDF-A-go-go Contributors
 * @version 2.0.0
 */

// PDF.js supplies positions per text item. Measure partial runs in their font,
// scaling the advances to the width actually recorded in the document.
function regionForRange(run, style, start, end, context) {
  const { item } = run;
  const fraction = offset => {
    if (offset === 0) return 0;
    if (offset === item.str.length) return 1;
    context.font = `100px "${item.fontName}", ${style?.fontFamily || 'sans-serif'}`;
    run.advance ??= context.measureText(item.str).width;
    return run.advance
      ? context.measureText(item.str.slice(0, offset)).width / run.advance
      : offset / item.str.length;
  };
  const rtl = item.dir === 'rtl';
  const from = (rtl ? 1 - fraction(end) : fraction(start)) * item.width;
  const to = (rtl ? 1 - fraction(start) : fraction(end)) * item.width;
  const [a, b, , , x, y] = item.transform;
  const scale = Math.hypot(a, b) || 1;
  const cos = a / scale;
  const sin = b / scale;
  const height = item.height || scale;
  const bottom = height * (style?.descent ?? 0);
  const top = height * (style?.ascent ?? 1);
  const xs = [];
  const ys = [];
  for (const along of [from, to]) {
    for (const up of [bottom, top]) {
      xs.push(x + along * cos - up * sin);
      ys.push(y + along * sin + up * cos);
    }
  }
  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys)
  };
}

async function findOccurrences(pdf, pageIndex, pattern, context, cache) {
  const cached = cache.pages.get(pageIndex);
  if (cached !== undefined && cached.search(pattern) === -1) return [];
  const page = await pdf.getPage(pageIndex + 1);
  const { items, styles } = await page.getTextContent();
  let text = '';
  const runs = [];
  for (const item of items) {
    if (item.str) {
      const start = text.length;
      text += item.str;
      runs.push({ item, start, end: text.length });
    }
    if (item.hasEOL) text += ' ';
  }
  // Keep only searchable strings. Matching pages still use fresh PDF geometry.
  if (!cache.pages.has(pageIndex) && cache.pages.size < 4096 &&
      cache.characters + text.length <= 4 * 1024 * 1024) {
    cache.pages.set(pageIndex, text);
    cache.characters += text.length;
  }
  const occurrences = [];
  const viewport = page.getViewport({ scale: 1 });
  let first = 0;
  for (const match of text.matchAll(pattern)) {
    const start = match.index;
    const end = start + match[0].length;
    while (first < runs.length && runs[first].end <= start) first++;
    const highlights = [];
    for (let i = first; i < runs.length && runs[i].start < end; i++) {
      const run = runs[i];
      highlights.push(regionForRange(run, styles[run.item.fontName],
        Math.max(0, start - run.start), Math.min(end, run.end) - run.start, context));
    }
    if (highlights.length) {
      occurrences.push({
        pageIndex, highlights, viewport, start,
        quote: match[0],
        before: text.slice(Math.max(0, start - 32), start).toWellFormed(),
        after: text.slice(end, end + 32).toWellFormed()
      });
    }
  }
  return occurrences;
}

/**
 * SearchController manages search state and highlighting for a PDF viewer.
 *
 * This class encapsulates:
 * - Search query and results
 * - Match navigation (current index)
 * - Highlight coordinates per page
 * - Integration with TileManager for rendering highlights
 *
 * @class SearchController
 */
export class SearchController {
  /**
   * Create a new SearchController.
   *
   * @param {Object} options - Configuration options
   * @param {Object} [options.pdf] - PDF.js document for searching
   * @param {Object} [options.viewer] - ScrollablePdfViewer instance
   * @param {Object} [options.tileManager] - TileManager for highlight rendering
   */
  constructor(options = {}) {
    /** @type {Object|null} PDF.js document */
    this.pdf = options.pdf || null;

    /** @type {Object|null} ScrollablePdfViewer instance */
    this.viewer = options.viewer || null;

    /** @type {Object|null} TileManager for highlight integration */
    this.tileManager = options.tileManager || null;

    // Search state
    /** @type {Array<number>} Array of page indices (0-based) with matches */
    this.matchPages = [];
    this.occurrences = [];

    /** @type {number} Current index in the ordered occurrences array */
    this.currentMatchIdx = 0;

    /** @type {Object<number, Array<Object>>} Highlights per page: { pageIndex: [{ x, y, width, height }, ...] } */
    this.matchHighlights = {};

    /** @type {number|null} Previous match page index (for clearing old highlights) */
    this.prevMatchPage = null;

    /** @type {string} Last search query */
    this.lastQuery = '';

    /** @type {number} Monotonic token identifying the most recent search run.
     * Guards against overlapping search() calls (e.g. a debounced live search
     * firing while an Enter-triggered search is still in flight) corrupting the
     * shared result arrays. */
    this._searchToken = 0;
    this._textCache = { pages: new Map(), characters: 0 };
  }

  /**
   * Set the PDF document for searching.
   * @param {Object} pdf - PDF.js document
   */
  setPdf(pdf) {
    if (this.pdf !== pdf) {
      this.clearSearch();
      this._textCache = { pages: new Map(), characters: 0 };
    }
    this.pdf = pdf;
  }

  /**
   * Set the viewer instance.
   * @param {Object} viewer - ScrollablePdfViewer instance
   */
  setViewer(viewer) {
    this.viewer = viewer;
  }

  /**
   * Set the TileManager for highlight integration.
   * @param {Object} tileManager - TileManager instance
   */
  setTileManager(tileManager) {
    this.tileManager = tileManager;
  }

  /**
   * Search the PDF for a query string.
   * Uses parallel batch processing for better performance on large documents.
   *
   * @param {string} query - Search query (case-insensitive)
   * @param {Function} [onProgress] - Publish ordered partial results to the toolbar.
   * @returns {Promise<void>}
   */
  async search(query, onProgress) {
    this.clearSearch();
    const token = this._searchToken;
    const pdf = this.pdf;
    this.lastQuery = query;
    if (!pdf || !query?.trim()) return;

    const words = query.trim().split(/\s+/).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const pattern = new RegExp(words.join('\\s+'), 'giu');
    const context = document.createElement('canvas').getContext('2d');
    // A passage link needs all candidates before deciding which one to select.
    // Keep ordinary API searches atomic unless a progress listener opts in.
    const occurrences = onProgress ? this.occurrences : [];
    const batchSize = 10;
    for (let start = 0; start < pdf.numPages; start += batchSize) {
      const batch = [];
      for (let index = start; index < Math.min(start + batchSize, pdf.numPages); index++) {
        batch.push(findOccurrences(pdf, index, pattern, context, this._textCache));
      }
      let pages;
      try {
        pages = await Promise.all(batch);
      } catch (error) {
        // Destroying the previous PDF may reject its pending extraction.
        if (token !== this._searchToken) return;
        if (onProgress) this.clearSearch();
        throw error;
      }
      if (token !== this._searchToken) return;
      for (const page of pages) {
        for (const occurrence of page) occurrences.push(occurrence);
      }
      const scanned = start + pages.length;
      if (onProgress && scanned < pdf.numPages) {
        onProgress(scanned, pdf.numPages);
        if (token !== this._searchToken) return;
      }
    }
    this.occurrences = occurrences;
    for (const { pageIndex, highlights } of occurrences) {
      if (!this.matchHighlights[pageIndex]) {
        this.matchPages.push(pageIndex);
        this.matchHighlights[pageIndex] = [];
      }
      this.matchHighlights[pageIndex].push(...highlights);
    }
  }

  // Context disambiguates repeated text across editions. Only use the saved
  // offset as a tie-breaker within the same PDF revision.
  selectedPassage() {
    const hit = this.occurrences[this.currentMatchIdx];
    if (!hit || this.prevMatchPage !== hit.pageIndex) return null;
    const { quote, before, after, start, pageIndex } = hit;
    return { quote, before, after, start, page: pageIndex + 1,
      document: this.pdf.fingerprints?.join('/') || '' };
  }

  async restorePassage(selector) {
    const search = this.search(selector.quote);
    const token = this._searchToken;
    try {
      await search;
    } catch {
      // Text extraction can fail while the saved page remains readable.
      return token === this._searchToken ? -1 : null;
    }
    if (token !== this._searchToken) return null;
    return this.locatePassage(selector);
  }

  locatePassage(selector) {
    const candidates = [];
    for (const [index, hit] of this.occurrences.entries()) {
      if (hit.quote !== selector.quote || hit.before !== selector.before || hit.after !== selector.after) continue;
      if (selector.document && selector.document === this.pdf.fingerprints?.join('/') &&
          hit.pageIndex + 1 === selector.page && hit.start === selector.start) return index;
      candidates.push(index);
    }
    return candidates.length === 1 ? candidates[0] : -1;
  }

  /**
   * Get the number of matches found.
   * @returns {number}
   */
  getMatchCount() {
    return this.occurrences.length;
  }

  /**
   * Get the current match index (1-based for display).
   * @returns {number}
   */
  getCurrentMatchNumber() {
    return this.occurrences.length > 0 ? this.currentMatchIdx + 1 : 0;
  }

  /**
   * Navigate to a specific match by index.
   *
   * @param {number} idx - Match index (will wrap around)
   * @returns {{ pageNum: number, highlights: Array }|null} Match info or null if no matches
   */
  goToMatch(idx) {
    if (this.occurrences.length === 0) {
      this._updateHighlights({});
      return null;
    }

    // Wrap around
    this.currentMatchIdx = ((idx % this.occurrences.length) + this.occurrences.length) % this.occurrences.length;
    const { pageIndex: pageIdx, highlights, viewport } = this.occurrences[this.currentMatchIdx];
    const pageNum = pageIdx + 1; // 1-based for display

    // Update highlights (only current match page)
    const highlightMap = {};
    highlightMap[pageIdx] = highlights;
    this._updateHighlights(highlightMap);

    // Clear previous page highlights if different
    if (this.prevMatchPage !== null && this.prevMatchPage !== pageIdx) {
      this._rerenderPage(this.prevMatchPage);
    }
    this.prevMatchPage = pageIdx;

    // Rerender current page with highlights
    this._rerenderPage(pageIdx);

    const box = highlights[0];
    const [x, y] = viewport.convertToViewportPoint(box.x + box.width / 2, box.y + box.height / 2);
    return { pageNum, highlights, position: { x: x / viewport.width, y: y / viewport.height } };
  }

  /**
   * Go to the next match.
   * @returns {{ pageNum: number, highlights: Array }|null}
   */
  nextMatch() {
    return this.goToMatch(this.currentMatchIdx + 1);
  }

  /**
   * Go to the previous match.
   * @returns {{ pageNum: number, highlights: Array }|null}
   */
  prevMatch() {
    return this.goToMatch(this.currentMatchIdx - 1);
  }

  /**
   * Clear all search state and highlights.
   */
  clearSearch() {
    this._searchToken++;
    const pageToClear = this.prevMatchPage;

    this.lastQuery = '';
    this.matchPages = [];
    this.occurrences = [];
    this.currentMatchIdx = 0;
    this.matchHighlights = {};
    this.prevMatchPage = null;

    // Clear highlights
    this._updateHighlights({});

    // Rerender page that had highlights
    if (pageToClear !== null) {
      this._rerenderPage(pageToClear);
    }
  }

  /**
   * Get highlights for a specific page.
   * @param {number} pageIndex - Page index (0-based)
   * @returns {Array} Array of highlight boxes
   */
  getHighlights(pageIndex) {
    return this.matchHighlights[pageIndex] || [];
  }

  /**
   * Set highlights (called externally if needed).
   * @param {number} pageIndex - Page index (0-based)
   * @param {Array} highlights - Array of highlight boxes
   */
  setHighlights(pageIndex, highlights) {
    this.matchHighlights[pageIndex] = highlights;
    this._updateHighlights({ [pageIndex]: highlights });
  }

  /**
   * Clear all highlights (but keep search results).
   */
  clearHighlights() {
    this._updateHighlights({});
    // Rerender affected pages
    if (this.prevMatchPage !== null) {
      this._rerenderPage(this.prevMatchPage);
    }
  }

  /**
   * Update highlights in TileManager.
   * @param {Object} highlightMap - Map of pageIndex to highlights array
   * @private
   */
  _updateHighlights(highlightMap) {
    // Get tileManager - prefer direct reference, fallback to viewer path
    const tm = this.tileManager ||
               (this.viewer && this.viewer.tileRenderer && this.viewer.tileRenderer.tileManager);
    if (tm) {
      tm.setHighlights(highlightMap);
    }
  }

  /**
   * Trigger a page rerender to update highlights.
   * @param {number} pageIdx - Page index (0-based)
   * @private
   */
  _rerenderPage(pageIdx) {
    if (this.viewer?.refreshHighlights) {
      this.viewer.refreshHighlights(pageIdx);
    } else if (this.viewer && typeof this.viewer.rerenderPage === 'function') {
      this.viewer.rerenderPage(pageIdx);
    }
  }

  /**
   * Check if there are any matches.
   * @returns {boolean}
   */
  hasMatches() {
    return this.occurrences.length > 0;
  }

  /**
   * Get the last search query.
   * @returns {string}
   */
  getLastQuery() {
    return this.lastQuery;
  }
}
