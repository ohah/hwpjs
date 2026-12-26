import { inlineInsertRecord } from './hwpx-inline-object-record.mjs';
import {
  checkedInlineObjectTarget,
  requireInlineObjectPlacement,
} from './hwpx-inline-object-placement.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';
import {
  backgroundImageWire,
  checkedBackgroundImage,
  checkedPageBorder,
  pageBorderWire,
} from './page-border.mjs';
import {
  checkedColumnWidths,
  checkedNumbering,
  checkedParagraphStyle,
  numberingWire,
  paragraphStyleWire,
} from './definition-insert.mjs';
import {
  checkedCrossReference,
  checkedDocumentInfo,
  checkedFieldTexts,
  checkedSectionSettings,
  checkedTabStop,
  crossReferenceWire,
  fieldTextsWire,
  sectionSettingsWire,
} from './document-properties.mjs';
import { checkedMasterPage } from './master-page-edit.mjs';
import { compositionFrames } from './character-composition-wire.mjs';

// Transport validation only. Native owns the document, its resources and history.
const encoder = new TextEncoder();
const maxSize = 0x7fffffff;
const drawings = [
  'rectangle',
  'ellipse',
  'line',
  'triangle',
  'diamond',
  'arc',
  'polygon',
  'curve',
  'textbox',
];
const quadrants = ['top-right', 'bottom-right', 'bottom-left', 'top-left'];
const maxPoints = 1024;
const pageAreas = ['header', 'footer'];
export const CONTROL_INSERT_KINDS = Object.freeze([
  ...drawings,
  ...pageAreas,
  'memo',
  'page-number',
  'new-number',
  'page-hiding',
  'caption',
  'click-field',
  'bookmark',
  'columns',
  'page-border',
  'page-area-pages',
  'paragraph-style',
  'numbering',
  'cell-picture',
  'tab-stop',
  'document-info',
  'section-settings',
  'section-break',
  'cross-reference',
  'result-field',
  'dutmal',
  'overlap',
  'field-texts',
  'recalculate',
  'master-page',
]);
export const RESULT_FIELDS = Object.freeze(['formula', 'doc-date']);
export const DUTMAL_ALIGNMENTS = Object.freeze([
  'justify',
  'left',
  'right',
  'center',
  'distribute',
  'distribute-space',
]);
export const PAGE_NUMBER_POSITIONS = Object.freeze([
  'none',
  'top-left',
  'top-center',
  'top-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
  'outside-top',
  'outside-bottom',
  'inside-top',
  'inside-bottom',
]);
export const PAGE_NUMBER_FORMATS = Object.freeze([
  'digit',
  'circled-digit',
  'roman-capital',
  'roman-small',
  'latin-capital',
  'latin-small',
  'hangul-syllable',
  'ideograph',
]);
// The end of the year 9999.
const maxTime = 253402300799999;

function integer(value, min, max) {
  if (!Number.isSafeInteger(value) || value < min || value > max || Object.is(value, -0))
    throw Error('InvalidControlInsertInteger');
  return value;
}
function record(input, required, optional = []) {
  if (!input || typeof input !== 'object') throw Error('InvalidControlInsertRequest');
  const own = Object.getOwnPropertyDescriptors(input);
  return inlineInsertRecord(input, [
    ...required,
    ...optional.filter((key) => Object.hasOwn(own, key)),
  ]);
}
function flag(value) {
  if (value === undefined) return false;
  if (typeof value !== 'boolean') throw Error('InvalidControlInsertRequest');
  return value;
}
const LOOKS = {
  lineStyle: ['none', 'solid', 'dash', 'dot', 'dash-dot', 'dash-dot-dot'],
  wrap: ['square', 'top-and-bottom', 'behind-text', 'in-front-of-text'],
  down: ['paper', 'page', 'para'],
  across: ['paper', 'page', 'column', 'para'],
  downFrom: ['top', 'center', 'bottom'],
  acrossFrom: ['left', 'center', 'right'],
};
/** The line and the inside of a drawing, and what its place is measured from. */
function checkedLook(input) {
  const look = { ...record(input, [], ['lineColor', 'lineWidth', 'fill', ...Object.keys(LOOKS)]) };
  for (const [key, value] of Object.entries(look))
    if (key in LOOKS) {
      if (!LOOKS[key].includes(value)) throw Error('InvalidControlInsertRequest');
    } else if (key !== 'fill' || value !== null)
      integer(value, 0, key === 'lineWidth' ? maxSize : 0xffffff);
  return look;
}
function checkedBox(input, kind) {
  const p = record(
    input,
    ['width', 'height'],
    ['x', 'y', 'inLine', 'rising', 'arrow', 'corner', 'quadrant', 'points', 'look'],
  );
  const least = kind === 'line' ? 0 : 1;
  const box = {
    width: integer(p.width, least, maxSize),
    height: integer(p.height, least, maxSize),
    x: integer(p.x ?? 0, -maxSize, maxSize),
    y: integer(p.y ?? 0, -maxSize, maxSize),
    inLine: flag(p.inLine),
    rising: flag(p.rising),
    ...(p.arrow !== undefined && { arrow: p.arrow }),
    ...(p.corner !== undefined && { corner: integer(p.corner, 0, 50) }),
    ...(p.quadrant !== undefined && { quadrant: p.quadrant }),
    ...(p.look !== undefined && { look: checkedLook(p.look) }),
  };
  if (kind === 'polygon' || kind === 'curve') box.points = checkedPoints(p.points, box);
  else if (p.points !== undefined) throw Error('InvalidControlInsertRequest');
  if (box.quadrant !== undefined && (kind !== 'arc' || !quadrants.includes(box.quadrant)))
    throw Error('InvalidControlInsertRequest');
  if (box.width === 0 && box.height === 0) throw Error('InvalidControlInsertSize');
  if (
    (box.arrow !== undefined &&
      (kind !== 'line' || !['none', 'start', 'end', 'both'].includes(box.arrow))) ||
    (box.corner && kind !== 'rectangle' && kind !== 'textbox')
  )
    throw Error('InvalidControlInsertRequest');
  if ((box.rising && kind !== 'line') || (box.inLine && (box.x !== 0 || box.y !== 0)))
    throw Error('InvalidControlInsertRequest');
  return box;
}
/** The points of a line drawn by hand reach every side of its box. */
function checkedPoints(input, { width, height }) {
  if (!Array.isArray(input) || input.length < 3) throw Error('InvalidControlInsertRequest');
  if (input.length > maxPoints) throw Error('LimitExceeded');
  const points = input.map((point) => {
    if (!Array.isArray(point) || point.length !== 2) throw Error('InvalidControlInsertRequest');
    return [integer(point[0], 0, width), integer(point[1], 0, height)];
  });
  for (const [axis, size] of [width, height].entries())
    if (![0, size].every((edge) => points.some((point) => point[axis] === edge)))
      throw Error('InvalidControlInsertSize');
  const last = points.at(-1);
  if (points.length === 3 && points[0][0] === last[0] && points[0][1] === last[1])
    throw Error('InvalidControlInsertRequest');
  return points;
}
function checkedArea(input) {
  const p = record(input, ['width', 'height'], ['pages']);
  const pages = p.pages ?? 'both';
  if (!['both', 'even', 'odd'].includes(pages)) throw Error('InvalidControlInsertRequest');
  return { width: integer(p.width, 1, maxSize), height: integer(p.height, 1, maxSize), pages };
}

/** A memo names its author and time. Without them it has no author and is made now. */
function checkedMemo(input) {
  const p = record(input, ['length'], ['author', 'created', 'offsetMinutes']);
  const author = p.author ?? '';
  // These signs divide the field command that keeps the name.
  // oxlint-disable-next-line no-control-regex
  if (typeof author !== 'string' || author.length > 80 || /[\u0000-\u001f/;\\]/.test(author))
    throw Error('InvalidMemoAuthor');
  const created = integer(p.created ?? Date.now(), 0, maxTime);
  return {
    length: integer(p.length, 1, maxSize),
    author,
    created,
    offsetMinutes: integer(
      p.offsetMinutes ?? (-new Date(created).getTimezoneOffset() || 0),
      -1440,
      1440,
    ),
  };
}

function checkedPageNumber(input) {
  const p = record(input, ['position'], ['format', 'dashes']);
  const format = p.format ?? 'digit';
  if (!PAGE_NUMBER_POSITIONS.includes(p.position) || !PAGE_NUMBER_FORMATS.includes(format))
    throw Error('InvalidControlInsertRequest');
  return { position: p.position, format, dashes: flag(p.dashes ?? true) };
}

function checkedNewNumber(input) {
  const p = record(input, ['number']);
  return { number: integer(p.number, 1, 0xffff) };
}

const pageParts = ['header', 'footer', 'masterPage', 'border', 'fill', 'pageNumber'];
function checkedPageHiding(input) {
  const p = record(input, [], pageParts);
  const hidden = Object.fromEntries(pageParts.map((part) => [part, flag(p[part])]));
  if (!Object.values(hidden).includes(true)) throw Error('InvalidControlInsertRequest');
  return hidden;
}

function checkedCaption(input) {
  const p = record(input, [], ['side']);
  const side = p.side ?? 'bottom';
  if (!['left', 'right', 'top', 'bottom'].includes(side))
    throw Error('InvalidControlInsertRequest');
  return { side };
}

function plain(value = '') {
  // oxlint-disable-next-line no-control-regex
  if (typeof value !== 'string' || !value.isWellFormed() || /[\u0000-\u001f]/.test(value))
    throw Error('InvalidControlInsertRequest');
  if (value.length > 1000) throw Error('LimitExceeded');
  return value;
}
function written(value) {
  if (!plain(value)) throw Error('InvalidControlInsertRequest');
  return value;
}
function checkedClickField(input) {
  const p = record(input, ['guide'], ['length', 'help', 'name']);
  const text = plain;
  const guide = written(p.guide);
  return {
    length: integer(p.length ?? 0, 0, maxSize),
    guide,
    help: text(p.help),
    name: text(p.name),
  };
}

/** A field whose text is the result of a calculation or a date. */
function checkedResultField(input) {
  const p = record(input, ['field', 'expression', 'text'], ['format']);
  const expression = written(p.expression);
  if (!RESULT_FIELDS.includes(p.field) || (expression[0] === '=') !== (p.field === 'formula'))
    throw Error('InvalidControlInsertRequest');
  return { field: p.field, expression, format: written(p.format ?? '%g,'), text: written(p.text) };
}
function checkedDutmal(input) {
  const p = record(input, ['main', 'sub'], ['position', 'alignment']);
  const { position = 'top', alignment = 'center' } = p;
  if (!['top', 'bottom'].includes(position) || !DUTMAL_ALIGNMENTS.includes(alignment))
    throw Error('InvalidControlInsertRequest');
  return { main: written(p.main), sub: written(p.sub), position, alignment };
}
/** Up to nine letters. The number of the frame is its place in `compositionFrames`. */
function checkedOverlap(input) {
  const p = record(input, ['text'], ['frame', 'size', 'stacked']);
  const text = written(p.text);
  if ([...text].length > 9) throw Error('LimitExceeded');
  return {
    text,
    frame: integer(p.frame ?? 0, 0, compositionFrames.length - 1),
    size: integer(p.size ?? 0, -9, 9),
    stacked: flag(p.stacked ?? true),
  };
}

function checkedBookmark(input) {
  const { name } = record(input, ['name']);
  const named = typeof name === 'string' && name.isWellFormed() && name.trim() !== '';
  // oxlint-disable-next-line no-control-regex
  if (!named || /[\u0000-\u001f]/.test(name)) throw Error('InvalidBookmarkName');
  if (name.length > 1000) throw Error('LimitExceeded');
  return { name };
}

/** The header or footer is that of a paragraph in `content.paragraphs`. */
function checkedPageAreaPages(input) {
  const p = record(input, ['paragraph', 'pages']);
  if (!['both', 'even', 'odd'].includes(p.pages)) throw Error('InvalidControlInsertRequest');
  return { paragraph: integer(p.paragraph, 0, 0xfffffffe), pages: p.pages };
}

function checkedColumns(input) {
  const p = record(input, ['count'], ['gap', 'line', 'widths']);
  const line = p.line ?? 'none';
  if (!['none', 'solid'].includes(line)) throw Error('InvalidControlInsertRequest');
  const count = integer(p.count, 1, 255);
  return {
    count,
    gap: integer(p.gap ?? 2268, 0, 0x7fff),
    line,
    ...(p.widths !== undefined && {
      widths: checkedColumnWidths(p.widths, count, { record, integer }),
    }),
  };
}

const ownFields = {
  memo: ['memo', checkedMemo],
  'page-number': ['pageNumber', checkedPageNumber],
  'new-number': ['newNumber', checkedNewNumber],
  'page-hiding': ['pageHiding', checkedPageHiding],
  caption: ['caption', checkedCaption],
  'click-field': ['clickField', checkedClickField],
  bookmark: ['bookmark', checkedBookmark],
  columns: ['columns', checkedColumns],
  'page-area-pages': ['pageAreaPages', checkedPageAreaPages],
  'page-border': ['pageBorder', (input) => checkedPageBorder(input, { record, integer, flag })],
  'paragraph-style': [
    'paragraphStyle',
    (input) => checkedParagraphStyle(input, { record, integer }),
  ],
  numbering: ['numbering', (input) => checkedNumbering(input, { record, integer })],
  'cell-picture': ['cellPicture', (input) => checkedBackgroundImage(input, { record })],
  'tab-stop': ['tabStop', (input) => checkedTabStop(input, { record, integer, flag })],
  'document-info': ['documentInfo', (input) => checkedDocumentInfo(input, { record, integer })],
  'section-settings': [
    'sectionSettings',
    (input) => checkedSectionSettings(input, { record, integer, flag }),
  ],
  'cross-reference': [
    'crossReference',
    (input) => checkedCrossReference(input, { record, integer, flag }),
  ],
  'result-field': ['resultField', checkedResultField],
  dutmal: ['dutmal', checkedDutmal],
  overlap: ['overlap', checkedOverlap],
  'field-texts': ['fieldTexts', (input) => checkedFieldTexts(input, { record, integer })],
  'master-page': ['masterPage', (input) => checkedMasterPage(input, { record, integer })],
};
const fieldOf = (kind) =>
  drawings.includes(kind) ? ['box', checkedBox] : (ownFields[kind] ?? ['area', checkedArea]);
const valueFields = ['box', 'area', ...Object.values(ownFields).map(([field]) => field)];

/**
 * A drawing takes a box, a header or footer its text area, a memo the text it is about, and a
 * page number its place on this page and the pages after it. A new number and hidden parts are
 * about the page of the place. A caption goes into the object at the place, and a click field around
 * text or, with length 0, around its guide. Columns change the definition that holds at the place.
 * A style and a numbering are definitions that the paragraph of the place takes. A cell picture
 * goes behind the cell that holds it. A section break takes no value: the paragraph of the place
 * begins the new section. Neither does a recalculation of the tables in the section of the place. A result field brings its text along.
 * Without resources, new text takes the style Hancom Office gives it.
 */
export function checkedControlInsertOptions(input) {
  const kind = Object.getOwnPropertyDescriptor(input ?? {}, 'kind')?.value;
  if (!CONTROL_INSERT_KINDS.includes(kind)) throw Error('InvalidControlInsertKind');
  if (kind === 'section-break' || kind === 'recalculate') return { ...record(input, ['kind']) };
  const [field, checked] = fieldOf(kind);
  const text = kind === 'textbox' || ['area', 'memo', 'caption'].includes(field);
  const p = record(input, ['kind', field], text ? ['resources'] : []);
  const values = { [field]: checked(p[field], kind) };
  if (p.resources === undefined) return { kind, ...values };
  const r = inlineInsertRecord(p.resources, ['paragraph', 'character', 'style']);
  return {
    kind,
    ...values,
    resources: {
      paragraph: integer(r.paragraph, 0, 0xffffffff),
      character: integer(r.character, 0, 0xffffffff),
      style: integer(r.style, 0, 0xffffffff),
    },
  };
}
const name = (value) => value.replaceAll('-', '_');
function wire({
  box,
  memo,
  pageNumber,
  newNumber,
  pageHiding,
  clickField,
  pageBorder,
  pageAreaPages,
  cellPicture,
  tabStop,
  documentInfo,
  sectionSettings,
  crossReference,
  resultField,
  dutmal,
  fieldTexts,
  masterPage,
  ...rest
}) {
  if (rest.kind === 'section-break') return { ...rest, kind: name(rest.kind) };
  if (fieldTexts) return { ...rest, kind: name(rest.kind), field_texts: fieldTexts };
  if (masterPage) return { ...rest, kind: name(rest.kind), master_page: masterPage };
  if (tabStop) {
    const { autoLeft, autoRight, ...tab_stop } = tabStop;
    if (tab_stop.stops) Object.assign(tab_stop, { auto_left: autoLeft, auto_right: autoRight });
    return { ...rest, kind: name(rest.kind), tab_stop };
  }
  if (documentInfo) return { ...rest, kind: name(rest.kind), document_info: documentInfo };
  if (sectionSettings)
    return {
      ...rest,
      kind: name(rest.kind),
      section_settings: sectionSettingsWire(sectionSettings),
    };
  if (crossReference)
    return { ...rest, kind: name(rest.kind), ...crossReferenceWire(crossReference) };
  if (resultField)
    return {
      ...rest,
      kind: name(rest.kind),
      result_field: { ...resultField, field: name(resultField.field) },
    };
  if (dutmal) return { ...rest, dutmal: { ...dutmal, alignment: name(dutmal.alignment) } };
  if (cellPicture !== undefined)
    return { ...rest, kind: name(rest.kind), cell_picture: backgroundImageWire(cellPicture) };
  if (pageAreaPages) return { ...rest, kind: name(rest.kind), page_area_pages: pageAreaPages };
  if (rest.paragraphStyle) {
    const { paragraphStyle, ...others } = rest;
    return {
      ...others,
      kind: name(rest.kind),
      paragraph_style: paragraphStyleWire(paragraphStyle),
    };
  }
  if (rest.numbering) return { ...rest, numbering: numberingWire(rest.numbering) };
  if (pageBorder)
    return { ...rest, kind: name(rest.kind), page_border: pageBorderWire(pageBorder) };
  if (clickField) return { ...rest, kind: name(rest.kind), click_field: clickField };
  if (newNumber) return { ...rest, kind: name(rest.kind), new_number: newNumber };
  if (pageHiding) {
    const { masterPage, pageNumber: number, ...parts } = pageHiding;
    return {
      ...rest,
      kind: name(rest.kind),
      page_hiding: { ...parts, master_page: masterPage, page_number: number },
    };
  }
  if (pageNumber) {
    return {
      ...rest,
      kind: name(rest.kind),
      page_number: {
        position: name(pageNumber.position),
        format: name(pageNumber.format),
        dashes: pageNumber.dashes,
      },
    };
  }
  if (memo) {
    const { offsetMinutes, ...values } = memo;
    return { ...rest, memo: { ...values, offset_minutes: offsetMinutes } };
  }
  if (!box) return rest;
  const { inLine, quadrant, look, ...values } = box;
  return {
    ...rest,
    box: {
      ...values,
      in_line: inLine,
      ...(quadrant && { quadrant: name(quadrant) }),
      ...(look && {
        look: Object.fromEntries(
          Object.entries(look).map(([key, value]) => [
            key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`),
            typeof value === 'string' ? name(value) : value,
          ]),
        ),
      }),
    },
  };
}

/** The place in `content.paragraphs`, or null when the drawing holds no text. */
export function checkedControlCaret(input) {
  if (input === null) return null;
  const p = inlineInsertRecord(input, ['section', 'paragraph']);
  return {
    section: integer(p.section, 0, 0xffffffff),
    paragraph: integer(p.paragraph, 0, 0xffffffff),
  };
}

function place(result, memory, output, read) {
  let completed = result;
  try {
    if (result.application === 'applied') {
      const value = JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(
          memory.copy(output.pointer(), output.length()),
        ),
      );
      if (value?.schemaVersion !== 1) throw Error('InvalidControlInsertResult');
      completed = { ...result, controlCaret: checkedControlCaret(read(value)) };
    }
  } catch (error) {
    completed = { ...result, error: error.message, refreshRequired: true };
  } finally {
    try {
      output.free();
    } catch (error) {
      completed = { ...completed, cleanupError: error.message, refreshRequired: true };
    }
  }
  return completed;
}

export function createHwpxControlInsertApi({ wasm, memory, check }) {
  function available() {
    check();
    try {
      return (
        typeof wasm.hwpx_edit_insert_control === 'function' &&
        typeof wasm.hwpx_edit_control_insert_version === 'function' &&
        wasm.hwpx_edit_control_insert_version() === 1
      );
    } catch {
      return false;
    }
  }
  return {
    supportsControlInsertionAbi: available,
    insertControl(input) {
      check();
      const { target, ...options } = record(
        input,
        ['target', 'kind'],
        [...valueFields, 'resources'],
      );
      const owned = checkedInlineObjectTarget(target);
      if (!owned.owner) throw Error('InvalidControlInsertOwner');
      const request = { target: owned, ...wire(checkedControlInsertOptions(options)) };
      // Native counts paragraphs from one.
      if (request.field_texts) request.field_texts = fieldTextsWire(request.field_texts, 1);
      if (request.reference?.paragraph) {
        const { section, paragraph } = request.reference.paragraph;
        request.reference = {
          ...request.reference,
          paragraph: { section, paragraph: paragraph + 1 },
        };
      }
      if (request.page_area_pages)
        request.page_area_pages = {
          ...request.page_area_pages,
          paragraph: request.page_area_pages.paragraph + 1,
        };
      if (!available()) throw Error('ControlInsertionUnavailable');
      requireInlineObjectPlacement(wasm, request);
      const bytes = encoder.encode(JSON.stringify(request));
      // A picture of 8 MiB takes a third more as text.
      if (bytes.length > 12 * 1024 * 1024) throw Error('LimitExceeded');
      return place(
        applyNativeEdit(
          memory,
          bytes,
          (ptr, size) => wasm.hwpx_edit_insert_control(ptr, size),
          'InvalidControlInsertResult',
        ),
        memory,
        {
          pointer: wasm.hwpx_edit_output_ptr,
          length: wasm.hwpx_edit_output_len,
          free: wasm.hwpx_edit_output_free,
        },
        // Native counts paragraphs from one.
        ({ caret }) => caret && { section: caret.section, paragraph: caret.paragraph - 1 },
      );
    },
  };
}

export function createHwp5ControlInsertApi({ wasm, memory, check, ready, available, encode }) {
  function supported() {
    check();
    return (
      available() &&
      typeof wasm.hwp5_edit_insert_control === 'function' &&
      typeof wasm.hwp5_edit_control_insert_version === 'function' &&
      wasm.hwp5_edit_control_insert_version() === 1
    );
  }
  return {
    supportsControlInsertionAbi: supported,
    insertControl(input) {
      ready();
      if (!supported()) throw Error('ControlInsertionUnavailable');
      const { reference, start, ...options } = record(
        input,
        ['reference', 'start', 'kind'],
        [...valueFields, 'resources'],
      );
      const refBytes = encode(reference);
      if (!['original', 'generated'].includes(reference.kind))
        throw Error('UnsupportedControlInsertOwner');
      if (options.kind === 'master-page' && typeof wasm.hwp5_edit_master_page_lines !== 'function')
        throw Error('MasterPageEditUnavailable');
      const request = {
        start: integer(start, 0, 0xffffffff),
        ...wire(checkedControlInsertOptions(options)),
      };
      if (request.field_texts) request.field_texts = fieldTextsWire(request.field_texts, 0);
      const bytes = encoder.encode(JSON.stringify(request));
      let outcome;
      try {
        return memory.withBytes(refBytes, (refPtr, refSize) => {
          outcome = place(
            applyNativeEdit(
              memory,
              bytes,
              (ptr, size) => wasm.hwp5_edit_insert_control(refPtr, refSize, ptr, size),
              'InvalidControlInsertResult',
            ),
            memory,
            {
              pointer: wasm.hwp5_edit_output_ptr,
              length: wasm.hwp5_edit_output_len,
              free: wasm.hwp5_edit_output_free,
            },
            ({ section, paragraph }) => (paragraph === null ? null : { section, paragraph }),
          );
          return outcome;
        });
      } catch (error) {
        if (!outcome) throw error;
        return { ...outcome, cleanupError: error?.message || String(error), refreshRequired: true };
      }
    },
  };
}
