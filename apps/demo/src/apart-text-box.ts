import { standsApart } from '../../../packages/core/src/commands/text-owner.ts';
// @ts-ignore Shared canonical display ownership.
import { paragraphSelectionOwner } from '../../../web/preview/paragraph-selection.mjs';
import type { EditorState, SelectionTarget } from '@hwpjs/core';

/** 글상자·머리말·꼬리말·각주의 글에 새 개체를 넣을 때 제안하는 크기입니다. */
export interface ApartTextBox {
  readonly width: number;
  readonly height: number;
  readonly apart: true;
}

// 줄 너비를 아직 모를 때 쓰는 50 mm와, 머리말·각주에 어울리는 높이 15 mm입니다.
const FALLBACK_WIDTH = 14173;
const AREA_HEIGHT = 4252;

interface Row {
  readonly section: number;
  readonly paragraph: number;
  readonly drawingText?: { readonly drawingNode: number };
}
interface Drawing {
  readonly section: number;
  readonly drawingNode: number;
  readonly source?: { readonly geometry?: { readonly width: number; readonly height: number } };
}

/** 커서가 본문이나 표 셀에 있으면 undefined입니다. 엔진은 커서의 글을 다시 확인합니다. */
export function apartTextBox(
  state: EditorState,
  lineWidth?: number | null,
): ApartTextBox | undefined {
  const caret = state.selection as SelectionTarget | null | undefined;
  const content = state.content as
    | { paragraphs?: readonly Row[]; drawings?: readonly Drawing[] }
    | undefined;
  const row = content?.paragraphs?.find(
    (p) => p.section === caret?.section && p.paragraph === caret.paragraph,
  );
  if (!row || !standsApart({ owner: paragraphSelectionOwner(row) ?? '', section: row.section }))
    return;
  const known = Number.isSafeInteger(lineWidth) && lineWidth! > 0;
  const frame = content?.drawings?.find(
    (d) => d.section === row.section && d.drawingNode === row.drawingText?.drawingNode,
  )?.source?.geometry;
  const width = known ? lineWidth! : Math.min(FALLBACK_WIDTH, frame?.width ?? FALLBACK_WIDTH);
  // 글상자의 위아래 여백은 보통 좌우 여백과 같습니다.
  const height = frame
    ? Math.max(frame.height - Math.max(0, frame.width - width), Math.ceil(frame.height / 2), 1)
    : AREA_HEIGHT;
  return Object.freeze({ width, height, apart: true });
}
