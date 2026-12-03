const indexFields = [
  'control_node',
  'root_node',
  'parent_container_node',
  'owner_node',
  'list_node',
  'paragraph_node',
  'paragraph',
];

export function decodeHwp5DrawingListPrintSources(bytes) {
  const fail = () => {
    throw new Error('InvalidHwp5DrawingListPrintSources');
  };
  if (!(bytes instanceof Uint8Array) || bytes.length > 24_000_000) return fail();
  let value;
  try {
    value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return fail();
  }
  if (value?.schemaVersion !== 1 || Object.keys(value).length !== 2 || !Array.isArray(value.rows))
    return fail();
  let previous = -1;
  for (const row of value.rows) {
    if (
      !row ||
      Object.keys(row).length !== indexFields.length + 1 ||
      !indexFields.every(
        (key) => Number.isInteger(row[key]) && row[key] >= 0 && row[key] <= 0xffffffff,
      ) ||
      row.plain_unlinked_group_text !== true ||
      !(
        row.control_node < row.root_node &&
        row.root_node <= row.parent_container_node &&
        row.parent_container_node < row.owner_node &&
        row.owner_node < row.list_node &&
        row.list_node < row.paragraph_node
      ) ||
      row.list_node <= previous
    )
      return fail();
    previous = row.list_node;
    Object.freeze(row);
  }
  return Object.freeze(value.rows);
}
