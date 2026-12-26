import { tableBorderPaintPlan } from './table-border-plan.mjs';
import { hwp5TableBorderPaintPlan } from './hwp5-table-border-plan.mjs';

/** Paragraph or character shapes that draw a border or a fill, by shape id. */
export function visibleBorderShapes({ shapes = [], styles, fills = [] } = {}) {
  const byId = new Map(fills.map((fill) => [fill.id, fill]));
  const plans = new Map(),
    visible = new Map();
  for (const shape of shapes) {
    if (!plans.has(shape.borderFillId)) {
      const plan = styles
        ? tableBorderPaintPlan(styles[shape.styleIndex])
        : hwp5TableBorderPaintPlan(byId.get(shape.borderFillId));
      const strokes = plan.state === 'strokes' ? plan.strokes : [];
      // 셀 배경과 달리 그림 배경은 문단과 글자에서 아직 그리지 않습니다.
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
