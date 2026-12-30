import { connectorReferencePath } from './connector-reference-path.mjs';
import { decoratedLinePlan } from './decorated-line-plan.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';

// Coordinates already include the local transform. Only the last leg fixes the arrow direction.
export function connectorPaintPlan(node, points, stroke) {
  const fail = { state: 'unavailable', error: 'UnsupportedConnectorControlPath' };
  if (points.length === 2) return decoratedLinePlan({ node, endpoints: points }, stroke);
  if (
    points.length !== 4 ||
    stroke.attributes?.style !== 'SOLID' ||
    stroke.attributes.headStyle !== 'NORMAL' ||
    stroke.attributes.tailStyle !== 'ARROW' ||
    !points.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))
  )
    return fail;
  const plan = decoratedLinePlan({ node, endpoints: points.slice(-2) }, stroke);
  if (plan.state !== 'planned') return plan;
  return {
    ...plan,
    endpoints: [points[0].map(hwpUnitPixels), plan.endpoints[1]],
    bends: points.slice(1, 3).map((p) => p.map(hwpUnitPixels)),
  };
}

export function connectorReferenceContent(editor, section, node, source, stroke, owner) {
  try {
    const flat = source.geometry.flattened_native_id === 610496364;
    if (flat && (owner?.anchor_node !== node || owner?.node !== node || owner?.current !== true))
      throw Error('ConnectorOwnerBindingMismatch');
    if (!flat)
      for (const point of [source.geometry.start, source.geometry.end]) {
        if (!point || point.subject_id_ref !== '0') throw new Error('UnresolvedConnectorSubject');
      }
    if (!stroke) throw new Error('ConnectorStrokeUnavailable');
    const head = stroke.attributes?.headStyle,
      tail = stroke.attributes?.tailStyle;
    const type = source.geometry.raw_type;
    if (
      (type === 'STRAIGHT_NOARROW' && (head !== 'NORMAL' || tail !== 'NORMAL')) ||
      ((flat || ['STRAIGHT_ONEWAY', 'STROKE_ONEWAY'].includes(type)) &&
        (head !== 'NORMAL' || tail !== 'ARROW')) ||
      (type === 'STRAIGHT_BOTH' && (head !== 'ARROW' || tail !== 'ARROW'))
    )
      throw new Error('ConnectorArrowTypeMismatch');
    if (typeof editor.connectorRenderingSource !== 'function')
      throw new Error('HwpxConnectorRenderingSourceAbiUnavailable');
    if (typeof editor.connectorPlacementSource !== 'function')
      throw new Error('HwpxConnectorPlacementSourceAbiUnavailable');
    const path = connectorReferencePath(source, editor.connectorRenderingSource(section, node));
    if (path.state !== 'planned') throw new Error(path.error);
    const plan = connectorPaintPlan(node, path.route ?? path.endpoints, stroke);
    if (plan.state !== 'planned') throw new Error(plan.error);
    const placement = editor.connectorPlacementSource(section, node);
    return {
      line: {
        section,
        lineNode: node,
        connectorNode: node,
        paragraph: owner.paragraph - 1,
        anchorNode: owner.anchor_node,
        anchorUnit: owner.anchor_unit,
        endpoints: path.endpoints,
        placement,
        referencePlan: plan,
        state: 'reference_located',
        error: null,
      },
      error: null,
    };
  } catch (error) {
    return { line: null, error: error.message };
  }
}
