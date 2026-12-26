// What a file says about itself, the settings of a section and references to other places.
// Transport validation only. Native owns the document.
const texts = ['title', 'subject', 'author', 'keywords', 'description'];
const parts = ['header', 'footer', 'masterPage', 'border', 'fill', 'pageNumber'];
const objects = ['table', 'picture', 'equation', 'footnote', 'endnote', 'outline', 'bookmark'];
const contents = ['page', 'number', 'text', 'position'];
// The end of the year 9999.
const maxTime = 253402300799999;
const invalid = () => Error('InvalidControlInsertRequest');

/** What is left out stays as it is. An empty text takes the value away. */
export function checkedDocumentInfo(input, { record, integer }) {
  const p = record(input, [], [...texts, 'created']);
  const info = {};
  for (const key of texts) {
    if (p[key] === undefined) continue;
    const value = p[key];
    if (typeof value !== 'string' || !value.isWellFormed()) throw invalid();
    if (value.length > 4000) throw Error('LimitExceeded');
    // oxlint-disable-next-line no-control-regex
    if ((key === 'description' ? /[\u0000-\u0009\u000b-\u001f]/ : /[\u0000-\u001f]/).test(value))
      throw invalid();
    info[key] = value;
  }
  if (p.created !== undefined) info.created = integer(p.created, 0, maxTime);
  if (!Object.keys(info).length) throw invalid();
  return info;
}

/** A page start of 0 counts on from the page before the section. */
export function checkedSectionSettings(input, { record, integer, flag }) {
  const p = record(input, [], ['pageStart', 'hideFirst', 'hideEmptyLine', 'outline']);
  const settings = {};
  if (p.pageStart !== undefined) settings.pageStart = integer(p.pageStart, 0, 0xffff);
  if (p.hideFirst !== undefined) {
    const hidden = record(p.hideFirst, [], parts);
    settings.hideFirst = Object.fromEntries(parts.map((part) => [part, flag(hidden[part])]));
  }
  if (p.hideEmptyLine !== undefined) settings.hideEmptyLine = flag(p.hideEmptyLine);
  if (p.outline !== undefined) settings.outline = integer(p.outline, 1, 0xffff);
  if (!Object.keys(settings).length) throw invalid();
  return settings;
}
export function sectionSettingsWire({ pageStart, hideFirst, hideEmptyLine, outline }) {
  const { masterPage, pageNumber, ...others } = hideFirst ?? {};
  return {
    ...(pageStart !== undefined && { page_start: pageStart }),
    ...(hideFirst && {
      hide_first: { ...others, master_page: masterPage, page_number: pageNumber },
    }),
    ...(hideEmptyLine !== undefined && { hide_empty_line: hideEmptyLine }),
    ...(outline !== undefined && { outline }),
  };
}

/** A bookmark goes by its name, and the others by their number. */
export function checkedCrossReference(input, { record, integer, flag }) {
  const p = record(input, ['object', 'text'], ['content', 'id', 'name', 'link', 'paragraph']);
  const content = p.content ?? 'number';
  if (!objects.includes(p.object) || !contents.includes(content)) throw invalid();
  // oxlint-disable-next-line no-control-regex
  const controls = /[\u0000-\u001f]/;
  for (const value of [p.text, p.name ?? 'name'])
    if (typeof value !== 'string' || !value.isWellFormed() || !value || controls.test(value))
      throw invalid();
  if (p.text.length > 1000 || (p.name?.length ?? 0) > 1000) throw Error('LimitExceeded');
  const named = p.object === 'bookmark';
  // This sign divides the command that holds the name.
  const placed = p.paragraph !== undefined;
  if (named !== (p.name !== undefined) || p.name?.includes(';')) throw invalid();
  if (named === (placed || p.id !== undefined) || (placed && p.object !== 'outline'))
    throw invalid();
  if (placed && p.id !== undefined) throw invalid();
  const place = placed && record(p.paragraph, ['section', 'paragraph']);
  return {
    object: p.object,
    content,
    text: p.text,
    link: flag(p.link),
    ...(named
      ? { name: p.name }
      : place
        ? {
            paragraph: {
              section: integer(place.section, 0, 0xffffffff),
              paragraph: integer(place.paragraph, 0, 0xfffffffe),
            },
          }
        : { id: integer(p.id, 0, 0xffffffff) }),
  };
}
export const crossReferenceWire = ({ text, ...reference }) => ({
  click_field: { guide: text, length: 0, help: '', name: '' },
  reference,
});

/** What cross references of one section show from now on. The places are those of the read. */
export function checkedFieldTexts(input, { record, integer }) {
  if (!Array.isArray(input) || !input.length) throw invalid();
  if (input.length > 4096) throw Error('LimitExceeded');
  // oxlint-disable-next-line no-control-regex
  const controls = /[\u0000-\u001f]/;
  return input.map((value) => {
    const p = record(value, ['section', 'paragraph', 'start', 'end', 'text']);
    if (typeof p.text !== 'string' || !p.text || !p.text.isWellFormed() || controls.test(p.text))
      throw invalid();
    if (p.text.length > 1000) throw Error('LimitExceeded');
    const start = integer(p.start, 0, 0xffffffff);
    if (p.section !== input[0].section) throw invalid();
    return {
      section: integer(p.section, 0, 0xffffffff),
      paragraph: integer(p.paragraph, 0, 0xfffffffe),
      start,
      end: integer(p.end, start, 0xffffffff),
      text: p.text,
    };
  });
}

export const fieldTextsWire = (texts, firstParagraph) =>
  texts.map(({ paragraph, start, end, text }) => ({
    paragraph: paragraph + firstParagraph,
    start,
    end,
    text,
  }));

/** One stop, from the left edge of the text in HWPUNIT, for the paragraph and those behind it. */
export function checkedTabStop(input, { record, integer, flag }) {
  const shape = ['align', 'leader'],
    range = ['paragraphs', 'plain'];
  const stop = ({ position, align, leader = 'none' }, otherwise) => {
    align ??= otherwise;
    if (!['left', 'right', 'center', 'decimal'].includes(align)) throw invalid();
    if (!['none', 'solid', 'dash'].includes(leader)) throw invalid();
    return { position: integer(position, 1, 0x3fffffff), align, leader };
  };
  const all = input?.stops !== undefined;
  const p = all
    ? record(input, ['stops'], ['autoLeft', 'autoRight', ...range])
    : record(input, ['position'], [...shape, ...range]);
  const common = { paragraphs: integer(p.paragraphs ?? 1, 1, 0xffff), plain: flag(p.plain) };
  if (!all) return { ...stop(p, 'right'), ...common };
  if (!Array.isArray(p.stops) || p.stops.length > 256) throw invalid();
  const stops = p.stops.map((one) => stop(record(one, ['position'], shape), 'left'));
  if (stops.some(({ position }, index) => index && position <= stops[index - 1].position))
    throw invalid();
  return { stops, autoLeft: flag(p.autoLeft), autoRight: flag(p.autoRight), ...common };
}

function read(wasm, memory, name, what, ...input) {
  const run = wasm[`${name}_${what}`];
  if (typeof run !== 'function') return null;
  try {
    if (!run(...input)) throw memory.error();
    return JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(
        memory.copy(wasm[`${name}_output_ptr`](), wasm[`${name}_output_len`]()),
      ),
    );
  } finally {
    wasm[`${name}_output_free`]();
  }
}

/** Times are milliseconds since 1970, or null. Null without support. */
export function readDocumentInfo(wasm, memory, name) {
  const row = read(wasm, memory, name, 'document_info');
  if (!row) return null;
  const info = {};
  for (const key of [...texts, 'saved_by']) {
    if (typeof row[key] !== 'string') throw Error('InvalidDocumentInfo');
    info[key === 'saved_by' ? 'savedBy' : key] = row[key].replace(/\r\n?/g, '\n');
  }
  for (const key of ['created', 'modified']) {
    if (
      row[key] !== null &&
      !(Number.isSafeInteger(row[key]) && row[key] >= 0 && row[key] <= maxTime)
    )
      throw Error('InvalidDocumentInfo');
    info[key] = row[key];
  }
  return info;
}

const targetKinds = ['table', 'picture', 'equation', 'footnote', 'endnote'];
/**
 * What a cross reference or a table of contents can be about, by the paragraphs of
 * `content.paragraphs`. In HWP5 a mark counts as eight units of the stored text, and here as one.
 */
export function readReferenceSources(wasm, memory, name, firstParagraph) {
  const rows = read(wasm, memory, name, 'reference_sources');
  if (!rows) return null;
  const uint = (value) => {
    if (!Number.isSafeInteger(value) || value < 0) throw Error('InvalidReferenceSources');
    return value;
  };
  const place = ({ section, paragraph }) => ({
    section: uint(section),
    paragraph: uint(paragraph - firstParagraph),
  });
  return {
    targets: rows.targets.map((row) => {
      if (!targetKinds.includes(row.kind)) throw Error('InvalidReferenceSources');
      return { ...place(row), kind: row.kind, id: uint(row.id) };
    }),
    references: rows.references.map((row) => {
      if (typeof row.command !== 'string') throw Error('InvalidReferenceSources');
      return { ...place(row), start: uint(row.start), end: uint(row.end), command: row.command };
    }),
    styles: rows.styles.map((row) => ({
      ...place(row),
      styleId: uint(row.style),
      id: uint(row.id),
    })),
    formulas: rows.formulas.map(uint),
  };
}

/** The settings of an HWPX section in the shape that a change takes. */
export function readHwpxSectionProperties(wasm, memory, section) {
  const row = read(wasm, memory, 'hwpx_edit', 'section_settings', section);
  if (!row) return null;
  const { master_page: masterPage, page_number: pageNumber, ...others } = row.hide_first ?? {};
  const hideFirst = { ...others, masterPage, pageNumber };
  if (
    row.section !== section ||
    !Number.isInteger(row.page_start) ||
    typeof row.hide_empty_line !== 'boolean' ||
    !Number.isInteger(row.outline) ||
    parts.some((part) => typeof hideFirst[part] !== 'boolean')
  )
    throw Error('InvalidSectionSettings');
  return {
    section,
    pageStart: row.page_start,
    hideFirst,
    hideEmptyLine: row.hide_empty_line,
    outline: row.outline,
  };
}
/** The same from the definition of an HWP5 section, whose bits stand in the order of the parts. */
export function hwp5SectionProperties(
  section,
  { flags, page_start: pageStart, numbering_id: outline },
) {
  return {
    section,
    pageStart,
    hideFirst: Object.fromEntries(parts.map((part, bit) => [part, Boolean((flags >>> bit) & 1)])),
    hideEmptyLine: Boolean(flags & 0x80000),
    outline,
  };
}
