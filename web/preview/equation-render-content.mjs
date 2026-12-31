import { measureEquationRequests } from './equation-font-measure.mjs';
import { equationDisplayStyle } from './equation-display-style.mjs';
import {
  collapsedEquationLayout,
  fitEquationFrame,
  storedEquationFrame,
} from './equation-frame.mjs';

// In em, from the same boxes as the widths of the letters in equation-font-metrics.mjs. A fraction of
// two digits is 2.3 high with its bar 0.37 above the baseline.
const options = {
  fraction: { padding: 0.3, gap: 0.125, rule_thickness: 0.05, axis: 0.368 },
  script: { gap: 0.04, superscript_shift: 0.468, subscript_shift: 0.259, clearance: 0 },
  normal_space: 0.25,
  thin_space: 0.125,
};
const radical = { hook_width: 0.77, gap: 0.07, padding: 0.24, thickness: 0.05 };
const grid = { column_gap: 0.48, row_gap: 0.05, padding: 0.06, thickness: 0.05, axis: 0.368 };
const delimiters = { width: 0.39, gap: 0.05, thickness: 0.05 };
const decoration = { gap: 0.17, height: 0.25, thickness: 0.05 };
const integral = { width: 0.75, height: 1.8, gap: 0.05, thickness: 0.05 };
const limit = { gap: 0.2 };
export const EQUATION_PREVIEW_MAX_PLANS = 4096;
let context;
function hostContext() {
  if (!context) {
    if (typeof OffscreenCanvas !== 'function')
      throw new Error('EquationFontMeasurementUnavailable');
    context = new OffscreenCanvas(1, 1).getContext('2d');
    if (!context) throw new Error('EquationFontMeasurementUnavailable');
  }
  return context;
}
/** What an equation measures, in pixels, before it is put into the box of the file. */
function layoutPlannedEquation(editor, value, cached, family, getContext) {
  const { plan } = cached;
  // Keep the label and source range actually handed to the font
  // measurer. Equal-length commands can have different ink.
  if (plan.inline_print_ink)
    cached.measuredLabels = plan.requests.map(
      ({ node, text, role, source_start: start, source_end: end }) => ({
        node,
        text,
        role,
        start,
        end,
      }),
    );
  const values = measureEquationRequests(getContext(), plan.requests, family);
  const layoutOptions = { ...options };
  if (plan.script_edges === true)
    layoutOptions.script = {
      ...options.script,
      superscript_bottom: 0.377,
      subscript_top: 0.3,
    };
  if (plan.radical_layout === true) layoutOptions.radical = radical;
  if (plan.grid_layout === true) layoutOptions.grid = grid;
  if (plan.pile_layout === true) layoutOptions.grid = { ...grid, minimum_row_height: 1 };
  if (plan.matrix_delimiters === true) layoutOptions.delimiters = delimiters;
  if (plan.decoration_layout === true) layoutOptions.decoration = decoration;
  if (plan.integral_layout === true) layoutOptions.integral = integral;
  if (plan.limit_layout === true) layoutOptions.limit = limit;
  const measurements = values.map(({ request, box }) => ({ request, box }));
  const layout = editor.layoutEquation(value, cached.settings, measurements, layoutOptions);
  return {
    ...layout,
    glyphs: layout.glyphs?.map((glyph) => {
      const value = values[glyph.request];
      return value?.space === undefined
        ? glyph
        : { ...glyph, width: value.box.width, space: value.space };
    }),
  };
}

const UNITS = 75;
/**
 * The box that a new script needs, in HWPUNIT, with the baseline in percent of its height. Hancom
 * Office gives an equation the size of its content. Null for what cannot be laid out.
 */
export function equationBox(editor, { script, font, baseUnit }, getContext = hostContext) {
  const { settings, family } = equationDisplayStyle({ font, base_unit: String(baseUnit) });
  const cached = { settings, plan: editor.measureEquation(script, settings) };
  if (!cached.plan.ready) return null;
  const { width, ascent, descent } = layoutPlannedEquation(
    editor,
    script,
    cached,
    family,
    getContext,
  ).box;
  const height = Math.round((ascent + descent) * UNITS);
  if (!(width > 0) || height < 1) return null;
  return {
    width: Math.max(1, Math.round(width * UNITS)),
    height,
    baseLine: Math.max(1, Math.min(99, Math.round((ascent / (ascent + descent)) * 100))),
  };
}

export function attachEquationRendering(
  editor,
  content,
  available,
  getContext = hostContext,
  sourceStyles = false,
) {
  content.equationPaintAvailable = available;
  content.equationSourceStylesAvailable = sourceStyles;
  content.equationPaintErrors = [];
  content.equationPaintWarnings = [];
  for (const paragraph of content.paragraphs) paragraph.equationPaint = [];
  if (!available) return content;
  let count = 0,
    addresses = 0,
    bytes = 0,
    requests = 0;
  const encoder = new TextEncoder();
  const snapshots = new Map();
  const styles = new Map();
  const layouts = new Map();
  for (const paragraph of content.paragraphs)
    for (const anchor of paragraph.equations ?? []) {
      const { section } = paragraph,
        { node, unit } = anchor;
      try {
        if (++addresses > 65536) throw new Error('EquationPreviewLimitExceeded');
        if (!snapshots.has(section))
          snapshots.set(
            section,
            new Map(editor.equationScripts(section).rows.map((row) => [row.source.node, row])),
          );
        if (sourceStyles && !styles.has(section))
          styles.set(
            section,
            new Map(editor.equationStyles(section).map((row) => [row.node, row])),
          );
        const row = snapshots.get(section).get(node);
        if (!row || row.source.issue !== null || typeof row.value !== 'string')
          throw new Error('EquationScriptUnavailable');
        const style = sourceStyles ? styles.get(section).get(node) : null;
        if (sourceStyles && !style) throw new Error('EquationStyleUnavailable');
        const { settings, family, color, sourceStyle } = equationDisplayStyle(style);
        bytes += encoder.encode(row.value).length;
        if (bytes > 1024 * 1024) throw new Error('EquationPreviewLimitExceeded');
        const key = JSON.stringify([row.value, settings, family]);
        let cached = layouts.get(key);
        if (!cached) {
          if (++count > EQUATION_PREVIEW_MAX_PLANS) throw new Error('EquationPreviewLimitExceeded');
          cached = {
            plan: editor.measureEquation(row.value, { ...settings, includeInlinePrintInk: true }),
            settings,
          };
          layouts.set(key, cached);
          const { blockers } = cached.plan;
          const open =
            cached.plan.open_group_recovery === true &&
            blockers?.length &&
            blockers.every((b) => b.kind === 'unclosed_group');
          const delimiters =
            cached.plan.delimiter_preview === true &&
            blockers?.length &&
            blockers.every(
              (b) =>
                b.kind === 'unclosed_group' ||
                b.kind === 'unmatched_delimiter' ||
                (b.kind === 'unsupported_command' &&
                  ['left_delimiter', 'right_delimiter'].includes(b.command_family)),
            );
          if (!cached.plan.ready && (open || delimiters)) {
            if (++count > EQUATION_PREVIEW_MAX_PLANS) {
              cached.error = 'EquationPreviewLimitExceeded';
              throw new Error(cached.error);
            }
            cached.settings = {
              ...settings,
              ...(open ? { allow_unclosed_groups: true } : {}),
              ...(delimiters ? { allow_delimiter_preview: true } : {}),
            };
            try {
              cached.plan = editor.measureEquation(row.value, {
                ...cached.settings,
                includeInlinePrintInk: true,
              });
            } catch (error) {
              cached.error = error.message;
              throw error;
            }
          }
        }
        if (cached.error) throw new Error(cached.error);
        const plan = cached.plan;
        if (!plan.ready) {
          content.equationPaintErrors.push({
            section,
            node,
            error: 'UnsupportedEquationLayout',
            blockers: plan.blockers,
          });
          continue;
        }
        requests += plan.requests.length;
        if (requests > 65536) throw new Error('EquationPreviewLimitExceeded');
        cached.layout ??= layoutPlannedEquation(editor, row.value, cached, family, getContext);
        paragraph.equationPaint.push({
          node,
          unit,
          family,
          color,
          sourceStyle,
          // The same script can occur in two frames with different line spacing.
          ...(style?.affect_line_spacing === true ? { affectLineSpacing: true } : {}),
          plan,
          // A floating equation is put into its frame where it is placed.
          layout: paragraph.floatingEquationFrames?.some((frame) => frame.node === node)
            ? cached.layout
            : fitEquationFrame(cached.layout, storedEquationFrame(style)),
          ...(cached.measuredLabels ? { measuredLabels: cached.measuredLabels } : {}),
        });
        if (plan.recovered_delimiter)
          content.equationPaintWarnings.push({
            section,
            node,
            warning: 'EquationDelimiterPreview',
            correction: plan.recovered_delimiter,
            diagnostics: plan.recovery_diagnostics,
          });
        else if (plan.recovered_open_groups > 0)
          content.equationPaintWarnings.push({
            section,
            node,
            warning: 'UnclosedEquationGroupAtEnd',
            recoveredOpenGroups: plan.recovered_open_groups,
            diagnostics: plan.recovery_diagnostics,
          });
      } catch (error) {
        content.equationPaintErrors.push({ section, node, error: error.message });
      }
    }
  for (const paragraph of content.paragraphs) {
    const paints = paragraph.equationPaint;
    if (paints.length < 2 || paragraph.floatingEquationFrames?.length) continue;
    // Check the successor first. Never suppress two frames in a row.
    for (let i = paints.length - 1; i > 0; i--) {
      const first = paints[i - 1];
      const layout = collapsedEquationLayout(first, paints[i]);
      if (layout) first.layout = layout;
    }
  }
  return content;
}

export function equationPaintAt(paragraph, unit) {
  if (paragraph?.text?.[unit] !== '\ufffc') return null;
  const rows = paragraph.equationPaint?.filter((row) => row.unit === unit) ?? [];
  return rows.length === 1 ? rows[0] : null;
}
