import { objectCollisionBox } from './object-collision-box.mjs';
import { restrictDrawingPlacement } from './drawing-restricted-placement.mjs';
import { restrictsToBody } from './object-body-restriction.mjs';

const pushedDown = (kind, above, below) =>
  kind === 'placeholder' && below.section === above.section && below.paragraph > above.paragraph;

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
    prepared.push({ component, placed, footprint });
  }
  if (
    inventory.footprints.some(
      (item) => item?.kind === kind || keys.has(`${item?.section}:${item?.node}`),
    )
  )
    return fail('AmbiguousOleCollisionInventory');
  // The text an object pushes down takes the objects of later paragraphs with it, so they are not in
  // its way, however close they stand before that.
  for (const item of prepared) {
    const occupied = [
      ...inventory.footprints,
      ...prepared
        .filter((other) => other !== item && !pushedDown(kind, item.component, other.component))
        .map((other) => ({
          section: other.component.section,
          pageOrdinal: other.placed.pageOrdinal,
          rectangle: other.footprint,
        })),
    ];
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
    reservations: prepared.map(({ component, placed, footprint }) => ({
      section: component.section,
      node: component.node,
      hostParagraph: component.paragraph ?? component.hostParagraph,
      pageOrdinal: placed.pageOrdinal,
      rectangle: placed.rectangle,
      ...(placed.offsetShifted && { offsetShifted: true }),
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
