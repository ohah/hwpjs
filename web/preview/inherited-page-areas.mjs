import { DISPLAY_BOUNDS } from './display-bounds.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { createPageAreaDeclarationSelection } from './page-area-declaration-selection.mjs';
import { layoutPageAreaInstances } from './page-area-instance-layout.mjs';
import { partitionPageAreaOwnership } from './page-area-ownership.mjs';

// A label already placed inside a body ellipse has no rectangle text owner.
// Exclude exactly its paragraph and flow from the repeated-area lookup only.
function areaOwners(content, layout) {
  if (content.format !== 'hwpx' || !content.drawingTextSnapshotErrors?.length) return content;
  const labels = new Set();
  for (const r of layout.rows) {
    if (r.approximateEllipseLabel === true && layout.pages[r.pageOrdinal]?.section === r.section)
      labels.add(`${r.section}:${r.paragraph}:${r.drawingNode}:${r.listNode}`);
  }
  if (!labels.size) return content;
  const skip = new Set();
  const paragraphs = content.paragraphs.filter((p) => {
    const link = p.drawingText;
    if (!link || !labels.has(`${p.section}:${p.paragraph}:${link.drawingNode}:${link.listNode}`))
      return true;
    skip.add(`${p.section}:${p.paragraph}`);
    return false;
  });
  return {
    ...content,
    paragraphs,
    paragraphFlows: content.paragraphFlows?.filter((p) => !skip.has(`${p.section}:${p.paragraph}`)),
  };
}

function sameAreaDimensions(source, target, host) {
  const close = (a, b) => Number.isFinite(a) && Math.abs(a - b) <= 1e-8;
  return (
    source?.[host] &&
    target[host] &&
    ['width', 'height'].every(
      (key) =>
        close(source.paper[key], target.paper[key]) && close(source[host][key], target[host][key]),
    ) &&
    ['x', 'y'].every((key) =>
      close(source[host][key] - source.paper[key], target[host][key] - target.paper[key]),
    )
  );
}

// A section without local declarations may have no repeated area boxes yet.
function areaBox(page, margin, host) {
  return (
    page[host] ?? {
      x: page.page.x,
      width: page.page.width,
      y:
        host === 'header'
          ? page.paper.y + hwpUnitPixels(margin.top)
          : page.page.y + page.page.height,
      height: hwpUnitPixels(margin[host]),
    }
  );
}

/** Resolve the two hosts independently after section pagination and page numbering. */
export function projectInheritedPageAreas(
  content,
  layout,
  measure,
  maxRows = DISPLAY_BOUNDS.maxRows,
  ownership,
) {
  if (
    !(content.pageSettings?.length > 1) ||
    layout.state !== 'paginated' ||
    layout.pageNumberError ||
    !layout.pageAreaDeclarationPages?.length
  )
    return layout;
  const fail = (reason) => ({ ...layout, pageAreaInheritanceError: reason });
  const partition = ownership ?? partitionPageAreaOwnership(areaOwners(content, layout));
  if (partition.state !== 'partitioned') return fail(partition.error);
  const selection = createPageAreaDeclarationSelection(partition.areas, {
    state: 'bound',
    declarations: layout.pageAreaDeclarationPages,
  });
  if (selection.state !== 'prepared') return fail(selection.error);
  const local = { header: new Set(), footer: new Set() };
  for (const group of partition.areas) local[group.host].add(group.section);
  const settings = new Map(content.pageSettings.map((row) => [row.section_ordinal, row]));
  const firstHiding = new Map(content.pageAreaFirstPageHiding?.map((row) => [row.section, row]));
  const pages = [...layout.pages];
  const rows = [...layout.rows];
  const boxes = [...(layout.boxes ?? [])];
  const placements = [...(layout.placedDrawings ?? [])];
  const tableAnchors = [...(layout.tableAnchors ?? [])];
  const overflow = [...(layout.pageAreaOverflow ?? [])];
  const inherited = { header: [], footer: [] };
  const sources = {};
  let previous;
  for (const page of layout.pages) {
    const first = previous !== page.section;
    previous = page.section;
    for (const host of ['header', 'footer']) {
      if (local[host].has(page.section)) {
        if (first) sources[host] = page;
        continue;
      }
      const source = sources[host];
      if (!source) continue;
      const visibility = first && firstHiding.get(page.section);
      if (visibility?.hideFirst?.[host]) continue;
      const sourceSection = source.section;
      const selected = selection.select({ ...page, section: sourceSection });
      if (selected.state !== 'selected') return fail(selected.error);
      const group = selected.areas.find((item) => item.host === host);
      if (!group) continue;
      if (visibility?.error) return fail(visibility.error);
      const name = host === 'header' ? 'Header' : 'Footer';
      const margin = settings.get(page.section)?.margin;
      if (!margin) return fail('MissingInherited' + name + 'Sheet');
      const sheet = { ...pages[page.ordinal], [host]: areaBox(page, margin, host) };
      if (
        !sameAreaDimensions(source, sheet, host) ||
        group.lines.length ||
        group.pictures.length ||
        group.containers.length ||
        (host === 'footer' && group.drawings.length)
      )
        return fail('UnsupportedInherited' + name + 'Layout');
      const scene = layoutPageAreaInstances(
        content,
        { ...partition, areas: [group] },
        [{ ...sheet, section: sourceSection }],
        measure,
        maxRows - rows.length,
      );
      if (scene.state !== 'placed') return fail(scene.error);
      const onSheet = (item) => ({ ...item, sheetSection: page.section });
      rows.push(...scene.rows.map(onSheet));
      boxes.push(...scene.boxes.map(onSheet));
      placements.push(...scene.placedDrawings.map(onSheet));
      tableAnchors.push(...scene.tableAnchors.map(onSheet));
      overflow.push(...scene.overflow.map(onSheet));
      pages[page.ordinal] = sheet;
      inherited[host].push({
        sourceSection,
        ownerNode: group.area.owner_node,
        listNode: group.area.list_node,
        sheetSection: page.section,
        pageOrdinal: page.ordinal,
      });
    }
  }
  return inherited.header.length || inherited.footer.length
    ? {
        ...layout,
        pages,
        rows: rows.toSorted((a, b) => a.y - b.y),
        boxes,
        placedDrawings: placements,
        tableAnchors,
        pageAreaOverflow: overflow,
        ...(inherited.header.length && { inheritedHeaderPages: inherited.header }),
        ...(inherited.footer.length && { inheritedFooterPages: inherited.footer }),
        height: rows.reduce((height, row) => Math.max(height, row.y + row.height), layout.height),
      }
    : layout;
}
