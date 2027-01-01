// 쪽 배치에서 뺄 수 있는 개체를 고릅니다. 표가 든 개체는 빼면 내용이 사라지므로 고르지 않습니다.
// 글이 든 개체는 `texts`로 알려, 부르는 쪽이 자리를 정한 뒤 그 안의 글을 다시 놓게 합니다.
const key = (section, node) => `${section}:${node}`;
const isNode = (value) => Number.isSafeInteger(value) && value >= 0;

// 본문에 직접 놓인 개체의 노드입니다. 묶음 안의 개체는 가장 바깥 묶음이 대신합니다.
const rootNode = {
  oles: (item) => item.oleNode,
  pictures: (item) => item.owner?.anchorNode,
  drawings: (item) => item.source?.group_context?.root_anchor ?? item.drawingNode,
  containers: (item) => item.source?.group_context?.root_anchor ?? item.containerNode,
  rectangles: (item) => item.anchorNode,
  polygons: (item) => item.anchorNode,
  // A grouped line has its own component for paint, but shares one host marker with its root.
  lines: (item) => item.groupContext?.rootAnchor ?? item.anchorNode,
  connectors: (item) => item.anchorNode,
  ellipses: (item) => item.source?.owner?.anchor_node,
  curveTextSources: (item) => item.owner?.anchor_node,
  groupCurves: (item) => item.owner?.anchor_node,
  groupRectangles: (item) => item.source?.group_context?.root_anchor,
};
const ownNodes = (item) =>
  [
    item.oleNode,
    item.pictureNode,
    item.drawingNode,
    item.containerNode,
    item.lineNode,
    item.connectorNode,
    item.rectangleNode,
    item.curveNode,
    item.node,
    item.source?.node,
  ].filter(isNode);
const members = (content) =>
  Object.keys(rootNode).flatMap((kind) =>
    (Array.isArray(content[kind]) ? content[kind] : []).map((item) => ({ kind, item })),
  );
const ownerNode = (paragraph) =>
  paragraph.drawingText?.drawingNode ?? paragraph.drawingCaption?.drawingNode;

function holdsParagraph(drawing, item, content) {
  const paragraph = item.hostParagraph ?? item.paragraph;
  return content.paragraphs.some(
    (row) =>
      row.section === drawing.section &&
      row.paragraph === paragraph &&
      row.drawingText?.drawingNode === drawing.drawingNode,
  );
}

/** The placement every kind of object shares, in the names the drawing layout uses. */
function placementSource(item) {
  if (item.source?.geometry && item.source.position && item.source.flow) return item.source;
  if (item.source?.common?.geometry) return item.source.common;
  const { geometry, position, flow } = item.placement ?? item;
  if (!geometry || !position || !flow) return null;
  // A level or upright line takes the place of one that is a single unit thick.
  const line = item.lineNode !== undefined;
  // A detached caption has already been measured in pixels. The stored image
  // dimensions remain in HWP units and are still needed for painting.
  const framed =
    geometry.treatAsCharacter === true &&
    isNode(item.pictureNode) &&
    item.pictureNode === item.owner?.anchorNode &&
    !item.caption &&
    Number.isFinite(item.frameHeight) &&
    item.frameHeight > 0;
  return {
    ...(framed && { frameHeight: item.frameHeight }),
    geometry: {
      width: geometry.width || Number(line && geometry.height > 0),
      height: geometry.height || Number(line && geometry.width > 0),
      width_relative: geometry.widthRelative,
      height_relative: geometry.heightRelative,
      treat_as_character: geometry.treatAsCharacter,
      horizontal_offset: geometry.horizontalOffset,
      vertical_offset: geometry.verticalOffset,
    },
    position,
    flow: {
      text_wrap: flow.textWrap,
      text_flow: flow.textFlow,
      z_order: flow.zOrder,
      outside_margins: flow.outsideMargins,
    },
  };
}

/**
 * Root objects that own no table, in document order. An object that owns text lists the shapes
 * that hold it in `texts`, and one with a caption of text names it in `caption`.
 */
export function unplacedObjectCandidates(content) {
  if (!Array.isArray(content?.paragraphs)) return [];
  const roots = new Map();
  for (const { kind, item } of members(content)) {
    if (!isNode(item?.section)) continue;
    const node = rootNode[kind](item);
    if (!isNode(node)) continue;
    const id = key(item.section, node);
    const root = roots.get(id) ?? {
      id,
      section: item.section,
      node,
      kinds: new Set(),
      nodes: [],
      texts: new Map(),
      shapes: new Map(),
    };
    roots.set(id, root);
    root.kinds.add(kind);
    if (kind === 'drawings') root.shapes.set(item.drawingNode, item);
    root.nodes.push(...ownNodes(item));
    // 차트는 차트 전용 경로가 그립니다.
    if (item.representation === 'chart-alternative') root.keep = true;
    // An ellipse keeps the place of its source, which counts paragraphs from one.
    const own = kind === 'ellipses' ? item.source?.owner : undefined;
    const paragraph = item.hostParagraph ?? item.paragraph ?? (own && own.paragraph - 1),
      anchorUnit = item.anchorUnit ?? item.owner?.anchorUnit ?? own?.anchor_unit;
    if (isNode(paragraph) && isNode(anchorUnit)) Object.assign(root, { paragraph, anchorUnit });
    // HWP5 anchors a line at its component. Only the child record carries
    // endpoints. Grouped lines still inherit the parent container's place.
    if (
      ownNodes(item).includes(node) ||
      (kind === 'lines' &&
        content.format === 'hwp5' &&
        !item.groupContext &&
        item.state === 'located' &&
        item.placement?.flow?.textWrap === 1 &&
        isNode(item.lineNode))
    ) {
      root.source ??= placementSource(item);
      root.caption ??= item.caption ?? item.source?.caption;
    }
  }
  const owned = new Map();
  for (const root of roots.values())
    for (const node of root.nodes) owned.set(key(root.section, node), root);
  const inside = new Map();
  for (const paragraph of content.paragraphs) {
    const root = owned.get(key(paragraph.section, ownerNode(paragraph)));
    if (!root) continue;
    inside.set(key(paragraph.section, paragraph.paragraph), root);
    const shape = root.shapes.get(paragraph.drawingText?.drawingNode);
    const captioned = root.caption && paragraph.drawingCaption?.drawingNode === root.node;
    if (paragraph.clipped) root.keep = true;
    else if (captioned) root.captioned = true;
    else if (/[^\s\ufffc]/u.test(paragraph.text ?? ''))
      if (shape) root.texts.set(shape.drawingNode, shape);
      else root.keep = true;
  }
  for (const { kind, item } of members(content)) {
    const holder = inside.get(key(item?.section, item?.hostParagraph ?? item?.paragraph));
    if (!holder || holder.node === rootNode[kind](item)) continue;
    // A picture on a line of the shape's text is laid out with that text.
    const shape = [...holder.shapes.values()].find((row) => holdsParagraph(row, item, content));
    if (kind === 'pictures' && item.geometry?.treatAsCharacter === true && shape)
      holder.texts.set(shape.drawingNode, shape);
    else holder.keep = true;
  }
  for (const table of content.tables ?? []) {
    const holder = inside.get(key(table.section, table.hostParagraph));
    if (holder) holder.keep = true;
  }
  const hosts = new Map(content.paragraphs.map((p) => [key(p.section, p.paragraph), p]));
  return [...roots.values()]
    .filter(
      (root) =>
        !root.keep &&
        root.anchorUnit !== undefined &&
        hosts.get(key(root.section, root.paragraph))?.text?.[root.anchorUnit] === '\ufffc',
    )
    .map(({ captioned, caption, ...root }) => ({ ...root, ...(captioned && { caption }) }))
    .map(({ id, section, node, nodes, paragraph, anchorUnit, kinds, source, texts, caption }) => ({
      id,
      section,
      node,
      nodes,
      paragraph,
      anchorUnit,
      kind:
        ['oles', 'containers', 'pictures', 'lines', 'connectors'].find((k) => kinds.has(k)) ??
        'drawings',
      source: source ?? null,
      ...(texts.size ? { texts: [...texts.values()] } : {}),
      ...(caption && source ? { caption } : {}),
      inCell: Boolean(hosts.get(key(section, paragraph)).tableCell),
      ...(hosts.get(key(section, paragraph)).drawingText ? { inShape: true } : {}),
    }))
    .toSorted(
      (a, b) => a.section - b.section || a.paragraph - b.paragraph || a.anchorUnit - b.anchorUnit,
    );
}

/** The same document without the selected objects. Their anchors stay in the text. */
export function withoutObjects(content, objects) {
  if (!objects.length) return content;
  const removed = new Set(
    objects.flatMap((object) => [
      key(object.section, object.node),
      ...object.nodes.map((node) => key(object.section, node)),
    ]),
  );
  const result = { ...content };
  for (const kind of Object.keys(rootNode))
    if (Array.isArray(content[kind]))
      result[kind] = content[kind].filter(
        (item) => !removed.has(key(item?.section, rootNode[kind](item))),
      );
  for (const errors of [
    'drawingTextSnapshotErrors',
    'polygonSourceErrors',
    'rectangleSourceErrors',
    'groupRectangleErrors',
  ])
    if (Array.isArray(content[errors]))
      result[errors] = content[errors].filter(
        (error) => !removed.has(key(error?.section, error?.drawingNode ?? error?.rectangleNode)),
      );
  const paragraphs = new Set();
  result.paragraphs = content.paragraphs.filter((paragraph) => {
    if (!removed.has(key(paragraph.section, ownerNode(paragraph)))) return true;
    paragraphs.add(key(paragraph.section, paragraph.paragraph));
    return false;
  });
  if (paragraphs.size)
    for (const kind of Object.keys(rootNode))
      if (Array.isArray(result[kind]))
        result[kind] = result[kind].filter(
          (item) => !paragraphs.has(key(item?.section, item?.hostParagraph ?? item?.paragraph)),
        );
  if (paragraphs.size && Array.isArray(content.hwp5Drawings))
    result.hwp5Drawings = content.hwp5Drawings.filter(
      (root) => !paragraphs.has(key(root.section, root.hostParagraph)),
    );
  if (paragraphs.size && Array.isArray(content.paragraphFlows))
    result.paragraphFlows = content.paragraphFlows.filter(
      (flow) => !paragraphs.has(key(flow.section, flow.paragraph)),
    );
  return result;
}
