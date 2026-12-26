import { pictureFlowLine } from './picture-flow-line.mjs';
import { displayRunText, measureDisplayRun } from './text-measurement.mjs';
import { placedTabContext } from './tab-line-context.mjs';
import { isHardLineBreak } from './hard-line-break.mjs';
import { alignPictureFragment } from './picture-fragment-alignment.mjs';
import { paragraphLineOpening } from './paragraph-line-opening.mjs';
import { selectPicturePageReservations } from './picture-page-selection.mjs';
import { equationPaintAt } from './equation-render-content.mjs';
import { paragraphLineProbeHeight } from './paragraph-line-probe-height.mjs';
import { usesDocumentFontMetrics } from './font-layout-policy.mjs';

// 기존 그림 영역/문자 분할을 페이지 소속과 현재 문단에 연결합니다.
export function measurePicturePageTextLine(
  paragraph,
  startUnit,
  line,
  pageOrdinal,
  reservations,
  measure,
  { paragraphEndUnit = paragraph?.text?.length } = {},
) {
  if (
    !paragraph ||
    typeof paragraph.text !== 'string' ||
    !Number.isSafeInteger(pageOrdinal) ||
    pageOrdinal < 0 ||
    !Array.isArray(reservations) ||
    typeof measure !== 'function'
  )
    return { state: 'unavailable', error: 'InvalidPicturePageTextLine' };
  if (
    !line ||
    ![line.x, line.y, line.width, line.height, line.x + line.width, line.y + line.height].every(
      Number.isFinite,
    ) ||
    line.width <= 0 ||
    line.height <= 0
  )
    return { state: 'unavailable', error: 'InvalidPicturePageTextLine' };
  if (!Number.isSafeInteger(paragraphEndUnit) || paragraphEndUnit < paragraph.text.length)
    return { state: 'unavailable', error: 'InvalidPicturePageTextLine' };
  for (const item of reservations) {
    if (!item || !Number.isSafeInteger(item.pageOrdinal) || item.pageOrdinal < 0)
      return { state: 'unavailable', error: 'InvalidPicturePageTextLine' };
  }
  const { numberPrefix, ...horizontal } = paragraphLineOpening(
    paragraph,
    startUnit,
    line.width,
    measure,
  );
  if (startUnit === 0 && paragraph.automaticNumberPrefixes?.length && numberPrefix === null)
    return { state: 'unavailable', error: 'UnsupportedPictureLineNumberPrefix' };
  const selected = selectPicturePageReservations(line, pageOrdinal, reservations);
  if (selected === null) return { state: 'unavailable', error: 'InvalidPicturePageTextLine' };
  const equation = equationPaintAt(paragraph, startUnit);
  const owners = paragraph.equations?.filter((source) => source.unit === startUnit) ?? [];
  const object =
    paragraph.text[startUnit] === '\ufffc' &&
    measure(displayRunText('\ufffc', paragraph, startUnit, 'text'), paragraph, startUnit, 'text');
  // What is wider than the whole line fits nowhere, so it begins its line and reaches past the end.
  const allowFirstOverflow =
    (owners.length === 1 &&
      owners[0].node === equation?.node &&
      equation?.plan?.ready === true &&
      Number.isFinite(equation.layout?.box?.width) &&
      equation.layout.box.width > horizontal.width) ||
    (object?.spacingBasisHeight !== undefined && object.width > horizontal.width);
  const probeHeight = paragraphLineProbeHeight(
    paragraph.paragraphShape,
    (text, unit) => measure(text, paragraph, unit, 'text'),
    startUnit,
    line.height,
  );
  const result = pictureFlowLine(
    paragraph.text,
    startUnit,
    { ...line, height: probeHeight, x: line.x + horizontal.x, width: horizontal.width },
    selected,
    (text, unit, place) =>
      text === '\t' && place
        ? measureDisplayRun(
            text,
            paragraph,
            unit,
            'text',
            measure,
            placedTabContext(paragraph, { ...place, originX: line.x, frame: horizontal }),
          )
        : measure(displayRunText(text, paragraph, unit, 'text'), paragraph, unit, 'text'),
    paragraph.paragraphShape,
    undefined,
    { numberPrefix, allowFirstOverflow },
  );
  if (result.state !== 'available') return result;
  const terminal =
    startUnit === paragraph.text.length &&
    (!paragraph.text.length || isHardLineBreak(paragraph.text.slice(-1)));
  const fragments =
    terminal &&
    !result.fragments.length &&
    result.regions.some((region) => region.width > 0) &&
    numberPrefix === null
      ? [
          {
            ...result.regions.find((region) => region.width > 0),
            text: '',
            startUnit,
            endUnit: startUnit,
            boundaries: [{ unit: startUnit, x: 0 }],
            textHeight: result.textHeight,
          },
        ]
      : result.fragments;
  return {
    ...result,
    rows: fragments.map((fragment) => {
      return {
        ...alignPictureFragment(
          fragment,
          paragraph.paragraphShape,
          fragment.endUnit === paragraphEndUnit,
        ),
        kind: 'text',
        section: paragraph.section,
        paragraph: paragraph.paragraph,
        paragraphX: 0,
        y: line.y,
        height: result.height,
        ...(usesDocumentFontMetrics(paragraph.paragraphShape?.spacingFormat) ? { textTop: 0 } : {}),
        editable: paragraph.editable,
        selectable: !paragraph.clipped && (paragraph.editable || paragraph.selectable),
      };
    }),
  };
}
