import { insertHwp5Table, insertHwp5SourceTable } from './hwp5-table-creation-command.mjs';

/**
 * Apply one `insert-table` message. With `options.sourceTable` the new cells
 * belong to the document source at once, so every table and object command
 * accepts them. An older WASM, or a document that already holds an unsaved
 * table, still gets a table with a pending identity.
 * @returns {{identity: string} | {table: {section: number, paragraph: number, node: number}}}
 */
export function insertTable(editor, format, message) {
  if (message.options?.sourceTable === true && editor.supportsSourceTableInsertion?.() === true) {
    // A refused insertion leaves the document unchanged. The pending form then
    // reports its own error when it cannot insert there either.
    try {
      return { table: insertSource(editor, format, message) };
    } catch (error) {
      if (message.inList) throw error;
    }
  }
  // A pending table only stands in the body.
  if (message.inList) throw new Error('UnsupportedTableInsertOwner');
  return {
    identity:
      format === 'hwp5'
        ? insertHwp5Table(editor, message)
        : editor.insertTable(message.section, message.paragraph + 1, message.unit, message.options),
  };
}

function insertSource(editor, format, message) {
  const { section, paragraph, unit, options } = message;
  if (format === 'hwp5') {
    const placed = insertHwp5SourceTable(editor, message);
    return { section, paragraph: placed.paragraph, node: placed.tableNode };
  }
  // Native HWPX paragraph numbers start at one.
  const placed = editor.insertSourceTable(section, paragraph + 1, unit, options);
  return { section, paragraph: placed.paragraph - 1, node: placed.tableNode };
}
