import { createDirectStrokeDrawingQuery } from './drawing-stroke-selection.mjs';
import { drawingSolidFill } from './drawing-solid-fill.mjs';
import { projectEllipsePage } from './ellipse-page-projection.mjs';
import { ellipsePaintGeometry, ellipsePaintPlan } from './ellipse-paint.mjs';
import { createProjectionPairIndex } from './projection-pair-index.mjs';

export const printEllipseKey = (section, node) => `${section}:${node}`;

const color = /^#[0-9a-f]{6}$/i;
const hasInk = (plan) =>
  plan?.state === 'planned' &&
  (plan.fill?.state === 'none' || (plan.fill?.state === 'solid' && color.test(plan.fill.color))) &&
  (plan.strokeEnabled === false
    ? plan.fill.state === 'solid'
    : Number.isFinite(plan.lineWidth) &&
      plan.lineWidth > 0 &&
      color.test(plan.strokeColor) &&
      Array.isArray(plan.dash) &&
      plan.dash.every((part) => Number.isFinite(part) && part > 0));

export function printEllipseSources(content) {
  const rows = content.ellipses ?? [];
  if (!Array.isArray(rows)) throw Error('PrintObjectCoverageUnverified:ellipses');
  const expected = new Map();
  if (!rows.length) return expected;
  const h5 = content.format === 'hwp5';
  const query = createDirectStrokeDrawingQuery(content);
  const flows = createProjectionPairIndex(
    (h5 ? content.currentParagraphFlows : content.paragraphFlows) ?? [],
    'section',
    'paragraph',
  );
  const roots = createProjectionPairIndex(content.hwp5Drawings ?? [], 'section', 'componentNode');
  for (const item of rows) {
    const { section, source } = item;
    const node = source?.node;
    const key = printEllipseKey(section, node);
    const observed = query.get(section, node)?.row;
    const host = observed && flows.find(section, observed.hostParagraph);
    const plan = ellipsePaintPlan(content, item);
    const common = source?.common;
    const root = roots.find(section, node);
    if (
      expected.has(key) ||
      observed?.primitive !== 'ellipse' ||
      observed.source !== source ||
      host?.count !== 1 ||
      host.first.host !== 'body' ||
      host.first.top_level !== true ||
      common?.geometry?.treat_as_character !== false ||
      common.has_caption ||
      common.caption != null ||
      common.text != null ||
      !hasInk(plan) ||
      (h5
        ? root.count !== 1 ||
          root.first.source?.kind_id !== 0x24656c6c ||
          root.first.hostParagraph !== observed.hostParagraph ||
          root.first.anchorUnit !== observed.anchorUnit
        : drawingSolidFill(content, { section, drawingNode: node, source: common }).state !==
          plan.fill.state)
    )
      throw Error('PrintObjectCoverageUnverified:ellipses');
    expected.set(key, { observed, plan });
  }
  return expected;
}

function samePaint(a, b) {
  return (
    hasInk(a) &&
    a.fill.state === b.fill.state &&
    a.fill.color === b.fill.color &&
    a.strokeEnabled === b.strokeEnabled &&
    a.strokeColor === b.strokeColor &&
    a.lineWidth === b.lineWidth &&
    a.dash?.length === b.dash?.length &&
    (a.dash === undefined || a.dash.every((part, index) => part === b.dash[index]))
  );
}

function samePlacement(item, projected) {
  if (
    projected.state !== 'placed' ||
    item.pageOrdinal !== projected.pageOrdinal ||
    item.layer !== projected.layer ||
    item.zOrder !== projected.zOrder
  )
    return false;
  // Section stitching can add the same translation in a different order.
  return ['center', 'u', 'v'].every((key) =>
    item[key].every((value, index) => Math.abs(value - projected[key][index]) <= 1e-7),
  );
}

export function indexPrintEllipses(pages, content, placements, rows) {
  const expected = printEllipseSources(content);
  const scenes = pages.map(() => []);
  for (const item of placements) {
    const key = printEllipseKey(item.section, item.node);
    const owner = expected.get(key);
    const page = pages[item.pageOrdinal];
    const geometry = ellipsePaintGeometry(item);
    if (
      !owner ||
      !page ||
      page.ordinal !== item.pageOrdinal ||
      page.section !== item.section ||
      item.paragraph !== owner.observed.hostParagraph ||
      item.anchorUnit !== owner.observed.anchorUnit ||
      item.layer !== 'front' ||
      !Number.isFinite(item.zOrder) ||
      !geometry ||
      !samePaint(item.paintPlan, owner.plan) ||
      !samePlacement(
        item,
        projectEllipsePage(item.section, owner.observed.source, content.paragraphs, rows),
      )
    )
      throw Error(`PrintEllipsePaintIncomplete:${key}`);
    const {
      center: [x, y],
      rx,
      ry,
      rotation,
    } = geometry;
    const half = owner.plan.strokeEnabled === false ? 0 : owner.plan.lineWidth / 2;
    const dx = Math.hypot(rx * Math.cos(rotation), ry * Math.sin(rotation)) + half;
    const dy = Math.hypot(rx * Math.sin(rotation), ry * Math.cos(rotation)) + half;
    if (
      x - dx < page.x ||
      y - dy < page.y ||
      x + dx > page.x + page.width ||
      y + dy > page.y + page.height
    )
      throw Error(`PrintEllipseOutsidePaper:${key}`);
    scenes[item.pageOrdinal].push(item);
    expected.delete(key);
  }
  if (expected.size) throw Error(`PrintEllipsePaintIncomplete:${expected.keys().next().value}`);
  for (const scene of scenes) scene.sort((a, b) => a.zOrder - b.zOrder);
  return scenes;
}
