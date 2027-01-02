import { pairedSquareLine } from './hwp5-square-line.mjs';
import { isHwp5PaperDiagonal } from './hwp5-paper-line.mjs';
import { validateHwp5DrawingLineEndpoints } from '../../js/hwp5-drawing-line-endpoints.mjs';
import { validateHwp5DrawingStyleSources } from '../../js/hwp5-drawing-style-sources.mjs';
import { hwp5DrawingPaintTail } from './hwp5-drawing-paint-tail.mjs';
import { hwp5DrawingGeometry } from './hwp5-drawing-geometry.mjs';
import { drawingStrokeParts, strokeStyleName } from './stroke-dash-pattern.mjs';
import { hwp5StrokeDisplay } from './hwp5-stroke-display.mjs';
import { decoratedLinePlan } from './decorated-line-plan.mjs';

import { attachHwp5Connectors } from './hwp5-connector-content.mjs';
const arrowStyles = ['NORMAL', 'ARROW', 'SPEAR'];
const arrowLevels = ['SMALL', 'MEDIUM', 'LARGE'];

/** Arrow heads as the bits of the line name them. Null without any, or for a line with another look. */
function arrowPlan(endpoint, attributes, stroke, squares, converted) {
  const heads = [
    ['head', attributes >>> 10, attributes >>> 22, attributes >>> 30],
    ['tail', attributes >>> 16, attributes >>> 26, attributes >>> 31],
  ];
  if (heads.every(([, style]) => (style & 63) === 0)) return undefined;
  const source = {
    sourceOnly: true,
    node: endpoint.line_node,
    attributes: {
      style: strokeStyleName(stroke.style),
      endCap: 'FLAT',
      outlineStyle: 'NORMAL',
      alpha: '0',
      color: `#${stroke.color.toString(16).padStart(6, '0')}`,
      width: String(stroke.width),
    },
  };
  for (const [side, style, size, fill] of heads)
    Object.assign(source.attributes, {
      [`${side}Style`]: squares
        ? 'EMPTY_BOX'
        : converted && (style & 63) === 3
          ? 'CONCAVE_ARROW'
          : (arrowStyles[style & 63] ?? null),
      [`${side}Sz`]: `${arrowLevels[Math.trunc((size & 15) / 3)]}_${arrowLevels[(size & 15) % 3]}`,
      [`${side}fill`]: String(fill & 1),
    });
  const plan = decoratedLinePlan({ node: source.node, endpoints: endpoint.points }, source);
  return plan.state === 'planned' ? plan : null;
}

// The two endpoints already include the complete native rendering matrix.
// In the observed inline group, a half turn accompanies a horizontal flip.
function groupedLineTransform(group, root, style, endpoint) {
  const c = group.component;
  if (c.attributes === 0 && c.rotation_angle === 0) return true;
  if (
    style.fileVersion === 0x05010001 &&
    c.rotation_angle === 0 &&
    c.matrix_pairs === c.group_count + 1 &&
    c.extra_bytes === 43 &&
    (c.attributes === 0x80000 ||
      (c.attributes === 1 &&
        root.source.flags === 0x044a4000 &&
        endpoint.attributes === 1 &&
        endpoint.points[0][1] === endpoint.points[1][1]))
  )
    return true;
  return (
    style.fileVersion === 0x05010001 &&
    [0x042a2211, 0x042a2011].includes(root.source.flags) &&
    style.fill_flags === 0 &&
    style.shadow?.kind === 0 &&
    c.matrix_pairs > 0 &&
    ((c.attributes === 2 && c.rotation_angle === 0) ||
      ([1, 3].includes(c.attributes) && c.rotation_angle === 180)) &&
    endpoint.points[0].some((v, i) => v !== endpoint.points[1][i])
  );
}

// A flat brush matching the outline on an open arrow has no enclosed area.
function solidArrowBrush(source, style, plan) {
  return (
    !!plan &&
    source.flags === 0x046a2000 &&
    style.fileVersion === 0x05010001 &&
    style.tailLayout === 'alpha_shadow_metadata' &&
    style.fill_flags === 1 &&
    style.additional_bytes === 0 &&
    style.pattern?.kind === -1 &&
    style.pattern.background === style.border.color &&
    style.pattern.foreground === style.border.color &&
    style.alpha?.pattern === 0 &&
    style.shadow?.kind === 0
  );
}

// 원본 좌표 해석은 native에 유지하고 현재 표시 앵커와 공통 선 모델만 조립합니다.
export function attachHwp5Lines(editor, content) {
  content.lines = [];
  content.lineErrors = [];
  if (!editor) return content;
  const groupBindings =
    content.hwp5GroupGeometry?.state === 'projected'
      ? (content.hwp5GroupGeometry.lineBindings ?? [])
      : [];
  for (const section of new Set([
    ...(content.hwp5Drawings ?? [])
      .filter((row) => row.source.kind_id === 0x246c696e)
      .map((row) => row.section),
    ...groupBindings.map((row) => row.section),
  ])) {
    try {
      if (
        content.hwp5DrawingErrors?.some((row) => row.section === section) ||
        content.hwp5DrawingStyleErrors?.some((row) => row.section === section)
      )
        throw new Error('IncompleteHwp5LineSources');
      if (typeof editor.drawingLineEndpoints !== 'function')
        throw new Error('Hwp5DrawingLineEndpointsAbiUnavailable');
      const endpoints = validateHwp5DrawingLineEndpoints(editor.drawingLineEndpoints(section));
      const prepared = [];
      const roots = content.hwp5Drawings
        .filter((row) => row.section === section && row.source.kind_id === 0x246c696e)
        .map((root) => ({ root, group: null }));
      for (const group of groupBindings.filter((row) => row.section === section)) {
        if (
          group.component?.component_node !== group.lineNode ||
          group.component.owner_node !== group.parentContainer ||
          group.component.kind_id !== 0x246c696e ||
          group.component.second_id !== null
        )
          throw new Error('Hwp5GroupedLineBindingMismatch');
        const anchors = content.hwp5Drawings.filter(
          (row) =>
            row.section === section &&
            row.componentNode === group.rootAnchor &&
            row.source.kind_id === 0x24636f6e,
        );
        if (
          anchors.length !== 1 ||
          group.hostParagraph !== anchors[0].hostParagraph ||
          group.anchorUnit !== anchors[0].anchorUnit
        )
          throw new Error('UnsupportedHwp5GroupedLineOwner');
        roots.push({ root: anchors[0], group });
      }
      for (const { root, group } of roots) {
        if (
          root.source.component_node !== root.componentNode ||
          root.source.control_node !== root.controlNode
        )
          throw new Error('Hwp5LineOwnerMismatch');
        const componentNode = group?.lineNode ?? root.componentNode,
          ownerNode = group?.parentContainer ?? root.controlNode;
        const matches = endpoints.filter(
          (row) => row.component_node === componentNode && row.owner_node === ownerNode,
        );
        const styles = (content.hwp5DrawingStyles ?? []).filter(
          (row) =>
            row.section === section &&
            row.component_node === componentNode &&
            row.owner_node === ownerNode,
        );
        if (matches.length !== 1 || styles.length !== 1) throw new Error('MissingHwp5LineSource');
        const endpoint = matches[0],
          style = styles[0];
        validateHwp5DrawingStyleSources([style]);
        const tail = hwp5DrawingPaintTail(style),
          attributes = style.border.attributes.raw,
          squares = !group && pairedSquareLine(root.source, style, endpoint),
          stroke = hwp5StrokeDisplay(style.border, squares),
          converted =
            style.fileVersion === 0x05010001 &&
            style.tailLayout === 'alpha_shadow_metadata' &&
            style.shadow?.kind === 0 &&
            style.fill_flags === 0 &&
            (group
              ? group.component.attributes === 0x80000
              : root.source.flags === 0x046a4000 && root.source.component_attributes === 0),
          referencePlan = stroke && arrowPlan(endpoint, attributes, stroke, squares, converted);
        // Table 92's direction correction only reverses the endpoints.
        // An undecorated horizontal or vertical stroke looks the same either way.
        const axisReversal =
          style.fileVersion === 0x05010001 &&
          endpoint.attributes === 1 &&
          root.source.rotation_angle === 0 &&
          ((referencePlan === undefined &&
            endpoint.points[0].some((v, i) => v === endpoint.points[1][i])) ||
            (group &&
              converted &&
              referencePlan?.arrows.length === 1 &&
              referencePlan.arrows[0].style === 'CONCAVE_ARROW'));
        // The source of these cell lines has rotateimage set without any rotation.
        // Native already applied its scale and the two cancelling translations.
        const cellLine =
          !group &&
          style.fileVersion === 0x05010001 &&
          root.source.flags === 0x046a6310 &&
          root.source.component_attributes === 0x80000 &&
          root.source.rotation_angle === 0 &&
          root.source.matrix_pairs === 1 &&
          root.source.component_extra_bytes === 43 &&
          content.paragraphs.some(
            (p) => p.section === section && p.paragraph === root.hostParagraph && p.tableCell,
          );
        // Paper-relative separators keep the reserved line of the root.
        const separator =
          !group &&
          style.fileVersion === 0x05010001 &&
          root.source.flags === 0x043a2000 &&
          root.source.rotation_angle === 0 &&
          root.source.component_attributes === 0x80000 &&
          root.source.matrix_pairs === 1 &&
          root.source.component_extra_bytes === 43 &&
          root.source.width > 0 &&
          root.source.height === 0 &&
          attributes === 0xc0000042 &&
          endpoint.points[0].every((v) => v === 0) &&
          Math.abs(endpoint.points[1][0] - root.source.width) < 0.01 &&
          endpoint.points[1][1] === 0;
        // A scaled upright rule can span one unit in x. Keep both transformed
        // endpoints as written, including the small fractional error in y.
        const paperRule =
          !group &&
          style.fileVersion === 0x05010001 &&
          root.source.component_attributes === 0x80000 &&
          root.source.rotation_angle === 0 &&
          root.source.matrix_pairs === 1 &&
          root.source.component_extra_bytes === 43 &&
          endpoint.points[0].every((v) => v === 0) &&
          ((root.source.flags === 0x046a4000 &&
            attributes === 0xc0000041 &&
            root.source.height === 1 &&
            endpoint.points[1][1] === 0 &&
            Math.abs(endpoint.points[1][0] - root.source.width) < 0.01) ||
            (root.source.flags === 0x044a4700 &&
              attributes === 0xd1000041 &&
              style.tailLayout === 'alpha_shadow_metadata' &&
              style.shadow?.kind === 0 &&
              root.source.width === 1 &&
              root.source.height > 1 &&
              root.source.current_width === root.source.width &&
              root.source.current_height === root.source.height &&
              endpoint.attributes === 0 &&
              endpoint.points[1][0] === 1 &&
              Math.abs(endpoint.points[1][1] - root.source.height) < 0.01));
        if (
          (endpoint.attributes !== 0 && !axisReversal) ||
          endpoint.extra_nonzero ||
          ![0, 2].includes(endpoint.extra_bytes) ||
          (group
            ? !groupedLineTransform(group, root, style, endpoint)
            : (root.source.component_attributes & ~3) !== 0 &&
              !cellLine &&
              !separator &&
              !paperRule &&
              !squares &&
              !isHwp5PaperDiagonal(content, root, endpoint, style)) ||
          style.borderLayout !== 'observed13' ||
          tail.state !== 'selected' ||
          (!squares &&
            (style.fill_flags !== 0 || style.additional_bytes !== 0) &&
            !solidArrowBrush(root.source, style, referencePlan)) ||
          style.metadata?.shadow_alpha ||
          !stroke ||
          !drawingStrokeParts(stroke.style) ||
          ((attributes >>> 6) & 15) !== 1 ||
          referencePlan === null ||
          style.border.outline !== 0
        )
          throw new Error('UnsupportedHwp5LinePaint');
        const source = hwp5DrawingGeometry(root.source),
          g = source.geometry;
        if (source.has_caption) throw new Error('UnsupportedHwp5LineCaption');
        const paragraph = content.paragraphs.filter(
          (row) => row.section === section && row.paragraph === root.hostParagraph,
        );
        if (
          paragraph.length !== 1 ||
          paragraph[0].clipped ||
          paragraph[0].text[root.anchorUnit] !== '\ufffc'
        )
          throw new Error('MissingHwp5LineAnchor');
        prepared.push({
          section,
          lineNode: endpoint.line_node,
          anchorNode: componentNode,
          paragraph: root.hostParagraph,
          ...(group
            ? {
                groupContext: {
                  rootAnchor: group.rootAnchor,
                  parentContainer: group.parentContainer,
                },
              }
            : {}),
          anchorUnit: root.anchorUnit,
          state: referencePlan ? 'reference_located' : 'located',
          ...(referencePlan && { referencePlan }),
          error: null,
          placementError: null,
          endpoints: endpoint.points.map((point) => [...point]),
          rawSource: endpoint,
          stroke,
          placement: {
            geometry: {
              width: g.width,
              height: g.height,
              widthRelative: g.width_relative,
              heightRelative: g.height_relative,
              treatAsCharacter: g.treat_as_character,
              horizontalOffset: g.horizontal_offset,
              verticalOffset: g.vertical_offset,
            },
            position: source.position,
            flow: {
              textWrap: source.text_wrap,
              zOrder: source.z_order,
              outsideMargins: [...source.out_margin],
            },
          },
        });
      }
      if (new Set(prepared.map((row) => row.anchorNode)).size !== roots.length)
        throw new Error('AmbiguousHwp5LineSource');
      content.lines.push(...prepared);
    } catch (error) {
      content.lineErrors.push({ section, error: error.message });
    }
  }
  return attachHwp5Connectors(editor, content);
}
