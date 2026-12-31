import { inlineHwpxFormTextIndex } from './hwpx-form-inline.mjs';
import { inlineCheckBoxIndex, checkBoxPositionKey } from './checkbox-inline-layout.mjs';
import {
  choiceCaptionOutside,
  choiceCaptionText,
  FORM_CHOICE_GAP,
  FORM_CHOICE_SIZE,
  FORM_COMBO_TEXT_CUT,
  FORM_TEXT_CLIP,
  FORM_TEXT_LEFT,
} from './form-face-geometry.mjs';
import { formPositionKey, inlineHwp5FormIndex } from './hwp5-form-inline.mjs';
import { inlinePictureRowPlacement } from './inline-picture-row-placement.mjs';
import { printBoundsContain } from './print-page-scene.mjs';
import { createProjectionPairIndex } from './projection-pair-index.mjs';

function printHwp5CheckBoxSources(content) {
  const forms = content.hwp5Forms ?? [];
  const error = () => Error('PrintObjectCoverageUnverified:hwp5Forms');
  const sources = new Map();
  if (content.hwp5FormErrors?.length || content.hwp5FormPropertyErrors?.length) throw error();
  if (!forms.length) return sources;
  if (content.format !== 'hwp5') throw error();
  const previews = inlineHwp5FormIndex(content, { deferComboMeasurement: true });
  if (previews.unavailable.length || previews.size !== forms.length) throw error();
  const flows = createProjectionPairIndex(
    content.currentParagraphFlows ?? [],
    'section',
    'paragraph',
  );
  const formNodes = new Set();
  for (const form of forms) {
    const key = formPositionKey(form.section, form.paragraph, form.anchorUnit);
    const node = `${form.section}:${form.formNode}`;
    const host = flows.find(form.section, form.paragraph);
    const preview = previews.get(key);
    const fields = form.properties?.fields ?? [];
    const kind = form.source?.kind;
    const button = kind === 'push_button';
    const textField = kind === 'combo_box' || kind === 'edit';
    if (
      sources.has(key) ||
      formNodes.has(node) ||
      !['check_box', 'radio_button', 'push_button', 'combo_box', 'edit'].includes(kind) ||
      (form.source.kind === 'radio_button' &&
        !fields.some(
          ({ field, kind, units }) =>
            field === 'radio_group_name' && kind === 'wstring' && units.length === 0,
        )) ||
      (textField ? preview?.form.source !== form.source : preview?.form !== form) ||
      (!button &&
        !textField &&
        (preview.checkBox?.triState !== false ||
          !['CHECKED', 'UNCHECKED'].includes(preview.checkBox.state))) ||
      (preview.sourceAutoSize && (kind !== 'combo_box' || !preview.label.trim())) ||
      !preview.drawFrame ||
      (!textField && !preview.label.trim()) ||
      (textField && (preview.multiline || preview.wordWrap)) ||
      form.properties.deferred_nodes !== 0 ||
      !fields.some(
        ({ field, kind, units }) =>
          field === 'printable' && kind === 'boolean' && units.length === 1 && units[0] === 49,
      ) ||
      !fields.some(
        ({ field, kind, units }) =>
          field === 'border_type' &&
          kind === 'integer' &&
          units.length === 1 &&
          units[0] === (textField ? 53 : button ? 52 : 48),
      ) ||
      !fields.some(
        ({ field, kind, units }) => field === 'command' && kind === 'wstring' && units.length === 0,
      ) ||
      host.count !== 1 ||
      host.first.host !== 'body' ||
      host.first.top_level !== true ||
      host.first.source_node !== form.source.paragraph_node
    )
      throw error();
    sources.set(key, { ...preview, form });
    formNodes.add(node);
  }
  return sources;
}

export function printCheckBoxSources(content) {
  if (content.format === 'hwp5') return printHwp5CheckBoxSources(content);
  const sites = content.hwpxFormSites ?? [];
  const rows = [
    ...(content.checkBoxes ?? []),
    ...(content.formButtons ?? []),
    ...(content.formTexts ?? []),
  ];
  const error = () => Error('PrintObjectCoverageUnverified:checkBoxes');
  const sources = new Map();
  if (sites.length !== rows.length) throw error();
  if (!rows.length) return sources;
  if (content.format !== 'hwpx' || content.checkBoxStateAvailable !== true) throw error();
  const previews = inlineCheckBoxIndex(content);
  const fields = inlineHwpxFormTextIndex(content);
  if (previews.unavailable.length || fields.unavailable.length) throw error();
  const flows = createProjectionPairIndex(content.paragraphFlows ?? [], 'section', 'paragraph');
  const owners = new Map(rows.map((row) => [`${row.section}:${row.formNode}`, row]));
  if (owners.size !== rows.length) throw error();
  for (const { section, paragraph, site } of sites) {
    const { formNode, anchorUnit } = site;
    const row = owners.get(`${section}:${formNode}`);
    const key = checkBoxPositionKey(section, paragraph, anchorUnit);
    const host = flows.find(section, paragraph);
    const button = site.kind === 'button';
    const textField = site.kind === 'edit_box' || site.kind === 'combo_box';
    const preview = button || textField ? fields.get(key) : previews.get(key);
    if (
      !row ||
      sources.has(key) ||
      !['check_button', 'radio_button', 'button', 'edit_box', 'combo_box'].includes(site.kind) ||
      site.state !== 'located' ||
      site.paragraph !== paragraph + 1 ||
      row.kind !== site.kind ||
      row.paragraph !== paragraph ||
      row.anchorUnit !== anchorUnit ||
      row.siteState !== site.state ||
      row.error ||
      row.layoutError ||
      row.sourceLayout?.formNode !== formNode ||
      row.sourceLayout?.kind !== site.kind ||
      row.sourceAttrs?.kind !== site.kind ||
      row.sourceAttrs.booleans?.printable !== true ||
      row.sourceAttrs.booleans.drawFrame !== true ||
      (button && preview?.pushButtonOwner !== row) ||
      (textField && !supportedHwpxTextField(row, preview)) ||
      (!button && !textField && !supportedHwpxChoice(row, preview)) ||
      row.sourceAttrs.strings?.command !== '' ||
      host.count !== 1 ||
      host.first.host !== 'body' ||
      host.first.top_level !== true
    )
      throw error();
    sources.set(key, { ...preview, form: row });
  }
  return sources;
}

function supportedHwpxChoice(row, preview) {
  return (
    row.sourceAttrs.booleans.triState === false &&
    row.sourceAttrs.integers?.borderTypeIDRef === 0 &&
    (row.kind !== 'radio_button' || row.sourceAttrs.strings?.radioGroupName === '') &&
    row.sourceAttrs.strings?.value === row.state &&
    row.sourceAttrs.strings.caption === row.caption &&
    ['CHECKED', 'UNCHECKED'].includes(row.state) &&
    row.backStyle === 'OPAQUE' &&
    row.caption?.trim() &&
    !/[\r\n\t]/u.test(row.caption) &&
    preview?.checkBox === row
  );
}

function supportedHwpxTextField(row, preview) {
  return (
    (row.sourceLayout.character?.auto_size === false ||
      (row.sourceLayout.character?.auto_size === true &&
        row.kind === 'combo_box' &&
        row.staticComboDefault === true &&
        row.editable === false)) &&
    row.sourceLayout.character.word_wrap === false &&
    row.sourceAttrs.integers?.borderTypeIDRef === 5 &&
    (row.kind === 'combo_box'
      ? row.sourceAttrs.booleans.editEnable === true && row.sourceAttrs.strings.selectedValue === ''
      : row.sourceAttrs.booleans.multiLine === false &&
        row.sourceAttrs.booleans.numOnly === false &&
        row.sourceAttrs.strings.passwordChar === '') &&
    preview?.form.source === row.sourceAttrs &&
    preview.label === row.caption &&
    !preview.multiline &&
    !preview.wordWrap
  );
}

export function indexPrintCheckBoxes(pages, content, rows, inlineForms) {
  const byPage = pages.map(() => new Map());
  const sources = printCheckBoxSources(content);
  if (!sources.size) return byPage;
  const hosts = new Map();
  for (const [index, row] of rows.entries()) {
    if (row.kind !== 'text') continue;
    const key = `${row.section}:${row.paragraph}`;
    hosts.set(key, hosts.has(key) ? null : { row, index });
  }
  for (const [key, source] of sources) {
    const form = inlineForms.get(key);
    const { section, paragraph, anchorUnit } = source.form;
    const host = hosts.get(`${section}:${paragraph}`);
    const row = host?.row;
    const sheet = pages[row?.pageOrdinal];
    const error = () => Error(`PrintCheckBoxPaintIncomplete:${key}`);
    if (
      !matchesPrintFormOwner(form, source.form) ||
      !host ||
      sheet?.ordinal !== row.pageOrdinal ||
      sheet.section !== section ||
      row.transform !== undefined ||
      row.pageClip !== undefined ||
      row.text?.[anchorUnit - row.startUnit] !== '\ufffc' ||
      !matchesPrintFormDimensions(form, source) ||
      form.font !== source.font ||
      form.checkBox?.state !== source.checkBox?.state ||
      form.label !== source.label
    )
      throw error();
    const placement = inlinePictureRowPlacement({ ...form, picture: source.form }, row, host.index);
    const at = row.boundaries?.findIndex((boundary) => boundary.unit === anchorUnit);
    if (
      placement.state !== 'placed' ||
      Math.abs(row.boundaries[at + 1].x - row.boundaries[at].x - form.width) > 1e-7
    )
      throw error();
    const { x, y, width, height } = placement.rectangle;
    if (!printBoundsContain(sheet, x, y, x + width, y + height)) throw error();
    byPage[sheet.ordinal].set(key, { form, row, x, y, width, height });
  }
  return byPage;
}

function matchesPrintFormDimensions(form, source) {
  if (source.sourceAutoSize === true)
    return (
      form.sourceAutoSize === true &&
      form.autoSizeOwner === source.form &&
      form.frameBasis === 'current-autosize-measurement' &&
      form.storedFrame?.width === source.width &&
      form.storedFrame?.height === source.height
    );
  return form.width === source.width && form.height === source.height;
}

function matchesPrintFormOwner(preview, source) {
  if (
    preview?.form === source ||
    preview?.checkBox === source ||
    preview?.pushButtonOwner === source
  )
    return true;
  if (source.kind === 'edit_box' || source.kind === 'combo_box')
    return (
      preview?.form.source === source.sourceAttrs &&
      preview.form.sourceLayout === source.sourceLayout &&
      preview.form.formNode === source.formNode
    );
  return (
    ['edit', 'combo_box'].includes(source.source?.kind) &&
    preview?.form.source === source.source &&
    preview.form.anchor === source.anchor &&
    preview.form.properties === source.properties
  );
}

export function assertPrintFormCaption(ctx, { form, width, height }, key) {
  ctx.save();
  try {
    ctx.font = form.font;
    ctx.textBaseline = 'middle';
    const choice = form.checkBox;
    const button = form.form?.source.kind === 'push_button';
    const combo = form.form?.source.kind === 'combo_box';
    const label = choice?.caption != null ? choiceCaptionText(choice.caption) : form.label;
    if (!label) return;
    ctx.textAlign = button ? 'center' : 'left';
    const x = choice
      ? Math.min(FORM_CHOICE_SIZE, width, height) + FORM_CHOICE_GAP
      : button
        ? width / 2
        : (form.textOffset ?? FORM_TEXT_LEFT);
    if (choice && choiceCaptionOutside(ctx, label, x, width)) return;
    const caption = ctx.measureText(label);
    const inset = choice ? 0 : FORM_TEXT_CLIP;
    const clipWidth = width - (combo ? FORM_COMBO_TEXT_CUT : 2 * inset);
    if (
      !printBoundsContain(
        { x: inset, y: 0, width: clipWidth, height },
        x - caption.actualBoundingBoxLeft,
        height / 2 - caption.actualBoundingBoxAscent,
        x + caption.actualBoundingBoxRight,
        height / 2 + caption.actualBoundingBoxDescent,
      )
    )
      throw Error(`PrintCheckBoxCaptionOutsideFrame:${key}`);
  } finally {
    ctx.restore();
  }
}
