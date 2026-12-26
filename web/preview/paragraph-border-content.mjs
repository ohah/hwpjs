/** Reads the border and fill references of paragraphs and letters once for the whole document. */
export function attachParagraphBorders(editor, content) {
  attach(content, 'paragraphBorders', editor, 'paragraphBorderSources');
  attach(content, 'characterBorders', editor, 'characterBorderSources');
  return content;
}

function attach(content, name, editor, query) {
  content[name] = null;
  if (typeof editor?.[query] !== 'function') return;
  try {
    const borders = editor[query]();
    // HWPX는 고른 테두리를 함께 받고, HWP5는 문서의 테두리 목록에서 번호로 찾습니다.
    content[name] =
      borders.styles || !borders.shapes.length
        ? borders
        : { ...borders, fills: content.hwp5BorderFillSources ?? editor.borderFillSources() };
  } catch (error) {
    content[`${name}Error`] = error.message;
  }
}
