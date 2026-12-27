import { displayDocumentParagraph } from '../../js/document-text-coordinates.mjs';
import { DISPLAY_BOUNDS } from './display-bounds.mjs';
import { displayHwpxContent } from './hwpx-content.mjs';

/**
 * What a display reads of the texts right after an edit. The editor names its paragraphs and their
 * texts; the saved document is read again only when somebody asks for its events, or for the text of
 * a paragraph the editor cannot tell.
 */
export function currentTextPreview(editor, readSaved, createdTablesAvailable = true) {
  const outline = [];
  let paragraphCount = 0,
    units = 0;
  for (;;) {
    // HWPX document_structure.Options.max_sections. A partial or older
    // snapshot provider may not signal InvalidSectionIndex.
    if (outline.length >= 65535) return readSaved();
    let rows;
    try {
      rows = editor.paragraphTextSnapshot(outline.length);
    } catch (error) {
      if (error.message !== 'InvalidSectionIndex') throw error;
      break;
    }
    // Empty sections cannot establish progress. Read the saved package
    // once so that a real empty section does not hide later sections.
    if (!Array.isArray(rows) || rows.length === 0) return readSaved();
    if (rows.length > DISPLAY_BOUNDS.maxParagraphs - paragraphCount) return readSaved();
    // New tables stand in the display only, not in the saved document it reads.
    if (createdTablesAvailable && editor.createdTables(outline.length).length) return readSaved();
    outline.push(rows);
    paragraphCount += rows.length;
    for (const row of rows) {
      units += row.text.length;
      if (units > DISPLAY_BOUNDS.maxUnits / 4) return readSaved();
    }
  }
  return savedTextPreview({ sectionCount: outline.length, paragraphCount, outline }, readSaved);
}

/** The counts are known; the events of the saved document are read when somebody asks for them. */
export function savedTextPreview({ sectionCount, paragraphCount, outline }, readSaved) {
  let saved, texts;
  const whole = () => (saved ??= readSaved());
  return {
    format: 'hwpx',
    sectionCount,
    paragraphCount,
    ...(outline ? { outline } : {}),
    get events() {
      return whole().events;
    },
    savedText(section, paragraph) {
      texts ??= new Map(
        displayHwpxContent(whole()).paragraphs.map((row) => [
          `${row.section}:${row.paragraph}`,
          row.text,
        ]),
      );
      return texts.get(`${section}:${paragraph}`) ?? '';
    },
  };
}

/**
 * The same, for a display that followed from the one before without any of it. The editor is asked
 * when somebody reads it, and tells what it has then.
 */
export function laterTextPreview(readNow) {
  let read;
  const now = () => (read ??= readNow());
  return {
    format: 'hwpx',
    get sectionCount() {
      return now().sectionCount;
    },
    get paragraphCount() {
      return now().paragraphCount;
    },
    get outline() {
      return now().outline;
    },
    get events() {
      return now().events;
    },
    savedText: (section, paragraph) => now().savedText(section, paragraph),
  };
}

/** The paragraphs of such a preview. Their texts, labels and owners follow from the editor. */
export function outlineContent(preview) {
  const paragraphs = [];
  for (const [section, rows] of preview.outline.entries())
    for (const row of rows) {
      const paragraph = displayDocumentParagraph('hwpx', row.paragraph);
      if (paragraph === undefined) throw new Error('InvalidHwpxParagraphEvents');
      paragraphs.push({
        section,
        paragraph,
        editable: false,
        label: '',
        text: '',
        selectionOwner: null,
      });
    }
  return {
    format: 'hwpx',
    version: null,
    readOnly: true,
    paragraphs,
    totalParagraphs: preview.paragraphCount,
    limited: false,
  };
}
