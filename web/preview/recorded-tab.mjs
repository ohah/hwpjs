import { validateTabSources } from '../../js/hwpx-tab-sources.mjs';

const checked = new WeakMap();

function recordedUnits(paragraph) {
  const rows = paragraph.tabSources;
  if (!Array.isArray(rows)) return null;
  if (!checked.has(rows)) {
    let units = null;
    try {
      validateTabSources({
        section: paragraph.section,
        paragraph: paragraph.paragraph + 1,
        rows,
      });
      units = new Set(rows.map((row) => row.unit));
    } catch {
      // 읽지 못한 기록으로는 탭 자리를 정하지 않는다.
    }
    checked.set(rows, units);
  }
  return checked.get(rows);
}

/**
 * 이 글자가 문서의 탭인지. HWPX는 탭이 글자가 아니라 요소라서 요소 기록과 맞춰 본다. HWP5는 탭이
 * 본문 글자이므로 따로 볼 기록이 없다.
 */
export const isRecordedTab = (paragraph, unit) =>
  paragraph.text[unit] === '\t' &&
  (Object.hasOwn(paragraph, 'tabSources')
    ? (recordedUnits(paragraph)?.has(unit) ?? false)
    : paragraph.paragraphShape?.spacingFormat === 'hwp5');
