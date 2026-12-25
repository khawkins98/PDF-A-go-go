/**
 * @file PDF Loading Module with Progress Tracking and HTML Download Handling.
 *
 * This module provides sophisticated PDF loading capabilities that handle:
 * - Direct PDF file loading with progress tracking
 * - HTML redirect page detection and handling (for institutional repositories)
 * - Content type detection and automatic routing
 * - Error handling and timeout management
 * - Integration with PDF.js for document processing
 *
 * The module automatically detects when a URL returns HTML content instead of
 * a PDF and uses the HTMLDownloadHandler to extract the actual PDF URL from
 * meta refresh tags or download links.
 *
 * @author PDF-A-go-go Contributors
 * @version 1.0.0
 * @see {@link https://github.com/khawkins98/PDF-A-go-go|GitHub Repository}
 */

/**
 * Loads a PDF using PDF.js and provides progress updates.
 * @param {string} url - The URL of the PDF to load.
 * @param {(progress: number|null) => void} onProgress - Callback for progress updates (0-1 or null for indeterminate).
 * @param {Object} options - Additional options for loading
 * @param {HTMLElement} options.container - Container element for HTML download handling
 * @param {number} options.downloadTimeout - Timeout for HTML download handling
 * @returns {Promise<Object>} Resolves with the loaded PDF document.
 */
import * as pdfjsLib from "pdfjs-dist/build/pdf.mjs";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs";
import { HTMLDownloadHandler } from "./htmlDownloadHandler.js";

/** @type {string|null} Custom worker URL (null = use bundled default) */
let customWorkerUrl = null;

/**
 * Set a custom PDF.js worker URL.
 * Call this before loading any PDFs to use a different worker script.
 *
 * @param {string} url - URL to the PDF.js worker script
 * @example
 * // Use a CDN-hosted worker
 * setWorkerUrl('https://cdn.example.com/pdf-a-go-go.worker.js');
 *
 * @example
 * // Use a locally hosted worker
 * setWorkerUrl('/js/pdf.worker.min.mjs');
 */
export function setWorkerUrl(url) {
  customWorkerUrl = url;
  pdfjsLib.GlobalWorkerOptions.workerSrc = url;
}

/**
 * Get the current PDF.js worker URL.
 * Returns the custom URL if set, otherwise the bundled default.
 *
 * @returns {string} The current worker URL
 */
export function getWorkerUrl() {
  return customWorkerUrl || pdfWorkerUrl;
}

// Initialize with bundled worker URL (can be overridden via setWorkerUrl)
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

/**
 * Loads a PDF using PDF.js with comprehensive progress tracking and HTML handling.
 *
 * This function provides intelligent PDF loading that can handle various scenarios:
 * - Direct PDF URLs with standard HTTP responses
 * - HTML pages that redirect to PDFs (common in academic/institutional repositories)
 * - Progress tracking for both determinate and indeterminate loading states
 * - Automatic content type detection and appropriate handling
 * - Timeout management for HTML download scenarios
 *
 * The function first checks the content type of the response. If it detects HTML
 * content, it uses the HTMLDownloadHandler to extract the actual PDF URL and
 * download the file. Otherwise, it loads the PDF directly with PDF.js.
 *
 * @param {string} url - The URL of the PDF to load (may be direct PDF or HTML redirect)
 * @param {Function} onProgress - Callback for progress updates
 * @param {number|null} onProgress.progress - Progress value (0-1) or null for indeterminate
 * @param {Object} [options={}] - Additional loading options
 * @param {HTMLElement} [options.container] - Container element for HTML download handling
 * @param {number} [options.downloadTimeout=30000] - Timeout in milliseconds for HTML downloads
 * @returns {Promise<Object>} Promise that resolves with the loaded PDF.js document
 *
 * @throws {Error} When container is required but not provided for HTML downloads
 * @throws {Error} When PDF loading fails due to network, parsing, or timeout issues
 *
 * @example
 * // Basic PDF loading with progress
 * const progressBar = document.querySelector('#progress');
 *
 * loadPdfWithProgress(
 *   './document.pdf',
 *   (progress) => {
 *     if (progress !== null) {
 *       progressBar.value = progress;
 *       console.log(`Loading: ${Math.round(progress * 100)}%`);
 *     } else {
 *       console.log('Loading... (progress unknown)');
 *     }
 *   }
 * ).then(pdf => {
 *   console.log(`PDF loaded successfully: ${pdf.numPages} pages`);
 * }).catch(error => {
 *   console.error('Failed to load PDF:', error);
 * });
 *
 * @example
 * // Loading with HTML download handling (institutional repository)
 * loadPdfWithProgress(
 *   'https://repository.example.edu/download/12345',
 *   (progress) => updateProgressBar(progress),
 *   {
 *     container: document.getElementById('pdf-container'),
 *     downloadTimeout: 45000 // 45 second timeout
 *   }
 * ).then(pdf => {
 *   initializePdfViewer(pdf);
 * });
 *
 * @example
 * // Handling different content types automatically
 * const urls = [
 *   './direct-pdf.pdf',                    // Direct PDF
 *   'https://repo.edu/paper/123',          // HTML redirect
 *   'https://example.com/doc.pdf'          // Direct PDF with different domain
 * ];
 *
 * for (const url of urls) {
 *   try {
 *     const pdf = await loadPdfWithProgress(url, updateProgress, { container });
 *     console.log(`Loaded ${url}: ${pdf.numPages} pages`);
 *   } catch (error) {
 *     console.error(`Failed to load ${url}:`, error.message);
 *   }
 * }
 */
/**
 * Probe a URL's content type without downloading the full body.
 *
 * Uses a lightweight HEAD request so a real PDF isn't downloaded twice
 * (once here to sniff, once again by PDF.js). HEAD can be blocked by CORS
 * or rejected by some servers where GET is allowed, so on any failure we
 * fall back to a GET request (matching the original behavior) to keep
 * HTML-redirect detection working.
 *
 * @param {string} url - The URL to probe
 * @returns {Promise<string|null>} The content-type header, or null if unknown
 */
async function probeContentType(url, signal) {
  try {
    const headResponse = await fetch(url, { method: 'HEAD', signal });
    if (headResponse.ok) {
      const headType = headResponse.headers.get('content-type');
      // Only trust HEAD when it gives a *definitive* answer (clearly HTML or
      // PDF). Some servers — and the HTML-redirect gateways this loader exists
      // to handle — answer HEAD with 200 but a missing or generic content-type
      // (e.g. application/octet-stream), which would silently bypass HTML
      // detection. In those ambiguous cases fall through to GET, which reads
      // the authoritative content-type exactly as the original code did.
      if (headType && (headType.includes('text/html') || headType.includes('application/pdf'))) {
        return headType;
      }
    }
  } catch (err) {
    // HEAD failed (CORS, method not allowed, network) — fall through to GET
  }

  try {
    const getResponse = await fetch(url, { signal });
    return getResponse.headers.get('content-type');
  } catch (err) {
    // If we can't determine the content type at all, assume it's a PDF and
    // let PDF.js handle loading (and surface any real errors from there).
    return null;
  }
}

export async function loadPdfWithProgress(url, onProgress, options = {}) {
  try {
    // Probe the content type first (HEAD, with GET fallback) so a genuine PDF
    // isn't downloaded twice.
    const { signal } = options;
    const contentType = await probeContentType(url, signal);
    signal?.throwIfAborted();

    // If it's HTML content, handle it with HTMLDownloadHandler
    if (contentType && contentType.includes('text/html')) {
      if (!options.container) {
        throw new Error('Container element is required for HTML download handling');
      }

      const handler = new HTMLDownloadHandler({
        downloadTimeout: options.downloadTimeout
      });
      handler.initialize(options.container);

      // Get the PDF blob from the handler
      const pdfBlob = await handler.handleHTMLDownload(url, signal);
      signal?.throwIfAborted();

      // Create a URL from the blob
      const pdfUrl = URL.createObjectURL(pdfBlob);

      try {
        return await loadDocument(pdfUrl, onProgress, signal);
      } finally {
        // Clean up the blob URL
        URL.revokeObjectURL(pdfUrl);
      }
    }

    // If it's a PDF or other content, load directly with PDF.js
    return loadDocument(url, onProgress, signal);
  } catch (error) {
    if (!options.signal?.aborted) console.error('Error loading PDF:', error);
    throw error;
  }
}

// PDF.js 6 owns the worker on the loading task. Nested teardown paths
// can reach the same task, which marks itself destroyed synchronously.
export async function releasePdfTask(task) {
  if (!task || task.destroyed) return;
  try {
    await task.destroy();
  } catch (error) {
    console.warn('[PDF-A-go-go] Could not release PDF worker', error);
  }
}

async function loadDocument(url, onProgress, signal) {
  const task = pdfjsLib.getDocument({ url });
  if (onProgress) {
    task.onProgress = ({ loaded, total }) => onProgress(loaded && total ? loaded / total : null);
  }
  // PDF.js can leave task.promise pending when the network request is
  // destroyed. Settle the caller even if the server never responds.
  let abort;
  try {
    if (!signal) return await task.promise;
    const cancelled = new Promise((_, reject) => {
      abort = () => reject(signal.reason);
      signal.addEventListener('abort', abort, { once: true });
    });
    return await Promise.race([task.promise, cancelled]);
  } catch (error) {
    await releasePdfTask(task);
    throw error;
  } finally {
    signal?.removeEventListener('abort', abort);
  }
}
