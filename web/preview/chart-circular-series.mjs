/** First source series only: ISO 29500 ofPie and MS-OI29500 pie/pie3D. A pie passes over a series
 * without any value, as Hangul does; a pie of pie stays empty then.
 * The source model keeps all series. Do not apply this rule to doughnut rings.
 */
export function chartFirstCircularSeries(data) {
  if (!['pieChart', 'pie3DChart', 'ofPieChart'].includes(data.kind))
    return { state: 'unavailable', reason: 'UnsupportedFirstCircularSeriesKind' };
  if (!data.rows.length) return { state: 'unavailable', reason: 'EmptyCircularData' };
  const row =
    (data.kind !== 'ofPieChart' &&
      data.rows.find((series) => series.points.some((point) => point.value !== null))) ||
    data.rows[0];
  return {
    state: 'selected',
    row,
    non_displayed_series_nodes: data.rows
      .filter((series) => series !== row)
      .map((series) => series.series_node),
    warnings:
      data.rows.length > 1
        ? [data.kind === 'ofPieChart' ? 'SourceOfPieFirstSeries' : 'OfficePieFirstSeries']
        : [],
  };
}
