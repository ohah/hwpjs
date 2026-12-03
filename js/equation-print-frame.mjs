const uint = (value) =>
  Number.isInteger(value) && !Object.is(value, -0) && value >= 0 && value <= 0xffffffff;

export function validEquationPrintFrame(frame) {
  const { width, height, margins } = frame ?? {};
  return (
    uint(width) &&
    width > 0 &&
    uint(height) &&
    height > 0 &&
    Array.isArray(margins) &&
    margins.length === 4 &&
    margins.every(uint)
  );
}
