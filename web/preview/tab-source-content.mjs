import { validateTabSources } from '../../js/hwpx-tab-sources.mjs';

/** 탭 자리마다 원본 기록을 붙인다. 아직 요소가 없는 탭에는 자리만 적은 기록을 만든다. */
export function tabRecords(units, rows) {
  let node = [...rows.values()].reduce((last, row) => Math.max(last, row.node), 0);
  return units.map((unit) =>
    rows.has(unit)
      ? { ...rows.get(unit) }
      : { unit, node: ++node, width: null, tab_type: null, leader: null },
  );
}

/** Current display provenance only; never grants edit or layout eligibility. */
export function attachTabSources(editor, content) {
  for (const paragraph of content.paragraphs) {
    paragraph.tabSources = null;
    delete paragraph.tabSourcesError;
    if (!paragraph.text.includes('\t') || paragraph.clipped) continue;
    try {
      if (typeof editor.tabSources !== 'function') throw new Error('HwpxTabSourcesAbiUnavailable');
      const result = validateTabSources(
        editor.tabSources(paragraph.section, paragraph.paragraph + 1),
      );
      if (result.section !== paragraph.section || result.paragraph !== paragraph.paragraph + 1)
        throw new Error('TabSourcesParagraphMismatch');
      const positions = [];
      for (let i = 0; i < paragraph.text.length; i++)
        if (paragraph.text[i] === '\t') positions.push(i);
      // 저장하기 전에 친 탭은 아직 요소가 없다. 요소가 있는 탭은 모두 글의 탭 자리와 맞아야 한다.
      const rows = new Map(result.rows.map((row) => [row.unit, row]));
      if (result.rows.some((row) => paragraph.text[row.unit] !== '\t'))
        throw new Error('TabSourcesDisplayMismatch');
      paragraph.tabSources = tabRecords(positions, rows);
    } catch (error) {
      paragraph.tabSourcesError = error.message;
    }
  }
  return content;
}
