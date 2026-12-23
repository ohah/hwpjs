/** 상태 표시줄에 나오는 명령 결과와 이유 코드의 한국어 설명. */
const messages: Readonly<Record<string, string>> = {
  'committed-with-snapshot': '적용했습니다.',
  'committed-refresh-required': '적용했습니다. 화면을 새로고침해 확인하세요.',
  'known-no-op': '바뀐 내용이 없습니다.',
  'rejected-unapplied': '적용하지 못했습니다.',
  Copied: '복사했습니다.',
  ClipboardEmpty: '클립보드에 붙일 내용이 없습니다.',
  ClipboardPending: '이전 클립보드 작업이 끝나지 않았습니다.',
  ClipboardReadUnavailable: '이 브라우저에서는 메뉴로 붙일 수 없습니다. 단축키로 붙이세요.',
  ClipboardWriteUnavailable: '이 브라우저에서는 클립보드에 쓸 수 없습니다.',
  ClipboardReadPermissionDenied: '클립보드 읽기가 허용되지 않았습니다. 단축키로 붙이세요.',
  ClipboardWritePermissionDenied: '클립보드 쓰기가 허용되지 않았습니다.',
  ClipboardObjectSelectionUnsupported:
    '표나 그림은 클립보드에 담을 수 없습니다. 지우려면 Delete 키를 누르세요.',
  ClipboardWrittenSelectionChanged: '클립보드에 넣었지만 선택이 바뀌어 지우지 않았습니다.',
  EmptyClipboardSelection: '복사하거나 오려 둘 범위를 먼저 선택하세요.',
  EmptyCharacterSelection: '글자를 먼저 선택하세요.',
  MissingSelection: '문서에서 위치나 범위를 먼저 선택하세요.',
  StaleClipboardSelection: '선택이 바뀌어 적용하지 않았습니다.',
  SurfaceClipboardSelectionStale: '선택이 바뀌어 적용하지 않았습니다.',
  SurfaceClipboardNotApplied: '이 범위에는 적용할 수 없습니다.',
  SelectionNotEditable: '편집할 수 없는 위치입니다.',
  ReadOnlyDocument: '읽기 전용 문서입니다.',
  ProtectedAnchorRange: '표나 그림 같은 개체가 든 범위에는 적용할 수 없습니다.',
  ProtectedInlineControl: '표나 그림 같은 개체가 든 범위에는 적용할 수 없습니다.',
  ProtectedFieldRange: '누름틀이나 링크의 경계를 걸친 범위에는 적용할 수 없습니다.',
  UnsupportedControlDeletion: '지울 수 없는 개체나 표식이 든 범위입니다.',
  UnsupportedLegacyCharacterDecorations:
    '취소선이 있는 글자에는 밑줄을 함께 넣을 수 없습니다. 취소선을 먼저 지우세요.',
  UnsupportedNamedFieldCreateOwner: '머리말·각주·글상자에는 링크나 누름틀을 넣을 수 없습니다.',
  UnsupportedNamedFieldCreateSite: '이 위치에는 링크나 누름틀을 넣을 수 없습니다.',
  NoDocument: '문서를 먼저 여세요.',
  EditorNotReady: '문서를 준비하는 중입니다.',
  RefreshRequired: '화면을 새로고침한 뒤 계속하세요.',
  FormattingPending: '이전 서식 명령이 끝나지 않았습니다.',
};

/** 이유 코드의 설명. 따로 적지 않은 코드는 종류만 알리고, 신고할 때 쓰도록 코드를 함께 보인다. */
function reasonText(code: string): string | undefined {
  if (messages[code]) return messages[code];
  if (/^Unsupported\w+$/.test(code)) return `이 위치에서는 지원하지 않는 편집입니다. (${code})`;
  if (/^Stale\w+$/.test(code)) return `문서나 선택이 바뀌어 적용하지 않았습니다. (${code})`;
  return undefined;
}

/** 화면 부품이 쓰는 내부 진행 표현. 글자를 칠 때마다 나오므로 사용자의 말로 바꾼다. */
const phrases: readonly (readonly [RegExp, string])[] = [
  [/^변경 적용 · 재조판 필요$/, '편집했습니다.'],
  [/^선택 교체 적용 · 재조판 필요$/, '선택한 내용을 바꿨습니다.'],
  [/^문단 (분할|병합) 적용 · 재조판 필요$/, '편집했습니다.'],
  [/^실행 취소\/다시 실행 적용 · /, '실행 취소나 다시 실행을 적용했습니다.'],
  [/^서식 처리 · 화면 반영 완료$/, '서식을 바꿨습니다.'],
  [/^클릭·드래그 선택 후 입력하세요\. /, '편집할 수 있습니다.'],
  // 도구 상태만 새로 읽으라는 알림이라 보일 말이 없다.
  [/^서식 지원 정보를 확인했습니다\.$/, ''],
];

/** 빈 글은 상태 표시줄에 보일 말이 없다는 뜻이다. */
export function statusText(message: string): string {
  const known = reasonText(message) ?? phrases.find(([form]) => form.test(message))?.[1];
  if (known !== undefined) return known;
  // 설명 뒤에 이유 코드만 붙은 형식은 코드를 풀어 쓴다.
  const [, lead, tail] = /^([^:]*[가-힣][^:]*): (\w+)$/.exec(message) ?? [];
  const cause = tail && reasonText(tail);
  if (lead && cause) return `${lead}: ${cause}`;
  // 결과 코드 뒤에 이유가 붙는 형식은 이유를 우선 보인다.
  const [, code, reason] = /^([\w-]+): ([^]+)$/.exec(message) ?? [];
  return code && messages[code]
    ? (reasonText(reason!) ?? `${messages[code]} (${reason})`)
    : message;
}
