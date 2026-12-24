import { layoutInlineGroupBody } from './inline-group-body-layout.mjs';
import { inlineGroupObject } from './inline-group-object.mjs';
import { groupCaptionParagraphKeys } from './inline-group-caption-projection.mjs';
import { inlineObjectAnchorKey } from './inline-object-anchor-index.mjs';
import { withParagraphFlowReuse } from './paragraph-flow-reuse.mjs';
import { textMeasurement } from './text-measurement.mjs';

const own = (value) => `${value.section}:${value.paragraph}`;
const isBody = (row) =>
  row && !row.tableCell && !row.tableCaption && !row.drawingText && !row.drawingCaption;

/**
 * Groups of objects that stand in a line of text, in a body with tables of any kind. For the lines a
 * group is a letter of its size, so the layout of tables places the body without knowing the group.
 * Then the group goes where its letter came to stand.
 */
export function layoutTableGroupBody(content, measure, maxRows, layoutBody) {
  const fail = (error) => ({ state: 'unavailable', error });
  if (content.pageSettings?.length !== 1 || !content.tables?.length)
    return fail('UnsupportedTableGroupBody');
  const section = content.pageSettings[0].section_ordinal;
  const paragraphs = new Map(content.paragraphs.map((row) => [own(row), row]));
  const roots = content.containers.filter(
    (row) =>
      row.source?.group_context === null &&
      row.source.geometry?.treat_as_character === true &&
      isBody(paragraphs.get(`${row.section}:${row.hostParagraph}`)),
  );
  const nodes = new Set(roots.map((row) => row.containerNode));
  const inGroup = (row) => nodes.has(row.source?.group_context?.root_anchor);
  const captions = groupCaptionParagraphKeys(
    roots,
    content.paragraphs.filter((row) => nodes.has(row.drawingCaption?.drawingNode)),
  );
  if (!roots.length || nodes.size !== roots.length || captions === null)
    return fail('UnsupportedTableGroupBody');
  // Which group a curve belongs to is known to the other layout only.
  if (content.groupCurves?.length || content.curveTextSources?.length)
    return fail('UnsupportedTableGroupCurves');

  const objects = new Map();
  for (const root of roots) {
    const object = inlineGroupObject(root, section, {
      paragraphs: content.paragraphs,
      measure,
      maxRows,
    });
    if (object.state !== 'measured') return object;
    objects.set(inlineObjectAnchorKey(root.section, root.hostParagraph, root.anchorUnit), object);
  }
  if (objects.size !== roots.length) return fail('AmbiguousTableGroupAnchor');
  const drawings = new Set((content.drawings ?? []).filter(inGroup));
  const drawingNodes = new Set([...drawings].map((row) => row.drawingNode));
  const isMember = (row) =>
    captions.has(own(row)) ||
    drawingNodes.has(row.drawingText?.drawingNode) ||
    drawingNodes.has(row.drawingCaption?.drawingNode);
  const members = new Set(content.paragraphs.filter(isMember).map(own));
  const ownsPicture = (row) => nodes.has(row.owner?.anchorNode);
  const isGroup = (row) => nodes.has(row.containerNode) || inGroup(row);

  const page = layoutBody(
    {
      ...content,
      paragraphs: content.paragraphs.filter((row) => !members.has(own(row))),
      paragraphFlows: content.paragraphFlows?.filter((row) => !members.has(own(row))),
      containers: content.containers.filter((row) => !isGroup(row)),
      drawings: content.drawings?.filter((row) => !drawings.has(row)),
      pictures: content.pictures?.filter((row) => !ownsPicture(row)),
      inlineObjectAnchors: [
        ...(content.inlineObjectAnchors ?? []),
        ...roots.map((row) => ({
          section: row.section,
          paragraph: row.hostParagraph,
          anchorUnit: row.anchorUnit,
          node: row.containerNode,
          // The layout of tables need not know what stands at this letter.
          placedLater: true,
        })),
      ],
    },
    withParagraphFlowReuse(
      measure,
      (text, paragraph, unit, kind) => {
        const object =
          kind === 'text' &&
          objects.get(inlineObjectAnchorKey(paragraph.section, paragraph.paragraph, unit));
        return object
          ? {
              width: object.width,
              height: object.height,
              spacingBasisHeight: textMeasurement(measure('', paragraph, unit, kind)).height,
            }
          : measure(text, paragraph, unit, kind);
      },
      {
        kind: 'table-group-body',
        objects: [...objects].map(([key, { width, height }]) => [key, width, height]),
      },
    ),
  );
  if (page.state !== 'paginated' || page.limited) return page;

  const hosts = new Set(roots.map((row) => `${row.section}:${row.hostParagraph}`));
  const isHost = (row) => hosts.has(own(row));
  const hostRows = page.rows.filter(isHost);
  const placed = layoutInlineGroupBody(
    {
      ...content,
      tables: [],
      paragraphs: content.paragraphs.filter((row) => isHost(row) || members.has(own(row))),
      containers: content.containers.filter(isGroup),
      drawings: [...drawings],
      pictures: content.pictures?.filter(ownsPicture),
    },
    measure,
    maxRows - (page.rows.length - hostRows.length),
    {
      preparedSourceTables: { state: 'measured', tables: new Map(), hosts: new Map() },
      measureBodyParagraph: () => ({ state: 'measured', rows: [], limited: false }),
      paginateSourceBody: () => ({
        state: 'paginated',
        limited: false,
        pages: page.pages,
        rows: hostRows,
      }),
    },
  );
  if (placed.state !== 'paginated') return placed;
  // The lines of the hosts come back in their order and before the text of the groups.
  const lines = placed.rows.slice(0, hostRows.length).values();
  const flowPictures = [...(page.flowPictures ?? []), ...placed.flowPictures];
  return {
    ...page,
    rows: [
      ...page.rows.map((row) => (isHost(row) ? lines.next().value : row)),
      ...placed.rows.slice(hostRows.length),
    ],
    ...(flowPictures.length ? { flowPictures } : {}),
    placedContainers: [...(page.placedContainers ?? []), ...placed.placedContainers],
    placedDrawings: [...(page.placedDrawings ?? []), ...placed.placedDrawings],
    spatialRows: true,
  };
}
