export function chartPreviewTicks(source, percent = false) {
  if (
    !Array.isArray(source) ||
    source.length < 2 ||
    source.length > 5 ||
    source.some(
      (tick) =>
        !tick ||
        !Number.isFinite(tick.value) ||
        !Number.isFinite(tick.fraction) ||
        tick.fraction < 0 ||
        tick.fraction > 1,
    )
  )
    return null;
  return source.map((tick) => {
    const number = percent ? tick.value * 100 : tick.value;
    if (!Number.isFinite(number))
      return { fraction: tick.fraction, text: tick.value.toExponential(3) + '×100%' };
    const precision = number.toPrecision(4);
    const rounded = Number(precision);
    const text = (Number.isFinite(rounded) ? String(rounded) : precision) + (percent ? '%' : '');
    return { fraction: tick.fraction, text };
  });
}
