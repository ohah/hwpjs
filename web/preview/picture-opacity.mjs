/** How much of a picture covers what is behind it. Files count its transparency from 0 to 255. */
export function pictureOpacity(alpha) {
  const value = Number(alpha ?? 0);
  return Number.isInteger(value) && value >= -128 && value <= 255 ? 1 - (value & 255) / 255 : 1;
}
