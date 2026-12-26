// Master pages that text makes, and new words for those that are there. Transport validation only.
const pages = ['both', 'odd', 'even'];
const alignments = ['left', 'center', 'right'];
const positions = ['top', 'center', 'bottom'];
/** Stands for the number of the page in a line. */
export const MASTER_PAGE_NUMBER = '\ufffc';
const invalid = () => Error('InvalidControlInsertRequest');

function words(value) {
  // oxlint-disable-next-line no-control-regex
  if (typeof value !== 'string' || !value.isWellFormed() || /[\u0000-\u001f]/.test(value))
    throw invalid();
  if (value.length > 4000) throw Error('LimitExceeded');
  return value;
}
const list = (value) => {
  if (!Array.isArray(value) || !value.length) throw invalid();
  if (value.length > 200) throw Error('LimitExceeded');
  return value;
};

/** One of the three: `remove`, `lines` in place of everything there, or `texts` that are there. */
export function checkedMasterPage(input, { record, integer }) {
  const p = record(input, ['pages'], ['remove', 'lines', 'alignment', 'position', 'texts']);
  if (!pages.includes(p.pages)) throw invalid();
  const ways = [p.remove === true, p.lines !== undefined, p.texts !== undefined];
  if (ways.filter(Boolean).length !== 1) throw invalid();
  if (p.remove !== undefined && typeof p.remove !== 'boolean') throw invalid();
  if (p.remove) return { pages: p.pages, remove: true };
  if (p.texts !== undefined) {
    const texts = list(p.texts).map((value) => {
      const one = record(value, ['index', 'text']);
      if (words(one.text).includes(MASTER_PAGE_NUMBER)) throw invalid();
      return { index: integer(one.index, 0, 0xffffffff), text: one.text };
    });
    if (new Set(texts.map((one) => one.index)).size !== texts.length) throw invalid();
    return { pages: p.pages, texts };
  }
  const { alignment = 'left', position = 'top' } = p;
  if (!alignments.includes(alignment) || !positions.includes(position)) throw invalid();
  return { pages: p.pages, lines: list(p.lines).map(words), alignment, position };
}

/**
 * The master pages of a section, or null without support. `lines` is null for one that holds
 * more than lines of text; `texts` are the paragraphs whose words can change, by their order.
 */
export function readHwpxMasterPages(wasm, memory, section) {
  return read(
    wasm.hwpx_edit_master_pages,
    {
      free: wasm.hwpx_edit_output_free,
      at: wasm.hwpx_edit_output_ptr,
      size: wasm.hwpx_edit_output_len,
    },
    memory,
    section,
  );
}
export function readHwp5MasterPages(wasm, memory, section) {
  return read(
    wasm.hwp5_edit_master_page_lines,
    {
      free: wasm.hwp5_edit_output_free,
      at: wasm.hwp5_edit_output_ptr,
      size: wasm.hwp5_edit_output_len,
    },
    memory,
    section,
  );
}
function read(ask, output, memory, section) {
  if (typeof ask !== 'function') return null;
  let rows;
  try {
    if (!ask(section)) throw memory.error();
    rows = JSON.parse(
      new TextDecoder('utf-8', { fatal: true }).decode(memory.copy(output.at(), output.size())),
    );
  } finally {
    output.free();
  }
  const isText = (value) => typeof value === 'string';
  for (const row of rows)
    if (
      !pages.includes(row.pages) ||
      !alignments.includes(row.alignment) ||
      !positions.includes(row.position) ||
      !(row.lines === null || (Array.isArray(row.lines) && row.lines.every(isText))) ||
      !Array.isArray(row.texts) ||
      !row.texts.every((one) => Number.isSafeInteger(one.index) && isText(one.text))
    )
      throw Error('InvalidMasterPages');
  return rows;
}
