/**
 * 한글이 글머리표에 쓰는 사설 영역 기호. U+F000에 기호 글꼴(Wingdings)의 문자 코드를 더한 값이다.
 * 그 글꼴이 없는 환경에서도 같은 모양을 그리도록 유니코드 기호로 바꾼다.
 * 표에 없는 기호는 다른 모양으로 짐작하지 않는다.
 */
const glyphs = new Map(
  Object.entries({
    0x46: '☞',
    0x6c: '●',
    0x6d: '❍',
    0x6e: '■',
    0x6f: '□',
    0x71: '❑',
    0x72: '❒',
    0x73: '⬧',
    0x75: '◆',
    0x76: '❖',
    0x77: '⬥',
    0x78: '⌧',
    0x9e: '·',
    0x9f: '•',
    0xa1: '○',
    0xa4: '◉',
    0xa5: '◎',
    0xa7: '▪',
    0xa8: '◻',
    0xab: '★',
    0xd8: '➢',
    0xe8: '➔',
    0xf0: '⇨',
    0xfb: '✗',
    0xfc: '✓',
    0xfd: '☒',
    0xfe: '☑',
  }).map(([code, glyph]) => [0xf000 + Number(code), glyph]),
);
// 그림 문자로도 쓰이는 기호는 글자 모양으로 그리게 한다.
const pictographic = /\p{Extended_Pictographic}/u;

/** 글머리표 문자를 화면에 그릴 글자로 바꾼다. 그릴 수 없으면 null. */
export function bulletGlyph(scalar) {
  if (!Number.isInteger(scalar) || scalar <= 0x20 || scalar > 0x10ffff) return null;
  if ((scalar >= 0x7f && scalar <= 0x9f) || (scalar >= 0xd800 && scalar <= 0xdfff)) return null;
  // 소프트 하이픈은 글머리표로 쓰면 줄표로 보인다.
  if (scalar === 0xad) return '-';
  if ((scalar >= 0xe000 && scalar <= 0xf8ff) || scalar >= 0xf0000)
    return glyphs.get(scalar) ?? null;
  const glyph = String.fromCodePoint(scalar);
  return pictographic.test(glyph) ? glyph + '\ufe0e' : glyph;
}
