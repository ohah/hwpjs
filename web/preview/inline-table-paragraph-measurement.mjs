import { measureInlineObjectParagraph } from './inline-object-paragraph-measurement.mjs';

// 표 API의 식별자와 오류 계약을 유지하는 얇은 어댑터입니다.
export function measureInlineTableParagraph(paragraph, entries, width, measure, options) {
  const objects = Array.isArray(entries)
    ? entries.map(
        (entry) =>
          entry &&
          (Object.hasOwn(entry, 'createdTableIdentity') && !Object.hasOwn(entry, 'tableNode')
            ? { ...entry }
            : { ...entry, objectNode: entry.tableNode }),
      )
    : entries;
  const result = measureInlineObjectParagraph(paragraph, objects, width, measure, options);
  if (result.state !== 'measured')
    return { ...result, error: result.error.replace('InlineObject', 'InlineTable') };
  const measured = {
    ...result,
    anchors: result.anchors.map(({ objectNode, ...anchor }) =>
      Object.hasOwn(anchor, 'createdTableIdentity') ? anchor : { tableNode: objectNode, ...anchor },
    ),
  };
  // Both units start at x=0. Give the drawing its own zero-height line
  // so that page fitting can carry only the inline table to the next page.
  const [row] = measured.rows,
    [anchor] = measured.anchors;
  if (
    options?.leadingDrawing !== true ||
    options.maxRows < 2 ||
    paragraph.text !== '\ufffc\ufffc' ||
    measured.rows.length !== 1 ||
    measured.anchors.length !== 1 ||
    anchor.unit !== 1 ||
    row.kind !== 'text' ||
    row.text !== paragraph.text ||
    row.numberPrefix ||
    row.boundaries.length !== 3 ||
    row.boundaries[0].x !== 0 ||
    row.boundaries[1].x !== 0
  )
    return measured;
  const { pageFitHeight: _, ...line } = row;
  return {
    ...measured,
    rows: [
      {
        ...line,
        text: '\ufffc',
        endUnit: 1,
        boundaries: row.boundaries.slice(0, 2),
        height: 0,
        textHeight: 0,
        lastLine: false,
      },
      { ...row, text: '\ufffc', startUnit: 1, boundaries: row.boundaries.slice(1) },
    ],
    anchors: [{ ...anchor, rowIndex: 1 }],
  };
}
