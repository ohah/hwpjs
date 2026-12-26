// The editors of this format offer no way to set an object tight or through. For a box, which is all
// that the layout of the pages knows of an object, tight is the text beside it. A form that sets all
// its objects through has text under a shape as large as the page, so the text minds none of those:
// what holds text stands in front of it, and what is only a shape behind it.
const TIGHT = 4,
  THROUGH = 5;

export function knownWrap(wrap, textual = false) {
  if (wrap === TIGHT) return 0;
  if (wrap !== THROUGH) return wrap;
  return textual ? 3 : 2;
}

function known(flow, key, textual) {
  const wrap = knownWrap(flow?.[key], textual);
  return wrap === flow?.[key] ? flow : { ...flow, [key]: wrap };
}

function knownItem(item) {
  if (!item || typeof item !== 'object') return item;
  if (item.sourceGeometry) {
    const sourceGeometry = known(item.sourceGeometry, 'text_wrap', true);
    return sourceGeometry === item.sourceGeometry ? item : { ...item, sourceGeometry };
  }
  const textual = Boolean(item.source?.text);
  for (const [owner, key] of [
    [item.source, 'text_wrap'],
    [item.source?.common, 'text_wrap'],
    [item, 'textWrap'],
    [item.placement, 'textWrap'],
  ]) {
    const flow = known(owner?.flow, key, textual);
    if (flow === owner?.flow) continue;
    if (owner === item) return { ...item, flow };
    if (owner === item.placement) return { ...item, placement: { ...owner, flow } };
    return owner === item.source
      ? { ...item, source: { ...owner, flow } }
      : { ...item, source: { ...item.source, common: { ...owner, flow } } };
  }
  return item;
}

const KINDS = [
  'tables',
  'pictures',
  'drawings',
  'polygons',
  'rectangles',
  'containers',
  'ellipses',
  'lines',
  'connectors',
  'oles',
];

/** The document with every object that is set tight or through in a way that the layout knows. */
export function withOutlineWraps(content) {
  let result = content;
  for (const kind of KINDS) {
    const items = content[kind];
    if (!Array.isArray(items)) continue;
    const changed = items.map(knownItem);
    if (changed.some((item, index) => item !== items[index]))
      result = { ...result, [kind]: changed };
  }
  return result;
}
