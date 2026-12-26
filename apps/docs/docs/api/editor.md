# HeadlessEditor

[공개 API 직접 실행](./playground.mdx)에서 실제 코드·JSON 인수·반환값·오류를 확인할 수 있습니다.

`createEditor({ runtimeFactory, onError? })`가 반환하는 객체의 public 소스 계약입니다. 타입 export는 `@ohah/hwpjs`, runtime 구현은 `@ohah/hwpjs/runtime`으로 나뉩니다.

| 작업         | public API                                                                             | 의미                                                        |
| ------------ | -------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| 열기         | `load(bytes, options)`                                                                 | format: hwp5/hwpx, editable 등 명시적 옵션                  |
| 암호/취소    | `unlock`, `cancelLoad`                                                                 | 잠긴 후보의 암호 시도와 load 취소                           |
| 관측         | `getEditorState()`, `read(callback)`                                                   | owned 상태 snapshot, 동기 읽기                              |
| 선택         | `setSelection(target, options?)`                                                       | 현재 display target; null은 선택 해제                       |
| 명령         | `dispatchCommand(command, payload)`                                                    | 결과 status/error를 반드시 확인                             |
| 명령 handler | `registerCommand(command, handler, priority?)`                                         | 동기 Boolean 처리·우선순위·해제 함수                        |
| 묶음 수집    | `update(collector)`                                                                    | 동기 명령 수집, 전체를 무조건 원자적 성공으로 보장하지 않음 |
| 저장         | `save(options?)`                                                                       | 현재 문서 형식의 bytes 반환. HWP 문서는 `{ format: 'hwpx' }`로 HWPX bytes와 `losses` 반환 |
| 이력         | `undo()`, `redo()`, `getHistoryAvailability(state)`                                    | Native 이력과 capability에 따른 사용 가능 상태              |
| 전체 바꾸기  | `getReplaceAllCapabilities()`, `planReplaceAll(state, request)`, `REPLACE_ALL_COMMAND` | 현재 main·웹 데모의 리터럴 일괄 교체. npm 게시는 별도       |
| 편집 용지    | `getPageSettings()`, `EDIT_PAGE_SETTINGS_COMMAND`                                      | 구역·문서 범위의 방향·크기·여백 변경                        |
| 재관측       | `refresh()`                                                                            | refresh-required 상태의 관측 갱신                           |
| 구독         | `registerStateListener`, `registerUpdateListener`, `registerErrorListener`             | 반환된 해제 함수로 구독 정리                                |
| 종료         | `dispose()`                                                                            | terminal 종료; 같은 객체 재사용 불가                        |

`EditorError`의 `read: true`는 문서를 읽기만 한 요청의 실패입니다. 같은 오류가 호출한 쪽의 Promise로도 전달되므로, 지원 여부를 묻는 조회의 거부를 편집 실패와 구분할 수 있습니다.

`EditorState`는 저장 문서 모델이 아닙니다. `content`, `capabilities`, `selection`은 공개 타입상 unknown인 관측값입니다. 임의 JSON 구조로 수정해서 Native 문서를 바꿀 수 없습니다. `state.token`은 editor/document/generation/revision 소유권을 검증하며, 저장 bytes를 다시 여는 것과 과거 snapshot을 재주입하는 것은 다릅니다.

`read()`와 state.read() 콜백은 동기 조회만 수행합니다. 이 콜백 안에서 load/dispatch/save를 하거나 async 함수를 넘기지 마세요. 상태 구독은 등록 전에 현재값을 `getEditorState()`로 읽고, 종료 시 구독을 해제하는 방식으로 구성할 수 있습니다.

## CommandResult

| status                     | 처리                                                   |
| -------------------------- | ------------------------------------------------------ |
| rejected-unapplied         | 미반영 거부. 오류와 현재 대상을 확인                   |
| committed-with-snapshot    | 반영과 관측 게시 완료                                  |
| committed-refresh-required | 반영됐으나 재관측 필요. 편집 재전송 금지               |
| known-no-op                | 알려진 무변경 결과                                     |
| handled-without-runtime    | 외부 handler가 처리; Native 문서 변경 성공 증거가 아님 |

`changed`는 true/false/null일 수 있습니다. 명령 처리 여부를 저장 성공이나 전체 문서 지원으로 확대하지 마세요. [전체 사용 예제](../guide/editing.md)는 status에 따라 분기합니다.

## 저수준 연계

`requestExperimental`, `readResource`, `acquireInputSurface`와 lease는 제한된 runtime/호스트 연계 포트입니다. 전용 typed field/table/object API가 모두 준비됐다는 뜻이 아닙니다. 새 기능은 [지원 범위](../guide/limitations.md)의 전용 공개 계약 여부부터 확인하세요.

## 문서 전체 리터럴 바꾸기

현재 main과 함께 배포하는 웹 SDK는 아래 API를 제공합니다. 이번 추가분은 npm에 게시하지 않았습니다. <a href="__HWPJS_DOCS_BASE__editor/demo/vanilla/">웹 데모</a>의 찾기/바꾸기 창에서도 사용할 수 있습니다.

`planReplaceAll`은 현재 완전한 관측 snapshot에서 변경 계획만 만듭니다. 반환값의 `executionAuthority`는 `false`이며 실제 쓰기 권한을 부여하지 않습니다. `getReplaceAllCapabilities` 역시 기본 가용성 조회입니다. 명령 실행 시 Native가 원문·대상·보호 영역·전체 범위를 다시 검사합니다.

<!-- example:replace-all.ts -->

```ts
import { REPLACE_ALL_COMMAND, planReplaceAll, type HeadlessEditor } from '@ohah/hwpjs';

// ready editor와, 호스트가 대기 입력을 반영한 뒤 호출합니다.
export async function replaceLiteral(editor: HeadlessEditor, query: string, replacement: string) {
  const capabilities = await editor.getReplaceAllCapabilities();
  if (!capabilities.available) throw Error(capabilities.reason ?? 'ReplaceAllUnavailable');
  const state = editor.getEditorState();
  const request = {
    schemaVersion: 1 as const,
    query,
    replacement,
    layoutToken: state.token,
    stateVersion: state.stateVersion,
  };
  const plan = planReplaceAll(state, request);
  const result = await editor.dispatchCommand(REPLACE_ALL_COMMAND, request);
  // committed-refresh-required이면 재관측하며 같은 편집을 다시 보내지 않습니다.
  return { matchCount: plan.matchCount, result };
}
```

명령 요청에 `match: { matchCase: false, wholeWord: true, ignoreSpace: true }`를 더하면 대소문자를 가리지 않고, 온전한 낱말만, 띄어쓰기를 무시하고 바꿉니다. `regularExpression: true`이면 `query`를 유니코드 정규식으로 읽고, 틀린 식이면 `InvalidSearchPattern`을 냅니다. `findDocumentTextMatch(index, query, { match })`도 같은 선택을 받습니다. 생략하면 글자가 그대로 같은 것만 찾습니다. `within: { from: { row, unit }, to: { row, unit } }`는 그 사이에서만 바꿉니다. `row`는 `getDocumentTextSnapshot()`이 준 `rows`의 순서입니다. 미리 계획하는 `planReplaceAll`은 두 값을 받지 않습니다.

지원하는 리터럴 교체는 하나의 Native 이력으로 적용합니다. 문단을 가로지르는 검색·정규식·개행 삽입은 지원하지 않습니다. 링크와 누름틀의 표시 글, 각주나 수식이 든 문단도 바꾸며 링크 주소와 누름틀 이름은 남습니다. 일치하는 글이 링크나 누름틀의 경계에 걸쳐 있으면 문서 전체를 바꾸지 않습니다. 생성 셀 등 대상별 제한이 있고, 일부 문단만 관측한 snapshot은 거부합니다. 미지원 일치를 조용히 건너뛰지 않습니다. 상세 경계는 [전체 바꾸기 계약](https://github.com/ohah/hwpjs/blob/main/docs/headless-replace-all.md)을 따릅니다. [공개 API 직접 실행](./playground.mdx)에서 가용성 조회, 변경 계획, 실제 적용을 각각 실행할 수 있습니다.

## 명령 등록·동기 수집·구독 해제

아래는 현재 소스의 공개 API 예제입니다. 공개 API 플레이그라운드의 메뉴나 npm의 새 출시를 의미하지 않습니다. `notifyHost`는 문서를 먼저 연 `ready` editor를 받고 호스트 알림만 처리합니다. `true`는 명령 전파 중단이며 Native 문서 변경 성공이 아닙니다. 우선순위는 큰 값부터, 동률은 등록 순서입니다.

`collectInsert`의 target은 현재 관측값에서 검증한 선택이어야 합니다. `update`는 콜백 안에서 명령을 수집한 뒤 순서대로 실행하며, 여러 Native 편집 전체의 rollback이나 콜백 안의 read-your-writes를 제공하지 않습니다. 실패 전 반영된 명령은 유지될 수 있고 뒤 명령은 중단됩니다. 반영됐으나 snapshot을 다시 읽어야 하는 상태도 있으므로 `results`의 status/error와 `stoppedIndex`를 확인하고 편집을 자동 재전송하지 않습니다.

read/update/명령 handler는 동기 콜백입니다. listener가 반환한 Promise는 publication이 기다리지 않으므로 비동기 작업 완료를 DOM paint 완료나 다음 명령의 선행 조건으로 삼지 마세요. 관측 구독의 해제 함수는 호스트 수명이 끝날 때 호출합니다.

<!-- example:commands-and-callbacks.ts -->

```ts
import {
  createCommand,
  SPLICE_TEXT_COMMAND,
  type HeadlessEditor,
  type SelectionTarget,
  type EditorError,
} from '@ohah/hwpjs';

export function observeEditor(
  editor: HeadlessEditor,
  onStatus: (status: string) => void,
  onError: (event: EditorError) => void,
) {
  onStatus(editor.read((state) => state.status));
  const offState = editor.registerStateListener((state) => onStatus(state.status));
  const offError = editor.registerErrorListener(onError);
  return () => {
    offState();
    offError();
  };
}

const HOST_NOTICE = createCommand<{ message: string }>('host-notice');

// 이미 준비된 ready editor를 전달합니다. true는 Native 편집 성공이 아닙니다.
export async function notifyHost(editor: HeadlessEditor, show: (message: string) => void) {
  const unregister = editor.registerCommand(
    HOST_NOTICE,
    (payload) => {
      show(payload.message);
      return true; // 후순위 handler와 Native fallback으로의 전파를 멈춥니다.
    },
    10,
  );
  try {
    const result = await editor.dispatchCommand(HOST_NOTICE, { message: '호스트 알림' });
    if (result.error) throw Error(result.error);
    return result; // handled-without-runtime. 저장 문서의 변경 증거가 아닙니다.
  } finally {
    unregister();
  }
}

export async function collectInsert(editor: HeadlessEditor, target: SelectionTarget, text: string) {
  // 콜백은 동기 수집만 합니다. Native 실행은 정상 반환 뒤 시작합니다.
  const result = await editor.update((collector, snapshot) => {
    if (snapshot.status !== 'ready') throw Error('편집 준비가 되지 않았습니다.');
    collector.dispatchCommand(SPLICE_TEXT_COMMAND, { target, text });
  });
  // 여러 명령을 수집해도 전체 rollback/read-your-writes를 보장하지 않습니다.
  // 실패 전 반영분은 남을 수 있으므로 results/status와 중단 위치를 확인합니다.
  return { results: result.results, stoppedIndex: result.stoppedIndex };
}
```

## 편집 중 새로 만든 HWP5 문단의 서식

현재 main과 웹 데모 SDK에서는 HWP5 본문에서 Enter로 만든 문단도 `SET_CHARACTER_PROPERTIES_COMMAND`의 굵게·기울임·글자 크기와 `SET_PARAGRAPH_ALIGNMENT_COMMAND`의 대상으로 사용할 수 있습니다. 글자 속성은 텍스트 선택에 적용하고 문단 정렬은 커서만 있어도 적용할 수 있습니다. 명령 실행 직전에 현재 문단 참조와 본문 소유권을 확인합니다. 글자 모양 전체·밑줄·취소선·글꼴·atomic patch·생성 셀의 지원을 함께 확대한 것은 아닙니다. npm 게시는 별도입니다.

## 표 삽입 전 대상 확인

`INSERT_TABLE_COMMAND`의 `options.defaultGrid: true`는 새 표에 검은 실선 테두리를 적용합니다. 옵션을 생략하면 `resources.border_fill`로 지정한 테두리와 채우기를 사용합니다. 새 기본 테두리는 한 리소스로 저장되며 기존 표의 리소스는 유지됩니다.

`options.sourceTable: true`를 함께 지정하면 새 표가 바로 문서의 일반 표가 됩니다. 저장하기 전에도 셀 합치기·나누기처럼 기존 표에 쓰는 명령을 사용할 수 있고, 선택은 첫 셀로 이동합니다. 성공한 결과의 `reply.table`은 `{ section, paragraph, node }`이며 `content.tables`에서 같은 `section`과 `tableNode`를 찾으면 됩니다. 저장하지 않은 `content.createdTables` 표가 문서에 남아 있거나 엔진이 이 기능을 제공하지 않으면 `reply.table` 없이 `reply.identity`를 반환합니다. 저장한 파일의 내용은 두 방식이 같습니다.

표 셀, 글상자, 머리말과 꼬리말의 커서에는 `sourceTable: true`일 때만 넣을 수 있습니다. 이 옵션이 없으면 `UnsupportedTableInsertOwner`로 거부합니다. 바깥 셀이 보호되어 있으면 `ProtectedCell`로 거부하고 문서는 그대로입니다.

`getTableInsertAvailability(state, target)`는 현재 선택에서 표를 삽입할 수 있는지 조회합니다. UI와 실제 삽입 명령이 같은 대상 검증을 사용합니다. `allowed`와 `reason`을 확인하세요. 허용 시에는 검증된 기본 리소스 `resources`도 반환합니다. 실제 크기·리소스와 대상은 명령 실행 시 다시 검증합니다. 플레이그라운드에서 같은 이름의 항목을 선택하면 문서를 변경하지 않고 실제 함수를 호출합니다.

이 API는 현재 main 소스와 공개 웹 데모 SDK에 제공하며 npm에는 아직 게시하지 않았습니다. HWP5의 편집 중 생성된 본문 문단도 지원합니다. 실행 직전에 Native의 현재 source 문단 참조와 요청을 대조하며, 오래되거나 다른 문서의 참조는 삽입 전에 거부합니다. 표 셀·글상자·각주 등 본문 외 소유자는 이 명령의 대상이 아닙니다.

<!-- example:table-insert-availability.ts -->

```ts
import {
  getSelectionFormatting,
  getTableInsertAvailability,
  type HeadlessEditor,
} from '@ohah/hwpjs';

export function getTableInsertionState(editor: HeadlessEditor) {
  return editor.read((state) =>
    getTableInsertAvailability(state, getSelectionFormatting(state).target),
  );
}
```

## 도형, 글상자, 머리말과 꼬리말, 메모 넣기

`INSERT_CONTROL_COMMAND`는 사각형, 타원, 선, 글상자, 머리말, 꼬리말, 메모, 쪽 번호를 새로 만듭니다. 커서가 없는 본문 문단에도 붙일 수 있습니다. 떠 있는 도형의 선, 채우기, 글과의 배치, 자리의 기준은 `box.look`으로 정하고, 생략하면 가는 검은 선과 흰 채우기로 종이에서 잽니다. 도형 종류는 `rectangle`, `ellipse`, `triangle`, `diamond`, `line`, `textbox`입니다. 선의 `box.arrow`(`start`, `end`, `both`)는 화살촉을, 사각형의 `box.corner`(0~50)는 둥근 모서리를 만듭니다. 도형의 `box`는 종이의 왼쪽 위에서 잰 자리와 크기이고, `inLine`을 켜면 글자처럼 줄 안에 놓입니다. 머리말과 꼬리말의 `area`에는 본문 너비와 쪽 설정의 머리말·꼬리말 여백을 넣습니다. 메모의 `memo.length`는 넣는 자리부터 메모를 달 글의 길이이고, `author`에는 작성자 이름을 넣습니다. 메모는 한 문단 안의 글에만 달 수 있습니다.

쪽 번호는 `{ kind: 'page-number', pageNumber: { position: 'bottom-center' } }`로 넣습니다. `format`으로 번호 모양을, `dashes`로 양옆 줄표를 정합니다. 붙인 문단이 있는 쪽부터 다음 쪽 번호가 나올 때까지 적용하고, `position: 'none'`은 그 쪽부터 번호를 없앱니다. 커서는 옮기지 않습니다.

쪽 번호를 새로 세려면 `{ kind: 'new-number', newNumber: { number: 1 } }`, 한 쪽에서 머리말 등을 감추려면 `{ kind: 'page-hiding', pageHiding: { header: true, pageNumber: true } }`를 넣습니다. 둘 다 대상 문단이 시작하는 쪽에 적용합니다. 웹 화면에서는 `surface.getPageOpening()`이 커서가 있는 쪽에서 시작하는 문단을 알려 줍니다.

개체에 캡션을 달려면 개체가 놓인 자리에 `{ kind: 'caption', caption: { side: 'bottom' } }`를 넣습니다. 커서는 번호 뒤로 옮겨집니다. 입력할 자리를 만들려면 `{ kind: 'click-field', clickField: { guide: '이름을 입력하세요', name: '성명' } }`를 넣습니다. `length`를 주면 대상 뒤의 글을 그만큼 감쌉니다. 웹 화면에서는 `surface.getObjectPlace()`가 고른 개체나 커서를 둘러싼 표의 자리를 알려 줍니다.

책갈피는 `{ kind: 'bookmark', bookmark: { name: '결론' } }`로 넣습니다. `await editor.listBookmarks()`는 문서의 책갈피를 `{ name, section, paragraph, unit }`으로 알려 주며, 이 자리를 `createParagraphSelection`에 넘기면 그곳으로 커서를 옮길 수 있습니다.

문서 정보는 `{ kind: 'document-info', documentInfo: { title, subject, author, keywords, description, created } }`로 바꿉니다. 적지 않은 값은 그대로 남고 빈 글은 값을 지웁니다. `created`는 1970년부터 센 밀리초입니다. 구역의 시작 쪽 번호와 첫 쪽에서 감출 것은 `{ kind: 'section-settings', sectionSettings: { pageStart: 1, hideFirst: { header: true }, hideEmptyLine: true } }`로 바꿉니다. `pageStart: 0`은 앞 구역에서 이어 셉니다. 지금 값은 `await editor.readResource({ kind: 'document-properties' }, { token })`이 `{ info, sections }`로 알려 줍니다. HWPX에서는 `{ kind: 'section-break' }`로 대상 문단부터 새 구역을 시작합니다.

상호 참조는 `{ kind: 'cross-reference', crossReference: { object: 'table', content: 'number', id, text: '1' } }`로 넣습니다. 책갈피는 `id` 대신 `name`을 씁니다. `text`는 필드가 보여 줄 글입니다. 참조할 수 있는 캡션과 주석, 이미 있는 상호 참조, 문단마다의 스타일은 `await editor.readResource({ kind: 'reference-sources' }, { token })`으로 읽습니다. 문단 끝에 쪽 번호를 맞추는 탭은 `{ kind: 'tab-stop', tabStop: { position, align: 'right', leader: 'dash', paragraphs: 5 } }`로 줍니다.

이미 있는 머리말이나 꼬리말을 보일 쪽은 `{ kind: 'page-area-pages', pageAreaPages: { paragraph, pages: 'odd' } }`로 바꿉니다. `paragraph`는 그 머리말 안의 문단 번호이고, 대상은 같은 구역의 본문 문단입니다.

쪽 테두리와 배경은 `{ kind: 'page-border', pageBorder: { lines: { left, right, top, bottom }, background: 0xfff2cc, basis: 'page', pages: 'not-first' } }`로 바꿉니다. 선은 `{ style: 'SOLID', width: 12, color: 0 }`처럼 적고 굵기 단위는 1/100 mm입니다. 적지 않은 변과 배경은 그대로 남고, `background: null`은 배경색을 없앱니다. 배경 그림은 `image: { mode: 'TOTAL', data }`로 넣습니다. `data`는 8 MiB까지의 PNG나 JPEG 파일(`Uint8Array`)이고, `mode`만 적으면 지금 그림의 채우기 방식만 바꾸며, `image: null`은 그림을 없앱니다. 표 셀의 배경 그림은 대상 문단이 그 셀 안에 있을 때 `{ kind: 'cell-picture', cellPicture: { mode: 'TOTAL', data } }`로 넣고 `cellPicture: null`로 없앱니다. 대상 문단이 있는 구역 전체에 적용합니다. 현재 값은 `content.pageBorders`에 있습니다.

단은 `{ kind: 'columns', columns: { count: 2, gap: 2268, line: 'solid' } }`로 바꿉니다. 새로 넣는 것이 아니라 대상 문단에 걸려 있는 단 정의를 바꾸므로, 다음 단 정의가 나올 때까지의 글이 함께 바뀝니다. 단마다 너비를 다르게 하려면 `widths: [{ width: 60, gap: 8 }, { width: 100 }]`처럼 단 수만큼 적습니다. 본문 너비를 그 비율로 나누므로 단위는 무엇이든 됩니다.

스타일은 `{ kind: 'paragraph-style', paragraphStyle: { name: '인용' } }`로 대상 문단의 모양에서 만들고, `paragraphStyle: { id }`로 있는 스타일을 그 모양으로 바꿉니다. 번호 모양은 `{ kind: 'numbering', numbering: { levels, paragraphs: 3 } }`로 더합니다. `levels`는 일곱 수준의 `{ format: 'digit', text: '^1.' }`이고 `^1`은 첫 수준의 번호 자리입니다. 대상 문단부터 `paragraphs`개가 첫 수준 번호를 받습니다. `levels`의 `start`로 첫 번호를 정하고, `id`를 함께 주면 새로 더하지 않고 그 정의를 고칩니다. `numbering: { restart: 1 }`은 대상 문단부터 번호를 새로 셉니다. 스타일은 `paragraphStyle: { id, name }`으로 이름을 바꾸고 `{ id, remove: true }`로 지웁니다. 지우면 뒤 스타일의 번호가 하나씩 당겨지므로 목록을 다시 읽으세요.

문단의 순서를 바꾸려면 `MOVE_PARAGRAPHS_COMMAND`에 `{ direction: 'up', target, lastParagraph, selectionVersion }`을 보냅니다. `target` 문단부터 `lastParagraph`까지를 같은 글의 이웃 문단과 바꿉니다. 가능 여부는 `getParagraphMoveAvailability(state)`로 확인합니다.

`openPrintPreview()`가 돌려주는 `closed`는 미리보기를 닫고 초점이 돌아간 뒤에 끝납니다.

메모와 링크는 `REMOVE_FIELD_COMMAND`로 지웁니다. `kind`에 `memo`나 `hyperlink`를, `target`에 메모 안이나 링크 글 안의 선택을 넣습니다. 달려 있던 글은 남고 커서는 그 글의 시작으로 옮겨 갑니다. 머리말과 꼬리말은 `kind`에 `page-area`를, `target`에 그 안의 선택을 넣어 글까지 함께 지웁니다. 지울 수 있는 상태인지는 `getFieldRemoveAvailability`로, 선택이 메모 안인지는 `selectsMemo`로 확인합니다.

글상자, 머리말, 꼬리말, 메모를 넣으면 선택이 그 안의 빈 문단으로 옮겨 가므로 바로 글을 쓸 수 있습니다. 한 번의 실행 취소로 되돌아갑니다. HWP와 HWPX 문서에서 버전에 상관없이 쓸 수 있습니다. 읽기 전용처럼 넣을 수 없는 상태이면 `getControlInsertAvailability`가 이유를 돌려줍니다. 이 API는 현재 소스와 웹 데모에서 제공하며 npm에는 아직 게시하지 않았습니다.

<!-- example:control-insert.ts -->

```ts
import {
  INSERT_CONTROL_COMMAND,
  createParagraphSelection,
  getControlInsertAvailability,
  type ControlInsertOptions,
  type HeadlessEditor,
} from '@ohah/hwpjs';

/** 첫 본문 문단에 붙여 넣습니다. 단위는 1인치가 7200인 HWPUNIT입니다. */
export async function insertAtFirstParagraph(
  editor: HeadlessEditor,
  options: ControlInsertOptions,
) {
  const state = editor.getEditorState();
  const available = getControlInsertAvailability(state);
  if (!available.enabled) throw Error(available.reason);
  const { format } = state.content as { format: 'hwp5' | 'hwpx' };
  // HWP5의 첫 문단은 구역과 단 정의가 두 자리를 차지합니다.
  const target =
    format === 'hwpx'
      ? await editor.getInlineObjectInsertTarget({ section: 0, paragraph: 1 }, 0)
      : createParagraphSelection(state, { section: 0, paragraph: 0, startUnit: 2 });
  return editor.dispatchCommand(INSERT_CONTROL_COMMAND, {
    target,
    selectionVersion: editor.getEditorState().stateVersion,
    options,
  });
}

export const examples: readonly ControlInsertOptions[] = [
  { kind: 'rectangle', box: { width: 8504, height: 5669, x: 14400, y: 21600 } },
  { kind: 'textbox', box: { width: 8504, height: 5669, inLine: true } },
  { kind: 'header', area: { width: 42520, height: 4252, pages: 'both' } },
];
```

## 글머리표 정의 조회·생성·수정

아래는 현재 GitHub 구현 기준이며 npm 릴리스에 포함됐다는 뜻이 아닙니다. 공개 설치 이름은 `npm install @ohah/hwpjs`이며 해당 기능과 대응 WASM을 포함한 빌드가 필요합니다.

HWP5·HWPX의 `editor.listParagraphBulletDefinitions({ token? })`는 본문에서 사용하지 않는 선언도 포함한 현재 DocInfo/헤더 전체 목록을 반환합니다. `state: 'available'`와 `coverage: 'complete'`를 확인하세요. `definitionWriter: 'character-definitions-v1'`이면 새 정의 쓰기를 지원하며 각 선언의 nullable `definition`에서 편집 가능한 모양을 읽습니다.

<!-- example:paragraph-bullet-definition.ts -->

```ts
import { EDIT_PARAGRAPH_BULLET_DEFINITION_COMMAND, createParagraphSelection } from '@ohah/hwpjs';

const state = editor.getEditorState();
const target = createParagraphSelection(state, { section: 0, paragraph: 1, startUnit: 0 });
const result = await editor.dispatchCommand(EDIT_PARAGRAPH_BULLET_DEFINITION_COMMAND, {
  target,
  selectionVersion: state.stateVersion,
  edit: {
    mode: 'create',
    apply: true,
    definition: {
      marker: 0x2605,
      alignment: 'RIGHT',
      useInstanceWidth: false,
      autoIndent: true,
      widthAdjust: -50,
      textOffsetType: 'HWPUNIT',
      textOffset: 750,
      charShapeId: 0xffffffff,
    },
  },
});
if (result.status !== 'committed-with-snapshot') throw new Error(String(result.error));
```

생성과 문단 적용은 한 번의 실행 취소로 복원합니다. `mode: 'update'`와 기존 `id`는 그 정의를 사용하는 모든 문단에 영향을 줍니다. `apply: false`는 정의만 수정합니다. 전체 geometry 값은 필수이며 `charShapeId: 0xffffffff`는 본문 글자 모양 상속입니다. 문서 전체 저장·재열기 경계의 명시 명령이므로 키 입력마다 호출하지 마세요.

HWP5·HWPX의 지원되는 일반 본문 문단과 문자 정의를 지원합니다. HWP5는 원본 및 생성 continuation 문단에 연결하며 WCHAR와 signed HWPUNIT16로 표현할 수 없는 값은 명시 거부합니다. 그림 글머리표는 `INSERT_CONTROL_COMMAND`의 `numbering.picture`로 만듭니다. 체크 글머리표 만들기는 후속입니다. 구형 inventory WASM의 조회는 계속 가능하지만 새 writer는 비활성입니다. 이 설명은 GitHub의 최신 구현 기준이며 npm 설치본의 게시 시점과 구분합니다.

## HWP5·HWPX 편집 용지

Headless 데모의 API 실행에서 `getPageSettings`를 선택해 실제 함수를 호출할 수 있습니다. `{ "section": 0 }`은 첫 구역을 조회하고, `{}`는 현재 선택의 구역을 따릅니다. 조회는 문서와 실행취소 이력을 변경하지 않습니다.

현재 웹 SDK와 데모의 **쪽 → 편집 용지**에서 제공합니다. npm 게시 버전의 지원 범위는 해당 릴리스에 따릅니다. `getPageSettings()`는 원본 규격과 구역별 지원 사유, 현재 세션에 묶인 target을 반환합니다. target은 같은 editor에서 그대로 사용하고 JSON으로 복제하지 않습니다. 대기 입력을 반영한 뒤 조회하며, 다른 편집·문서 교체·실행 취소 뒤에는 새로 조회합니다.

크기와 여백은 정수 HWPUNIT(1/7200인치)입니다. `widely`는 세로, `narrowly`는 가로입니다. 방향을 바꾸기 위해 원본 width/height를 서로 바꾸지 않습니다. 아래는 문서 전체를 A4 세로와 명시한 여백으로 설정하는 예입니다.

<!-- example:page-settings.ts -->

```ts
import { EDIT_PAGE_SETTINGS_COMMAND, type HeadlessEditor } from '@ohah/hwpjs';

export async function setA4Page(editor: HeadlessEditor) {
  const read = await editor.getPageSettings();
  if (read.state !== 'available') throw new Error(read.reason);
  const result = await editor.dispatchCommand(EDIT_PAGE_SETTINGS_COMMAND, {
    target: read.target,
    scope: 'document',
    values: {
      orientation: 'widely',
      width: 59528,
      height: 84188,
      gutter_type: 'left_only',
      margin: {
        top: 5670,
        bottom: 4250,
        left: 8504,
        right: 8504,
        header: 4252,
        footer: 4252,
        gutter: 0,
      },
    },
  });
  if (result.status === 'rejected-unapplied') throw new Error(result.error);
  if (result.status === 'committed-refresh-required') await editor.refresh();
  return result;
}
```

`scope: 'section'`은 조회 시 실제로 선택한 구역에 적용합니다. 선택 구역이 없으면 임의의 첫 구역을 사용하지 않습니다. 문서 전체 요청도 모든 대상 구역을 먼저 검사하며, 중복·조건부 owner나 해석할 수 없는 캐시가 있으면 변경을 거절합니다. 알려진 줄 배치 캐시는 해당 변경에서 무효화합니다. 용지 설정 변경은 하나의 Native 이력으로 처리하며, 저장은 기존 `save()` 계약을 따릅니다.

## 기존 쪽 번호 다시 시작 편집

`getPageRestarts({ section })`은 HWP5·HWPX 구역에 이미 있는 쪽 번호 다시 시작 항목을 조회합니다. 편집할 수 있는 항목에는 현재 문서 상태에 연결된 `target`이 있고, 편집할 수 없는 항목에는 사유가 있습니다. 값을 바꾼 뒤 추가로 편집하려면 대상을 다시 조회하세요.

<!-- example:page-restart.ts -->

```ts
import { EDIT_PAGE_RESTART_COMMAND } from '@ohah/hwpjs';

const read = await editor.getPageRestarts({ section: 0 });
if (read.state === 'available') {
  const entry = read.entries.find((item) => item.number === 7);
  if (entry) {
    await editor.dispatchCommand(EDIT_PAGE_RESTART_COMMAND, { target: entry.target, number: 30 });
  }
}
```

번호 범위는 1~65535입니다. 이 명령은 기존 컨트롤의 번호를 수정합니다. HWP5 저장에서 레이아웃 재계산이 필요하면 사용자가 변경 가능성을 확인한 뒤 명시적으로 저장을 허용할 수 있습니다.

## 기존 셀의 안쪽 여백 편집

`getOriginalCellInsets(selection)`에 현재 표 선택에서 발급한 `OriginalCellSelectionTarget`을 전달합니다. 읽기 결과에서 현재 여백과 표 기본값을 확인할 수 있습니다. `state`가 `available`이면 발급된 `target`으로 여백을 변경할 수 있습니다.

<!-- example:original-cell-insets.ts -->

```ts
import { SET_ORIGINAL_CELL_INSETS_COMMAND } from '@ohah/hwpjs';

const read = await editor.getOriginalCellInsets(selection);
if (read.state === 'available') {
  await editor.dispatchCommand(SET_ORIGINAL_CELL_INSETS_COMMAND, {
    target: read.target,
    patch: { mode: 'custom', left: 720 },
  });
}
```

여백은 HWP 단위이며 720은 0.1인치입니다. 생략한 변은 현재 유효값을 유지합니다. `{ mode: 'inherit' }`는 표 기본값을 사용하도록 전환합니다. 여백을 적용한 후 문서 상태가 바뀌므로 다음 편집 전에 선택과 여백을 다시 조회하세요.

## 새 HWPX 차트·수식 생성

현재 GitHub 소스와 웹 데모는 `CREATE_CHART_COMMAND`, `INSERT_EQUATION_COMMAND`, `getInlineObjectInsertAvailability()`를 제공합니다. npm 릴리스 반영은 별도입니다. 새 생성 ABI가 있는 엔진과 Native history v2가 필요합니다.

다음 예시는 새 HWPX 문서의 첫 본문에 차트를 만듭니다.

<!-- example:create-chart.ts -->

```ts
import {
  CREATE_CHART_COMMAND,
  createParagraphSelection,
  getInlineObjectInsertAvailability,
  type HeadlessEditor,
} from '@ohah/hwpjs';

export async function createChartDocument(editor: HeadlessEditor) {
  await editor.createDocument({ format: 'hwpx' });
  const coordinates = { section: 0, paragraph: 0, startUnit: 0 };
  await editor.setSelection(createParagraphSelection(editor.getEditorState(), coordinates));
  const state = editor.getEditorState();
  const availability = getInlineObjectInsertAvailability(state, 'chart');
  if (!availability.enabled) throw Error(availability.reason);
  return editor.dispatchCommand(CREATE_CHART_COMMAND, {
    target: createParagraphSelection(state, coordinates),
    selectionVersion: state.stateVersion,
    options: {
      width: 20000,
      height: 12000,
      categories: ['가', '나', '다'],
      series: [{ name: '계열 1', values: [10, 20, 30] }],
    },
  });
}
```

`INSERT_EQUATION_COMMAND`도 `{ target, selectionVersion, options }`를 받습니다. options에 `script`, `width`, `height`, `baseLine`, `baseUnit`, `version`, `font`를 명시합니다. 예시는 `script: 'x over y'`, `width: 6000`, `height: 2000`, `baseLine: 85`, `baseUnit: 1000`, `version: 'Equation Version 60'`, `font: 'HYhwpEQ'`입니다. API의 크기는 HWPUNIT 원값이고, 데모는 mm·pt 입력을 변환합니다.

위 예시는 첫 구역의 일반 본문에 적용합니다. 차트 뒤에서 Enter로 만든 빈 본문에도 삽입할 수 있습니다. 선택 영역이나 기존 개체가 섞인 문단은 제외합니다.

HWPX의 `inlineObjectPlacementVersion`이 1이면 기존 셀과 저장 전 새 표의 셀에서도 삽입 위치를 조회할 수 있습니다. 기존 셀은 `{ section, paragraph }`를 사용하며 이 조회에서는 문서 전체의 첫 문단을 1로 셉니다. 새 셀은 아래처럼 현재 표의 식별자와 0부터 시작하는 행·열을 지정합니다. 아래 함수는 첫 구역에 새로 만든 표의 첫 셀에 수식을 넣습니다. `identity`에는 현재 `content.createdTables`에서 선택한 표의 식별자를 전달합니다.

<!-- example:insert-equation.ts -->

```ts
import { INSERT_EQUATION_COMMAND, type HeadlessEditor } from '@ohah/hwpjs';

export async function insertCellEquation(editor: HeadlessEditor, identity: string) {
  const { stateVersion } = editor.getEditorState();
  const target = await editor.getInlineObjectInsertTarget(
    { section: 0, created_cell: { identity, row: 0, column: 0 } },
    0,
  );
  return editor.dispatchCommand(INSERT_EQUATION_COMMAND, {
    target,
    selectionVersion: stateVersion,
    options: {
      script: 'x over y',
      width: 6000,
      height: 2000,
      baseLine: 85,
      baseUnit: 1000,
      version: 'Equation Version 60',
      font: 'HYhwpEQ',
    },
  });
}
```

차트는 `chart`를 생략하면 기존 2D 묶은 세로 막대형을 생성합니다. 명시적 `chart`로 막대·꺾은선·영역·원형의 2D/3D, 도넛·보조 원형·방사형·분산형·버블·주가·표면형을 선택할 수 있습니다. 종류별 필수 필드를 검사하며 분산형·버블의 X·Y·크기와 주가 역할을 자동 추정하지 않습니다. 구형 엔진은 명시 종류를 거절합니다. 수식 크기는 자동 계산하지 않습니다. 같은 캡처로 두 번 호출하면 앞선 편집 뒤 낡은 상태가 된 요청을 거절합니다.

HWPX 차트의 `options.title`은 선택 사항입니다. 지원하는 엔진은 `state.content.chartCreateTitleVersion === 1`을 제공합니다. 제목은 1~128자의 한 줄 문자열이며, 앞뒤 공백을 보존합니다.

생성·저장·실행 취소는 기존 Native 거래를 사용합니다. 세부 제한은 [생성 계약](https://github.com/ohah/hwpjs/blob/main/docs/hwpx-inline-object-creation.md), 화면 사용법은 [데모 안내](../guide/demo.md#새-차트수식-만들기)를 확인하세요.

## 새 HWP5 차트 생성

지원하는 엔진은 `state.content.hwp5ChartCreateTitleVersion === 1`을 제공합니다. `options.title`로 선택적 한 줄 제목을 지정하면 차트 XML과 미리보기 PNG에 반영됩니다.

`CREATE_CHART_COMMAND`는 HWP5 본문의 편집 가능한 커서에서도 사용할 수 있습니다. 현재 `EditorState`의 `selection`과 `stateVersion`을 각각 `target`과 `selectionVersion`으로 전달하고, 먼저 `getInlineObjectInsertAvailability(state, 'chart')`로 편집 가능 여부를 확인합니다.

`state.content.cellChartInsertionAvailable === true`인 HWP5 문서에서는 일반 표 셀의 커서도 사용할 수 있습니다. 저장 전인 새 표에서는 `editor.getCreatedCellTextTarget`으로 셀과 커서 범위를 지정합니다. 시작과 끝은 같은 UTF-16 위치여야 합니다. 반환된 객체를 복사하지 않고 다음과 같이 사용합니다.

<!-- example:created-cell-chart.ts -->

```ts
const target = await editor.getCreatedCellTextTarget(
  { section: 0, identity, row: 0, column: 1 },
  { startUnit: 0, endUnit: 0 },
);
const state = editor.getEditorState();
if (getInlineObjectInsertAvailability(state, 'chart', undefined, target).enabled) {
  const payload = { target, selectionVersion: state.stateVersion, options };
  const message = editor.getHwp5ChartCreatePreviewMessage(payload);
  await editor.readResource(message, { token: state.token });
  await editor.dispatchCommand(CREATE_CHART_COMMAND, payload);
}
```

`identity`는 현재 구역의 새 표에서 읽습니다. 미리보기와 삽입 사이에 문서나 커서가 변경되면 대상을 다시 가져오세요. 셀 안쪽 크기를 넘거나 다른 개체가 있는 표는 삽입을 거부할 수 있습니다.

HWP5의 `options`에는 `profile`, HWPUNIT 단위의 `width`와 `height`, `categories`, `series`, 그리고 픽셀 단위의 `preview.width`와 `preview.height`를 지정합니다. `spec24-registered-png-presentation-v1`은 2D 묶은 세로 막대형, `spec24-registered-png-presentation-line-v1`은 2D 표준 꺾은선형, `spec24-registered-png-presentation-horizontal-bar-v1`은 2D 가로 묶은 막대형을 생성합니다. 꺾은선은 `hwp5ChartCreateProfileVersion`이 2 이상인 지원 엔진에서, 가로 묶은 막대는 버전 3 이상인 지원 엔진에서 사용할 수 있습니다. 생성 프로필 버전 4는 `spec24-registered-png-presentation-pie-v1` 표준 2D 원형을 추가했고, 버전 5는 `spec24-registered-png-presentation-doughnut-v1` 표준 2D 도넛을 추가했습니다. 도넛의 구멍 크기는 50%입니다. 생성 프로필 버전 6은 `spec24-registered-png-presentation-area-v1` 표준 2D 영역을 추가했습니다. 영역은 두 개 이상의 범주와 한 개 이상의 계열을 받습니다. 생성 프로필 버전 7의 `spec24-registered-png-presentation-scatter-v1`은 빈 `categories`와 각 계열의 `x_values`·`values`에 같은 수의 X·Y 좌표를 받습니다. 생성 프로필 버전 8의 `spec24-registered-png-presentation-bubble-v1`은 각 계열에 X·Y와 길이가 같은 `bubble_sizes`를 받으며, 음이 아닌 크기를 원의 면적에 반영합니다. 원형은 계열 한 개를 받습니다. 도넛은 생성 프로필 버전 20부터 여러 계열을 받으며 첫 번째 계열이 가장 안쪽 고리가 됩니다. 각 계열에 범주 수만큼 유한한 음이 아닌 값을 지정하고, 계열마다 하나 이상의 양수가 있어야 합니다. 양수 조각의 각도를 표현할 수 없는 입력은 거부합니다. 내장 Worker에서 미리보기 PNG를 만들 수 있어야 차트 생성이 활성화됩니다.

일반 저장이 `LayoutReflowRequired`를 반환하면 레이아웃 변경 가능성을 확인하고 `save({ allowStaleLayout: true })`로 저장할 수 있습니다. [HWP5 차트 데모](../guide/demo.md#새-차트수식-만들기)에서 생성과 재열기 절차를 확인할 수 있습니다.

## 차트 개체 삭제

`isChartObjectDeletionAvailable(editor.getEditorState())`로 현재 문서의 지원 여부를 확인합니다. `listChartObjectDeletionTargets(state)`로 얻은 차트 주소와 같은 `state.token`을 `deleteChartObject(editor, target, state.token)`에 전달합니다. HWP5 주소는 `{ kind: 'hwp5-chart', section, controlNode }`, HWPX 주소는 `{ kind: 'chart', section, wrapper }`입니다.

`committed-with-snapshot` 결과는 삭제가 적용된 새 상태를 반환합니다. 변경되기 전 상태의 토큰이나 최신 상태에서 확인되지 않는 주소는 거부됩니다. 성공한 삭제는 실행 취소 한 단계로 복원할 수 있습니다.

`state.content.hwp5CellChartDataAvailable === true`이면 `createHwp5ChartDataEditor(editor)`의 `targets()`에 일반 표 셀의 차트도 포함될 수 있습니다. `capture(target)`는 현재 소유자와 원본을 다시 확인합니다. `capture.cellDataOnly === true`인 경우 기존 숫자와 범주 또는 좌표를 편집할 수 있고, 지원되는 계열명 변경은 따로 적용합니다. 제목, 방향, 그룹 방식, 꺾은선과 영역 사이의 전환, 오른쪽 값 축 범위 변경은 캡처에서 제공한 항목만 각각 적용합니다.

`capture.cellStructureAvailable === true`이면 셀 차트의 계열·범주·점 추가와 삭제도 요청할 수 있습니다. 계열은 `createHwp5ChartSeriesStructureEditor(editor)`의 `discover(capture)`로 플롯을 조회합니다. 범주형은 `createHwp5ChartCategoryStructureEditor(editor)`, 분산형과 거품형은 `createHwp5ChartPointStructureEditor(editor)`로 대상을 확인합니다. 각 편집기의 캡처와 적용 요청은 서로 구분합니다. 적용하거나 실행을 취소한 뒤에는 다시 캡처하세요.

일반 셀에서 `state.content.hwp5CellChartSizeAvailable === true`이면 크기 편집을 요청할 수 있습니다. 현재 차트 행의 `componentNode`를 사용해 `editor.getObjectGeometry({ kind: 'chart', section, node: componentNode })`를 호출하세요. 결과가 `available`이고 `observation.editable.size`가 참이면 그 결과의 `target`과 `patch`를 `SET_OBJECT_GEOMETRY_COMMAND`에 전달합니다. `width`와 `height`는 HWPUNIT 단위로 바꿀 항목만 지정합니다. 셀 안에서는 배치 전환과 위치 간격 요청을 거부합니다. 데이터 편집용 캡처는 크기 변경에 사용할 수 없습니다. HWP5 5.1.0.1 문서에 만든 표에서는 같은 구역의 다른 문단에 남은 줄 배치 기록을 검증해 보존합니다. 표가 놓인 문단과 셀 내부에 줄 배치 기록이 있거나 다른 구역에 기록이 있으면 크기 변경을 거부합니다.

HWP5에서 `state.content.cellChartDeletionAvailable === true`이면 일반 표 셀의 인라인 차트 삭제를 요청할 수 있습니다. 개별 차트의 삭제 가능 여부는 요청 시점에 다시 확인합니다. 차트가 포함된 셀과 문단, 커서 위치에 대응하는 원본 앵커, OLE 자원이 일치해야 합니다. 삭제 후에도 문서 안의 기존 차트 자원은 보존됩니다.

## 기존 HWPX 차트 제목 편집

`createHwpxChartTitleEditor(editor)`로 현재 차트의 제목을 조회하고, 반환된 capture를 `apply(capture, { expected, value })`에 전달합니다. `expected`에는 capture의 원문을 그대로 사용합니다. `capture.titleCanChangePresence === true`이면 `expected: null`로 한 줄 제목을 추가하거나 `value: null`로 기존 제목을 지울 수 있습니다. 제목 추가는 최대 128자 및 UTF-8 512바이트를 받습니다. 한국어 단일 런 제목과 자동 제목 설정이 함께 저장된 일부 2D 막대 차트에서도 제목을 지우고 추가할 수 있습니다. 제목이 없는 상태는 `null`로 구분합니다. 기존 단일 텍스트 런의 제목 교체는 별도로 지원되며, 배치와 차트 데이터는 보존합니다.

## 기존 HWP5 차트 데이터 편집

검증한 격리 소스의 `createHwp5ChartDataEditor(editor)`는 내장 Worker에서 현재 Native 소유권과 원문이 확인된 표준 2D 세로·가로 묶은 막대, 꺾은선, 원형·도넛·영역 차트의 값과 기존 범주 이름을 편집합니다. npm 게시 상태와는 별개입니다. 먼저 `presentation().enabled`를 확인하고, `targets()`로 얻은 현재 대상을 `capture()`한 뒤 같은 capture에 변경 목록을 한 번 적용합니다.

<!-- example:chart-data.ts -->

```ts
import { createHwp5ChartDataEditor, type HeadlessEditor } from '@ohah/hwpjs';

export async function editChartValue(editor: HeadlessEditor) {
  const tool = createHwp5ChartDataEditor(editor);
  if (!tool.presentation().enabled) return;
  const target = tool.targets()[0];
  if (!target) return;
  const capture = await tool.capture(target);
  const expected = capture.literals.series[0]?.values[0];
  if (expected === undefined) return;
  return tool.apply(capture, [{ value: { series: 0, category: 0, expected, value: '15' } }]);
}
```

숫자는 검증되는 문자열로 전달합니다. 범주 변경은 `{ category: { category, expected, value } }`이며 계열 이름과 개수를 바꾸지 않습니다. capture는 JSON으로 복원하거나 다른 편집기에 옮길 수 없습니다. 상태가 바뀌면 다시 조회하며 PNG와 painter를 호출자 입력으로 받지 않습니다. 사용할 수 없는 상태에서 `targets()`와 `capture()`는 오류로 거부합니다. [입력 한도와 검증 계약](https://github.com/ohah/hwpjs/blob/main/docs/hwp5-chart-literal-edit.md), [더블클릭부터 저장까지의 사용법](../guide/demo.md#hwp5-기존-차트-데이터-편집)을 확인하세요.

분산형 차트에서는 `capture.literals.series[series].x_values`에서 X 원문을, `values`에서 Y 원문을 확인합니다. 좌표 변경은 `{ coordinate: { axis: 'x', series: 0, point: 0, expected: '-3', value: '-4.25' } }` 형식이며 같은 점의 X와 Y를 한 번에 변경할 수 있습니다. 거품형에서는 `bubble_sizes`로 원문 크기를 읽고 `axis: 'size'`로 크기도 함께 편집할 수 있습니다.

지원 엔진에서 `capture.chartTitle`이 문자열이면 기존 한 줄 제목을 `[{ chart_title: { expected: capture.chartTitle, value: '새 제목' } }]`로 변경할 수 있습니다. 제목 변경은 별도 호출로 적용합니다. 값은 공백을 포함한 원문 그대로 비교하고, 최대 128자 및 UTF-8 512바이트까지 허용합니다. `capture.chartTitleCanChangePresence === true`이면 제목이 없을 때 `expected: null`로 추가할 수 있고 기존 제목을 `value: null`로 지울 수 있습니다.

## 차트·도형·그림의 크기와 위치 {#object-geometry}

최신 소스의 `getObjectGeometry(selector)`는 현재 Native 소유자와 크기·위치를 조회하고 불투명한 편집 대상을 반환합니다. 선택자에는 현재 문서에서 관측한 `kind`, `section`, `node`를 사용합니다. 이전 파일의 번호나 Canvas 사각형을 수정 권한으로 사용하지 않습니다. npm 게시 상태는 소스 지원과 별도로 확인하세요.

<!-- example:object-geometry.ts -->

```ts
import {
  SET_OBJECT_GEOMETRY_COMMAND,
  type HeadlessEditor,
  type ObjectGeometrySelector,
} from '@ohah/hwpjs';

export async function resizeObject(editor: HeadlessEditor, selector: ObjectGeometrySelector) {
  const read = await editor.getObjectGeometry(selector);
  if (read.state !== 'available') return read;
  return editor.dispatchCommand(SET_OBJECT_GEOMETRY_COMMAND, {
    target: read.target,
    patch: {
      ...(read.observation.editable.size ? { width: 20000, height: 12000 } : {}),
      ...(read.observation.editable.position
        ? { horizontalOffset: -500, verticalOffset: 300 }
        : {}),
    },
  });
}
```

단위는 HWPUNIT이며 위치 간격은 음수를 허용합니다. 바꾸지 않을 필드는 생략합니다. `target`은 같은 편집기의 현재 상태에만 유효하며 JSON으로 저장·복원할 수 없습니다. 조회와 명령 사이에 저장·선택 변경·undo/redo를 수행했다면 다시 조회하세요.

크기·위치 편집은 지원하는 원본 HWPX 차트·글상자와 HWP5 글상자를 대상으로 합니다. 떠 있는 그림은 `{ kind: 'picture', section, node: pictureNode }`로 조회해 위치 간격을 바꿀 수 있습니다. 그림에서는 `observation.editable.size`가 `false`이며, 크기는 그림 크기 명령으로 바꿉니다. 지원되는 HWP5 인라인 차트는 크기를, 지원하는 본문의 떠 있는 차트는 크기와 위치 간격을 변경할 수 있습니다. 떠 있는 차트의 크기와 위치를 한 명령으로 함께 바꿀 수 있으며, 배치 기준과 원본 차트 리소스는 보존합니다. 차트의 컴포넌트 노드로 조회한 뒤 `observation.editable.size` 또는 `observation.editable.position`에서 지원하는 필드만 보냅니다. `observation.editable.inlinePlacement`가 `true`인 HWP5 차트에서는 `treatAsCharacter`를 전환할 수 있습니다. 배치 전환과 너비·높이는 한 명령으로 적용할 수 있습니다. 떠 있는 배치로 전환할 때 위치 간격도 같은 명령에 포함할 수 있습니다. 문단 안 배치로 전환할 때는 저장된 위치 간격을 보존합니다. 크기·위치 편집, 저장·다시 열기, 실행 취소·다시 실행을 별도로 검증했습니다. HWP5 변경 뒤 일반 저장이 `LayoutReflowRequired`로 거부되면 레이아웃 제한을 확인한 뒤 `save({ allowStaleLayout: true })`로 명시 동의할 수 있습니다. 완전 재조판이나 그룹·회전·임의 OLE 편집을 뜻하지 않습니다.

## HWPX 글상자의 바깥 여백

`getObjectOuterMargins(selector)`는 지원되는 본문 글상자의 네 방향 여백과 편집 대상을 조회합니다. 사각형 어울림에서는 네 방향을 변경할 수 있습니다. 위아래 배치에서는 `observation.verticalOnly`가 `true`이며, 위쪽과 아래쪽 여백만 바꿀 수 있습니다. 문서에 네 방향 값이 저장돼 있어야 합니다.

<!-- example:object-outer-margins.ts -->

```ts
import {
  SET_OBJECT_OUTER_MARGINS_COMMAND,
  type HeadlessEditor,
  type ObjectOuterMarginsSelector,
} from '@ohah/hwpjs';

export async function editTextBoxMargins(
  editor: HeadlessEditor,
  selector: ObjectOuterMarginsSelector,
) {
  const read = await editor.getObjectOuterMargins(selector);
  if (read.state !== 'available') return read;
  const { margins, verticalOnly } = read.observation;
  const patch = verticalOnly ? { top: 720, bottom: 2160 } : { left: 720, right: 2160 };
  return editor.dispatchCommand(SET_OBJECT_OUTER_MARGINS_COMMAND, {
    target: read.target,
    margins: { ...margins, ...patch },
  });
}
```

각 방향은 0~32767 범위의 정수 HWPUNIT입니다. 예제는 사각형 어울림의 좌우 여백 또는 위아래 배치의 상하 여백을 각각 2.54mm와 7.62mm로 설정합니다. 한 번 적용하면 실행 취소 한 단계가 생깁니다. 문서 상태나 이력이 바뀌면 다시 조회하세요. 구형 엔진이나 지원 범위를 벗어난 개체의 조회 결과는 `unavailable`입니다.

## HWP5 그림과 글상자의 바깥 여백

위 예제의 함수에 HWP5 선택자를 전달해 같은 조회·명령을 사용할 수 있습니다. 선택자는 현재 문서에서 확인한 구역과 개체의 물리 노드, 그림이면 `kind: 'picture'`, 글상자면 `kind: 'textbox'`를 사용합니다. 조회 결과가 `available`일 때 발급된 `target`으로 네 방향의 새 값을 적용하세요.

편집은 지원 조건을 만족하는 본문 사각형 어울림 개체에서 가능합니다. HWP5 원본의 여백에는 음수가 있을 수 있습니다. 적용할 때에는 네 방향을 모두 0~32767 HWPUNIT으로 전달하세요. 원래 줄 배치를 다시 계산해야 하는 경우 HWP 저장에서 `LayoutReflowRequired`가 반환될 수 있습니다. [데모에서 편집하고 저장하기](../guide/demo.md#hwp5-바깥-여백-예제)

## 생성 셀을 DOM 없이 편집하기

새 정상 엔진을 포함한 공개 패키지 소스에서는 `getCreatedCellTextTarget`으로 현재 논리 셀의 입력 권한을 발급받습니다. 셀의 십진 u64 `identity`와 구역·행·열은 실제 표 생성 결과에서 가져옵니다. 임의 Native 문단 번호나 Surface 선택을 만들지 않습니다. 구형 엔진이나 사용할 수 없는 셀은 명시적인 오류로 거부합니다.

<!-- example:created-cell-text.ts -->

```ts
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
```

일반 입력은 `insertion`을 생략하면 현재 Native run에서 서식을 상속합니다. 이력 이동·재열기·상태 변경 뒤에는 현재 셀을 다시 조회해 새 target을 발급받습니다. target을 복사하거나 다른 editor에서 재사용할 수 없습니다. `insertion.character`는 새로 삽입한 텍스트에만 적용하며 기존 범위의 서식 변경을 같은 텍스트의 삭제·재삽입으로 대신하지 않습니다. `openReadOnlyDocument.sdk`는 읽기 수명이므로 이 쓰기 경로에 사용하지 않습니다.

정상 공개 Core에서 H5/HX의 일곱 언어 글꼴·밑줄·취소선·검정 글자색과 일반 D 입력을 저장·독립 CFB/XML 조회·cold reopen·전체 저장 바이트 undo/redo로 확인했습니다. HX 생성 셀의 현재 Native owner를 통한 수식 삽입과 rich D 보존도 확인했습니다. 새 셀의 Canvas/IME, CLI/MCP 전체 행렬, H5 직접 참조 조회의 선형 비용 후속, 텍스트를 보존하는 범위서식은 별도 검증·구현 대상입니다. 이 예제는 npm의 새 버전 게시를 의미하지 않습니다.

## 그림 신규 삽입

`INSERT_IMAGE_COMMAND`는 Native history v2가 활성화된 HWP5·HWPX 편집 세션에서 PNG 또는 JPEG를 삽입합니다. 요청의 `options`에는 `imageBytes`와 양의 정수인 `width`, `height`를 전달합니다. 두 크기의 단위는 HWPUNIT이며 1mm는 약 283.46 HWPUNIT입니다. 이미지 입력 한도는 8MiB입니다.

본문이나 지원되는 표 셀에서 선택 범위가 없는 커서를 사용합니다. `selectionVersion`에는 대상 조회 시점의 `stateVersion`을 전달합니다.

- HWP5 본문과 기존 셀의 `target`은 현재 상태의 `selection`입니다. 저장 전 새 표에서는 `getCreatedCellTextTarget`으로 조회한 셀 커서를 그대로 전달합니다.
- HWPX의 `target`은 `editor.getInlineObjectInsertTarget`으로 조회한 대상입니다. `address.owner.kind` 값은 일반 본문에서 `body`, 기존 표 셀에서 `sourceCell`, 저장 전 새 표의 셀에서 `createdCell`입니다. 조회한 원문과 위치를 그대로 사용하세요.

두 형식 모두 새 표에서 `content.createdCellImageInsertionAvailable`이 참인지 확인하세요. HWP5는 해당 구역에 새 표가 하나일 때 지원합니다. 현재 `content.createdTables`에서 고른 표의 `identity`와 0부터 시작하는 행·열 번호를 사용합니다. 아래 예시는 첫 셀의 맨 앞에 그림을 넣습니다.

<!-- example:created-cell-image.ts -->

```ts
const state = editor.getEditorState();
const cell = { identity: table.identity, row: 0, column: 0 };
const target =
  (state.content as { format: string }).format === 'hwp5'
    ? await editor.getCreatedCellTextTarget(
        { section: table.section, ...cell },
        { startUnit: 0, endUnit: 0 },
      )
    : await editor.getInlineObjectInsertTarget({ section: table.section, created_cell: cell }, 0);
await editor.dispatchCommand(INSERT_IMAGE_COMMAND, {
  target,
  selectionVersion: state.stateVersion,
  options: { imageBytes, width: 2400, height: 1200 },
});
```

글자를 입력하거나 문단을 나누거나 실행 취소로 상태가 바뀌었다면 대상을 다시 조회해야 합니다. [데모 사용법](../guide/demo.md#새-그림-삽입)

## 기존 그림 자르기

`editor.getPictureCrop({ section, pictureNode })`는 현재 그림의 자르기 사각형과 원본 범위를 조회합니다. HWP5는 물리 그림 레코드 번호, HWPX는 현재 섹션의 그림 노드 번호를 전달합니다. 결과가 `available`이면 같은 편집기의 `SET_PICTURE_CROP_COMMAND`에 반환된 `target`과 `crop: { left, top, right, bottom }`을 전달합니다. 각 변은 원본 좌표의 정수이며, 양의 너비·높이가 원본 범위 안에 들어야 합니다. 대상을 바꾸거나 편집을 끝냈으면 다시 조회하고, 사용하지 않은 대상은 `editor.releasePictureCrop(target)`으로 해제할 수 있습니다.

소유권과 원본 크기를 확인할 수 있는 본문 그림과, 이 편집기로 일반 셀 또는 병합 셀에 삽입한 인라인 PNG·JPEG를 지원합니다. 셀에서도 현재 그림의 원본 좌표를 사용합니다. 원본 이미지 바이트와 화면의 그림 틀을 보존하며, 자르기 변경은 실행 취소·다시 실행 및 현재 문서 형식의 저장에 반영됩니다. HWP5의 저장 시 기존 줄 배치 유지 동의는 기존 저장 정책을 따릅니다.

## 그림의 고정점을 유지하며 크기 변경

`getAnchoredPictureResize({ section, pictureNode })`로 현재 그림의 크기와 위치를 조회합니다. HWP5의 `pictureNode`에는 화면 컴포넌트 번호와 구분되는 물리 그림 레코드 번호를 전달합니다. HWPX는 현재 섹션의 그림 노드 번호를 사용합니다. 지원하는 배치이면 반환값의 `target`을 같은 편집기에서 한 번 사용할 수 있습니다. 문서나 편집 상태가 달라지면 다시 조회합니다.

<!-- example:picture-resize.ts -->

```ts
import { RESIZE_PICTURE_ANCHORED_COMMAND } from '@ohah/hwpjs';

const read = await editor.getAnchoredPictureResize({ section, pictureNode });
if (read.state === 'available') {
  await editor.dispatchCommand(RESIZE_PICTURE_ANCHORED_COMMAND, {
    target: read.target,
    width: 6000,
    height: 3000,
    anchor: 'bottom_right',
  });
}
```

값은 HWPUNIT입니다. 예제의 `bottom_right`는 고정할 점이므로 왼쪽 위를 이동해 크기를 바꿉니다. 크기와 위치는 한 번의 문서 이력으로 기록됩니다. 페이지 기준 절대 위치를 가진 일부 떠 있는 그림을 지원합니다.

## 새 HWP5 수식 삽입

기존 표의 셀에서는 커서를 놓은 뒤 현재 상태의 `selection`을 전달합니다. 저장 전 새 표의 셀에서는 `content.createdCellEquationInsertionAvailable`이 참인지 확인하고 `getCreatedCellTextTarget`으로 커서를 발급받으세요. 해당 구역에 저장 전인 새 표가 하나 있어야 합니다. 다음 예제는 첫 구역에 새로 만든 표의 첫 셀 맨 앞에 분수를 넣습니다. `identity`에는 현재 `content.createdTables`에 있는 표의 식별자를 전달합니다.

<!-- example:hwp5-cell-equation.ts -->

```ts
import { INSERT_EQUATION_COMMAND, type HeadlessEditor } from '@ohah/hwpjs';

export async function insertHwp5CellEquation(editor: HeadlessEditor, identity: string) {
  const { stateVersion } = editor.getEditorState();
  const target = await editor.getCreatedCellTextTarget(
    { section: 0, identity, row: 0, column: 0 },
    { startUnit: 0, endUnit: 0 },
  );
  return editor.dispatchCommand(INSERT_EQUATION_COMMAND, {
    target,
    selectionVersion: stateVersion,
    options: {
      script: 'x over y',
      width: 6000,
      height: 2000,
      baseLine: 85,
      baseUnit: 1000,
      version: 'Equation Version 60',
      font: 'HYhwpEQ',
      lineMode: false,
    },
  });
}
```

크기의 단위는 HWPUNIT입니다. 수식 상자는 안쪽 여백을 뺀 셀 안에 들어가야 합니다. 지원되는 셀마다 수식을 하나씩 넣을 수 있습니다. 발급된 `target`을 복사하거나 저장·편집 후에 재사용하면 거부됩니다. 삽입 후에는 기존 표의 문단으로 바뀌고 실행 취소하면 새 표가 복원됩니다. [셀에서 수식 넣기](../guide/demo.md#hwp5-표-셀에-분수-넣기)에서 화면 조작 방법을 확인하세요.

## 기존 HWP5 수식 편집

현재 소스의 `@ohah/hwpjs`에서 전체 HWP5 문서를 편집 모드로 열면 본문과 [지원되는 표 셀](../guide/limitations.md)의 수식 스크립트를 바꿀 수 있습니다. 머리말은 지원하지 않습니다.

<!-- example:hwp5-equation-script.ts -->

```ts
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
```

수식의 원본 배치를 확인한 뒤 `version-only` 또는 `with-font`를 전달합니다. 조회 후 적용하지 않을 때는 `editor.releaseHwp5EquationScript(read.target)`을 호출하세요. 대상은 한 번만 적용할 수 있습니다.

수식 상자의 크기와 위치는 유지됩니다. 일반 저장이 `LayoutReflowRequired`를 반환하면 줄 배치 변경 가능성을 확인한 후 `editor.save({ allowStaleLayout: true })`로 저장할 수 있습니다.
