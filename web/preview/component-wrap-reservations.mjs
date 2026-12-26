import { objectCollisionBox } from './object-collision-box.mjs';
import { restrictDrawingPlacement } from './drawing-restricted-placement.mjs';
import { restrictsToBody } from './object-body-restriction.mjs';
import { fillsColumn } from './object-own-line.mjs';

const pushedDown = (kind, above, below) =>
  kind === 'placeholder' && below.section === above.section && below.paragraph > above.paragraph;

/**
 * An object that keeps text above and below it, and keeps to the body itself, is not pulled up when
 * the page ends before it does. It begins the next page alone, whatever its distance from the
 * paragraph, and the text goes on where it stood.
 */
function onNextPage({ component, placed, footprint }, occupied, body) {
  const { flow, position } = component.source,
    { page } = placed.referenceBoxes;
  if (flow.text_wrap !== 1 || !restrictsToBody(position)) return null;
  const [vertical, , alignment] = position.relations ?? [];
  if (vertical !== 2 || alignment !== 0) return null;
  const place = (rectangle, pageOrdinal, boxes) =>
    restrictDrawingPlacement(rectangle, boxes, occupied, {
      section: component.section,
      pageOrdinal,
      restrictToBody: false,
      allowOverlap: false,
    });
  const here = place(footprint, placed.pageOrdinal, page);
  if (here.state !== 'placed' || here.rectangle.y + footprint.height <= page.y + page.height)
    return null;
  const next = body.pages?.find((item) => item.ordinal === placed.pageOrdinal + 1);
  if (!next || footprint.height > next.page.height) return null;
  const x = next.page.x - page.x;
  const there = place(
    { ...footprint, x: footprint.x + x, y: next.page.y },
    next.ordinal,
    next.page,
  );
  if (
    there.state !== 'placed' ||
    there.rectangle.y + footprint.height > next.page.y + next.page.height
  )
    return null;
  return {
    footprint: there.rectangle,
    placed: {
      ...placed,
      pageOrdinal: next.ordinal,
      rectangle: {
        ...placed.rectangle,
        x: placed.rectangle.x + x,
        y: placed.rectangle.y + there.rectangle.y - footprint.y,
      },
    },
  };
}

// Geometry only. The caller proves representation ownership before this solver.
export function resolveComponentWrapReservations(
  components,
  paragraphs,
  body,
  inventory,
  project,
  kind,
) {
  const fail = (error) => ({ state: 'unavailable', error });
  if (
    !Array.isArray(components) ||
    inventory?.state !== 'collected' ||
    !Array.isArray(inventory.footprints)
  )
    return fail('IncompleteOleCollisionInventory');
  const prepared = [],
    keys = new Set(),
    anchors = new Set();
  for (const component of components) {
    if (!component || typeof component !== 'object') return fail('InvalidOlePageAnchor');
    const key = `${component.section}:${component.node}`;
    if (keys.has(key)) return fail('AmbiguousOleWrapIdentity');
    keys.add(key);
    const anchor = `${component.section}:${component.paragraph}:${component.anchorUnit}`;
    if (anchors.has(anchor)) return fail('AmbiguousOleWrapAnchor');
    anchors.add(anchor);
    const flow = component.source?.flow,
      flags = component.source?.position?.flags;
    if (
      ![0, 1].includes(flow?.text_wrap) ||
      ![0, 1, 2, 3].includes(flow?.text_flow) ||
      !Array.isArray(flags) ||
      typeof flags[1] !== 'boolean' ||
      typeof flags[2] !== 'boolean'
    )
      return fail('UnsupportedOleWrapPolicy');
    const placed = project(component, paragraphs, body);
    if (placed.state !== 'placed') return placed;
    const footprint = objectCollisionBox(placed.rectangle, flow.outside_margins);
    if (!footprint) return fail('InvalidOleCollisionMargins');
    const item = { component, placed, footprint };
    const fills =
      kind === 'placeholder' &&
      fillsColumn(flow.text_wrap, footprint, placed.referenceBoxes?.column);
    prepared.push({ ...item, fills });
  }
  if (
    inventory.footprints.some(
      (item) => item?.kind === kind || keys.has(`${item?.section}:${item?.node}`),
    )
  )
    return fail('AmbiguousOleCollisionInventory');
  // The text an object pushes down takes the objects and tables of later paragraphs with it, so
  // they are not in its way, however close they stand before that.
  const tableHosts = new Map(
    (body?.tableAnchors ?? []).map((table) => [
      `${table.section}:${table.tableNode}`,
      { section: table.section, paragraph: table.hostParagraph },
    ]),
  );
  for (const item of prepared) {
    const isBehind = (other) => {
      const host = other.kind === 'table' && tableHosts.get(`${other.section}:${other.node}`);
      return Boolean(host && pushedDown(kind, item.component, host));
    };
    const occupied = [
      ...inventory.footprints.filter((other) => !isBehind(other)),
      ...prepared
        .filter((other) => other !== item && !pushedDown(kind, item.component, other.component))
        .map((other) => ({
          section: other.component.section,
          pageOrdinal: other.placed.pageOrdinal,
          rectangle: other.footprint,
        })),
    ];
    if (kind === 'placeholder') {
      const moved = onNextPage(item, occupied, body);
      if (moved) {
        Object.assign(item, moved, { deferred: true });
        continue;
      }
    }
    const flags = item.component.source.position.flags;
    const restricted = restrictDrawingPlacement(
      item.footprint,
      item.placed.referenceBoxes.page,
      occupied,
      {
        section: item.component.section,
        pageOrdinal: item.placed.pageOrdinal,
        restrictToBody: restrictsToBody(item.component.source.position),
        allowOverlap: flags[2],
      },
    );
    if (restricted.state !== 'placed')
      return {
        ...restricted,
        section: item.component.section,
        node: item.component.node,
        pageOrdinal: item.placed.pageOrdinal,
      };
    const shift = restricted.rectangle.y - item.footprint.y;
    item.footprint = restricted.rectangle;
    item.placed = {
      ...item.placed,
      ...(kind === 'chart' && shift !== 0 && { offsetShifted: true }),
      rectangle: { ...item.placed.rectangle, y: item.placed.rectangle.y + shift },
    };
  }
  return {
    state: 'reserved',
    reservations: prepared.map(({ component, placed, footprint, deferred, fills }) => ({
      section: component.section,
      node: component.node,
      hostParagraph: component.paragraph ?? component.hostParagraph,
      pageOrdinal: placed.pageOrdinal,
      rectangle: placed.rectangle,
      ...(placed.offsetShifted && { offsetShifted: true }),
      ...(deferred && { deferred: true }),
      ...(fills && { fillsColumn: true }),
      collisionFootprint: footprint,
      paintable: false,
      flow: {
        textWrap: component.source.flow.text_wrap,
        textFlow: component.source.flow.text_flow,
        outsideMargins: component.source.flow.outside_margins,
      },
    })),
  };
}
