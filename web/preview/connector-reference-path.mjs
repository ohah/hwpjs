// Explicit RHWP reference policy for straight two-terminal control paths.
export function connectorReferencePath(source, rendering) {
  const fail = (error) => ({ state: 'unavailable', error });
  if (
    source?.sourceOnly !== true ||
    rendering?.sourceOnly !== true ||
    source.node !== rendering.node ||
    rendering.coordinateSpace !== 'renderingInfo'
  )
    return fail('ConnectorPathBindingMismatch');
  const raw = source.geometry;
  if (
    raw?.raw_type === 'STROKE_ONEWAY' &&
    raw.controls_present &&
    raw.controls?.length === 4 &&
    rendering.controls?.length === 4 &&
    ['3', '2', '2', '26'].every(
      (type, i) =>
        raw.controls[i]?.control_type === type &&
        Array.isArray(rendering.controls[i]) &&
        rendering.controls[i].length === 2 &&
        rendering.controls[i].every(Number.isFinite),
    )
  ) {
    const route = rendering.controls.map((p) => p.slice());
    return { state: 'planned', policy: 'rhwp_reference', endpoints: [route[0], route[3]], route };
  }
  const flattened = raw?.flattened_native_id === 610496364;
  if (
    flattened &&
    (raw.raw_type !== null ||
      raw.start !== null ||
      raw.end !== null ||
      raw.controls_present !== false ||
      raw.controls?.length !== 0 ||
      rendering.controls?.length !== 0)
  )
    return fail('UnsupportedConnectorControlPath');
  if (
    !raw ||
    (!flattened && !['STRAIGHT_NOARROW', 'STRAIGHT_ONEWAY', 'STRAIGHT_BOTH'].includes(raw.raw_type))
  )
    return fail('UnsupportedConnectorPathType');
  let points;
  if (!raw.controls_present && raw.controls?.length === 0) points = rendering.endpoints;
  else if (
    raw.controls?.length === 2 &&
    raw.controls[0].control_type === '3' &&
    raw.controls[1].control_type === '26' &&
    rendering.controls?.length === 2
  )
    points = rendering.controls;
  else return fail('UnsupportedConnectorControlPath');
  if (
    !Array.isArray(points) ||
    points.length !== 2 ||
    !points.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))
  )
    return fail('InvalidConnectorPathPoints');
  if (
    flattened &&
    (points[0].some((v) => v !== 0) ||
      !points[1].every((v) => Number.isInteger(v) && v >= 0 && v <= 0x7fffffff) ||
      points[1].filter((v) => v > 0).length !== 1)
  )
    return fail('InvalidConnectorPathPoints');
  return { state: 'planned', policy: 'rhwp_reference', endpoints: points.map((p) => p.slice()) };
}
