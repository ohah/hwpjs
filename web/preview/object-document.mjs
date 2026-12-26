import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';
import { createNewDocumentBytes } from '../../js/new-document.mjs';

/** The settings of the section stand in front of the first text. */
const LEAD = 16;
const inserted = ({ application, error }) => {
  if (application !== 'applied') throw Error(error ?? 'ObjectCopyUnavailable');
};

/**
 * One copied object in a new document of its own, with the shapes, pictures and fonts that it needs
 * and nothing else of the document it stood in. That document can go to other windows.
 */
export async function objectDocument(module, format, { object, bytes }) {
  const template = await createNewDocumentBytes(module, format);
  if (format === 'hwp5') {
    const editor = await createExperimentalHwp5Editor(module, template);
    try {
      editor.enableHistoryDefault();
      const first = () => editor.currentReferences(0, { count: 1 }).references[0];
      inserted(editor.insertDocument({ reference: first(), start: LEAD, bytes, object }));
      return editor.copyObject({ reference: first(), start: LEAD });
    } finally {
      editor.close();
    }
  }
  const editor = await createHwpxEditor(module);
  try {
    editor.open(template);
    editor.enableHistoryDefault();
    const { binding } = editor.documentInsertionCapabilities();
    const place = { section: 0, paragraph: 1, unit: 0 };
    inserted(editor.insertDocument({ binding, ...place, bytes, object }));
    return { object: place, bytes: editor.saveForDisplay() };
  } finally {
    editor.close();
  }
}
