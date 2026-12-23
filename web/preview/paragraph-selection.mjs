/** 여러 문단 선택을 원본 위치의 서식 구간으로 투영합니다. */
import { sourceTextChange } from './text-offsets.mjs';

/** 원본 문단 번호 순서에서 선택의 시작 또는 끝을 반환합니다. */
export function paragraphSelectionEdge(anchor, focus, end = false) {
  if (!anchor || !focus || anchor.section !== focus.section) return null;
  const forward =
    anchor.paragraph < focus.paragraph ||
    (anchor.paragraph === focus.paragraph && anchor.unit <= focus.unit);
  return end === forward ? focus : anchor;
}

export function paragraphSelectionOwner(paragraph) {
  const cell = paragraph?.tableCell;
  const drawing = paragraph?.drawingText ?? paragraph?.drawingCaption;
  const caption = paragraph?.tableCaption;
  if ([cell, caption, paragraph?.drawingText, paragraph?.drawingCaption].filter(Boolean).length > 1)
    return null;
  if (drawing) {
    if (
      ![paragraph.section, drawing.drawingNode, drawing.listNode].every(
        (value) => Number.isInteger(value) && value >= 0 && value <= 0xffffffff,
      )
    )
      return null;
    const kind = paragraph.drawingText ? 'text' : 'caption';
    return `section:${paragraph.section}:drawing:${drawing.drawingNode}:${kind}:list:${drawing.listNode}`;
  }
  const table = cell ?? caption;
  if (table) {
    if (
      ![paragraph.section, table.tableNode, table.listNode].every(
        (value) => Number.isInteger(value) && value >= 0,
      )
    )
      return null;
    return `section:${paragraph.section}:table:${table.tableNode}:${cell ? '' : 'caption:'}list:${table.listNode}`;
  }
  return paragraph?.selectionOwner ?? null;
}

/**
 * 호출자가 지정한 동일 소유권 범위만 선택하며 편집 모델을 소유하지 않습니다.
 * `nested`가 false이면 범위 사이에 든 표·글상자·캡션의 문단을 뺍니다. 본문을 골라 바꾼 서식은
 * 표 안의 글을 바꾸지 않습니다.
 */
export function paragraphSelectionRanges(
  paragraphs,
  anchor,
  focus,
  ownerOf = paragraphSelectionOwner,
  { sourcePositions = true, includeEmpty = false, nested = true } = {},
) {
  if (
    !anchor ||
    !focus ||
    anchor.section !== focus.section ||
    typeof ownerOf !== 'function' ||
    !Array.isArray(paragraphs)
  )
    return null;
  const identities = new Set();
  for (const paragraph of paragraphs) {
    if (
      !paragraph ||
      !Number.isSafeInteger(paragraph.section) ||
      paragraph.section < 0 ||
      !Number.isSafeInteger(paragraph.paragraph) ||
      paragraph.paragraph < 0 ||
      typeof paragraph.text !== 'string'
    )
      return null;
    const identity = `${paragraph.section}:${paragraph.paragraph}`;
    if (identities.has(identity)) return null;
    identities.add(identity);
  }
  const find = (point) =>
    paragraphs.findIndex(
      (row) => row.section === point.section && row.paragraph === point.paragraph,
    );
  const ai = find(anchor),
    fi = find(focus);
  if (ai < 0 || fi < 0) return null;
  const backward = ai > fi || (ai === fi && anchor.unit > focus.unit);
  const start = backward ? focus : anchor,
    end = backward ? anchor : focus;
  const low = Math.min(ai, fi),
    high = Math.max(ai, fi);
  const owner = ownerOf(paragraphs[low]);
  if (owner === null || owner === undefined || ownerOf(paragraphs[high]) !== owner) return null;
  const ranges = [];
  for (let i = low; i <= high; i++) {
    const row = paragraphs[i];
    // Another owner between the two ends is a table or a text box inside the range.
    if (!nested && ownerOf(row) !== owner) continue;
    if (row.section !== start.section || row.clipped) return null;
    const from = i === low ? start.unit : 0,
      to = i === high ? end.unit : row.text.length;
    if (
      !Number.isInteger(from) ||
      !Number.isInteger(to) ||
      from < 0 ||
      to < from ||
      to > row.text.length
    )
      return null;
    const boundary = (unit) =>
      unit === 0 ||
      unit === row.text.length ||
      !(
        row.text.charCodeAt(unit - 1) >= 0xd800 &&
        row.text.charCodeAt(unit - 1) <= 0xdbff &&
        row.text.charCodeAt(unit) >= 0xdc00 &&
        row.text.charCodeAt(unit) <= 0xdfff
      );
    if (!boundary(from) || !boundary(to)) return null;
    if (from === to && !includeEmpty) continue;
    const mapped = sourcePositions
      ? sourceTextChange({ startUnit: from, endUnit: to, text: '' }, row.sourceOffsets)
      : { startUnit: from, endUnit: to };
    ranges.push({
      section: row.section,
      paragraph: row.paragraph,
      startUnit: mapped.startUnit,
      endUnit: mapped.endUnit,
    });
  }
  return ranges;
}

/** 빈 문단과 끝점의 문단 경계도 줄바꿈으로 보존합니다. */
export function paragraphSelectionText(
  paragraphs,
  anchor,
  focus,
  ownerOf = paragraphSelectionOwner,
) {
  const ranges = paragraphSelectionRanges(paragraphs, anchor, focus, ownerOf, {
    sourcePositions: false,
    includeEmpty: true,
  });
  if (ranges === null) return null;
  const text = new Map(paragraphs.map((row) => [`${row.section}:${row.paragraph}`, row.text]));
  return ranges
    .map((range) =>
      text.get(`${range.section}:${range.paragraph}`).slice(range.startUnit, range.endUnit),
    )
    .join('\n');
}

/** Every paragraph of the cell, text box or body that holds a point, on a complete projection. */
export function ownerBlockRange(content, point) {
  const rows = content?.paragraphs;
  if (
    !point ||
    point.createdCell ||
    content?.window ||
    content?.limited ||
    content?.viewKind ||
    !Array.isArray(rows) ||
    rows.length !== content.totalParagraphs
  )
    return null;
  const owner = paragraphSelectionOwner(
    rows.find((row) => row?.section === point.section && row.paragraph === point.paragraph),
  );
  if (owner === null) return null;
  const owned = rows.filter(
    (row) => row?.section === point.section && paragraphSelectionOwner(row) === owner,
  );
  const first = owned[0],
    last = owned.at(-1);
  if (typeof last.text !== 'string') return null;
  const anchor = { section: first.section, paragraph: first.paragraph, unit: 0 };
  const focus = { section: last.section, paragraph: last.paragraph, unit: last.text.length };
  return paragraphSelectionRanges(rows, anchor, focus, undefined, {
    sourcePositions: false,
    includeEmpty: true,
  })
    ? { anchor, focus }
    : null;
}

/** A document block is the whole body, tables and text boxes included. */
export function documentBlockRange(content, point) {
  const row = content?.paragraphs?.find(
    (row) => row?.section === point?.section && row.paragraph === point.paragraph,
  );
  return paragraphSelectionOwner(row) === `section:${point?.section}:body` &&
    content.paragraphs.every((row) => row?.section === point.section)
    ? ownerBlockRange(content, point)
    : null;
}

/** The selected paragraphs of one body, cell or text box, without those of a table in between. */
export function ownerSelectionRanges(paragraphs, anchor, focus) {
  return paragraphSelectionRanges(paragraphs, anchor, focus, undefined, {
    includeEmpty: true,
    nested: false,
  });
}

/** The paragraph this many places after a point in the same body, cell or text box. */
export function followingOwnerParagraph(paragraphs, point, count) {
  const at = paragraphs.findIndex(
    (row) => row.section === point.section && row.paragraph === point.paragraph,
  );
  const owner = paragraphSelectionOwner(paragraphs[at]);
  if (owner === null) return null;
  const row = paragraphs.slice(at).filter((row) => paragraphSelectionOwner(row) === owner)[count];
  return row ? { section: row.section, paragraph: row.paragraph } : null;
}

/** Another owner between the two ends is a table, a text box or a note inside the selection. */
export function selectionHoldsObject(paragraphs, anchor, focus) {
  const at = [anchor, focus].map((point) =>
    paragraphs.findIndex(
      (row) => row.section === point.section && row.paragraph === point.paragraph,
    ),
  );
  const rows = paragraphs.slice(Math.min(...at), Math.max(...at) + 1);
  return new Set(rows.map(paragraphSelectionOwner)).size > 1;
}
