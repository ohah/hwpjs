import { textChange } from './text-input.mjs';
import { tabRecords } from './tab-source-content.mjs';

/** 화면의 글자 자리를 적는 이름. source_unit은 파일에서 읽은 원래 자리라 옮기지 않는다. */
const displayNames = ['anchorUnit', 'anchor_unit', 'unit', 'display_unit', 'display_end'];
/** 개체가 같은 자리를 한 번 더 적어 둔 곳. */
const copyNames = [
  'owner',
  'source',
  'geometry',
  'anchor',
  'anchorSource',
  'site',
  'referenceLine',
  'hwp5Source',
];
/** 글 속에 자리를 갖는 개체 목록. */
const objectFields = [
  'tables',
  'pictures',
  'lines',
  'drawings',
  'hwp5Drawings',
  'rectangles',
  'polygons',
  'ellipses',
  'connectors',
  'containers',
  'groupCurves',
  'curveTextSources',
  'chartTargets',
  'hwp5ChartTargets',
  'oles',
  'checkBoxes',
  'formTexts',
  'formButtons',
  'hwpxFormSites',
  'hwp5Forms',
  'noteBodies',
  'hwp5Notes',
  'pageControlSources',
  'columnSources',
  'columnDisplaySources',
];
/** 문단이 직접 가진 목록. */
const paragraphFields = [
  'equations',
  'equationPaint',
  'automaticNumbers',
  'dutmal',
  'compositions',
  'titleMarks',
  'indexMarks',
  'hyphenControls',
  'structuralAnchors',
  'pageControls',
];

const nativeTabUnits = 8;
const countTabs = (text) => text.split('\t').length - 1;

// The source of an ellipse or curve counts its paragraph from one, as the engine does.
const anchorParagraph = (row) =>
  row.hostParagraph ??
  row.paragraph ??
  row.current_paragraph ??
  (row.site ?? row.owner)?.paragraph ??
  (Number.isInteger(row.source?.owner?.paragraph) ? row.source.owner.paragraph - 1 : undefined);
const anchorUnit = (row) =>
  row.anchorUnit ??
  row.unit ??
  row.display_unit ??
  row.site?.anchorUnit ??
  row.owner?.anchorUnit ??
  row.source?.owner?.anchor_unit;

/** 화면 자리와 HWP5 원본 자리를 잇는 표에 입력을 반영한다. 탭은 원본에서 여덟 자리를 쓴다. */
function draftOffsets(offsets, change, delta, nativeDelta) {
  const kept = offsets.filter((row) => row.at <= change.startUnit);
  const last = kept.at(-1);
  let at = change.startUnit,
    source = last.source + at - last.at;
  const typed = [];
  for (const unit of change.text.split('')) {
    at++;
    source += unit === '\t' ? nativeTabUnits : 1;
    if (unit === '\t') typed.push({ at, source });
  }
  const rest = offsets
    .filter((row) => row.at > change.endUnit)
    .map((row) => ({ at: row.at + delta, source: row.source + nativeDelta }));
  return [...kept, ...typed, ...rest];
}

/**
 * 입력으로 바뀐 문단에서 글 속 자리를 옮기는 규칙. 바뀐 곳 뒤에 있으면 함께 밀리고, 바뀐 곳에서
 * 지워졌으면 null이 된다. 옮길 것이 없으면 받은 값을 그대로 돌려준다.
 */
function draftMove(paragraph, text) {
  const change = textChange(paragraph.text, text);
  if (!change) return null;
  const delta = change.text.length - (change.endUnit - change.startUnit);
  const removed = paragraph.text.slice(change.startUnit, change.endUnit);
  const offsets = paragraph.sourceOffsets?.length ? paragraph.sourceOffsets : null;
  const nativeUnit = (unit) => {
    const last = offsets.findLast((row) => row.at <= unit);
    return last.source + unit - last.at;
  };
  const nativeDelta = delta + (nativeTabUnits - 1) * (countTabs(change.text) - countTabs(removed));
  const shifted = (row) => {
    const result = { ...row };
    for (const name of displayNames)
      if (Number.isInteger(row[name])) result[name] = row[name] + delta;
    if (Number.isInteger(row.current_unit)) result.current_unit = row.current_unit + nativeDelta;
    for (const name of copyNames)
      if (row[name] && typeof row[name] === 'object') result[name] = shifted(row[name]);
    return result;
  };
  return {
    change,
    delta,
    nativeDelta,
    row(row) {
      const unit = anchorUnit(row);
      if (Number.isInteger(unit)) {
        if (unit < change.startUnit) return row;
        return unit < change.endUnit ? null : shifted(row);
      }
      // 원본 자리만 적힌 단 정의.
      if (!offsets || !Number.isInteger(row.current_unit)) return row;
      if (row.current_unit < nativeUnit(change.startUnit)) return row;
      return row.current_unit < nativeUnit(change.endUnit) ? null : shifted(row);
    },
    // 글자를 차지하지 않는 경계. 지운 범위 안에 있으면 그 자리로 모인다.
    boundary: (unit) =>
      unit <= change.startUnit ? unit : Math.max(change.startUnit, unit + delta),
    offsets: () => draftOffsets(offsets, change, delta, nativeDelta),
    hasOffsets: offsets !== null,
  };
}

function moveRows(rows, move, owned) {
  let changed = false;
  const result = rows.flatMap((row) => {
    const next = row && owned(row) ? move.row(row) : row;
    changed ||= next !== row;
    return next === null ? [] : [next];
  });
  return changed ? result : rows;
}

/**
 * 탭의 자리는 문단의 탭 설정으로 정하고 원본 기록은 그 글자가 탭인지만 알려 준다. 새로 친 탭에는
 * 아직 기록이 없으므로 저장될 때까지 쓸 것을 붙인다.
 */
function draftTabs(paragraph, text, move) {
  const known = paragraph.tabSources ?? [];
  if (known.length !== countTabs(paragraph.text)) return null;
  const units = [];
  for (let unit = text.indexOf('\t'); unit >= 0; unit = text.indexOf('\t', unit + 1))
    units.push(unit);
  if (!units.length) return null;
  const rows = moveRows(known, move, () => true);
  return tabRecords(units, new Map(rows.map((row) => [row.unit, row])));
}

/** 저장하기 전의 글을 넣은 문단. 글자 모양 범위는 원본이 없는 글에 맞지 않으므로 비운다. */
export function withDraftText(paragraph, text) {
  const move = draftMove(paragraph, text);
  if (!move) return { ...paragraph, text };
  const result = { ...paragraph, text, characterRanges: null };
  if (Object.hasOwn(paragraph, 'tabSources')) result.tabSources = draftTabs(paragraph, text, move);
  for (const field of paragraphFields)
    if (paragraph[field]) result[field] = moveRows(paragraph[field], move, () => true);
  if (paragraph.floatingPolygonUnits)
    result.floatingPolygonUnits = moveRows(
      paragraph.floatingPolygonUnits.map((unit) => ({ unit })),
      move,
      () => true,
    ).map(({ unit }) => unit);
  if (paragraph.fieldLabels?.length)
    result.fieldLabels = paragraph.fieldLabels.map((row) => ({
      ...row,
      start: move.boundary(row.start),
      end: move.boundary(row.end),
    }));
  if (move.hasOffsets) result.sourceOffsets = move.offsets();
  return result;
}

export const draftParagraph = (paragraph, draft) => ({
  ...withDraftText(paragraph, draft.text),
  ...(Array.isArray(draft.characterRanges) ? { characterRanges: draft.characterRanges } : {}),
});

const rowKey = (section, value) => `${section}:${value}`;

/**
 * 입력이 지운 표는 셀의 문단과 그 안에 든 것까지 함께 가져간다. 셀만 남으면 배치할 수 없다.
 * content는 입력하기 전의 내용이고 shown은 입력을 옮긴 내용이다.
 */
export function withoutLostCells(shown, content) {
  if (!content.tables || shown.tables === content.tables) return shown;
  const kept = new Set(shown.tables.map((table) => rowKey(table.section, table.tableNode)));
  const lost = new Set();
  for (let size = -1; size !== lost.size;) {
    size = lost.size;
    for (const table of content.tables) {
      const own = rowKey(table.section, table.tableNode);
      if (!kept.has(own) || lost.has(rowKey(table.section, table.parentTableNode))) lost.add(own);
    }
  }
  if (!lost.size) return shown;
  const cells = new Set();
  const paragraphs = shown.paragraphs.filter((row) => {
    const node = row.tableCell?.tableNode ?? row.tableCaption?.tableNode;
    if (!lost.has(rowKey(row.section, node))) return true;
    cells.add(rowKey(row.section, row.paragraph));
    return false;
  });
  const result = { ...shown, paragraphs };
  for (const field of [...objectFields, 'paragraphFlows', 'currentParagraphFlows'])
    if (Array.isArray(shown[field]))
      result[field] = shown[field].filter(
        (row) => !cells.has(rowKey(row.section, anchorParagraph(row))),
      );
  return result;
}

/**
 * 입력 중인 문단에 놓인 모든 것의 임시 자리. 저장이 끝나기 전에도 저장한 뒤와 같은 자리에 보이게
 * 한다. 원본 내용과 문서 값은 바꾸지 않는다.
 */
export function projectDraftObjects(content, draft) {
  // 새 표의 셀에 치는 글은 본문 문단이 아니라 그 표의 내용이다.
  const paragraph =
    draft &&
    !draft.createdCell &&
    content.paragraphs.find(
      (row) => row.section === draft.section && row.paragraph === draft.paragraph,
    );
  const move = paragraph && draftMove(paragraph, draft.text);
  if (!move) return {};
  const owned = (row) => row.section === draft.section && anchorParagraph(row) === draft.paragraph;
  const result = {};
  const project = (source, target, fields) => {
    for (const field of fields) {
      if (!Array.isArray(source[field])) continue;
      const rows = moveRows(source[field], move, owned);
      if (rows !== source[field]) target[field] = rows;
    }
  };
  project(content, result, objectFields);
  if (content.hwp5GroupGeometry) {
    const group = {};
    project(content.hwp5GroupGeometry, group, ['pictureBindings', 'containers', 'rectangles']);
    if (Object.keys(group).length)
      result.hwp5GroupGeometry = { ...content.hwp5GroupGeometry, ...group };
  }
  // HWPX의 머리말·꼬리말 선언과 단 나눔은 글자가 아니라 글자 사이의 경계에 있다.
  if (content.pageAreaDeclarations?.some(owned))
    result.pageAreaDeclarations = content.pageAreaDeclarations.map((row) =>
      owned(row) ? { ...row, unit: move.boundary(row.unit) } : row,
    );
  for (const field of ['paragraphFlows', 'currentParagraphFlows'])
    if (Array.isArray(content[field]))
      result[field] = content[field].map((flow) =>
        // One that keeps its place leaves the flow as it is, and the lines can stay too.
        owned(flow) && flow.column_changes?.some((row) => move.boundary(row.unit) !== row.unit)
          ? {
              ...flow,
              column_changes: flow.column_changes.map((row) => ({
                ...row,
                unit: move.boundary(row.unit),
              })),
            }
          : flow,
      );
  return result;
}
