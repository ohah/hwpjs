/** Reads the border and fill references once for the whole document. */
export function attachParagraphBorders(editor, content) {
  content.paragraphBorders = null;
  if (typeof editor?.paragraphBorderSources !== 'function') return content;
  try {
    const borders = editor.paragraphBorderSources();
    // HWPX는 고른 테두리를 함께 받고, HWP5는 문서의 테두리 목록에서 번호로 찾습니다.
    content.paragraphBorders =
      borders.styles || !borders.shapes.length
        ? borders
        : { ...borders, fills: content.hwp5BorderFillSources ?? editor.borderFillSources() };
  } catch (error) {
    content.paragraphBordersError = error.message;
  }
  return content;
}
