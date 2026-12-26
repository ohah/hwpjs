const nodeOf = (target) =>
  target.pictureNode ?? target.drawingNode ?? target.equationNode ?? target.node;

/** The protection, the caption and the numbers of the objects on the pages that are shown. */
export function attachObjectDetails(editor, content) {
  content.objectDetails = [];
  if (typeof editor?.objectDetails !== 'function') return content;
  for (const section of new Set(content.paragraphs.map((row) => row.section)))
    try {
      content.objectDetails.push(
        ...editor.objectDetails(section).map((row) => ({ ...row, section })),
      );
    } catch {
      // The window of an object does without them.
    }
  return content;
}
export const objectDetail = (content, target) =>
  target &&
  content?.objectDetails?.find(
    (row) => row.section === target.section && row.nodes.includes(nodeOf(target)),
  );
/** A protected object stays where it is until its protection is taken away. */
export const objectLocked = (content, target) => objectDetail(content, target)?.locked === true;

/**
 * The objects that a group holds directly, from the lowest to the highest, with their corners in
 * HWPUNIT from the upper left corner of the group. A group in the group is one of them.
 */
export const groupMembers = (content, { section, drawingNode }) =>
  (content?.objectDetails ?? []).filter(
    (row) => row.section === section && row.parent === drawingNode && row.group === drawingNode,
  );
/** The upright box around the corners of an object in a group. */
export function memberBox({ corners }) {
  const xs = corners.map(([x]) => x),
    ys = corners.map(([, y]) => y);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}
