import { rowsOfParagraph } from './paragraph-row-index.mjs';
export function drawingPageAnchor(drawing, paragraphs, pageRows) {
  const unavailable = (error) => ({ state: 'unavailable', error });
  if (
    !drawing ||
    !Number.isSafeInteger(drawing.anchorUnit) ||
    drawing.anchorUnit < 0 ||
    !Array.isArray(pageRows) ||
    !Array.isArray(paragraphs)
  )
    return unavailable('InvalidDrawingPageAnchor');
  const owners = rowsOfParagraph(paragraphs, drawing.section, drawing.hostParagraph);
  if (
    owners.length !== 1 ||
    typeof owners[0].text !== 'string' ||
    owners[0].text[drawing.anchorUnit] !== '\ufffc'
  )
    return unavailable('InvalidDrawingPageAnchor');
  const hosts = rowsOfParagraph(pageRows, drawing.section, drawing.hostParagraph).filter(
    (row) =>
      row.kind === 'text' &&
      row.startUnit <= drawing.anchorUnit &&
      drawing.anchorUnit < row.endUnit,
  );
  if (hosts.length !== 1) return unavailable('AmbiguousDrawingPageAnchor');
  const host = hosts[0];
  if (
    !Number.isSafeInteger(host.pageOrdinal) ||
    host.pageOrdinal < 0 ||
    ![host.x, host.y, host.width, host.height].every(Number.isFinite)
  )
    return unavailable('InvalidDrawingPageAnchor');
  const spacer = host.cellDrawingSpacer;
  if (spacer && spacer.drawingNode === drawing.drawingNode) {
    const line = rowsOfParagraph(pageRows, drawing.section, spacer.paragraph).find(
      (r) => r.kind === 'text',
    );
    if (
      !line ||
      line.text !== '' ||
      line.tableNode !== host.tableNode ||
      line.listNode !== host.listNode ||
      !Number.isSafeInteger(line.pageOrdinal) ||
      line.pageOrdinal < host.pageOrdinal ||
      !Number.isFinite(line.y + spacer.relativeY)
    )
      return unavailable('InvalidDrawingPageAnchor');
    if (line.pageOrdinal > host.pageOrdinal)
      return { state: 'selected', host: line, anchor: host, paragraphY: line.y + spacer.relativeY };
  }
  return { state: 'selected', host };
}
