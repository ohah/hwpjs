// 현재 문단 모양의 표시용 복사본이며 편집 모델이 아닙니다.
import { paragraphFormatOptions } from './paragraph-format-options.mjs';
import { attachParagraphBorders } from './paragraph-border-content.mjs';
import { hwp5ParagraphGeometry } from './hwp5-paragraph-geometry.mjs';
export function attachHwp5ParagraphFormats(editor, content, available) {
  content.paragraphFormatAvailable = false;
  if (!editor || !available) return content;
  const displayOnly = Boolean(content.readOnly);
  let shapes = null;
  try {
    shapes = editor.paragraphShapes();
  } catch (error) {
    content.paragraphDisplayError = error.message;
    if (displayOnly) return content;
  }
  // Text protection still permits display. Keep command targets and options private to editable views.
  if (!displayOnly) {
    content.paragraphShapeCount = editor.paragraphShapeCount();
    content.paragraphShapeOptions = paragraphFormatOptions(
      Array.from({ length: content.paragraphShapeCount }, (_, id) => id),
      shapes ?? [],
    );
  }
  for (const paragraph of content.paragraphs) {
    if (paragraph.clipped) continue;
    let id;
    try {
      id = editor.paragraphShapeId(paragraph.section, paragraph.paragraph);
    } catch (error) {
      if (!displayOnly) throw error;
      content.paragraphDisplayError = error.message;
      continue;
    }
    if (!displayOnly) paragraph.paraShapeId = id;
    // Cell/drawing projections can omit the document envelope. Retain the
    // source format so they do not inherit prototype font floors/insets.
    if (shapes) paragraph.paragraphShape = hwp5ParagraphGeometry(shapes[id]);
  }
  if (displayOnly) return content;
  attachParagraphBorders(editor, content);
  content.paragraphFormatAvailable = true;
  return content;
}
