/** 셀 테두리와 대각선이 고를 수 있는 선입니다. 목록 순서대로 보여 줍니다. */
export const borderLineLabels: Readonly<Record<string, string>> = Object.freeze({
  NONE: '선 없음',
  SOLID: '실선',
  DASH: '파선',
  DOT: '점선',
  DASH_DOT: '일점쇄선',
  DASH_DOT_DOT: '이점쇄선',
  LONG_DASH: '긴 파선',
  CIRCLE: '원형 점선',
  DOUBLE_SLIM: '이중 실선',
  SLIM_THICK: '얇고 굵은 이중선',
  THICK_SLIM: '굵고 얇은 이중선',
  SLIM_THICK_SLIM: '얇고 굵고 얇은 삼중선',
});
export const borderLineOptions: readonly (readonly [string, string])[] = Object.freeze(
  Object.entries(borderLineLabels),
);
