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
  // A page tree may reference a heading whose text is on another page.
  for (const empty of root.querySelectorAll('h1:empty,h2:empty,h3:empty,h4:empty,h5:empty,h6:empty,p:empty')) {
    empty.remove();
  }
  return root;
}
