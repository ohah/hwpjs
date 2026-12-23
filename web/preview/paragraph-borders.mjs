import { tableBorderPaintPlan } from './table-border-plan.mjs';
import { hwp5TableBorderPaintPlan } from './hwp5-table-border-plan.mjs';
import { paintTableBorder } from './table-border-paint.mjs';
import { paragraphReferenceGeometry } from './paragraph-geometry.mjs';

const TOP = 2,
  BOTTOM = 3;
const pixels = (units) => units / 75;

/** Shapes that draw something, by paragraph shape id. */
function visibleShapes(content) {
  const { shapes = [], styles, fills = [] } = content.paragraphBorders ?? {};
  const byId = new Map(fills.map((fill) => [fill.id, fill]));
  const plans = new Map(),
    visible = new Map();
  for (const shape of shapes) {
    if (!plans.has(shape.borderFillId)) {
      const plan = styles
        ? tableBorderPaintPlan(styles[shape.styleIndex])
        : hwp5TableBorderPaintPlan(byId.get(shape.borderFillId));
      const strokes = plan.state === 'strokes' ? plan.strokes : [];
      // 셀 배경과 달리 그림 배경은 문단에서 아직 그리지 않습니다.
      const fill = plan.fill?.state === 'image' ? undefined : plan.fill;
      const drawn = { strokes, fill };
      plans.set(
        shape.borderFillId,
        strokes.length || fill ? { ...drawn, look: JSON.stringify(drawn) } : null,
      );
    }
    const plan = plans.get(shape.borderFillId);
    if (plan) visible.set(shape.id, { ...shape, plan });
  }
  return visible;
}

/**
 * Frames around paragraphs, placed on the finished layout: a border never moves the text.
 * Neighbours that share a border and ask to be connected get one frame. A frame that goes on
 * in the next column or page stays open at the break.
 */
export function paragraphFrames(content, layout) {
  const shapes = visibleShapes(content),
    owners = new Map();
  if (!shapes.size) return owners;
  const paragraphs = new Map(content.paragraphs.map((p) => [`${p.section}:${p.paragraph}`, p]));
  for (const rows of textRowsByList(layout.rows, paragraphs)) {
    let last;
    for (const row of rows) {
      const paragraph = paragraphs.get(`${row.section}:${row.paragraph}`);
      const shape = shapes.get(paragraph?.paraShapeId);
      if (!shape) {
        last = undefined;
        continue;
      }
      const joined = last && (last.paragraph === paragraph || connected(last.shape, shape));
      const area = frameArea(row, paragraph, shape);
      const place = `${row.pageOrdinal}:${row.columnOrdinal}:${row.cellColumnOrdinal}:${area.column}`;
      if (joined && last.place === place) {
        const { frame } = last;
        const right = Math.max(frame.x + frame.width, area.x + area.width);
        frame.x = Math.min(frame.x, area.x);
        frame.width = right - frame.x;
        frame.top = Math.min(frame.top, row.y);
        frame.bottom = Math.max(frame.bottom, row.y + row.height);
        frame.offsetBottom = pixels(shape.offsets[BOTTOM]);
        owners.set(row, frame);
        last = { paragraph, shape, place, frame };
        continue;
      }
      if (joined) last.frame.openBottom = true;
      const frame = {
        x: area.x,
        width: area.width,
        top: row.y,
        bottom: row.y + row.height,
        offsetTop: pixels(shape.offsets[TOP]),
        offsetBottom: pixels(shape.offsets[BOTTOM]),
        openTop: Boolean(joined),
        openBottom: false,
        plan: shape.plan,
      };
      owners.set(row, frame);
      last = { paragraph, shape, place, frame };
    }
  }
  return owners;
}

// 편집하면 같은 모양도 새 번호를 받으므로 번호가 아니라 그려지는 모양으로 비교합니다.
const connected = (a, b) =>
  a.connect && b.connect && a.plan.look === b.plan.look && a.ignoreMargin === b.ignoreMargin;

/** Text rows of the body, of every cell and of every text box, each in document order. */
function textRowsByList(rows, paragraphs) {
  const lists = new Map();
  for (const row of rows) {
    if (row.kind !== 'text' || row.transform !== undefined) continue;
    const list =
      row.listNode ??
      paragraphs.get(`${row.section}:${row.paragraph}`)?.drawingText?.listNode ??
      'body';
    // 머리말과 꼬리말은 쪽마다 되풀이되므로 쪽마다 따로 묶습니다.
    const area = row.pageArea ? `${row.pageArea}:${row.pageOrdinal}` : '';
    const key = `${row.section}:${list}:${area}`;
    const members = lists.get(key);
    if (members) members.push(row);
    else lists.set(key, [row]);
  }
  return Array.from(lists.values(), (members) =>
    members.toSorted((a, b) => a.paragraph - b.paragraph || a.startUnit - b.startUnit),
  );
}

/** The whole column, or only the text when the margins are left out of the frame. */
function frameArea(row, paragraph, shape) {
  const column = (row.listNode === undefined && row.referenceBoxes?.column) || row;
  const text = shape.ignoreMargin
    ? paragraphReferenceGeometry(paragraph.paragraphShape, column.width)
    : { x: 0, width: column.width };
  const [left, right] = shape.offsets.map(pixels);
  return {
    column: column.x,
    x: column.x + text.x - left,
    width: text.width + left + right,
  };
}

export function paragraphFrameBox(frame) {
  const y = frame.top - (frame.openTop ? 0 : frame.offsetTop);
  return {
    x: frame.x,
    y,
    width: frame.width,
    height: frame.bottom + (frame.openBottom ? 0 : frame.offsetBottom) - y,
  };
}

export function paintParagraphFrame(ctx, frame, scrollTop, options) {
  const box = paragraphFrameBox(frame);
  if (!(box.width > 0 && box.height > 0)) return false;
  const strokes = frame.plan.strokes.filter(
    ({ edge }) => !(edge === TOP && frame.openTop) && !(edge === BOTTOM && frame.openBottom),
  );
  paintTableBorder(
    ctx,
    box,
    {
      ...(strokes.length ? { state: 'strokes', strokes } : { state: 'none' }),
      ...(frame.plan.fill ? { fill: frame.plan.fill } : {}),
    },
    scrollTop,
    options,
  );
  return true;
}
