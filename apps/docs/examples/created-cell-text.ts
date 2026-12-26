import {
  SPLICE_TEXT_COMMAND,
  type CreatedCellTextSelector,
  type HeadlessEditor,
} from '@ohah/hwpjs';

export async function typeInCreatedCell(
  editor: HeadlessEditor,
  cell: CreatedCellTextSelector,
  unit: number,
  text: string,
) {
  const target = await editor.getCreatedCellTextTarget(cell, {
    startUnit: unit,
    endUnit: unit,
  });
  const result = await editor.dispatchCommand(SPLICE_TEXT_COMMAND, {
    target,
    text,
    insertion: {
      character: {
        underline: { kind: 'bottom' },
        strike: { enabled: true },
        textColor: 0x000000,
      },
    },
  });
  if (result.status !== 'committed-with-snapshot') {
    // 반영 후 재관측이 필요한 결과에도 같은 편집을 자동 재전송하지 않습니다.
    throw Error(result.error ?? result.status);
  }
  return result.state;
}
