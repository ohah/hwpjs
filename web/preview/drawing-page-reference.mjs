import { paperGroupHost } from './paper-group-anchor.mjs';
import { drawingPageAnchor } from './drawing-page-anchor.mjs';
import { nestedParagraphReference } from './nested-paragraph-reference.mjs';
import { rowsOfParagraph } from './paragraph-row-index.mjs';

// 예약과 실제 도형 배치는 같은 현재 앵커·문단 기준 영역을 사용합니다.
export function drawingPageReference(drawing, paragraphs, pageRows) {
  const selected = drawingPageAnchor(drawing, paragraphs, pageRows);
  if (selected.state !== 'selected') return selected;
  const host = paperGroupHost(selected.host, drawing),
    relations = drawing.source?.position?.relations;
  let boxes = host.referenceBoxes;
  if (relations?.[0] === 2 || relations?.[1] === 3) {
    const { section, hostParagraph } = drawing;
    const [owner] = rowsOfParagraph(paragraphs, section, hostParagraph);
    // Nothing but the lines of its paragraph is asked below.
    const ownRows = rowsOfParagraph(pageRows, section, hostParagraph);
    const anchor = selected.anchor ?? host;
    let anchoredRows =
      [0, 1].includes(drawing.source?.flow?.text_wrap) && relations?.[2] === 0
        ? ownRows.map((row) =>
            row.flowAnchorY === undefined ? row : { ...row, y: row.flowAnchorY },
          )
        : ownRows;
    if ([0, 1].includes(drawing.source?.flow?.text_wrap)) {
      const members = anchoredRows.filter(
        (row) =>
          row.kind === 'text' &&
          row.pageOrdinal === anchor.pageOrdinal &&
          row.columnOrdinal === anchor.columnOrdinal,
      );
      if (members.some((row) => row.flowParagraphBox !== undefined)) {
        const box = members[0].flowParagraphBox;
        if (
          !box ||
          ![box.x, box.width, box.x + box.width].every(Number.isFinite) ||
          box.width <= 0 ||
          members.some(
            (row) => row.flowParagraphBox?.x !== box.x || row.flowParagraphBox?.width !== box.width,
          )
        )
          return { state: 'unavailable', error: 'InvalidDrawingParagraphBounds' };
        const selectedRows = new Set(members);
        anchoredRows = anchoredRows.map((row) =>
          selectedRows.has(row)
            ? { ...row, x: box.x, paragraphX: 0, paragraphReferenceX: 0, width: box.width }
            : row,
        );
      }
    }
    const reference = nestedParagraphReference(
      owner,
      { rows: anchoredRows },
      { x: 0, y: 0 },
      { pageOrdinal: anchor.pageOrdinal, columnOrdinal: anchor.columnOrdinal },
    );
    if (reference.state !== 'referenced')
      return {
        state: 'unavailable',
        error: 'MissingDrawingParagraphReference',
        referenceError: reference.error,
      };
    let paragraph = reference.rectangle;
    // For a lone marker row x is the padded cell edge. Text starts at
    // x + paragraphReferenceX, which would indent the picture a second time.
    if (
      drawing.source.cellColumnLeft &&
      owner?.tableCell &&
      owner.tableCell.tableNode === host.tableNode &&
      owner.tableCell.listNode === host.listNode &&
      owner.text === '\ufffc' &&
      host.text === owner.text &&
      !selected.anchor &&
      !host.flowParagraphBox
    )
      paragraph = { ...paragraph, x: host.x };
    if (selected.anchor) paragraph = { ...paragraph, y: selected.paragraphY };
    // A floating mark alone on the first line of a cell uses the start
    // of the paragraph, including the measured space before its text.
    const gap = ownRows[0];
    if (
      owner?.tableCell &&
      owner.paragraphShape?.spacingFormat === 'hwpx' &&
      drawing.anchorUnit === 0 &&
      host.startUnit === 0 &&
      host.text === '\ufffc' &&
      host.paragraphReferenceYOffset === undefined &&
      relations[0] === 2 &&
      relations[2] === 0 &&
      drawing.source?.flow?.text_wrap === 3 &&
      !drawing.source.columnAnchorLine &&
      gap?.kind === 'gap' &&
      gap.height > 0 &&
      Number.isFinite(gap.y) &&
      gap.tableNode === owner.tableCell.tableNode &&
      gap.listNode === owner.tableCell.listNode &&
      gap.tableNode === host.tableNode &&
      gap.listNode === host.listNode &&
      gap.pageOrdinal === host.pageOrdinal &&
      gap.columnOrdinal === host.columnOrdinal &&
      Math.abs(gap.y + gap.height - host.y) < 1e-8 &&
      paragraph.y >= host.y
    ) {
      paragraph = { ...paragraph, y: gap.y, height: paragraph.y + paragraph.height - gap.y };
    }
    if (drawing.source?.columnAnchorLine && relations[2] === 0) {
      const y = host.flowAnchorY ?? host.y;
      const height = paragraph.y + paragraph.height - y;
      if (!Number.isFinite(y + height) || height <= 0)
        return { state: 'unavailable', error: 'InvalidDrawingParagraphBounds' };
      paragraph = { ...paragraph, y, height };
    }
    boxes = { ...boxes, paragraph };
  }
  return { state: 'selected', host, boxes };
}
