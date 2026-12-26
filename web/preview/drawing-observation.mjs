import { groupedBareDrawingSolidFill } from './drawing-solid-fill.mjs';
import { drawingStrokeParts } from './stroke-dash-pattern.mjs';
import { directGroupOwner } from './group-selection.mjs';
import { createDirectStrokeDrawingQuery } from './drawing-stroke-selection.mjs';
import { createProjectionPairIndex, isProjectionDataOnly } from './projection-pair-index.mjs';
import { hwp5DrawingGeometry } from './hwp5-drawing-geometry.mjs';
import { validateHwp5DrawingAnchors } from '../../js/hwp5-drawing-anchors.mjs';
import { validateHwp5DrawingSources } from '../../js/hwp5-drawing-sources.mjs';
import { validateHwp5DrawingListSources } from '../../js/hwp5-drawing-list-sources.mjs';
import { sourceDisplayPosition, sourceTextChanges } from './text-offsets.mjs';
import { drawingAxisGeometry } from './drawing-axis-geometry.mjs';
import { turnedRendering } from './drawing-rotated-geometry.mjs';
import { holdsShape, standsInLine } from './inline-shape-host.mjs';

const uint = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 0xffffffff && !Object.is(n, -0);
const sameMatrix = (left, right) =>
  Array.isArray(left) &&
  Array.isArray(right) &&
  left.length === 6 &&
  right.length === 6 &&
  left.every((value, index) => Number.isFinite(value) && value === right[index]);
const noText = Object.freeze({ state: 'unavailable' });
const emptyText = Object.freeze({ state: 'available', paragraphs: Object.freeze([]) });
const noQuery = Object.freeze({ get: () => null });
const unique = (index, a, b) => {
  const hit = index.find(a, b);
  return hit.count === 1 ? hit.first : null;
};
const pair = (rows, a, b) => createProjectionPairIndex(rows, a, b);

/** One synchronous read of the current public observation. No selection/write authority or cross-state cache. */
export function createDrawingObservationQuery(content) {
  return drawingObservations(content, false);
}

// Printing may inspect the owned body of a transformed HWP5 rectangle. It never
// makes that rectangle an activation target or changes the selection query.
export function createPrintDrawingObservationQuery(content) {
  return drawingObservations(content, true);
}

function drawingObservations(content, forPrint) {
  if (
    !content ||
    !['hwpx', 'hwp5'].includes(content.format) ||
    content.limited === true ||
    content.window ||
    !Array.isArray(content.drawings)
  )
    return noQuery;
  const h5 = content.format === 'hwp5';
  const names = [
    'drawings',
    'paragraphs',
    ...(h5
      ? [
          'hwp5Drawings',
          'hwp5DrawingLocalTransforms',
          'hwp5DrawingComponents',
          'hwp5DrawingBodies',
          'currentParagraphFlows',
        ]
      : []),
  ];
  const rows = Object.fromEntries(names.map((name) => [name, content[name] ?? []]));
  if ((h5 && !isProjectionDataOnly(rows)) || names.some((name) => !Array.isArray(rows[name])))
    return noQuery;
  const owners = pair(rows.drawings, 'section', 'drawingNode');
  const paragraphs = pair(rows.paragraphs, 'section', 'paragraph');
  const textByOwner = new Map();
  for (const paragraph of rows.paragraphs) {
    const node = paragraph?.drawingText?.drawingNode;
    if (!uint(paragraph?.section) || !uint(node)) continue;
    const key = `${paragraph.section}:${node}`;
    const group = textByOwner.get(key);
    if (group) group.push(paragraph);
    else textByOwner.set(key, [paragraph]);
  }
  const roots = h5 ? pair(rows.hwp5Drawings, 'section', 'componentNode') : null;
  const controls = h5 ? pair(rows.hwp5Drawings, 'section', 'controlNode') : null;
  const locals = h5 ? pair(rows.hwp5DrawingLocalTransforms, 'section', 'component_node') : null;
  const components = h5 ? pair(rows.hwp5DrawingComponents, 'section', 'component_node') : null;
  const bodies = h5 ? pair(rows.hwp5DrawingBodies, 'section', 'ownerNode') : null;
  const flows = h5 ? pair(rows.currentParagraphFlows, 'section', 'paragraph') : null;
  // Preserve Native anchor order and batch boundary conversion once per host.
  // Mapping each owner through the full offset table would multiply owners by offsets.
  const anchorsByHost = new Map(),
    anchorCache = new Map();
  if (h5)
    for (const root of rows.hwp5Drawings) {
      const key = `${root.section}:${root.hostParagraph}`;
      const group = anchorsByHost.get(key);
      if (group) group.push(root);
      else anchorsByHost.set(key, [root]);
    }
  const anchorMatches = (root, host) => {
    const key = `${root.section}:${root.hostParagraph}`;
    if (!anchorCache.has(key)) {
      const matched = new Map();
      anchorCache.set(key, matched);
      try {
        sourceDisplayPosition(0, host.sourceOffsets, host.text.length);
        const group = anchorsByHost.get(key) ?? [],
          boundaries = [];
        let previous = -1;
        for (const item of group) {
          const unit = item.anchorUnit;
          if (
            !uint(unit) ||
            unit <= previous ||
            unit >= host.text.length ||
            host.text[unit] !== '\ufffc'
          )
            return false;
          previous = unit;
          boundaries.push(
            { startUnit: unit, endUnit: unit },
            { startUnit: unit + 1, endUnit: unit + 1 },
          );
        }
        const mapped = sourceTextChanges(boundaries, host.sourceOffsets);
        for (let index = 0; index < group.length; index++) {
          const start = mapped[index * 2].startUnit,
            end = mapped[index * 2 + 1].startUnit;
          matched.set(
            group[index].componentNode,
            start === group[index].anchor?.current_unit && end === start + 8,
          );
        }
      } catch {
        return false;
      }
    }
    return anchorCache.get(key).get(root.componentNode) === true;
  };
  // Current Native errors declare a physical section, not an inferred page/owner.
  // Unknown scope fails closed; an explicitly different section cannot reject this owner.
  const errorSections = new Map();
  const hasTargetErrors = (name, section) => {
    if (!errorSections.has(name)) {
      const errors = content[name],
        sections = new Set();
      let unknown = !Array.isArray(errors) || !isProjectionDataOnly(errors);
      if (!unknown)
        for (const error of errors) {
          if (!uint(error?.section)) unknown = true;
          else sections.add(error.section);
        }
      errorSections.set(name, { unknown, sections });
    }
    const scope = errorSections.get(name);
    return scope.unknown || scope.sections.has(section);
  };
  const cache = new Map();
  return {
    get(section, drawingNode) {
      if (!uint(section) || !uint(drawingNode)) return null;
      const key = `${section}:${drawingNode}`;
      if (cache.has(key)) return cache.get(key);
      cache.set(key, null);
      const row = unique(owners, section, drawingNode),
        source = row?.source;
      if (!row || !source || !uint(row.hostParagraph) || !uint(row.anchorUnit)) return null;
      let root = null,
        geometry = source.geometry;
      let activationSafe =
        (((source.transform_identity === true || drawingAxisGeometry(source)) &&
          source.rendering?.angle === 0) ||
          turnedRendering(source.rendering)) &&
        source.group_context === null;
      if (!h5) {
        if (
          source.drawing_node !== drawingNode ||
          source.paragraph !== row.hostParagraph + 1 ||
          source.anchor_unit !== row.anchorUnit
        )
          return null;
      } else if (row.groupedTextboxInsetsSource === true && source.group_context?.depth === 2) {
        root = unique(roots, section, source.group_context.root_anchor);
        if (!root || root.hostParagraph !== row.hostParagraph || root.anchorUnit !== row.anchorUnit)
          return null;
        geometry = null;
      } else {
        root = unique(roots, section, drawingNode);
        const local = unique(locals, section, drawingNode),
          component = unique(components, section, drawingNode);
        const host = unique(paragraphs, section, row.hostParagraph),
          flow = unique(flows, section, row.hostParagraph);
        if (
          !root ||
          !local ||
          !component ||
          !host ||
          !flow ||
          !uint(row.controlNode) ||
          unique(controls, section, row.controlNode)?.componentNode !== drawingNode ||
          root.controlNode !== row.controlNode ||
          root.hostParagraph !== row.hostParagraph ||
          root.anchorUnit !== row.anchorUnit
        )
          return null;
        const raw = root.source,
          anchor = root.anchor;
        try {
          validateHwp5DrawingSources([raw]);
          validateHwp5DrawingAnchors([anchor]);
          geometry = hwp5DrawingGeometry(raw).geometry;
        } catch {
          return null;
        }
        if (
          raw.component_node !== drawingNode ||
          raw.control_node !== row.controlNode ||
          raw.kind_id !== 0x24726563 ||
          !anchor ||
          anchor.component_node !== drawingNode ||
          anchor.control_node !== row.controlNode ||
          anchor.paragraph !== row.hostParagraph ||
          !uint(anchor.current_unit) ||
          anchor.current_unit > 0xfffffff7 ||
          flow.source_node !== raw.paragraph_node ||
          (!standsInLine(source.geometry) && (flow.top_level !== true || flow.host !== 'body')) ||
          host.clipped === true ||
          typeof host.text !== 'string' ||
          local.owner_node !== row.controlNode ||
          component.owner_node !== row.controlNode
        )
          return null;
        if (!anchorMatches(root, host)) return null;
        // Native H5 local transforms/rotation and the painted projection are independent witnesses.
        // Missing rotations remain unknown; no HWPX address or transform flag is synthesized.
        const rotated = forPrint && raw.rotation_angle > 0 && raw.rotation_angle < 360;
        const scaled =
          forPrint &&
          raw.rotation_angle === 0 &&
          source.caption != null &&
          raw.current_height !== raw.height &&
          raw.original_height === raw.height &&
          raw.original_width === raw.width &&
          raw.current_width === raw.width &&
          raw.component_offset_x === 0 &&
          raw.component_offset_y === 0;
        const turns =
          !rotated &&
          raw.matrix_pairs === 1 &&
          component.matrix_pairs === 1 &&
          (raw.rotation_angle !== 0 || (raw.component_attributes & 3) !== 0);
        const compatibleFrame = turns
          ? true
          : rotated || scaled
            ? raw.matrix_pairs === 1 &&
              component.matrix_pairs === 1 &&
              raw.component_attributes === 0x01000000 &&
              source.rectangle?.points?.[1]?.[0] === raw.original_width &&
              source.rectangle?.points?.[3]?.[1] === raw.original_height &&
              source.geometry?.horizontal_offset === raw.offset_x &&
              source.geometry?.vertical_offset === raw.offset_y &&
              source.flow?.z_order === raw.z_order &&
              Math.round(Math.hypot(local.matrix?.[0], local.matrix?.[3]) * raw.original_width) ===
                raw.current_width &&
              Math.round(Math.hypot(local.matrix?.[1], local.matrix?.[4]) * raw.original_height) ===
                raw.current_height
            : raw.rotation_angle === 0 &&
              drawingAxisGeometry(source) &&
              raw.component_offset_x === 0 &&
              raw.component_offset_y === 0 &&
              raw.current_width === raw.width &&
              raw.current_height === raw.height;
        const matched =
          compatibleFrame &&
          source.group_context === null &&
          raw.rotation_angle === component.rotation_angle &&
          raw.rotation_angle === source.rendering?.angle &&
          component.group_count === 0 &&
          component.kind_id === raw.kind_id &&
          component.attributes === raw.component_attributes &&
          [1, 2].every(
            (bit, index) =>
              source.rendering?.flip?.[index] === ((raw.component_attributes & bit) !== 0),
          ) &&
          source.rendering?.unknown_component_attributes ===
            (raw.component_attributes & ~3) >>> 0 &&
          component.offset_x === raw.component_offset_x &&
          component.offset_y === raw.component_offset_y &&
          component.current_width === raw.current_width &&
          component.current_height === raw.current_height &&
          component.original_width === raw.original_width &&
          component.original_height === raw.original_height &&
          sameMatrix(local.matrix, source.rendering?.matrix) &&
          uint(raw.original_width) &&
          raw.original_width > 0 &&
          uint(raw.original_height) &&
          raw.original_height > 0 &&
          source.geometry?.width === raw.width &&
          source.geometry?.height === raw.height;
        if (!matched) return null;
        activationSafe = !rotated && !scaled;
        for (const name of [
          'hwp5DrawingErrors',
          'hwp5DrawingComponentErrors',
          'hwp5DrawingLocalErrors',
          'hwp5DrawingGeometryErrors',
          'hwp5DrawingMatrixErrors',
          'hwp5DrawingCornerErrors',
        ])
          if (hasTargetErrors(name, section)) return null;
      }
      const measured =
        geometry && typeof geometry === 'object' && !Array.isArray(geometry)
          ? Object.freeze({
              width: geometry.width,
              height: geometry.height,
              width_relative: geometry.width_relative,
              height_relative: geometry.height_relative,
              treat_as_character: geometry.treat_as_character,
            })
          : null;
      const observation = Object.freeze({
        row,
        geometry: measured,
        activationSafe,
        readText() {
          const owned = textByOwner.get(key) ?? [];
          const textOwner = source.text;
          if (!owned.length && !h5) return textOwner == null ? emptyText : noText;
          let body = null;
          if (h5) {
            // Check observation completeness before treating absence as an empty rectangle.
            if (
              hasTargetErrors('hwp5DrawingBodyErrors', section) ||
              !Array.isArray(content.hwp5DrawingBodies)
            )
              return noText;
            const hit = bodies.find(section, drawingNode);
            if (!owned.length && hit.count === 0) return textOwner == null ? emptyText : noText;
            body = hit.count === 1 ? hit.first : null;
            if (
              !body ||
              body.kind !== 'body' ||
              body.controlNode !== root.controlNode ||
              body.ownerNode !== drawingNode ||
              !Array.isArray(body.paragraphs) ||
              body.paragraphs.length !== owned.length ||
              body.source?.paragraph_count !== owned.length
            )
              return noText;
            try {
              validateHwp5DrawingListSources([body.source]);
            } catch {
              return noText;
            }
            if (
              body.source.kind !== 'body' ||
              body.source.control_node !== body.controlNode ||
              body.source.owner_node !== body.ownerNode ||
              body.source.list_node !== body.listNode ||
              textOwner?.list_node !== body.listNode
            )
              return noText;
          } else if (!textOwner || !uint(textOwner.list_node) || !uint(textOwner.node))
            return noText;
          let previous = -1;
          const textRows = [];
          for (let index = 0; index < owned.length; index++) {
            const paragraph = owned[index];
            const text = paragraph.text;
            if (
              !uint(paragraph.paragraph) ||
              paragraph.paragraph <= previous ||
              (h5 && unique(paragraphs, section, paragraph.paragraph) === null) ||
              typeof text !== 'string' ||
              paragraph.clipped === true ||
              paragraph.tableCell ||
              paragraph.tableCaption ||
              paragraph.drawingCaption
            )
              return noText;
            previous = paragraph.paragraph;
            if (h5) {
              const flow = unique(flows, section, paragraph.paragraph);
              if (
                body.paragraphs[index] !== paragraph.paragraph ||
                paragraph.drawingText.listNode !== body.listNode ||
                !flow ||
                !uint(flow.source_node) ||
                flow.host !== 'drawing' ||
                flow.top_level !== false ||
                flow.parent_node !== drawingNode ||
                flow.list_node !== body.listNode
              )
                return noText;
            } else if (
              paragraph.drawingText.listNode !== textOwner.list_node ||
              paragraph.drawingText.textNode !== textOwner.node
            )
              return noText;
            textRows.push(Object.freeze({ paragraph: paragraph.paragraph, text }));
          }
          return Object.freeze({ state: 'available', paragraphs: Object.freeze(textRows) });
        },
      });
      cache.set(key, observation);
      return observation;
    },
  };
}

function createBareHwpxRectangleQuery(content) {
  const rectangleOwners = pair(content.rectangles, 'section', 'drawingNode');
  const paragraphs = pair(content.paragraphs ?? [], 'section', 'paragraph');
  return {
    get(section, drawingNode) {
      const rectangle = rectangleOwners.find(section, drawingNode);
      const row = rectangle.count === 1 ? rectangle.first : null;
      const source = row?.source,
        inLine = standsInLine(source?.geometry);
      if (
        content.limited === true ||
        content.window ||
        !uint(section) ||
        !uint(drawingNode) ||
        !row ||
        row.anchorNode !== drawingNode ||
        !uint(row.hostParagraph) ||
        !uint(row.anchorUnit) ||
        row.error ||
        row.sourceError ||
        row.error_name ||
        !source ||
        (source.stroke?.style !== 0 && !drawingStrokeParts(source.stroke?.style)) ||
        (!inLine && source.flow?.text_wrap !== 3) ||
        source.group_context !== null ||
        !(
          ((source.transform_identity === true || drawingAxisGeometry(source)) &&
            source.rendering?.angle === 0) ||
          turnedRendering(source.rendering)
        )
      )
        return null;
      const host = unique(paragraphs, section, row.hostParagraph);
      if (!holdsShape(host, row.anchorUnit, inLine)) return null;
      // Rectangle inventory carries the anchor in the canonical row. Its
      // rendering source intentionally has no textbox owner aliases.
      return Object.freeze({
        row,
        geometry: source.geometry,
        activationSafe: true,
        readText: () => noText,
      });
    },
  };
}

/** Shared Properties membership, without granting geometry mutation authority. */
function strokeProperties(stroke) {
  const { primitive, source } = stroke.row;
  if (primitive === 'ellipse')
    return { ...stroke, geometry: source.common?.geometry, geometryOnly: true };
  const geometry = source.placement?.geometry;
  if (!geometry || source.placementError) return null;
  return {
    ...stroke,
    geometry: {
      width: geometry.width,
      height: geometry.height,
      width_relative: geometry.widthRelative,
      height_relative: geometry.heightRelative,
      treat_as_character: geometry.treatAsCharacter,
    },
    geometryOnly: true,
  };
}

const isPolygon = ({ source }) => source?.hwpxPolygon === true || source?.hwp5Polygon === true;

function directPolygons(content) {
  // One in a line of the text stands among the rectangles.
  const inLine = (content.rectangles ?? []).filter(isPolygon);
  const polygons = pair(
    inLine.length ? [...(content.polygons ?? []), ...inLine] : content.polygons,
    'section',
    'drawingNode',
  );
  const hwp5 = content.format === 'hwp5';
  return (section, node) => {
    const { first, count } = polygons.find(section, node);
    if (
      count !== 1 ||
      first.anchorNode !== node ||
      (hwp5 ? first.source?.hwp5Polygon !== true : first.source?.hwpxPolygon !== true) ||
      first.source.group_context !== null ||
      content.polygonSourceErrors?.some(
        (entry) =>
          entry.section === section && (entry.drawingNode == null || entry.drawingNode === node),
      )
    )
      return null;
    return {
      row: first,
      geometry: first.source.geometry,
      geometryOnly: true,
      activationSafe: true,
      readText: () => noText,
    };
  };
}

export function createDrawingPropertiesObservationQuery(content) {
  const drawings = createDrawingObservationQuery(content);
  if (content?.format === 'hwp5') {
    const strokes = createDirectStrokeDrawingQuery(content);
    const polygons = directPolygons(content);
    return {
      get(section, node) {
        const observed = drawings.get(section, node);
        const grouped = groupedTextboxForInsets(content, observed);
        if (grouped) return grouped;
        if (!observed && content.limited !== true && !content.window) {
          const stroke = strokes.get(section, node);
          return stroke ? strokeProperties(stroke) : polygons(section, node);
        }
        const source = observed?.row.source;
        if (
          observed?.activationSafe &&
          source?.text === null &&
          source.caption === null &&
          source.has_caption === false &&
          observed.geometry?.treat_as_character === false
        ) {
          const body = observed.readText();
          if (body.state === 'available' && body.paragraphs.length === 0)
            return { ...observed, geometryOnly: true };
        }
        return observed;
      },
    };
  }

  if (
    content?.format !== 'hwpx' ||
    content.limited === true ||
    content.window ||
    !Array.isArray(content.drawings)
  )
    return drawings;
  const drawingOwners = pair(content.drawings, 'section', 'drawingNode');
  const bareRectangles = createBareHwpxRectangleQuery(content);
  const rectangles = pair(content.rectangles, 'section', 'drawingNode');
  const strokes = createDirectStrokeDrawingQuery(content);
  const polygons = directPolygons(content);
  return {
    get(section, node) {
      if (drawingOwners.find(section, node).count !== 0) {
        const observed = drawings.get(section, node);
        return groupedTextboxForInsets(content, observed) ?? observed;
      }
      const affected = (rows) =>
        rows?.some((row) => row.section === section && (row.drawingNode ?? node) === node);
      if (
        affected(content.drawingTextBindingErrors) ||
        affected(content.drawingTextSnapshotErrors) ||
        content.paragraphs?.some(
          (row) =>
            row.section === section &&
            (row.drawingText?.drawingNode === node || row.drawingCaption?.drawingNode === node),
        )
      )
        return null;
      const stroke = strokes.get(section, node);
      if (rectangles.find(section, node).count !== 0) {
        if (affected(content.rectangleSourceErrors)) return null;
        const polygon = polygons(section, node);
        if (polygon) return polygon;
        const rectangle = bareRectangles.get(section, node);
        return rectangle && !stroke ? { ...rectangle, geometryOnly: true } : null;
      }
      if (!stroke) return polygons(section, node);
      const errors =
        stroke.row.primitive === 'ellipse' ? content.ellipseSourceErrors : content.lineErrors;
      return affected(errors) ? null : strokeProperties(stroke);
    },
  };
}

function groupedTextboxForInsets(content, observed) {
  if (
    !observed ||
    !['hwpx', 'hwp5'].includes(content.format) ||
    content.readOnly ||
    content[content.format + 'TextboxInnerInsetsAvailable'] !== true
  )
    return null;
  const { row } = observed;
  const group = row.source.group_context;
  const sourceQualified =
    content.format === 'hwp5'
      ? row.groupedTextboxInsetsSource === true
      : row.plainUnlinkedGroupText === true;
  if (!sourceQualified || group?.depth !== 2) return null;
  const root = directGroupOwner(content, row.section, group.root_anchor);
  if (!root || root.hostParagraph !== row.hostParagraph || root.anchorUnit !== row.anchorUnit)
    return null;
  const body = observed.readText();
  if (body.state !== 'available' || body.paragraphs.length !== 1) return null;
  return { ...observed, geometry: null, groupedTextboxInsets: true };
}

/** Selection only. Fill-only body rectangles have a separate Native inventory. */
export function createDrawingSelectionObservationQuery(content) {
  const drawings = createDrawingObservationQuery(content);
  if (
    !['hwp5', 'hwpx'].includes(content?.format) ||
    content.limited === true ||
    content.window ||
    (content.format === 'hwpx' && !Array.isArray(content.drawings))
  )
    return drawings;
  const drawingOwners = pair(content.drawings ?? [], 'section', 'drawingNode');
  const rectangleOwners = pair(content.rectangles, 'section', 'drawingNode');
  const bareRectangles = createBareHwpxRectangleQuery(content);
  const strokes = createDirectStrokeDrawingQuery(content);
  const polygons = directPolygons(content);
  return {
    get(section, drawingNode) {
      if (drawingOwners.find(section, drawingNode).count !== 0) {
        const observed = drawings.get(section, drawingNode);
        const grouped = groupedTextboxForInsets(content, observed);
        return grouped ? { ...grouped, activationSafe: true } : observed;
      }
      const child = groupedBareDrawingSolidFill(content, { kind: 'drawing', section, drawingNode });
      if (child)
        return { row: child.drawing, activationSafe: true, geometry: null, readText: () => noText };
      const group = directGroupOwner(content, section, drawingNode);
      if (group)
        return { row: group, activationSafe: true, geometry: null, readText: () => noText };
      if (content.format === 'hwp5')
        return strokes.get(section, drawingNode) ?? polygons(section, drawingNode);
      if (rectangleOwners.find(section, drawingNode).count !== 0)
        return polygons(section, drawingNode) ?? bareRectangles.get(section, drawingNode);
      return strokes.get(section, drawingNode) ?? polygons(section, drawingNode);
    },
  };
}
