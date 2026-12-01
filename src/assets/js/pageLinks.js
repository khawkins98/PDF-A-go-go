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

export function linkedPage(container, total) {
  let anchor;
  try {
    anchor = decodeURIComponent(window.location.hash.slice(1));
  } catch {
    return null;
  }
  const page = Number(anchor.match(/-page-(\d+)$/)?.[1]);
  if (!Number.isInteger(page) || page < 1 || page > total) return null;
  if (anchor === pageAnchor(container, page)) return page;
  const legacy = /^pdf-page-\d+$/.test(anchor);
  return legacy && document.querySelectorAll('.pdfagogo-container').length <= 1 ? page : null;
}
