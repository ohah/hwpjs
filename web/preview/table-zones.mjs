/** A block of cells can have a style of its own, which shows as if the block were one cell. */
const OPPOSITE = [1, 0, 3, 2];
const drawn = (plan) => plan && ['none', 'strokes'].includes(plan.state);
const withStroke = (plan, stroke) => ({
  ...plan,
  state: 'strokes',
  strokes: [...(plan.strokes ?? []).filter(({ edge }) => edge !== stroke.edge), stroke],
});
const ends = (cell) => ({
  top: cell.row,
  left: cell.column,
  bottom: cell.row + (cell.rowSpan ?? 1) - 1,
  right: cell.column + (cell.columnSpan ?? 1) - 1,
});

/**
 * Puts the styles of blocks into the plans of the cells. `zonesOf` lists the blocks of a table with
 * their plans. A border goes on the cells along it, on both sides, and a colour in cells that have
 * none. What spans the block, a picture, a gradient or a diagonal, is kept in `index.zones`.
 */
export function addTableZones(index, content, zonesOf) {
  for (const table of content.tables ?? []) {
    const zones = zonesOf(table);
    if (!zones?.length) continue;
    const cells = (table.cells ?? []).map((cell) => ({
      key: `${table.section}:${table.tableNode}:${cell.listNode}`,
      list: cell.listNode,
      ...ends(cell),
    }));
    const change = (cell, next) => {
      const plan = index.cells.get(cell.key);
      if (drawn(plan)) index.cells.set(cell.key, next(plan));
    };
    for (const { startRow, startColumn, endRow, endColumn, node, plan } of zones) {
      const inside = cells.filter(
        (cell) =>
          cell.top >= startRow &&
          cell.bottom <= endRow &&
          cell.left >= startColumn &&
          cell.right <= endColumn,
      );
      if (!inside.length || !plan) continue;
      const members = new Set(inside);
      for (const stroke of drawn(plan) ? (plan.strokes ?? []) : []) {
        const vertical = stroke.edge < 2;
        const side = ['left', 'right', 'top', 'bottom'][stroke.edge],
          facing = ['right', 'left', 'bottom', 'top'][stroke.edge],
          line = [startColumn, endColumn, startRow, endRow][stroke.edge],
          beyond = line + (stroke.edge % 2 ? 1 : -1);
        for (const cell of cells) {
          if (members.has(cell)) {
            if (cell[side] === line) change(cell, (old) => withStroke(old, stroke));
          } else if (
            cell[facing] === beyond &&
            (vertical
              ? cell.top >= startRow && cell.bottom <= endRow
              : cell.left >= startColumn && cell.right <= endColumn)
          )
            change(cell, (old) => withStroke(old, { ...stroke, edge: OPPOSITE[stroke.edge] }));
        }
      }
      let fill = plan.fill;
      if (fill?.state === 'solid') {
        for (const cell of inside) change(cell, (old) => (old.fill ? old : { ...old, fill }));
        fill = undefined;
      }
      if (fill?.state === 'unavailable') fill = undefined;
      if (!fill && !plan.diagonals?.length) continue;
      if (fill?.state === 'image') {
        if (node === null) fill = undefined;
        else
          index.cells.set(`${table.section}:${table.tableNode}:${node}`, { state: 'none', fill });
      }
      const key = `${table.section}:${table.tableNode}`;
      index.zones ??= new Map();
      if (!index.zones.has(key)) index.zones.set(key, []);
      index.zones.get(key).push({
        lists: new Set(inside.map((cell) => cell.list)),
        node,
        ...(fill && { fill: { state: 'none', fill } }),
        ...(plan.diagonals?.length && {
          diagonals: { state: 'none', diagonals: plan.diagonals },
        }),
      });
    }
  }
  return index;
}

const known = new WeakMap();
/**
 * Where the blocks stand among the boxes of a layout: `before` a cell come the pictures under its
 * block, `after` one the diagonals over it. A block that goes on over pages has a part on each.
 */
export function tableZoneBoxes(boxes, index) {
  if (!index.zones || !boxes?.length) return null;
  const old = known.get(boxes);
  if (old?.index === index) return old.value;
  const parts = new Map();
  for (const box of boxes) {
    const zones = box.createdCell ? null : index.zones.get(`${box.section}:${box.tableNode}`);
    if (!zones) continue;
    for (const [ordinal, zone] of zones.entries()) {
      if (!zone.lists.has(box.listNode)) continue;
      const key = `${box.section}:${box.tableNode}:${box.pageOrdinal}:${ordinal}`;
      const part = parts.get(key);
      if (!part) parts.set(key, { zone, first: box, last: box, boxes: [box] });
      else {
        part.last = box;
        part.boxes.push(box);
      }
    }
  }
  const before = new Map(),
    after = new Map(),
    fills = [];
  const add = (map, box, value) => {
    if (!map.has(box)) map.set(box, []);
    map.get(box).push(value);
  };
  for (const { zone, first, last, boxes: members } of parts.values()) {
    const x = Math.min(...members.map((box) => box.x)),
      y = Math.min(...members.map((box) => box.y));
    const place = {
      ...first,
      x,
      y,
      width: Math.max(...members.map((box) => box.x + box.width)) - x,
      height: Math.max(...members.map((box) => box.y + box.height)) - y,
      listNode: zone.node,
    };
    if (zone.fill) {
      const box = { ...place, zonePlan: zone.fill };
      add(before, first, box);
      fills.push(box);
    }
    if (zone.diagonals) add(after, last, { ...place, zonePlan: zone.diagonals });
  }
  const value = { before, after, fills };
  known.set(boxes, { index, value });
  return value;
}
