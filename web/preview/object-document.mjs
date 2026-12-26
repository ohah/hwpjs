import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';
import { createNewDocumentBytes } from '../../js/new-document.mjs';
import { objectUnits } from './object-set-insert.mjs';

/** The settings of the section stand in front of the first text. */
const LEAD = 16;
const inserted = ({ application, error }) => {
  if (application !== 'applied') throw Error(error ?? 'ObjectCopyUnavailable');
};

/**
 * Copied objects in a new document of their own, with the shapes, pictures and fonts that they need
 * and nothing else of the document they stood in. That document can go to other windows. The later
 * of the objects lie on the earlier ones.
 */
export async function objectDocument(module, format, { object, others = [], bytes }) {
  const objects = [object, ...others];
  const template = await createNewDocumentBytes(module, format);
  if (format === 'hwp5') {
    const editor = await createExperimentalHwp5Editor(module, template);
    try {
      editor.enableHistoryDefault();
      const first = () => editor.currentReferences(0, { count: 1 }).references[0];
      const start = (index) => LEAD + index * objectUnits(format);
      for (const [index, own] of objects.entries())
        inserted(
          editor.insertDocument({ reference: first(), start: start(index), bytes, object: own }),
        );
      const copies = objects.map((_, index) =>
        editor.copyObject({ reference: first(), start: start(index) }),
      );
      return {
        ...copies[0],
        ...(others.length && { others: copies.slice(1).map((copy) => copy.object) }),
      };
    } finally {
      editor.close();
    }
  }
  const editor = await createHwpxEditor(module);
  try {
    editor.open(template);
    editor.enableHistoryDefault();
    const places = objects.map((_, unit) => ({ section: 0, paragraph: 1, unit }));
    for (const [index, own] of objects.entries()) {
      const { binding } = editor.documentInsertionCapabilities();
      inserted(editor.insertDocument({ binding, ...places[index], bytes, object: own }));
    }
    return {
      object: places[0],
      ...(others.length && { others: places.slice(1) }),
      bytes: editor.saveForDisplay(),
    };
  } finally {
    editor.close();
  }
}
