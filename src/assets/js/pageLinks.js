// The container ID identifies the same embed across visits. Anonymous declarative
// embeds use the ID assigned by the initializer from their document order.
export function pageAnchor(container, page) {
  return `pdf-viewer-${container.id}-page-${page}`;
}

export function pageLink(container, page) {
  const url = new URL(window.location.href);
  url.hash = document.querySelectorAll('.pdfagogo-container').length > 1
    ? encodeURIComponent(pageAnchor(container, page))
    : `pdf-page-${page}`;
  return url;
}

export function passageLink(container, passage) {
  const url = new URL(window.location.href);
  const fields = new URLSearchParams({
    quote: passage.quote, before: passage.before, after: passage.after,
    start: String(passage.start), document: passage.document
  });
  url.hash = encodeURIComponent(pageAnchor(container, passage.page)) + '?' + fields;
  return url;
}

export function linkedDestination(container, total) {
  const hash = window.location.hash.slice(1);
  const separator = hash.indexOf('?');
  let anchor;
  try {
    anchor = decodeURIComponent(separator < 0 ? hash : hash.slice(0, separator));
  } catch {
    return null;
  }
  const page = Number(anchor.match(/-page-(\d+)$/)?.[1]);
  if (!Number.isSafeInteger(page) || page < 1) return null;
  if (anchor !== pageAnchor(container, page)) {
    const legacy = /^pdf-page-\d+$/.test(anchor);
    if (!legacy || document.querySelectorAll('.pdfagogo-container').length > 1) return null;
  }
  if (separator < 0) return page <= total ? { page } : null;
  const fields = new URLSearchParams(hash.slice(separator + 1));
  if (!fields.has('quote')) return null;
  return {
    page: Math.min(page, total),
    passage: {
      page, quote: fields.get('quote'), before: fields.get('before'), after: fields.get('after'),
      start: Number(fields.get('start') ?? NaN), document: fields.get('document')
    }
  };
}

export function linkedPage(container, total) {
  return linkedDestination(container, total)?.page ?? null;
}
