import type { HeadlessEditor } from '@ohah/hwpjs';

declare const editor: HeadlessEditor;

// 여기부터 문서에 보입니다.
import {
  createParagraphSelection,
  EDIT_HWP5_EQUATION_SCRIPT_COMMAND,
  hwp5EquationScriptSources,
} from '@ohah/hwpjs';

const state = editor.getEditorState();
// 예제 문서의 본문 수식과 version-only 배치를 확인한 뒤 실행합니다.
const row = hwp5EquationScriptSources(state).find((row) => row.issue === null);
if (row) {
  const { section, paragraph, unit, equationNode } = row;
  await editor.setSelection(
    createParagraphSelection(state, { section, paragraph, startUnit: unit, endUnit: unit + 1 }),
  );
  const read = await editor.getHwp5EquationScript({
    section,
    equationNode,
    layout: 'version-only',
  });
  if (read.state === 'available') {
    const result = await editor.dispatchCommand(EDIT_HWP5_EQUATION_SCRIPT_COMMAND, {
      target: read.target,
      script: 'x over 7 + sqrt 2',
    });
    console.log(result.status);
  }
}
