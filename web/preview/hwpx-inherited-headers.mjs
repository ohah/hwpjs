import { hwpUnitPixels } from './hwp-units.mjs';
import { createPageAreaDeclarationSelection } from './page-area-declaration-selection.mjs';
import { layoutPageAreaInstances } from './page-area-instance-layout.mjs';
import { partitionPageAreaOwnership } from './page-area-ownership.mjs';

export function sameHeaderSheetDimensions(source, target) {
  const close = (a, b) => Number.isFinite(a) && Math.abs(a - b) <= 1e-8;
  return (
    source?.header &&
    target.header &&
    ['width', 'height'].every(
      (key) =>
        close(source.paper[key], target.paper[key]) &&
        close(source.header[key], target.header[key]),
    ) &&
    ['x', 'y'].every((key) =>
      close(source.header[key] - source.paper[key], target.header[key] - target.paper[key]),
    )
  );
}

/** Lay out inherited headers on the destination paper using their original section identities. */
export function projectHwpxInheritedHeaders(content, layout, measure) {
  if (
    content.format !== 'hwpx' ||
    content.pageSettings?.length < 2 ||
    layout.state !== 'paginated' ||
    layout.pageNumberError ||
    !layout.pageAreaDeclarationPages?.length
  )
    return layout;
  const fail = (reason) => ({ ...layout, pageAreaInheritanceError: reason });
  const partition = partitionPageAreaOwnership(content);
  if (partition.state !== 'partitioned') return fail(partition.error);
  const sections = new Set(
    partition.areas.filter((group) => group.host === 'header').map((group) => group.section),
  );
  if (!sections.size) return layout;
  const selection = createPageAreaDeclarationSelection(partition.areas, {
    state: 'bound',
    declarations: layout.pageAreaDeclarationPages,
  });
  if (selection.state !== 'prepared') return fail(selection.error);
  const settings = new Map(
    content.pageSettings.map((setting) => [setting.section_ordinal, setting]),
  );
  const pages = [...layout.pages];
  const rows = [...layout.rows];
  const boxes = [...(layout.boxes ?? [])];
  const placements = [...(layout.placedDrawings ?? [])];
  const tableAnchors = [...(layout.tableAnchors ?? [])];
  const overflow = [...(layout.pageAreaOverflow ?? [])];
  const inherited = [];
  const sourcePages = new Map();
  let sourceSection;
  for (const page of layout.pages) {
    if (sections.has(page.section)) {
      sourceSection = page.section;
      if (!sourcePages.has(sourceSection)) sourcePages.set(sourceSection, page);
      continue;
    }
    if (sourceSection === undefined || page.hideHeader || page.hideFirstHeader) continue;
    const setting = settings.get(page.section);
    if (!setting?.margin) return fail('MissingInheritedHeaderSheet');
    const header = {
      x: page.page.x,
      y: page.paper.y + hwpUnitPixels(setting.margin.top),
      width: page.page.width,
      height: hwpUnitPixels(setting.margin.header),
    };
    const sheet = { ...page, header };
    const selected = selection.select({ ...sheet, section: sourceSection });
    if (selected.state !== 'selected') return fail(selected.error);
    const group = selected.areas.find((item) => item.host === 'header');
    if (!group) continue;
    if (
      !sameHeaderSheetDimensions(sourcePages.get(sourceSection), sheet) ||
      group.lines.length ||
      group.pictures.length ||
      group.containers.length
    )
      return fail('UnsupportedInheritedHeaderLayout');
    const scene = layoutPageAreaInstances(
      content,
      { ...partition, areas: [group] },
      [{ ...sheet, section: sourceSection }],
      measure,
      20000 - rows.length,
    );
    if (scene.state !== 'placed') return fail(scene.error);
    const onSheet = (item) => ({ ...item, sheetSection: page.section });
    rows.push(...scene.rows.map(onSheet));
    boxes.push(...scene.boxes.map(onSheet));
    placements.push(...scene.placedDrawings.map(onSheet));
    tableAnchors.push(...scene.tableAnchors.map(onSheet));
    overflow.push(...scene.overflow.map(onSheet));
    pages[page.ordinal] = sheet;
    inherited.push({
      sourceSection,
      ownerNode: group.area.owner_node,
      listNode: group.area.list_node,
      sheetSection: page.section,
      pageOrdinal: page.ordinal,
    });
  }
  return inherited.length
    ? {
        ...layout,
        pages,
        rows: rows.toSorted((a, b) => a.y - b.y),
        boxes,
        placedDrawings: placements,
        tableAnchors,
        pageAreaOverflow: overflow,
        inheritedHeaderPages: inherited,
        height: Math.max(layout.height, ...rows.map((row) => row.y + row.height)),
      }
    : layout;
}
