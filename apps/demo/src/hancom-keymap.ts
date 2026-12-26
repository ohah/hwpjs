import type { KeymapBinding, KeymapConfig } from '@hwpjs/core';

type Modifier = KeymapBinding['modifiers'][number];
type Platform = NonNullable<KeymapBinding['platform']>;
type Chord = readonly [
  code: string,
  modifiers: readonly Modifier[],
  platforms?: readonly Platform[],
];
const pc = ['windows', 'linux'] as const;
const mac = ['mac'] as const;

/** 웹한글 단축키 표의 조합 가운데 데모에 명령이 있고 브라우저가 페이지에 넘겨주는 것이다. */
const chords: Readonly<Record<string, readonly [ko: string, en: string, ...chords: Chord[]]>> = {
  'insert-page-break': ['쪽 나누기', 'Insert page break', ['Enter', ['Meta'], mac]],
  'insert-column-break': ['단 나누기', 'Insert column break', ['Enter', ['Mod', 'Shift']]],
  'section-break': ['구역 나누기', 'Insert section break', ['Enter', ['Alt', 'Shift']]],
  'print-preview': ['인쇄 미리보기', 'Print preview', ['KeyP', ['Mod']]],
  'save-as': [
    '다른 이름으로 저장',
    'Save as',
    ['KeyV', ['Alt'], pc],
    ['KeyS', ['Meta', 'Shift'], mac],
  ],
  'page-settings': ['편집 용지', 'Page setup', ['F7', []]],
  'character-properties': [
    '글자 모양',
    'Character shape',
    ['KeyL', ['Alt']],
    ['KeyL', ['Meta'], mac],
  ],
  'paragraph-properties': ['문단 모양', 'Paragraph shape', ['KeyT', ['Alt']]],
  'paragraph-style': ['스타일', 'Styles', ['F6', []]],
  'paragraph-number': [
    '문단 번호 적용/해제',
    'Toggle paragraph number',
    ['Insert', ['Control', 'Shift'], pc],
    ['KeyI', ['Control', 'Shift'], mac],
  ],
  'restart-paragraph-number': [
    '문단 번호 새로 시작',
    'Restart paragraph number',
    ['Insert', ['Alt', 'Shift'], pc],
    ['KeyI', ['Alt', 'Shift'], mac],
  ],
  'deepen-number': ['번호 한 수준 아래로', 'Deeper number level', ['NumpadAdd', ['Control']]],
  'raise-number': ['번호 한 수준 위로', 'Higher number level', ['NumpadSubtract', ['Control']]],
  'move-paragraph-up': ['문단 위로 옮기기', 'Move paragraph up', ['ArrowUp', ['Alt', 'Shift']]],
  'move-paragraph-down': [
    '문단 아래로 옮기기',
    'Move paragraph down',
    ['ArrowDown', ['Alt', 'Shift']],
  ],
  'format-copy': [
    '모양 복사',
    'Copy format',
    ['KeyC', ['Control', 'Alt'], pc],
    ['KeyC', ['Alt'], mac],
  ],
  'find-next': ['다시 찾기', 'Find again', ['KeyL', ['Control']]],
  'go-to': ['찾아가기', 'Go to', ['KeyG', ['Alt']]],
  'refresh-fields': ['모두 새로 고침', 'Refresh all', ['F9', []]],
  'insert-symbol': ['문자표', 'Symbols', ['F10', ['Mod']]],
  'grow-font-size': [
    '글자 크게',
    'Larger text',
    ['KeyE', ['Alt', 'Shift']],
    ['BracketRight', ['Control'], pc],
    ['KeyE', ['Meta', 'Shift'], mac],
  ],
  'shrink-font-size': [
    '글자 작게',
    'Smaller text',
    ['KeyR', ['Alt', 'Shift']],
    ['BracketLeft', ['Control'], pc],
    ['KeyR', ['Meta', 'Shift'], mac],
  ],
  'widen-char-spacing': ['자간 넓게', 'Wider spacing', ['KeyW', ['Alt', 'Shift']]],
  'narrow-char-spacing': ['자간 좁게', 'Tighter spacing', ['KeyN', ['Alt', 'Shift']]],
  'narrow-char-ratio': ['장으로', 'Narrower letters', ['KeyK', ['Alt', 'Shift']]],
  'widen-char-ratio': ['평으로', 'Wider letters', ['KeyJ', ['Alt', 'Shift']]],
  superscript: [
    '위 첨자',
    'Superscript',
    ['KeyP', ['Alt', 'Shift']],
    ['KeyP', ['Meta', 'Control'], mac],
  ],
  subscript: [
    '아래 첨자',
    'Subscript',
    ['KeyS', ['Alt', 'Shift']],
    ['KeyS', ['Meta', 'Control'], mac],
  ],
  'plain-text': [
    '보통 모양',
    'Plain text',
    ['KeyC', ['Alt', 'Shift']],
    ['KeyC', ['Meta', 'Control'], mac],
  ],
  'widen-line-spacing': ['줄 간격 넓게', 'Wider line spacing', ['KeyW', ['Control', 'Shift'], mac]],
  'narrow-line-spacing': [
    '줄 간격 좁게',
    'Tighter line spacing',
    ['KeyQ', ['Control', 'Shift'], mac],
  ],
  'narrow-left-margin': ['왼쪽 여백 줄이기', 'Narrower left margin', ['F5', ['Control', 'Alt']]],
  'widen-left-margin': ['왼쪽 여백 늘이기', 'Wider left margin', ['F6', ['Control', 'Alt']]],
  'widen-right-margin': ['오른쪽 여백 늘이기', 'Wider right margin', ['F7', ['Control', 'Alt']]],
  'narrow-right-margin': [
    '오른쪽 여백 줄이기',
    'Narrower right margin',
    ['F8', ['Control', 'Alt']],
  ],
  'outdent-first-line': [
    '첫 줄 내어쓰기',
    'Outdent first line',
    ['F5', ['Control'], pc],
    ['F5', ['Meta', 'Control'], mac],
  ],
  'indent-first-line': [
    '첫 줄 들여쓰기',
    'Indent first line',
    ['F6', ['Control'], pc],
    ['F6', ['Meta', 'Control'], mac],
  ],
  'narrow-side-margins': [
    '양쪽 여백 줄이기',
    'Narrower side margins',
    ['F7', ['Control'], pc],
    ['F7', ['Meta', 'Control'], mac],
  ],
  'widen-side-margins': [
    '양쪽 여백 늘이기',
    'Wider side margins',
    ['F8', ['Control'], pc],
    ['F8', ['Meta', 'Control'], mac],
  ],
  'align-distribute': [
    '배분 정렬',
    'Distribute',
    ['KeyT', ['Control', 'Shift']],
    ['KeyT', ['Alt', 'Shift']],
  ],
  'zoom-in': ['화면 확대', 'Zoom in', ['NumpadAdd', ['Shift']], ['Equal', ['Meta', 'Shift'], mac]],
  'zoom-out': [
    '화면 축소',
    'Zoom out',
    ['NumpadSubtract', ['Shift']],
    ['Minus', ['Meta', 'Shift'], mac],
  ],
  'table-sum': ['블록 합계', 'Block sum', ['KeyS', ['Control', 'Shift']]],
  'table-average': ['블록 평균', 'Block average', ['KeyA', ['Control', 'Shift']]],
  'table-product': ['블록 곱', 'Block product', ['KeyP', ['Control', 'Shift']]],
  'generated-table-delete-row': ['줄 지우기', 'Delete row', ['Backspace', ['Control']]],
  'object-to-front': ['맨 앞으로', 'Bring to front', ['PageUp', ['Shift']]],
  'object-to-back': ['맨 뒤로', 'Send to back', ['PageDown', ['Shift']]],
  'column-settings': ['다단 설정', 'Columns', ['Enter', ['Control', 'Alt']]],
  'paragraph-bullets': ['글머리표 적용/해제', 'Toggle bullets', ['Delete', ['Control', 'Shift']]],
  'generated-table-insert-column': [
    '칸 추가하기',
    'Insert column',
    ['Insert', ['Alt'], pc],
    ['KeyI', ['Control'], mac],
  ],
  'generated-table-delete-column': [
    '칸 지우기',
    'Delete column',
    ['Delete', ['Alt'], pc],
    ['KeyD', ['Control'], mac],
  ],
};
/** 표 밖에서는 이 키가 본문에서 하던 일을 그대로 한다. */
export const TABLE_ONLY_SHORTCUTS: ReadonlySet<string> = new Set([
  'generated-table-delete-row',
  'generated-table-insert-column',
  'generated-table-delete-column',
]);
/** 개체를 골랐을 때만 쓴다. 본문에서는 같은 키가 한 쪽씩 선택한다. */
export const OBJECT_ONLY_SHORTCUTS: ReadonlySet<string> = new Set([
  'object-to-front',
  'object-to-back',
]);
/** 셀 블록에서만 쓴다. */
export const BLOCK_ONLY_SHORTCUTS: ReadonlySet<string> = new Set([
  'table-sum',
  'table-average',
  'table-product',
]);
// 저장된 단축키 설정이 이미 이 id를 쓴다.
const oldIds: ReadonlySet<string> = new Set(['insert-page-break', 'insert-column-break']);
const bindings: KeymapBinding[] = [];
const messages: { ko: Record<string, string>; en: Record<string, string> } = { ko: {}, en: {} };
for (const [command, [ko, en, ...list]] of Object.entries(chords)) {
  messages.ko[`command.${command}`] = ko;
  messages.en[`command.${command}`] = en;
  for (const [index, [code, modifiers, platforms = ['all'] as const]] of list.entries())
    for (const platform of platforms)
      bindings.push({
        id: oldIds.has(command)
          ? command
          : `${command}-hancom-${index}${platforms.length > 1 ? `-${platform}` : ''}`,
        command,
        code,
        modifiers: [...modifiers],
        platform,
        labelKey: `command.${command}`,
      });
}
export const HANCOM_KEYMAP: KeymapConfig = { version: 1, bindings, messages };

const chordOn = (binding: KeymapBinding, platform: 'mac' | 'windows' | 'linux') =>
  (binding.platform ?? 'all') === 'all' || binding.platform === platform
    ? [
        binding.code,
        ...binding.modifiers
          .map((name) => (name !== 'Mod' ? name : platform === 'mac' ? 'Meta' : 'Control'))
          .sort(),
      ].join('+')
    : null;
/** 사용자가 이미 다른 명령에 쓰는 키는 새 기본값이 빼앗지 않는다. */
export function hancomKeymapBeside(input: KeymapConfig): KeymapConfig {
  const taken = (binding: KeymapBinding) =>
    input.bindings.some(
      (other) =>
        other.enabled !== false &&
        other.id !== binding.id &&
        ([...mac, ...pc] as const).some((platform) => {
          const chord = chordOn(binding, platform);
          return chord !== null && chord === chordOn(other, platform);
        }),
    );
  return {
    version: 1,
    bindings: bindings.filter(taken).map((binding) => ({ ...binding, enabled: false })),
  };
}
