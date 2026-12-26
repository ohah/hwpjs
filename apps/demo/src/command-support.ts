// @ts-ignore Existing display enum owns the alignment names, not Native ordinals.
import { paragraphAlignments } from '../../../web/preview/paragraph-alignments.mjs';
import type { ActionAvailability, DemoCommand } from './shell-contract.ts';

// UI intent metadata, not claims about Native implementation. A bridge owns
// current capability and must revalidate its target at dispatch.
const entry = (label: string, category: string, selection = false, document = true) =>
  Object.freeze({ label, category, selection, document });
const alignmentLabel = (key: 'DISTRIBUTE' | 'DISTRIBUTE_SPACE'): string => {
  const found = (paragraphAlignments as readonly { key: string; label: string }[]).find(
    (value) => value.key === key,
  );
  if (!found) throw Error('UnknownParagraphAlignment');
  return found.label;
};
export const DEMO_COMMAND_REGISTRY = Object.freeze({
  'page-settings': entry('편집 용지', '쪽'),
  'insert-page-break': entry('쪽 나누기', '쪽'),
  'insert-column-break': entry('단 나누기', '쪽'),
  'edit-page-restart': entry('기존 새 쪽 번호 편집', '쪽'),
  'new-document': entry('새 문서', '문서', false, false),
  save: entry('저장', '문서'),
  'save-as': entry('다른 이름으로 저장', '문서'),
  'print-preview': entry('인쇄 미리보기', '문서'),
  'insert-document': entry('문서 끼워 넣기', '문서', true),
  'block-selection': entry('블록 설정', '편집'),
  'table-cell-block': entry('셀 블록 설정', '표'),
  'table-cell-block-extend': entry('셀 블록 확장', '표'),
  'table-cell-split': entry('셀 나누기', '표'),
  'table-cell-merge': entry('셀 합치기', '표'),
  'table-cell-width-equal': entry('셀 너비를 같게', '표'),
  'table-divide': entry('표 나누기', '표'),
  'table-join': entry('표 붙이기', '표'),
  'table-flip-rows': entry('표 줄 뒤집기', '표'),
  'table-flip-columns': entry('표 칸 뒤집기', '표'),
  'table-transpose': entry('줄과 칸 바꾸기', '표'),
  'table-fill': entry('자동 채우기', '표'),
  'table-sum': entry('블록 합계', '표'),
  'table-average': entry('블록 평균', '표'),
  'table-product': entry('블록 곱', '표'),
  'table-cell-height-equal': entry('셀 높이를 같게', '표'),
  undo: entry('실행 취소', '편집'),
  redo: entry('다시 실행', '편집'),
  cut: entry('잘라내기', '클립보드', true),
  copy: entry('복사', '클립보드', true),
  paste: entry('붙여넣기', '클립보드', true),
  find: entry('찾기', '검색'),
  'find-next': entry('다시 찾기', '검색'),
  replace: entry('바꾸기', '검색'),
  'format-copy': entry('서식 복사', '서식', true),
  'insert-shape': entry('도형', '삽입'),
  'insert-image': entry('그림', '삽입', true),
  'insert-table': entry('표', '삽입', true),
  'generated-table-insert-row-before': entry('위에 행 삽입', '표', true),
  'generated-table-insert-row': entry('아래에 행 삽입', '표', true),
  'generated-table-delete-row': entry('선택 행 삭제', '표', true),
  'generated-table-insert-column-before': entry('왼쪽에 열 삽입', '표', true),
  'generated-table-insert-column': entry('오른쪽에 열 삽입', '표', true),
  'generated-table-delete-column': entry('선택 열 삭제', '표', true),
  'delete-original-table': entry('표 전체 삭제', '표', true),
  'table-cell-properties': entry('표/셀 속성', '표', true),
  'table-cell-appearance': entry('셀 테두리/배경', '표', true),
  'table-cell-picture': entry('셀 배경 그림', '표', true),
  'table-cell-background': entry('셀 배경', '표', true),
  'table-cell-border': entry('셀 테두리', '표', true),
  'insert-chart': entry('차트', '삽입', true),
  'insert-equation': entry('수식', '삽입', true),
  'edit-chart-data': entry('기존 차트 데이터 편집', '개체'),
  'delete-chart-object': entry('차트 삭제', '개체'),
  'delete-picture-object': entry('그림 삭제', '개체'),
  'delete-equation-object': entry('수식 삭제', '개체'),
  'edit-equation-color': entry('수식 색상', '개체'),
  'edit-drawing-outline-color': entry('윤곽선 색상', '개체'),
  'edit-drawing-outline-width': entry('윤곽선 두께', '개체'),
  'edit-drawing-outline-style': entry('윤곽선 스타일', '개체'),
  'edit-drawing-fill-color': entry('채우기 색상', '개체'),
  'delete-drawing-object': entry('도형 삭제', '개체'),
  'object-to-front': entry('맨 앞으로', '개체'),
  'object-forward': entry('앞으로', '개체'),
  'object-backward': entry('뒤로', '개체'),
  'object-to-back': entry('맨 뒤로', '개체'),
  'objects-left': entry('왼쪽 맞춤', '개체'),
  'objects-center': entry('가운데 맞춤', '개체'),
  'objects-right': entry('오른쪽 맞춤', '개체'),
  'objects-top': entry('위쪽 맞춤', '개체'),
  'objects-middle': entry('중간 맞춤', '개체'),
  'objects-bottom': entry('아래쪽 맞춤', '개체'),
  'objects-same-width': entry('너비를 같게', '개체'),
  'objects-same-height': entry('높이를 같게', '개체'),
  'objects-same-size': entry('너비와 높이를 같게', '개체'),
  'object-group': entry('개체 묶기', '개체'),
  'object-ungroup': entry('개체 풀기', '개체'),
  'object-points': entry('점 편집', '개체'),
  'object-turn-right': entry('오른쪽으로 90도 회전', '개체'),
  'object-turn-left': entry('왼쪽으로 90도 회전', '개체'),
  'object-turn': entry('개체 회전', '개체'),
  'object-flip-horizontal': entry('좌우 대칭', '개체'),
  'object-flip-vertical': entry('상하 대칭', '개체'),
  'edit-equation': entry('기존 수식 편집', '개체'),
  'delete-note': entry('현재 주석 삭제', '삽입', true),
  'insert-footnote': entry('각주', '삽입', true),
  'insert-endnote': entry('미주', '삽입', true),
  'insert-link': entry('링크', '삽입', true),
  'insert-symbol': entry('기호', '삽입', true),
  'character-properties': entry('글자 속성', '서식', true),
  'paragraph-properties': entry('문단 속성', '서식', true),
  'paragraph-style': entry('스타일', '서식', true),
  'narrow-line-spacing': entry('줄 간격 좁게', '서식', true),
  'widen-line-spacing': entry('줄 간격 넓게', '서식', true),
  'paragraph-bullets': entry('글머리표 적용/해제', '서식', true),
  'paragraph-number': entry('문단 번호 적용/해제', '서식', true),
  'paragraph-number-shape': entry('문단 번호 모양', '서식', true),
  'restart-paragraph-number': entry('문단 번호 새로 시작', '서식', true),
  'deepen-number': entry('번호 한 수준 아래로', '서식', true),
  'raise-number': entry('번호 한 수준 위로', '서식', true),
  'move-paragraph-up': entry('문단 위로 옮기기', '편집'),
  'move-paragraph-down': entry('문단 아래로 옮기기', '편집'),
  'object-properties': entry('개체 속성', '서식'),
  'select-behind-text-object': entry('글 뒤 개체 선택', '개체'),
  'select-group-object': entry('그룹 선택', '개체'),
  'insert-header': entry('머리말', '삽입'),
  'insert-footer': entry('꼬리말', '삽입'),
  'page-area-options': entry('머리말/꼬리말 넣기', '삽입'),
  'page-area-pages': entry('머리말/꼬리말 적용 쪽', '쪽'),
  'insert-page-number': entry('쪽 번호 넣기', '삽입'),
  'insert-new-number': entry('새 번호로 시작', '쪽'),
  'hide-page-parts': entry('쪽 감추기', '쪽'),
  'page-border': entry('쪽 테두리/배경', '쪽'),
  'section-break': entry('구역 나누기', '쪽'),
  'section-settings': entry('구역 설정', '쪽'),
  'master-page': entry('바탕쪽', '쪽'),
  'document-info': entry('문서 정보', '문서'),
  'make-contents': entry('차례 만들기', '문서'),
  'drop-cap': entry('문단 첫 글자 장식', '서식'),
  'cross-reference': entry('상호 참조', '삽입'),
  'refresh-fields': entry('모두 새로 고침', '문서'),
  'follow-link': entry('링크로 이동', '문서', true),
  'go-to': entry('찾아가기', '문서'),
  'outline-view': entry('개요 보기', '보기'),
  'outline-shape': entry('개요 번호 모양', '서식'),
  'paragraph-outline': entry('개요 적용/해제', '서식', true),
  'column-settings': entry('다단 설정', '쪽'),
  'toggle-paragraph-marks': entry('문단 부호', '보기'),
  'toggle-marks': entry('조판 부호', '보기'),
  'toggle-grid': entry('격자', '보기'),
  'toggle-transparent-lines': entry('투명 선', '보기'),
  'insert-comment': entry('메모', '삽입', true),
  'insert-caption': entry('캡션 넣기', '삽입'),
  'insert-click-field': entry('누름틀 넣기', '삽입', true),
  'insert-bookmark': entry('책갈피', '삽입'),
  'insert-date': entry('날짜/시간 넣기', '삽입', true),
  'insert-dutmal': entry('덧말 넣기', '삽입', true),
  'insert-overlap': entry('글자 겹치기', '삽입', true),
  'insert-band': entry('문단 띠', '삽입', true),
  'delete-comment': entry('메모 지우기', '삽입', true),
  'delete-page-area': entry('머리말/꼬리말 지우기', '삽입', true),
  'word-count': entry('문서 통계', '문서'),
  bold: entry('굵게', '서식', true),
  italic: entry('기울임', '서식', true),
  underline: entry('밑줄', '서식', true),
  strike: entry('취소선', '서식', true),
  'text-color': entry('글자 색', '서식', true),
  'font-name': entry('언어별 글꼴', '서식', true),
  'align-left': entry('왼쪽 정렬', '서식', true),
  'align-center': entry('가운데 정렬', '서식', true),
  'align-right': entry('오른쪽 정렬', '서식', true),
  'align-justify': entry('양쪽 정렬', '서식', true),
  'align-distribute': entry(alignmentLabel('DISTRIBUTE'), '서식', true),
  'align-distribute-space': entry(alignmentLabel('DISTRIBUTE_SPACE'), '서식', true),
  'zoom-in': entry('확대', '보기', false, false),
  'zoom-out': entry('축소', '보기', false, false),
  'zoom-reset': entry('100%로 보기', '보기', false, false),
  'grow-font-size': entry('글자 크게', '서식', true),
  'shrink-font-size': entry('글자 작게', '서식', true),
  'widen-char-spacing': entry('자간 넓게', '서식', true),
  'narrow-char-spacing': entry('자간 좁게', '서식', true),
  'widen-char-ratio': entry('평으로', '서식', true),
  'narrow-char-ratio': entry('장으로', '서식', true),
  superscript: entry('위 첨자', '서식', true),
  subscript: entry('아래 첨자', '서식', true),
  'plain-text': entry('보통 모양', '서식', true),
  'widen-left-margin': entry('왼쪽 여백 늘이기', '서식', true),
  'narrow-left-margin': entry('왼쪽 여백 줄이기', '서식', true),
  'widen-right-margin': entry('오른쪽 여백 늘이기', '서식', true),
  'narrow-right-margin': entry('오른쪽 여백 줄이기', '서식', true),
  'widen-side-margins': entry('양쪽 여백 늘이기', '서식', true),
  'narrow-side-margins': entry('양쪽 여백 줄이기', '서식', true),
  'indent-first-line': entry('첫 줄 들여쓰기', '서식', true),
  'outdent-first-line': entry('첫 줄 내어쓰기', '서식', true),
  'text-color-black': entry('검정 글자 색', '서식', true),
  'text-color-red': entry('빨강 글자 색', '서식', true),
  'text-color-blue': entry('파랑 글자 색', '서식', true),
  'text-color-purple': entry('자주 글자 색', '서식', true),
  'text-color-green': entry('초록 글자 색', '서식', true),
  'text-color-yellow': entry('노랑 글자 색', '서식', true),
  'text-color-cyan': entry('청록 글자 색', '서식', true),
  'text-color-white': entry('흰색 글자 색', '서식', true),
  'set-font-size': entry('글자 크기', '서식', true),
  'set-zoom': entry('확대·축소', '보기', false, false),
} satisfies Record<DemoCommand, ReturnType<typeof entry>>);
export const DEMO_COMMANDS = Object.freeze(Object.keys(DEMO_COMMAND_REGISTRY) as DemoCommand[]);
// 문서의 글을 읽거나 고치지 않는 명령과, 입력 대기열을 스스로 갖는 명령(실행 취소·붙여넣기)이다.
const immediate: ReadonlySet<string> = new Set([
  'new-document',
  'undo',
  'redo',
  'paste',
  'find',
  'replace',
  'set-zoom',
  'zoom-in',
  'zoom-out',
  'zoom-reset',
  'toggle-marks',
  'toggle-grid',
  'toggle-transparent-lines',
  'toggle-paragraph-marks',
]);
/** 방금 친 글자에 작용하므로 그 글자가 저장된 뒤에 실행해야 하는 명령인지. */
export const waitsForInput = (command: string): boolean =>
  Object.hasOwn(DEMO_COMMAND_REGISTRY, command) && !immediate.has(command);
// 창 없이 곧바로 문서의 구조나 문단 모양을 바꾸는 명령이다.
const holding: ReadonlySet<string> = new Set([
  'generated-table-insert-row',
  'generated-table-insert-row-before',
  'generated-table-delete-row',
  'generated-table-insert-column',
  'generated-table-insert-column-before',
  'generated-table-delete-column',
  'table-cell-merge',
  'table-cell-width-equal',
  'table-cell-height-equal',
  'delete-original-table',
  'table-divide',
  'table-join',
  'table-flip-rows',
  'table-flip-columns',
  'table-transpose',
  'table-fill',
  'table-sum',
  'table-average',
  'table-product',
  'insert-footnote',
  'insert-endnote',
  'delete-note',
  'insert-page-break',
  'insert-column-break',
  'insert-header',
  'insert-footer',
  'insert-caption',
  'insert-band',
  'delete-comment',
  'delete-page-area',
  'section-break',
  'insert-comment',
  'refresh-fields',
  'move-paragraph-up',
  'move-paragraph-down',
  'align-left',
  'align-center',
  'align-right',
  'align-justify',
  'align-distribute',
  'align-distribute-space',
  'narrow-line-spacing',
  'widen-line-spacing',
  'paragraph-number',
  'deepen-number',
  'raise-number',
  'widen-left-margin',
  'narrow-left-margin',
  'widen-right-margin',
  'narrow-right-margin',
  'widen-side-margins',
  'narrow-side-margins',
  'indent-first-line',
  'outdent-first-line',
]);
/** 끝날 때까지 뒤에 친 글을 세워 두었다가 옮겨진 커서에 넣어야 하는 명령인지. */
export const holdsInput = (command: string): boolean => holding.has(command);
export type CommandSupportKind =
  | 'available'
  | 'disposed'
  | 'busy'
  | 'loading'
  | 'no-document'
  | 'missing-selection'
  | 'unconnected'
  | 'unimplemented'
  | 'unavailable';
export interface CommandSupport extends ActionAvailability {
  readonly kind: CommandSupportKind;
}
export interface CommandSupportContext {
  readonly document?: 'none' | 'loading' | 'ready' | 'error';
  /** Undefined means unknown, not an absent selection. A caret counts as a selection target. */
  readonly hasSelection?: boolean;
  readonly busy?: boolean;
  readonly disposed?: boolean;
}
export interface CommandSupportInput extends CommandSupportContext {
  readonly connected: boolean;
  readonly availability?: ActionAvailability;
  /** Only a verified engine limitation may be labelled unimplemented. */
  readonly confirmedUnimplemented?: { readonly reason: string; readonly evidence: string };
}
export const UNCONNECTED_COMMAND_REASON = '데모 UI에 아직 연결되지 않았습니다';
const codeReasons: Record<string, string> = {
  AnotherModalOpen: '열린 창을 닫고 다시 사용하세요.',
  FormattingDialogOpen: '열린 창을 닫고 다시 사용하세요.',
  CharacterShapeOpen: '열린 창을 닫고 다시 사용하세요.',
  EditorNotReady: '문서를 먼저 열어주세요.',
  MissingSelection: '편집 위치나 대상을 먼저 선택해주세요.',
  ReadOnlyDocument: '읽기 전용 문서입니다.',
  HistoryRecoveryRequired: '문서를 다시 연 뒤 편집해주세요.',
};
/** Tools name some refusals by code. The user reads a sentence. */
const reasonText = (reason: string | undefined) => {
  const text = reason?.trim();
  if (!text || !/^[A-Z][A-Za-z0-9]+$/.test(text)) return text;
  return (
    codeReasons[text] ??
    (text.endsWith('Pending') || text.endsWith('Preparing')
      ? '진행 중인 작업이 끝난 뒤 사용하세요.'
      : '현재 선택이나 문서 상태에서 사용할 수 없습니다.')
  );
};
export function resolveCommandSupport(
  command: DemoCommand,
  input: CommandSupportInput,
): CommandSupport {
  const deny = (kind: CommandSupportKind, reason: string): CommandSupport => ({
    enabled: false,
    kind,
    reason,
    pressed: input.availability?.pressed,
  });
  if (input.disposed) return deny('disposed', '종료된 데모입니다. 다시 열어주세요.');
  if (input.document === 'loading') return deny('loading', '문서를 불러오는 중입니다.');
  if (input.busy) return deny('busy', '진행 중인 작업이 끝난 뒤 사용하세요.');
  const definition = DEMO_COMMAND_REGISTRY[command];
  if (definition.document && (input.document === 'none' || input.document === 'error'))
    return deny('no-document', '문서를 먼저 열어주세요.');
  const proof = input.confirmedUnimplemented;
  if (proof?.reason.trim() && proof.evidence.trim()) return deny('unimplemented', proof.reason);
  if (!input.connected) return deny('unconnected', UNCONNECTED_COMMAND_REASON);
  const surfaceSelection =
    [
      'insert-image',
      'insert-chart',
      'insert-equation',
      'insert-footnote',
      'insert-endnote',
      'generated-table-insert-row-before',
      'generated-table-insert-row',
      'generated-table-delete-row',
      'generated-table-insert-column-before',
      'generated-table-insert-column',
      'generated-table-delete-column',
      'table-cell-properties',
      'delete-original-table',
      'copy',
      'cut',
      'paste',
      'underline',
      'strike',
      'bold',
      'italic',
      'set-font-size',
      'grow-font-size',
      'shrink-font-size',
      'widen-char-spacing',
      'narrow-char-spacing',
      'widen-char-ratio',
      'narrow-char-ratio',
      'superscript',
      'subscript',
      'plain-text',
      'text-color-black',
      'text-color-red',
      'text-color-blue',
      'text-color-purple',
      'text-color-green',
      'text-color-yellow',
      'text-color-cyan',
      'text-color-white',
      'text-color',
      'font-name',
      'character-properties',
      'paragraph-properties',
      'paragraph-style',
      'paragraph-number',
      'deepen-number',
      'raise-number',
      'format-copy',
      'narrow-line-spacing',
      'widen-line-spacing',
      'widen-left-margin',
      'narrow-left-margin',
      'widen-right-margin',
      'narrow-right-margin',
      'widen-side-margins',
      'narrow-side-margins',
      'indent-first-line',
      'outdent-first-line',
      'align-left',
      'align-center',
      'align-right',
      'align-justify',
      'align-distribute',
      'align-distribute-space',
    ].includes(command) &&
    input.availability?.surfaceSelection === true &&
    // A refusal that knows this selection says more than "select something first".
    (input.availability.enabled || Boolean(input.availability.reason?.trim()));
  if (definition.selection && input.hasSelection === false && !surfaceSelection)
    return deny('missing-selection', '편집 위치나 대상을 먼저 선택해주세요.');
  if (input.availability?.enabled === true) return { ...input.availability, kind: 'available' };
  return deny(
    'unavailable',
    reasonText(input.availability?.reason) || '명령의 실행 가능 상태가 아직 제공되지 않았습니다.',
  );
}
export interface CommandSupportActionsInput extends CommandSupportContext {
  readonly connectedCommands: ReadonlySet<DemoCommand>;
  readonly availability?: Readonly<Partial<Record<DemoCommand, ActionAvailability>>>;
}
export function commandSupportActions(
  input: CommandSupportActionsInput,
): Readonly<Record<DemoCommand, CommandSupport>> {
  return Object.fromEntries(
    DEMO_COMMANDS.map((command) => [
      command,
      resolveCommandSupport(command, {
        ...input,
        connected: input.connectedCommands.has(command),
        availability: input.availability?.[command],
      }),
    ]),
  ) as Record<DemoCommand, CommandSupport>;
}
/** Static UI wiring gaps only; never inferred from a document/selection denial. */
export function unsupportedCommandCategories(connectedCommands: ReadonlySet<DemoCommand>) {
  const groups = new Map<string, { command: DemoCommand; label: string; reason: string }[]>();
  for (const command of DEMO_COMMANDS) {
    if (connectedCommands.has(command)) continue;
    const { category, label } = DEMO_COMMAND_REGISTRY[command];
    const items = groups.get(category) ?? [];
    items.push({ command, label, reason: UNCONNECTED_COMMAND_REASON });
    groups.set(category, items);
  }
  return Array.from(groups, ([category, commands]) => ({ category, commands }));
}

/** 선택 종류는 검증된 공개 관측값이며 명령 실행 권한을 새로 만들지 않습니다. */
export type ContextTargetKind =
  | 'body'
  | 'table-cell'
  | 'generated-table-cell'
  | 'source-table-cell'
  | 'picture'
  | 'chart'
  | 'equation'
  | 'drawing'
  | 'none';
export type ContextCommand = Exclude<DemoCommand, 'set-font-size' | 'set-zoom'>;
/** 메뉴에 나오는 순서. 묶음 사이에는 구분선을 둔다. */
const contextCommandGroups = [
  ['undo', 'redo'],
  ['cut', 'copy', 'paste'],
  ['follow-link'],
  ['bold', 'italic', 'underline'],
  ['character-properties', 'paragraph-properties', 'paragraph-style'],
  [
    'align-left',
    'align-center',
    'align-right',
    'align-justify',
    'align-distribute',
    'align-distribute-space',
  ],
  ['find', 'replace', 'word-count'],
  ['zoom-in', 'zoom-out'],
  [
    'table-cell-block',
    'table-cell-block-extend',
    'table-cell-properties',
    'table-cell-appearance',
    'table-cell-picture',
  ],
  ['table-cell-merge', 'table-cell-split', 'table-cell-width-equal', 'table-cell-height-equal'],
  ['table-fill', 'table-sum', 'table-average', 'table-product'],
  ['table-divide', 'table-join', 'table-flip-rows', 'table-flip-columns', 'table-transpose'],
  [
    'generated-table-insert-row-before',
    'generated-table-insert-row',
    'generated-table-insert-column-before',
    'generated-table-insert-column',
    'generated-table-delete-row',
    'generated-table-delete-column',
  ],
  [
    'object-properties',
    'edit-chart-data',
    'edit-drawing-outline-color',
    'edit-drawing-outline-width',
    'edit-drawing-outline-style',
    'edit-drawing-fill-color',
    'edit-equation-color',
  ],
  [
    'object-group',
    'object-ungroup',
    'object-points',
    'object-turn-right',
    'object-turn-left',
    'object-turn',
    'object-flip-horizontal',
    'object-flip-vertical',
  ],
  ['object-to-front', 'object-forward', 'object-backward', 'object-to-back'],
  [
    'objects-left',
    'objects-center',
    'objects-right',
    'objects-top',
    'objects-middle',
    'objects-bottom',
    'objects-same-width',
    'objects-same-height',
    'objects-same-size',
  ],
  [
    'delete-original-table',
    'delete-chart-object',
    'delete-picture-object',
    'delete-drawing-object',
    'delete-equation-object',
  ],
] as const satisfies readonly (readonly ContextCommand[])[];
export const CONTEXT_COMMAND_IDS: readonly ContextCommand[] = Object.freeze(
  contextCommandGroups.flat(),
);
export const contextCommandGroup = (command: ContextCommand): number =>
  contextCommandGroups.findIndex((group: readonly ContextCommand[]) => group.includes(command));
const documentContextCommands: readonly ContextCommand[] = Object.freeze([
  'undo',
  'redo',
  'find',
  'replace',
  'word-count',
  'zoom-in',
  'zoom-out',
]);
/** 우클릭한 글에 하는 일만 둔다. 문서 전체 명령과 나머지 서식은 메뉴와 도구 모음에 있다. */
const editableContextCommands: readonly ContextCommand[] = Object.freeze([
  'cut',
  'copy',
  'paste',
  'follow-link',
  'bold',
  'italic',
  'underline',
  'character-properties',
  'paragraph-properties',
]);
const tableCellContextCommands: readonly ContextCommand[] = Object.freeze([
  ...editableContextCommands,
  // 셀 블록은 글 선택이 아니므로 정렬도 여기서 적용한다.
  'align-left',
  'align-center',
  'align-right',
  'align-justify',
  'align-distribute',
  'align-distribute-space',
  'table-cell-block',
  'table-cell-block-extend',
  'table-cell-properties',
  'table-cell-appearance',
  'table-cell-merge',
  'table-cell-split',
  'table-cell-width-equal',
  'table-cell-height-equal',
  'delete-original-table',
]);
const tableGridContextCommands: readonly ContextCommand[] = Object.freeze([
  'generated-table-insert-row-before',
  'generated-table-insert-row',
  'generated-table-insert-column-before',
  'generated-table-insert-column',
  'generated-table-delete-row',
  'generated-table-delete-column',
]);
const generatedTableContextCommands: readonly ContextCommand[] = Object.freeze([
  'table-cell-block',
  'table-cell-block-extend',
  'table-cell-properties',
  ...tableGridContextCommands,
  'delete-original-table',
]);
const sourceTableContextCommands: readonly ContextCommand[] = Object.freeze([
  ...tableCellContextCommands,
  'table-fill',
  'table-sum',
  'table-average',
  'table-product',
  'table-divide',
  'table-join',
  'table-flip-rows',
  'table-flip-columns',
  'table-transpose',
  ...tableGridContextCommands,
]);
const objectClipboardCommands: readonly ContextCommand[] = ['cut', 'copy', 'paste'];
const objectArrangeContextCommands: readonly ContextCommand[] = [
  'object-to-front',
  'object-forward',
  'object-backward',
  'object-to-back',
  'objects-left',
  'objects-center',
  'objects-right',
  'objects-top',
  'objects-middle',
  'objects-bottom',
  'objects-same-width',
  'objects-same-height',
  'objects-same-size',
];
const objectChangeContextCommands: readonly ContextCommand[] = [
  'object-group',
  'object-ungroup',
  'object-points',
  'object-turn-right',
  'object-turn-left',
  'object-turn',
  'object-flip-horizontal',
  'object-flip-vertical',
];
const pictureContextCommands: readonly ContextCommand[] = Object.freeze([
  ...objectClipboardCommands,
  ...objectArrangeContextCommands,
  ...objectChangeContextCommands,
  'object-properties',
  'delete-picture-object',
]);
const drawingContextCommands: readonly ContextCommand[] = Object.freeze([
  ...objectClipboardCommands,
  ...objectArrangeContextCommands,
  ...objectChangeContextCommands,
  'object-properties',
  'edit-drawing-outline-color',
  'edit-drawing-outline-width',
  'edit-drawing-outline-style',
  'edit-drawing-fill-color',
  'delete-drawing-object',
]);
const equationContextCommands: readonly ContextCommand[] = Object.freeze([
  ...objectClipboardCommands,
  'edit-equation-color',
  'delete-equation-object',
]);
const chartContextCommands: readonly ContextCommand[] = Object.freeze([
  ...objectClipboardCommands,
  ...objectArrangeContextCommands,
  'object-properties',
  'edit-chart-data',
  'delete-chart-object',
]);
/** 목록은 표시 범위만 정하며 실행 시 기존 가용성·대상 검증을 유지합니다. */
export function contextCommandIds(kind: ContextTargetKind): readonly ContextCommand[] {
  if (kind === 'generated-table-cell') return generatedTableContextCommands;
  if (kind === 'source-table-cell') return sourceTableContextCommands;
  if (kind === 'table-cell') return tableCellContextCommands;
  if (kind === 'chart') return chartContextCommands;
  if (kind === 'picture') return pictureContextCommands;
  if (kind === 'drawing') return drawingContextCommands;
  if (kind === 'equation') return equationContextCommands;
  return kind === 'body' ? editableContextCommands : documentContextCommands;
}
export function contextCommandLabel(command: ContextCommand, kind: ContextTargetKind): string {
  if (kind === 'table-cell' || kind === 'source-table-cell') {
    if (command === 'character-properties') return '셀 글자 속성';
    if (command === 'paragraph-properties') return '셀 문단 속성';
  }
  return DEMO_COMMAND_REGISTRY[command].label;
}

/** Surface가 소유한 여러 문단 선택의 표시 목록. body/cell owner로 재분류하지 않는다. */
export function surfaceTextContextCommandIds(): readonly ContextCommand[] {
  return editableContextCommands;
}
