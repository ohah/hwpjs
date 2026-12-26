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
  UnsupportedNamedFieldCreateOwner: '이 글에는 링크나 누름틀을 넣을 수 없습니다.',
  UnsupportedInlineHost: '이 글에는 넣을 수 없습니다. 본문이나 표 안에 커서를 놓으세요.',
  UnsupportedControlInsertOwner: '이 글에는 넣을 수 없습니다. 본문이나 표 안에 커서를 놓으세요.',
  ParagraphNotNumbered: '번호가 붙은 문단에 커서를 놓으세요.',
  UnsupportedNumberingStart: '이 버전의 HWP 문서에는 아래 수준의 시작 번호를 저장할 수 없습니다.',
  StyleNameExists: '같은 이름의 스타일이 이미 있습니다.',
  StyleNotRemovable: '문서의 첫 스타일은 지울 수 없습니다.',
  StyleRemovalNeedsSavedTables:
    '새로 만든 표를 저장하기 전에는 스타일을 지울 수 없습니다. 저장한 문서를 다시 열어 지우세요.',
  MissingPageArea: '머리말이나 꼬리말을 찾지 못했습니다.',
  UnsupportedNamedFieldCreateSite: '이 위치에는 링크나 누름틀을 넣을 수 없습니다.',
  NoDocument: '문서를 먼저 여세요.',
  UnsupportedDocumentSignature: 'HWP나 HWPX 문서가 아니어서 열 수 없습니다.',
  UnsupportedEncryption: '지원하지 않는 방식으로 암호화한 문서입니다.',
  LimitExceeded: '문서가 너무 커서 처리할 수 없습니다.',
  DocumentTooLarge: '문서가 너무 커서 열 수 없습니다.',
  StaleNoteInsertSelection: '커서 위치가 바뀌어 넣지 않았습니다. 다시 해 보세요.',
  MissingNoteResources: '이 문서에는 각주에 쓸 글자 모양이 없습니다.',
  EditorNotReady: '문서를 준비하는 중입니다.',
  RefreshRequired: '화면을 새로고침한 뒤 계속하세요.',
  FormattingPending: '이전 서식 명령이 끝나지 않았습니다.',
  CompositionBlocked: '입력을 반영하는 중이라 실행하지 못했습니다. 잠시 뒤 다시 하세요.',
  UnsupportedBulletOwner:
    '이 문단에는 글머리표나 번호를 붙일 수 없습니다. 본문이나 표 안의 문단에서 다시 하세요.',
  UnsupportedHyperlinkFieldHost:
    '이 글에는 링크를 넣을 수 없습니다. 다른 링크나 누름틀과 겹치지 않게 고르세요.',
  UnsupportedInlineObjectOwner:
    '이 자리에는 개체를 넣을 수 없습니다. 본문이나 표 안에 커서를 놓으세요.',
  UnsupportedInsertCaretOwner: '이 자리에는 붙일 수 없습니다. 본문이나 표 안에 커서를 놓으세요.',
  UnsupportedTableInsertOwner:
    '이 자리에는 표를 넣을 수 없습니다. 본문이나 표 안에 커서를 놓으세요.',
  UnsupportedParagraphControl: '표나 개체가 있는 자리라 문단을 나누거나 합칠 수 없습니다.',
  NamedFieldValueMismatch: '누름틀의 내용이 바뀌어 적용하지 않았습니다. 다시 하세요.',
};

/** 이유 코드의 설명. 따로 적지 않은 코드는 종류만 알리고, 신고할 때 쓰도록 코드를 함께 보인다. */
function reasonText(code: string): string | undefined {
  if (messages[code]) return messages[code];
  if (/^Unsupported\w+$/.test(code)) return `이 위치에서는 지원하지 않는 편집입니다. (${code})`;
  if (/^Stale\w+$/.test(code)) return `문서나 선택이 바뀌어 적용하지 않았습니다. (${code})`;
  if (/^(?:Invalid|Missing|Incomplete)\w+$/.test(code))
    return `문서에 필요한 정보가 없거나 값이 맞지 않습니다. (${code})`;
  if (/^[A-Z]\w+(?:Pending|Blocked|NotReady)$/.test(code))
    return `앞의 작업이 끝나지 않았습니다. 잠시 뒤 다시 하세요. (${code})`;
  if (/^[A-Z]\w+Unavailable$/.test(code)) return `지금 이 문서에서는 쓸 수 없습니다. (${code})`;
  if (/^[A-Z]\w+(?:LimitExceeded|TooLarge|TooLong)$/.test(code))
    return `문서나 값이 너무 커서 처리할 수 없습니다. (${code})`;
  return undefined;
}

/** 화면 부품이 쓰는 내부 진행 표현. 글자를 칠 때마다 나오므로 사용자의 말로 바꾼다. */
const phrases: readonly (readonly [RegExp, string])[] = [
  [
    /^대기 명령을 적용할 수 없습니다: OrderedInputRejected$/,
    '커서가 없어 입력을 넣지 못했습니다. 넣을 자리를 누르고 다시 입력하세요.',
  ],
  [/^변경 적용 · 재조판 필요$/, '편집했습니다.'],
  [/^선택 교체 적용 · 재조판 필요$/, '선택한 내용을 바꿨습니다.'],
  [/^붙여넣기 적용 · 재조판 필요$/, '붙여넣었습니다.'],
  [/^문단 (분할|병합) 적용 · 재조판 필요$/, '편집했습니다.'],
  [/^실행 취소\/다시 실행 적용 · /, '실행 취소나 다시 실행을 적용했습니다.'],
  [/^서식 처리 · 화면 반영 완료$/, '서식을 바꿨습니다.'],
  // 편집할 때마다 나오므로 방금 한 일의 결과를 지우지 않게 한다.
  [/^클릭·드래그 선택 후 입력하세요\. /, ''],
  // 도구 상태만 새로 읽으라는 알림이라 보일 말이 없다.
  [/^서식 지원 정보를 확인했습니다\.$/, ''],
];

/** 빈 글은 상태 표시줄에 보일 말이 없다는 뜻이다. */
export function statusText(text: string): string {
  // 오류 객체를 글로 바꾸면 앞에 이름이 붙는다.
  const message = text.replace(/(^|[.] )Error: /, '$1');
  const known = reasonText(message) ?? phrases.find(([form]) => form.test(message))?.[1];
  if (known !== undefined) return known;
  // 설명 뒤에 이유 코드만 붙은 형식은 코드를 풀어 쓴다.
  const [, lead, tail] = /^([^:]*[가-힣][^:]*): (\w+)$/.exec(message) ?? [];
  const cause = tail && reasonText(tail);
  if (lead && cause) return `${lead}: ${cause}`;
  // 문장 뒤에 코드가 이어지는 형식도 코드를 풀어 쓴다. 이미 풀어 쓴 글은 그대로 둔다.
  const [, told, inside] = /^([^]*[가-힣][^]*[.]) \(([A-Z]\w+)\)$/.exec(message) ?? [];
  if (told && messages[inside!]) return `${told} ${messages[inside!]}`;
  const [, sentence, last] = /^([^]*[가-힣][^]*[.]) ([A-Z]\w+)$/.exec(message) ?? [];
  if (sentence) return `${sentence} ${reasonText(last!) ?? `(${last})`}`;
  // 낱말 여럿을 붙인 이름은 코드라서 사용자가 읽을 말을 앞에 둔다.
  if (/^(?:[A-Z][a-z0-9]+){2,}$/.test(message)) return `작업을 마치지 못했습니다. (${message})`;
  // 결과 코드 뒤에 이유가 붙는 형식은 이유를 우선 보인다.
  const [, code, reason] = /^([\w-]+): ([^]+)$/.exec(message) ?? [];
  return code && messages[code]
    ? (reasonText(reason!) ?? `${messages[code]} (${reason})`)
    : message;
}
