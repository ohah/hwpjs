/** A polygon, and an arc or a curve, which the engine gives as points on their lines. */
export const HWP5_POLYGON_KINDS = Object.freeze([0x24706f6c, 0x24617263, 0x24637572]);
export const isHwp5PolygonKind = (kind) => HWP5_POLYGON_KINDS.includes(kind);
