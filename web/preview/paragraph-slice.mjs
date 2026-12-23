/**
 * 문단의 첫 줄이 시작하는 자리. 보통 0이고, 앞에 놓인 표 뒤에서 글이 시작하는 문단은 그보다 크다.
 * 첫 줄 들여쓰기와 머리표는 이 자리에서 시작하는 줄에 준다.
 */
export const firstLineUnit = (source) => source?.firstLineUnit ?? 0;

/** 조각이면 자르기 전의 문단, 아니면 그대로. 글자 자리는 어느 쪽이든 문단 전체를 기준으로 한다. */
export const wholeParagraph = (paragraph) =>
  paragraph?.wholeText === undefined
    ? paragraph
    : { ...paragraph, text: paragraph.wholeText, wholeText: undefined, textStartUnit: 0 };

/**
 * 표 자리에서 자른 문단 조각. 원래 UTF-16 좌표를 유지한다. 문단 위아래 간격은 조각마다 되풀이되지
 * 않게 부르는 쪽이 따로 둔다.
 */
export const paragraphSlice = (paragraph, start, end, firstUnit) => ({
  ...paragraph,
  text: paragraph.text.slice(start, end),
  textStartUnit: start,
  wholeText: paragraph.wholeText ?? paragraph.text,
  firstLineUnit: firstUnit,
  paragraphShape: { ...paragraph.paragraphShape, before: 0, after: 0 },
});
