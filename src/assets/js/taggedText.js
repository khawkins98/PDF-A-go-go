/**
 * Follow the PDF structure tree's marked-content references. Only reorder a
 * page when every visible text run belongs to one uniquely referenced group.
 * Untagged or incompletely mapped pages keep their original, selectable text layer.
 */
export function orderTaggedText(tree, groups, runCount) {
  if (!tree || !runCount) return null;
  const blocks = [];
  const used = new Set();

  function visit(node, parent) {
    if (node.type === 'content') {
      const runs = groups.get(node.id) || [];
      for (const run of runs) {
        if (used.has(run)) return false;
        used.add(run);
        blocks.push([parent, run]);
      }
    } else {
      let container = parent;
      if (/^H[1-6]$/.test(node.role) || node.role === 'P') {
        container = document.createElement(node.role.toLowerCase());
        blocks.push([parent, container]);
      }
      for (const child of node.children || []) {
        if (!visit(child, container)) return false;
      }
    }
    return true;
  }

  const root = document.createDocumentFragment();
  if (!visit(tree, root) || used.size !== runCount) return null;
  for (const [parent, child] of blocks) parent.appendChild(child);
  // Give assistive technology a bounding box at the printed passage, so a
  // heading jump scrolls to the text even when it is below the visible area.
  // Lay out inner blocks first. Each child initially has page-local coordinates.
  const semanticBlocks = Array.from(root.querySelectorAll('h1,h2,h3,h4,h5,h6,p'));
  for (const block of semanticBlocks.reverse()) {
    if (!block.childElementCount) {
      block.remove();
      continue;
    }
    const children = Array.from(block.children);
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    for (const child of children) {
      const x = parseFloat(child.style.left);
      const y = parseFloat(child.style.top);
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x + (parseFloat(child.style.width) || 0));
      bottom = Math.max(bottom, y + (parseFloat(child.style.height || child.style.fontSize) || 0));
    }
    Object.assign(block.style, {
      left: `${left}px`, top: `${top}px`,
      width: `${right - left}px`, height: `${bottom - top}px`,
    });
    for (const child of children) {
      child.style.left = `${parseFloat(child.style.left) - left}px`;
      child.style.top = `${parseFloat(child.style.top) - top}px`;
    }
  }
  return root;
}
