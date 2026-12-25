/**
 * A host opts in per viewer. Store only a one-based page number and scope it
 * to this viewer and PDF revision. The host URL may contain private tokens.
 */
export function readingPosition(instance, pdf) {
  const fingerprint = pdf.fingerprints?.filter(Boolean).join('/');
  if (!fingerprint) return null;
  const key = `pdfagogo:page:${instance.id}:${fingerprint}`;
  let saved;
  try {
    saved = Number(localStorage.getItem(key));
  } catch {
    return null; // Storage can be disabled or unavailable inside an iframe.
  }
  let pending;
  let timer;
  function flush() {
    clearTimeout(timer);
    if (!pending) return;
    try {
      localStorage.setItem(key, String(pending));
    } catch {
      // Quota and privacy settings must not interrupt reading.
    }
    pending = null;
  }
  function remember(page) {
    pending = page;
    clearTimeout(timer);
    timer = setTimeout(flush, 350);
  }
  return {
    page: Number.isInteger(saved) && saved > 0 && saved <= pdf.numPages ? saved : null,
    start(viewer) {
      viewer.on('seen', remember);
      window.addEventListener('pagehide', flush);
      return () => {
        viewer.off('seen', remember);
        window.removeEventListener('pagehide', flush);
        flush();
      };
    }
  };
}
