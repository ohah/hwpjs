/**
 * Reads an object property that some layouts do not let the editor change.
 * That refusal is the answer to the query; every other failure is still thrown.
 */
export function readObjectProperty(read) {
  try {
    return { value: read(), reason: null };
  } catch (error) {
    const reason = error instanceof Error ? error.message : '';
    if (
      !/^(Unsupported(ObjectBodyFlow|ObjectOuterMargins|RelativeObjectGeometry)[A-Za-z]*|ObjectGeometryReadOnly)$/.test(
        reason,
      )
    )
      throw error;
    return { value: null, reason };
  }
}
