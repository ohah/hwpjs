import { drawingAxisGeometry } from './drawing-axis-geometry.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';

const same = (values, target) =>
  values?.length === target.length && target.every((x, i) => values[i] === x);
const paragraphOverlap = (position) =>
  same(position?.relations, [2, 2, 0, 0]) && same(position.flags, [false, true, true, null]);

// 한 문단에서 사진을 감싸는 빈 사각형은 사진과 함께 놓는다.
// 충돌 목록의 다른 개체와 본문 경계는 그대로 적용한다.
export function hwp5PictureOutlineOverlay(drawing, content, inventory, page) {
  const s = drawing.source;
  if (
    content.format !== 'hwp5' ||
    s?.flow?.text_wrap !== 3 ||
    !paragraphOverlap(s.position) ||
    s.geometry?.treat_as_character !== false ||
    !same(s.flow.outside_margins, [0, 0, 0, 0]) ||
    s.caption != null ||
    s.text !== null ||
    s.group_context !== null ||
    s.round_rate !== 0 ||
    s.paint?.shadow_type !== 0 ||
    s.stroke?.style !== 1 ||
    !(s.stroke.width > 0) ||
    drawing.fillPlan?.state !== 'none' ||
    !drawingAxisGeometry(s)
  )
    return null;
  const local = inventory.footprints.filter(
    (f) => f.section === drawing.section && f.pageOrdinal === page.ordinal,
  );
  const frames = local.filter((f) => f.kind === 'drawing' && f.node === drawing.drawingNode);
  if (frames.length !== 1) return null;
  const box = frames[0].rectangle;
  const inset = hwpUnitPixels(s.stroke.width) / 2;
  const matches = local.filter(
    ({ kind, rectangle: r }) =>
      kind === 'picture' &&
      [
        r.x - box.x,
        r.y - box.y,
        box.x + box.width - r.x - r.width,
        box.y + box.height - r.y - r.height,
      ].every((d) => d >= 0 && d <= inset),
  );
  if (matches.length !== 1) return null;
  const pictures = content.pictures?.filter(
    (p) => p.section === drawing.section && p.pictureNode === matches[0].node,
  );
  const p = pictures?.[0];
  return pictures?.length === 1 &&
    p.paragraph === drawing.hostParagraph &&
    p.owner?.anchorNode === p.pictureNode &&
    p.geometry?.treatAsCharacter === false &&
    p.transform?.identity === true &&
    p.caption == null &&
    p.paintError == null &&
    p.flow?.textWrap === 0 &&
    p.flow.zOrder < s.flow.z_order &&
    same(p.flow.outsideMargins, [0, 0, 0, 0]) &&
    paragraphOverlap(p.position)
    ? matches[0]
    : null;
}
