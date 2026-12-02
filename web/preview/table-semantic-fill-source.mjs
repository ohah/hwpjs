import { selectedGradientSource } from './drawing-gradient-source.mjs';
import { DRAWING_PATTERN_KINDS } from './drawing-pattern-fill.mjs';
import { rgbCss } from './rgb-css.mjs';
import { colorrefCss } from './colorref-css.mjs';
import { parseCharacterColor } from '../../js/character-color-args.mjs';
import { tableSemanticFaceFill } from './table-semantic-face-fill.mjs';
import { isSourceColorProfile } from '../../js/hwpx-document-provenance.mjs';

const own = (value, key) => Object.hasOwn(value, key);
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const uint = (value) => Number.isSafeInteger(value) && value >= 0;
const slots = Object.freeze({
  'winBrush.faceColor': 0,
  'winBrush.hatchColor': 1,
  'color.value': 13,
});
const fail = () => ({ state: 'unavailable', error: 'InvalidTableSemanticFillColors' });

const canonicalInteger = (raw, lo, hi) =>
  typeof raw === 'string' &&
  /^(?:0|[1-9][0-9]{0,2})$/.test(raw) &&
  Number(raw) >= lo &&
  Number(raw) <= hi;

const exactCounts = (actual, expected) =>
  Array.isArray(actual) &&
  actual.length === expected.length &&
  expected.every((value, index) => actual[index] === value);

function authoredOpaqueLinear(style, selected, color) {
  const { report, brush, nodes } = selected;
  const profile = style.source_color_profile;
  const root = nodes[0];
  if (
    profile?.id !== 'hwpjs-authored-v1-rgb24' ||
    profile.encoding !== 'rgb24' ||
    profile.verified !== true ||
    style.unknown_attributes !== 0 ||
    style.unknown_children !== 0 ||
    !Array.isArray(style.semantic_face_colors) ||
    style.semantic_face_colors.length !== 0 ||
    report.header_and_sections !== 1 ||
    report.master_pages !== 0 ||
    report.other_attributes !== 0 ||
    report.unknown_enums !== 0 ||
    report.non_six_hex_colors !== 0 ||
    report.direct_children !== 3 ||
    report.color_count_mismatch !== 0 ||
    !exactCounts(report.kind_counts, [0, 1, 0, 2, 0]) ||
    brush.part_item_index !== 0 ||
    !exactCounts(brush.child_counts, [0, 1, 0]) ||
    nodes.length !== 3 ||
    root.kind !== 'gradation' ||
    root.recognized_children !== 2
  )
    return undefined;
  const source = selectedGradientSource(selected);
  if (
    source.state !== 'gradient_source' ||
    source.type !== 'LINEAR' ||
    source.alpha !== null ||
    source.center[0] !== '0' ||
    source.center[1] !== '0' ||
    !canonicalInteger(source.angle, 0, 359) ||
    !canonicalInteger(source.step, 2, 100) ||
    !canonicalInteger(source.stepCenter, 0, 100) ||
    root.raw[9] !== '2' ||
    root.raw.slice(0, 4).some((value) => value !== null) ||
    root.raw.slice(11).some((value) => value !== null)
  )
    return undefined;
  const rootBytes = root.raw.slice(4, 11).reduce((sum, value) => sum + value.length, 0);
  if (root.attribute_bytes !== rootBytes || report.attribute_bytes !== rootBytes + 14)
    return undefined;
  for (const leaf of nodes.slice(1)) {
    if (
      leaf.kind !== 'color' ||
      leaf.recognized_children !== 0 ||
      leaf.unknown_enums !== 0 ||
      leaf.non_six_hex_colors !== 0 ||
      leaf.attribute_bytes !== 7 ||
      leaf.raw.some((value, slot) => slot !== 13 && value !== null) ||
      color(leaf, 'color.value') !== rgbCss(parseCharacterColor(leaf.raw[13]))
    )
      return undefined;
  }
  // Normalize the detached plan input only after the exact table resource proof.
  return { ...source, alpha: '0' };
}

/** Validate Native's owner-bound canonical values; never classify or decode XML. */
export function tableSemanticFillProjection(style, selected) {
  if (!object(style)) return fail();
  const faceValidation = tableSemanticFaceFill(style, undefined);
  if (faceValidation?.state === 'unavailable') return faceValidation;
  if (!own(style, 'semantic_fill_colors'))
    return {
      state: 'ready',
      project(source) {
        if (source.state === 'solid') return tableSemanticFaceFill(style, source);
        if (source.state !== 'pattern' || !own(style, 'semantic_face_colors')) return source;
        const face = tableSemanticFaceFill(style, { state: 'solid', color: source.background });
        return face.state === 'solid' ? { ...source, background: face.color } : face;
      },
    };
  if (
    !Array.isArray(style.semantic_fill_colors) ||
    (own(style, 'source_color_profile') && !isSourceColorProfile(style.source_color_profile))
  )
    return fail();
  const report = style.fill_report;
  if (style.fill_node === null)
    return report === null && style.semantic_fill_colors.length === 0
      ? { state: 'ready', project: (source) => source }
      : fail();
  if (
    !object(report) ||
    !Array.isArray(report.nodes) ||
    !Array.isArray(report.brushes) ||
    report.brushes.length !== 1 ||
    selected?.state !== 'selected' ||
    selected.report !== report ||
    selected.brush !== report.brushes[0] ||
    selected.nodes !== report.nodes
  )
    return fail();
  const brush = selected.brush,
    nodes = report.nodes;
  if (
    !uint(style.node) ||
    !uint(style.fill_node) ||
    !object(brush) ||
    brush.part_kind !== 'header' ||
    brush.section_ordinal !== null ||
    brush.element_index !== style.fill_node ||
    brush.parent_element_index !== style.node
  )
    return fail();
  const expected = new Map(),
    ids = new Set();
  for (const [index, node] of nodes.entries()) {
    if (
      !object(node) ||
      !uint(node.element_index) ||
      ids.has(node.element_index) ||
      node.brush_index !== 0 ||
      !Array.isArray(node.raw) ||
      node.raw.length !== 19
    )
      return fail();
    ids.add(node.element_index);
    if (
      node.parent_node_index !== null &&
      (!uint(node.parent_node_index) || node.parent_node_index >= index)
    )
      return fail();
    let fields;
    if (node.kind === 'win_brush') {
      if (node.parent_node_index !== null) return fail();
      fields = ['winBrush.faceColor', 'winBrush.hatchColor'];
    } else if (node.kind === 'color') {
      const parent = nodes[node.parent_node_index];
      if (
        node.parent_node_index === null ||
        parent?.kind !== 'gradation' ||
        parent.parent_node_index !== null ||
        parent.brush_index !== node.brush_index
      )
        return fail();
      fields = ['color.value'];
    } else if (['gradation', 'img_brush', 'image'].includes(node.kind)) fields = [];
    else return fail();
    for (const field of fields) {
      const raw = node.raw[slots[field]];
      if (raw === null) continue;
      if (typeof raw !== 'string') return fail();
      expected.set(`${node.element_index}:${field}`, { node, field });
    }
  }
  const values = new Map();
  for (const value of style.semantic_fill_colors) {
    if (
      !object(value) ||
      Object.keys(value).length !== 3 ||
      !['node', 'field', 'rgb'].every((key) => own(value, key)) ||
      !uint(value.node) ||
      typeof value.field !== 'string' ||
      !own(slots, value.field) ||
      (value.rgb !== null && rgbCss(value.rgb) === null)
    )
      return fail();
    const key = `${value.node}:${value.field}`;
    if (!expected.has(key) || values.has(key)) return fail();
    if (
      value.rgb !== null &&
      !/^#[0-9a-f]{6}$/i.test(expected.get(key).node.raw[slots[value.field]])
    )
      return fail();
    values.set(key, value.rgb);
  }
  if (values.size !== expected.size) return fail();
  if (own(style, 'semantic_face_colors')) {
    const faces = [...expected].filter(([, entry]) => entry.field === 'winBrush.faceColor');
    if (style.semantic_face_colors.length !== faces.length) return fail();
    for (const face of style.semantic_face_colors) {
      if (values.get(`${face.node}:winBrush.faceColor`) !== face.rgb) return fail();
    }
  }
  const color = (node, field) => rgbCss(values.get(`${node.element_index}:${field}`));
  // The table writer can emit an opaque brush without an alpha attribute.
  // The shared drawing selector stays strict and the raw DTO stays intact.
  const profile = style.source_color_profile,
    minimal = nodes[0];
  const supportedMinimalProfile =
    isSourceColorProfile(profile) &&
    ((profile.id === 'hwpjs-authored-v1-rgb24' && profile.encoding === 'rgb24') ||
      (profile.id === 'hangul-10.0.0.5060-xml1.2' && profile.encoding === 'colorref24'));
  const rawFace = parseCharacterColor(minimal?.raw?.[0]);
  const expectedFace =
    rawFace === null
      ? null
      : profile?.encoding === 'colorref24'
        ? colorrefCss(rawFace)
        : rgbCss(rawFace);
  const ownWriterMinimalBrush =
    supportedMinimalProfile &&
    profile.verified === true &&
    style.unknown_attributes === 0 &&
    style.unknown_children === 0 &&
    report.header_and_sections === 1 &&
    report.master_pages === 0 &&
    report.other_attributes === 0 &&
    report.unknown_enums === 0 &&
    report.non_six_hex_colors === 0 &&
    report.direct_children === 1 &&
    report.color_count_mismatch === 0 &&
    Array.isArray(report.kind_counts) &&
    report.kind_counts.length === 5 &&
    report.kind_counts.every((n, i) => n === (i === 0 ? 1 : 0)) &&
    brush.part_item_index === 0 &&
    brush.direct_children === 1 &&
    brush.other_attributes === 0 &&
    Array.isArray(brush.child_counts) &&
    brush.child_counts.length === 3 &&
    brush.child_counts.every((n, i) => n === (i === 0 ? 1 : 0)) &&
    nodes.length === 1 &&
    minimal.kind === 'win_brush' &&
    minimal.parent_node_index === null &&
    minimal.direct_children === 0 &&
    minimal.recognized_children === 0 &&
    minimal.other_attributes === 0 &&
    minimal.unknown_enums === 0 &&
    minimal.non_six_hex_colors === 0 &&
    /^#[0-9a-f]{6}$/i.test(minimal.raw[0] ?? '') &&
    Array.isArray(style.semantic_face_colors) &&
    style.semantic_face_colors.length === 1 &&
    color(minimal, 'winBrush.faceColor') === expectedFace;
  const ownWriterMinimalSolid =
    ownWriterMinimalBrush &&
    report.attribute_bytes === 7 &&
    minimal.attribute_bytes === 7 &&
    minimal.raw.slice(1).every((value) => value === null) &&
    values.size === 1;
  const kind = minimal?.raw?.[2];
  const ownWriterMinimalHatch =
    ownWriterMinimalBrush &&
    profile.id === 'hwpjs-authored-v1-rgb24' &&
    DRAWING_PATTERN_KINDS.includes(kind) &&
    report.attribute_bytes === 14 + kind.length &&
    minimal.attribute_bytes === report.attribute_bytes &&
    minimal.raw.slice(3).every((value) => value === null) &&
    values.size === 2 &&
    /^#[0-9a-f]{6}$/i.test(minimal.raw[1] ?? '') &&
    color(minimal, 'winBrush.hatchColor') === rgbCss(parseCharacterColor(minimal.raw[1]));
  const linear = authoredOpaqueLinear(style, selected, color);
  return {
    state: 'ready',
    ...(linear && {
      selectGradient: (input) => (input === selected ? linear : selectedGradientSource(input)),
    }),
    project(source) {
      if (source.state === 'unavailable' && source.error === 'UnsupportedDrawingPatternFill') {
        if (ownWriterMinimalSolid)
          return { state: 'solid', color: color(minimal, 'winBrush.faceColor') };
        if (ownWriterMinimalHatch)
          return {
            state: 'pattern',
            background: color(minimal, 'winBrush.faceColor'),
            color: color(minimal, 'winBrush.hatchColor'),
            kind,
            rasterParity: 'unverified',
          };
      }
      if (source.state === 'solid' || source.state === 'pattern') {
        const node = nodes[0],
          face = color(node, 'winBrush.faceColor');
        if (face === null) return { state: 'unavailable', error: 'UnknownTableSemanticFillColor' };
        if (source.state === 'solid') return { ...source, color: face };
        const hatch = color(node, 'winBrush.hatchColor');
        return hatch === null
          ? { state: 'unavailable', error: 'UnknownTableSemanticFillColor' }
          : { ...source, background: face, color: hatch };
      }
      if (source.state !== 'gradient_source') return source;
      const colors = nodes
        .filter((node) => node.kind === 'color')
        .map((node) => color(node, 'color.value'));
      return colors.some((value) => value === null)
        ? { state: 'unavailable', error: 'UnknownTableSemanticFillColor' }
        : { ...source, colors };
    },
  };
}
