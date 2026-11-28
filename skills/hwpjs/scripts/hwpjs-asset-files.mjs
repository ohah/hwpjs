export const BASE_SKILL_ASSETS = Object.freeze([
  'cli.mjs',
  'mcp.mjs',
  'hwpjs.wasm',
  'LICENSE',
  'THIRD_PARTY_NOTICES.md',
]);
export const CHART_CANVAS_ASSETS = Object.freeze([
  'chart-canvas.cjs',
  'chart-canvas.wasm.gz',
  'chart-sans-kr.otf.gz',
  'chart-canvas-NOTICES.txt',
]);

// The portable renderer, its Korean font and their notices move together.
export function skillAssetFiles(names) {
  const actual = new Set(names);
  const portable = CHART_CANVAS_ASSETS.some((name) => actual.has(name));
  const expected = portable ? [...BASE_SKILL_ASSETS, ...CHART_CANVAS_ASSETS] : BASE_SKILL_ASSETS;
  return actual.size === expected.length && expected.every((name) => actual.has(name))
    ? expected
    : null;
}
