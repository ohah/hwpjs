const menus = new WeakMap();

/** A host binds only the menu that can act on this surface's cell block. */
export function bindCellBlockMenuFocus(menu, ownsInput) {
  menus.set(menu, ownsInput);
}

/** A dialog of the document acts on the block it was opened for, as in Hangul. */
const opensDialog = (node, input) =>
  node.tagName === 'DIALOG' &&
  node.open === true &&
  node.ownerDocument === input.ownerDocument &&
  node.matches?.(':modal') === true;

export function allowsCellBlockMenuFocus(target, input) {
  for (let node = target; node; node = node.parentElement)
    if (menus.get(node)?.(input) === true || opensDialog(node, input)) return true;
  return false;
}
