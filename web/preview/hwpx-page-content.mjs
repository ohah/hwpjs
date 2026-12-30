import { attachEquationCaptionOwners } from './equation-caption-flow.mjs';
import { attachHwpxListSelectionOwners } from './list-selection-owner.mjs';
import { bindSourceNoteBodies } from './note-body-bindings.mjs';
import { selectNoteSourceTables } from './note-source-table-owners.mjs';
import { attachGroupedShapeSources } from './grouped-shape-content.mjs';
import { attachContainerCaptions } from './container-caption-content.mjs';
import { attachFillBrushSources } from './fill-brush-content.mjs';
import { attachRectangleSources } from './rectangle-content.mjs';
import { readPageBorders } from './page-border.mjs';
import { attachControlShapes } from './control-line-height.mjs';
/** Source page declarations and note ownership; no physical page count. */
export function attachHwpxPageSettings(editor, content) {
  const sections = new Set(content.paragraphs.map((row) => row.section));
  const displayed = content.window
    ? new Set(content.paragraphs.map((row) => `${row.section}:${row.paragraph}`))
    : null;
  attachRectangleSources(editor, content);
  attachGroupedShapeSources(editor, content);
  attachContainerCaptions(editor, content);
  attachFillBrushSources(editor, content);
  content.pageSettings = [];
  content.noteShapes = null;
  content.noteShapesError = null;
  try {
    content.noteShapes = editor.noteShapes();
  } catch (error) {
    content.noteShapesError = error.message;
  }
  content.pageSettingsError = null;
  try {
    if (typeof editor.pageSettings !== 'function')
      throw new Error('HwpxPageSettingsAbiUnavailable');
    content.pageSettings = editor.pageSettings();
    if (displayed)
      content.pageSettings = content.pageSettings.filter((row) =>
        sections.has(row.section_ordinal),
      );
  } catch (error) {
    content.pageSettingsError = error.message;
  }
  content.pageBorders = readPageBorders(editor, sections);
  content.masterPageStamp = editor.masterPageStamp?.() ?? 0;
  content.paragraphFlows = [];
  content.paragraphFlowErrors = [];
  for (const section of sections) {
    try {
      if (typeof editor.paragraphFlow !== 'function')
        throw new Error('HwpxParagraphFlowAbiUnavailable');
      for (const row of editor.paragraphFlow(section)) {
        if (displayed && !displayed.has(`${section}:${row.paragraph - 1}`)) continue;
        content.paragraphFlows.push({ ...row, section, paragraph: row.paragraph - 1 });
      }
    } catch (error) {
      content.paragraphFlowErrors.push({ section, error: error.message });
    }
  }
  attachControlShapes(content);
  attachHwpxListSelectionOwners(content);
  attachEquationCaptionOwners(content, false);
  if (!content.window && !content.limited) {
    try {
      content.hwpxPageNumberSource = editor.pageNumberDisplaySource?.() ?? null;
    } catch (error) {
      content.hwpxPageNumberSource = { error: error.message };
    }
  }
  // The paragraph snapshot omits numbering in sections without local page areas.
  if (
    content.pageSettings.length > 1 &&
    content.paragraphFlows.some((row) => row.page_area) &&
    typeof editor.sectionProperties === 'function'
  ) {
    content.pageAreaFirstPageHiding = [];
    for (const { section_ordinal: section } of content.pageSettings) {
      try {
        const properties = editor.sectionProperties(section);
        if (properties?.section === section && properties.hideFirst)
          content.pageAreaFirstPageHiding.push({ section, hideFirst: properties.hideFirst });
      } catch (error) {
        content.pageAreaFirstPageHiding.push({ section, error: error.message });
      }
    }
  }
  const sourceTables = content.tables?.length ? selectNoteSourceTables(content) : null;
  const notes = bindSourceNoteBodies(
    content,
    sourceTables?.state === 'selected' ? sourceTables : null,
  );
  content.noteBodies = notes.state === 'bound' ? notes.notes : [];
  content.noteBodyBindingError = notes.state === 'bound' ? null : notes.error;
  return content;
}
