/**
 * The same table, taking the place of a whole line at its paragraph instead of standing beside
 * the text or at a fixed spot of the page.
 */
export function blockTable(table) {
  const source = table.sourceGeometry,
    anchored = source.vertical_relative === 2 && source.vertical_alignment === 0;
  return {
    ...table,
    sourceGeometry: {
      ...source,
      text_wrap: 1,
      text_flow: 0,
      flow_with_text: true,
      ...(anchored
        ? {}
        : {
            vertical_relative: 2,
            vertical_alignment: 0,
            geometry: { ...source.geometry, vertical_offset: 0 },
          }),
    },
  };
}
