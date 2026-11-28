# 헤드리스 텍스트 도구

공개 `@hwpjs/core`는 `createParagraphSelection`, `findTextMatch`, `selectionMatchesText`, `getDocumentTextStatistics`, `getSelectionClipboard`를 제공합니다. DOM이나 OS clipboard를 요구하지 않습니다. 원본 문서·저장·이력은 Native 세션이 계속 소유하고, 이 함수들은 현재 `EditorState` 관측값을 읽습니다.

찾기는 현재 불러온 표시 텍스트의 리터럴 검색입니다. 기본 API는 선택 끝부터 앞으로 순환하며, 세 번째 `FindTextOptions` 인자로 `direction:'forward'|'backward'`, `wrap:boolean`, `origin:'selection'|'document'`를 지정할 수 있습니다. 뒤로 찾기는 선택 시작 이전에서 끝나는 일치를 찾고, document origin은 방향에 따라 관측 범위의 첫/마지막 문단부터 시작합니다. 반환되는 타깃은 UTF-16 좌표와 문서 토큰을 가지므로 `editor.setSelection(target)`에 전달할 수 있습니다. 잘못된 scalar 쿼리·중복 문단 식별자·알 수 없는 옵션은 거부하고, 잘리거나 소유자를 정할 수 없는 문단은 검색 대상에서 제외합니다. 미로딩 문단까지 검색했다고 해석하지 않습니다. 정규식·문단을 가로지르는 검색은 제공하지 않습니다. 전체 바꾸기의 미게시 Core·Runtime 후보와 남은 완료 기준은 [전문서 전체 바꾸기](headless-replace-all.md)가 소유합니다.

데모의 아래로/위로는 각각 forward/backward와 `wrap:false`를 사용합니다. 방향 경계에서 자동 순환하지 않고 사용자에게 계속 찾기 단추를 제공합니다. 선택·쿼리·방향이 변경된 이전 확인은 재사용하지 않습니다. ‘문서 전체’는 현재 선택 기준 forward와 `wrap:true`이며 매번 문서 처음으로 돌아가는 옵션이 아닙니다. 이는 [공식 찾기 도움말](https://help.hancom.com/hoffice120/ko-KR/Hwp/edit/find/find.htm)의 방향·계속 찾기 의미를 따른 것입니다. 현재 문단 일부를 블록으로 지정한 검색 범위 제한과 서식 검색까지 구현했다는 뜻은 아닙니다.

통계는 Unicode scalar 수와 공백 기준 어절 수입니다. 개체 자리표시자는 제외하고, window/limited/clipped 관측에는 `complete=false`를 반환합니다. 한글 프로그램의 언어별 단어 수 계산과 동일하다는 계약은 아닙니다.

문서 통계 모달은 이 공개 함수의 반환값만 표시하며 별도 카운터를 구현하지 않습니다. `complete`는 현재 관측 범위의 표시이지 완전한 원본문서나 한컴 통계 방식과의 동등성 증명이 아닙니다. 읽기 전용도 조회할 수 있고, 같은 문서의 선택 변경은 창을 유지하며 문서 교체·로딩은 폐기합니다.

검증은 mock 12개와 명시 cb48의 실제 readonly 조회 2개를 합쳐 14개·74 assertions로 구분합니다. window/limited/clipped 부분 범위는 mock 근거이며 실제 Noori HWP5/HWPX 두 문서에서는 모달 포커스·Escape·Tab·합성 IME·캐럿 복귀, 조회 중 Worker 요청 0과 일반 편집 모드의 저장 원본 바이트 불변을 확인했습니다. 별도 동결 SDK/cb48 대조에서 발생한 HWP5 readonly 저장의 `EditorNotOpen`은 조회 기능과 분리하며, 통계 UI가 저장 권한을 바꾸지 않습니다. 실제 OS IME·전 코퍼스·공개 배포 완료를 뜻하지 않습니다. 재현 명령은 [개발·검증 명령](development-commands.md#문서-통계-모달-집중-검증)을 따릅니다.

clipboard 관측은 검증된 단일 문단 선택의 텍스트·타깃·읽기/변경 불가 사유·`stateVersion`을 제공합니다. 읽기 전용 텍스트의 복사와 Native 변경 권한은 별도입니다. 개체 선택을 텍스트로 바꾸지 않고, HWP 원본 좌표의 보호 구간과 생성 셀도 기존 선택 검증을 재사용합니다. OS clipboard 읽기/쓰기는 host가 수행합니다.

비동기 권한 요청 후 잘라내기/붙이기/바꾸기는 `SPLICE_TEXT_COMMAND`의 `selectionVersion`을 전달할 수 있습니다. 코어는 실행 시점의 정확한 `stateVersion`과 비교합니다. 같은 문서 revision에서 선택을 다른 곳으로 옮겼다가 되돌려도 이전 관측은 거부됩니다. 일반 타깃의 문서·소유자·scalar·원본 좌표 검증도 계속 적용합니다. 이 fence는 원본 텍스트나 편집값의 별도 캐시를 만들지 않습니다.

비동기 찾기의 선택 반영은 `editor.setSelection(target, {stateVersion: observed.stateVersion})`을 사용합니다. `SelectionOptions`를 생략한 기존 호출은 유지합니다. 버전이 있으면 composition 정리와 앞선 admission 작업이 끝난 실제 반영 시점에 비교하고, 다르면 `StaleSelectionObservation`으로 거부합니다. 같은 문서 revision에서 새 Canvas 선택을 늦은 검색이 덮어쓰거나 오래된 null 선택이 새 선택을 해제하지 못하게 합니다. options는 즉시 복사하고 유효하지 않은 버전/필드는 거부합니다.

코어 검사는 `packages/core/tests/state/text-tools.test.ts`와 `clipboard-state.test.ts`가 소유합니다. 공개 API만 사용하는 데모의 clipboard 권한 거부·지연 선택 변경은 `apps/demo/tests/clipboard-bridge.test.ts`, 찾기/바꾸기의 중복·닫기·dispose 경합은 `text-tools-bridge.test.ts`가 검사합니다. fake DOM 검사는 실제 Canvas·OS clipboard E2E를 대체하지 않습니다. 브라우저 증거와 배포 상태는 [통합 검증 기록](headless-editor-verification.md)을 따릅니다.

## 2026-11-06 찾기 창의 구성과 Enter

[공개 UI 비교 기준](webhwpctrl-ui-reference.md)에 이어 reviewer가 제공한 공식 찾기·찾아 바꾸기 PNG 두 장을 직접 확인했습니다. 공식은 내부 모드 탭이 없고, 찾기는 다음 찾기→닫기, 찾아 바꾸기는 바꾸기→다음 찾기→모두 바꾸기→닫기 순서입니다. 데모도 내부 탭과 관련 CSS를 제거하고 같은 역할 순서로 배치합니다. 기존 외부 메뉴·단축키의 `setMode`/창 재사용·초안 보존 경로를 유지하며 내부 탭의 방향키 전환은 제거한 정책입니다. 폭422px·모델리스 창·범위 안내는 유지합니다. 실제 변경은 기존 선택에만 적용하므로 버튼 이름은 ‘선택 바꾸기’를 유지합니다. 전체 바꾸기 도입 전에는 ‘모두 바꾸기’를 항상 비활성으로 뒀습니다. 현재 버튼의 활성 조건과 처리 범위는 [전체 바꾸기 계약](headless-replace-all.md)을 따릅니다. 빈 검색에서는 다음 찾기·선택 바꾸기도 비활성입니다.

두 텍스트 입력란에서 Enter는 다음 찾기를 실행합니다. 바꿀 내용 입력 뒤 Enter로 첫 일치를 찾는 흐름은 [공식 도움말](https://help.hancom.com/hoffice120/ko-KR/Hwp/edit/replace_with.htm)과 대조했습니다. IME 조합 중 Enter와 keyCode229는 가로채지 않고, 빈 쿼리·busy에서는 다음 찾기 버튼과 동일하게 실행하지 않습니다. 입력 포커스·초안·방향을 보존하며 Enter 자체로 교체를 수행하지 않습니다. 공식의 바꾸기 후 자동 다음 검색·전체 바꾸기와 같은 동작을 구현했다는 뜻은 아닙니다.

검증 기준은 `708c4c4ce`입니다. HEAD에서 명시 두 테스트(`text-tools-dialog-density.test.ts`, `shell.test.mjs`)와 직접 상대 import 의존25파일만 임시 경로에 추출했습니다. HEAD22통과, 새 정책 테스트+수정 전 소스20통과·5실패, 후보+HEAD 테스트19통과·3실패, 후보+갱신 테스트25통과입니다. 후보+HEAD의3실패는 삭제한 내부 탭·방향키·CSS 요구이며 shell12개는 모든 집합에서 통과했습니다. 후보의 root 집중 검사 `bun test --no-install ./apps/demo/tests/text-tools-dialog-density.test.ts ./apps/demo/tests/text-tools-bridge.test.ts`는34통과·0실패입니다. 이 집합들을 합산하지 않습니다.

reviewer의 분리된 이전 닫기 버튼 반례는 새 창이 닫히고 focus 콜백이2회 호출되는 실패였습니다. view의 `destroyed` 검사로 모든 자체 click·keydown·input·change 이벤트를 차단하고, 공통 layer는 기존 destroy의 listener 해제를 유지합니다. 닫기뿐 아니라 검색·교체·계속 찾기·두 입력란 Enter/입력·방향 change가 폐기 뒤 콜백이나 refresh를 실행하지 않는 정규 회귀를 추가했습니다. 최초 시각/Enter 후보에 이 회귀를 적용하면1실패, 수명 보정 뒤에는 통과합니다. 실제 bridge 반례도 새 창 유지·focus1회로 바뀌었고 reviewer 원본 실패 파일은 보존합니다.

별도 root의 `text-tools-window.test.ts`·`text-tools-presentation.test.ts`는4통과·10실패였습니다. 현재 트리에서 dialog 소스만 HEAD로 메모리 대체해도 같은10개가 실패했습니다. 전자는 fixture의 classList 누락1개, 후자는 createElementNS 누락9개이며 이 수정의 제품 회귀로 판단하지 않습니다. 해당 fixture나 shell을 수정하지 않았고 이전 동일 재현 로그를 별도로 보존합니다. frozen 후보·SHA·명시 시험 목록·대조 로그는 `zig-out/verification/webhwp-ui-followup-r1/find/FINAL-HANDOFF.json`에 연결합니다. 브라우저 슬롯을 사용하지 않았으며 실제 후보 픽셀·trusted keyboard·OS IME·공식 대비 E2E는 reviewer 검증 전입니다. Native 빌드·전체 테스트·배포·커밋·푸시는 이 담당 범위에 포함하지 않습니다.

## 좌표 기반 문단 선택

`createParagraphSelection(state, { section, paragraph, startUnit, endUnit?, affinity? })`는 현재 표시 문단의 좌표로 frozen `SelectionTarget` 하나를 만듭니다. `endUnit` 기본은 `startUnit`, affinity 기본은 `forward`이고 단위는 UTF-16입니다. 빈 문단/빈 원본 표셀의 `0..0` caret과 같은 문구를 가진 서로 다른 셀을 텍스트 검색 없이 선택할 수 있습니다. 문단 번호는 현재 snapshot의 `section`/`paragraph` 좌표이며 Native ID를 추정하거나 텍스트로 역검색하지 않습니다.

문서를 이미 연 ready editor를 전제로 합니다. 아래 코드는 그 editor를 host에서 주입받는 조각이며 editor 생성·파일 로드 bootstrap을 포함하지 않습니다.

```ts
import { createParagraphSelection } from '@ohah/hwpjs';

const observed = editor.getEditorState();
const target = createParagraphSelection(observed, {
  section: chosenParagraph.section,
  paragraph: chosenParagraph.paragraph,
  startUnit: 0,
  endUnit: 0,
});
await editor.setSelection(target);
```

owner/reference/token은 옵션으로 받지 않습니다. 기존 canonical owner와 선택 validator를 재사용하며, Native reference는 기존 명령 경로가 현재 row에서 가져옵니다. 잘못된 좌표·중복 문단 identity·clipped·scalar 경계는 기존 검증으로 거부합니다. 오래된 state로 만든 target은 실제 반영 시 문서/generation/operation/view token 검사로 거부합니다. 읽기 전용 선택이 편집 권한을 새로 부여하지 않으며 생성 셀의 surface 전용 정책도 유지합니다. dispose 뒤 `setSelection`은 `EditorDisposed` Promise rejection이므로 호출자는 await/catch해야 합니다. 비동기 선택 관측 fence가 필요하면 기존 `{ stateVersion: observed.stateVersion }` 옵션을 함께 사용합니다.

기존 HWP5 원본 각주·미주의 Native note/list·source node·현재 참조를 확인한 공개 owner 승격 범위와 거부 조건은 [기존 각주 헤드리스 선택](headless-existing-note-selection.md)이 소유합니다. 생성 note·표 안 note·불명 중첩 owner로 일반화하지 않습니다.

현재 P를 snapshot의 문단 행 수로 두면 facade의 좌표 조회는 최대 P회입니다. validator는 내부 소유 불변 관측의 적격 문단 배열을 WeakMap으로 식별하고, 좌표 Map을 최초 O(P)에 만든 뒤 반복 조회를 평균 O(1)에 수행합니다. 외부 가변 배열이나 적격하지 않은 배열은 기존 순회와 중복 거부를 유지합니다. target은 한 개이고 문서 텍스트를 출력/복제하지 않습니다. facade 자체의 선형 조회가 남아 있으므로 전체 선택이나 편집이 O(1)이라는 뜻은 아닙니다. `findTextMatch`의 기존 검색 결과 선택 기능은 유지합니다.

정규 회귀는 `packages/core/tests/state/paragraph-selection-facade.test.ts`의 pure9와 `packages/core/tests/integration/paragraph-selection-facade.test.ts`의 실 Runtime8입니다. 전체17의 [명시 실행 명령과 WASM/Python 준비 조건](development-commands.md#문단-좌표-선택-집중-검증)을 따릅니다. Native 검사는 절대경로 `HWPJS_TEST_WASM`을 요구하고 verification artifact로 자동 대체하지 않습니다. 허용 원본은 Git에 있는 `legacy/rust/crates/hwp-core/tests/fixtures/table.hwpx`와 `noori.hwp` 두 개뿐입니다. 중복 문구 fixture는 원 table ZIP에서 테스트 안의 Python 표준 라이브러리로 메모리 생성하며 새 바이너리를 게시하지 않습니다. 저장 후 다른 ZIP member/XML 구조가 바뀌지 않았는지도 메모리 oracle로 검사하며 기본 증거파일 출력은 없습니다. same-process ReaderRuntime 검증은 Worker transport·브라우저·실제 Canvas 완료 증거와 구분합니다.

<!-- text-tools-pending-presentation-20261026-933905ad -->

## 검색 작업 종료와 메뉴 표시 수명

2026-10-26 수정 `933905ad`는 검색 선택의 상태 이벤트가 `pending=true`일 때 shell을 갱신한 뒤, 작업 종료에서 메뉴를 다시 그리지 않아 찾기 버튼의 disabled·진행 중 title이 남던 문제를 고칩니다. CSS 겹침 수정과 별도 원인입니다. bridge는 `onPresentationChange`로 시작·settle·close의 표시 변경을 알리고, demo-controller가 `shell.update()`를 연결합니다. close는 epoch를 바꾸되 pending을 즉시 해제하지 않습니다. epoch가 달라진 작업도 settle에서는 살아 있는 bridge의 메뉴를 갱신하되, 후속 선택 접수·성공 안내는 기존 active 검사를 따릅니다. 이미 접수된 작업을 취소한다는 뜻은 아닙니다. dispose 뒤에는 알리지 않고, 동기 constructor 구독 중에는 shell 준비 전 콜백을 막습니다.

정규 회귀는 `apps/demo/tests/text-tools-presentation.test.ts`와 전용 helper가 소유하며 tracked 공통 DOM fixture만 재사용합니다. 같은 9개 판정에서 수정 전 원본7실패→후보9통과·52expect를 확인했고, 실제 적용 후 단위14통과·0실패·52expect 및 대상 actual TypeScript 검사0을 확인했습니다. 독립 근거는 `zig-out/verification/text-tools-presentation-pending-candidate/`의 `closed-originalfails.log`, `closed-fixed.log`, `CLOSED-FOUR-PATHS-MANIFEST.json`입니다. 제어 transport·DOM 단위 검증은 실제 Native/브라우저 E2E와 구분합니다.

실제 앱 G4의 원래4흐름·late2·CSS8 조건 통과는 해당 관측 범위만의 결과입니다. 별도 `zig-out/verification/find-pending-g4-harness/lifecycle-once/REPORT.json`의 1회 실험에서 초기 reload timeout 페이지는 hidden·focus=false·직접 rAF counter0이었고, 동일 실패 페이지에 CDP `Page.bringToFront`만 적용하자 visible·focus=true·rAF6·Canvas rows5/paintPending=false로 회복했습니다. Native ACK·fonts가 정상인 이 관측에서 앱 변경·재로드·재업로드 없이 해당 timeout을 페이지 비활성 수명 경로로 분리했습니다. `Page.setWebLifecycleState`는 이미 회복한 뒤의 보조 조작이므로 독립 인과 증거가 아닙니다. 새 target이 hidden이 된 세부 원인, G4의 모든 형식·흐름 완료, 일반 로딩 문제 전체 해결은 입증하지 않습니다. 후속 공개 검증은 `format-dialog-production-candidate/generation4/live-9e208626/FINAL-RECEIPT.json`에서 CI `40285971134`의 exact `9e208626` build/deploy 성공, HTTPS28파일의 SHA·bytes 일치, 찾기→Escape/닫기→재열기 2흐름과 선택·캐럿·포커스 유지, 변경 요청0·HTTP/브라우저 오류0·private origin 유출0·브라우저 inactive를 확인했습니다. 공개 반영 확인은 이 산출물과 2흐름 범위이며 모든 형식·프레임워크의 동작 완료를 뜻하지 않습니다.

## 방향 검색 검증

2026-10-25 코어/bridge/독립 일치 목록 검사는29/29·566 assertions를 통과했습니다. `text-search-direction-oracle.test.ts`는 제품의 문단 방문 알고리즘을 복사하지 않고 모든 겹치는 부분 문자열 일치를 열거하여 방향/순환/origin 조합512개를 대조했습니다. 한글·emoji UTF-16 경계, 잘린/소유자 없는 행 제외, 역방향 인덱스0, 한 개뿐인 일치와 경계 null을 포함합니다. 쿼리·방향·선택 변경과 Escape/닫기/dispose 중 지연 작업의 거부도 검사했습니다.

실제 Canvas 검사는 `node tools/editor-search-direction-browser-audit.mjs https://macstudio.tailed42f2.ts.net:10000`입니다. Vanilla/React/Svelte × charshape.hwp/charshape.hwpx의 아래로·위로, 경계에서 명시적 계속 찾기, 문서 전체 순환, Escape 닫기, 저장 Native 요청1회와 실제 다운로드를 확인했습니다. private/public 각6/6 통과했고 검색 후 저장된6개 파일은 원본 전체 bytes와 같습니다. 검색은 문서를 수정하지 않았습니다. 공개 최종 산출물은 `zig-out/verification/search-direction-public/`의 results/cleanup JSON·스크린샷이며 소유 브라우저 inactive=true입니다. 현재 명시 엔진은 `fc7fb2ab7eeff2bb07ae1463f7e5b12dcc7ebbd49f4c6de9487a85da6900dda4`입니다. 모든 문서·모든 검색 옵션의 구현 완료를 뜻하지 않습니다.

후속 경합 검사에서 검색 setSelection이 지연된 동안 새 Canvas 선택을 먼저 반영하면 동일 문서 revision에서도 검색이 이를 덮어쓰는 실패를 재현했습니다(`queued-selection-before-fix.log`: 기대 stateVersion3, 실제4). 관측 버전 옵션을 추가한 뒤 회귀가 통과했고, 실제 코어 FIFO·composition publication·설정 즉시 복사·기존 API 호환을 포함한 상태/제어기/키 설정/찾기 bridge123개가 모두 통과했습니다. 원본 실패 기록은 `zig-out/verification/search-direction-private/`에 보존했습니다.

본문 caret의 현재 선택과 자원 관측을 사용하는 `INSERT_TABLE_COMMAND`의 payload·거부·이력·검증 범위는 [헤드리스 표 삽입](headless-table-insert.md)을 따릅니다.

## Surface 다문단 UI 범위와 clipboard

공개 `getSelectionClipboard`와 `SPLICE_TEXT_COMMAND`의 단일 문단 Core SelectionTarget 계약은 유지한다. 현재 Surface UI는 같은 원본 owner 안의 Canvas 다문단 anchor/focus를 별도 호스트 포트로 연결한다. Core null 선택을 단일 target으로 위조하거나 공개 Core 다중 선택 API를 추가하지 않는다. plain text 범위이며 불연속 블록·서식/개체 clipboard·여러 셀 전체 지원으로 확대하지 않는다.

메뉴 실행은 외부 표시 콜백과 await 전에 최초 범위의 일회용 closure를 캡처하고 기존 Core update 장벽을 유지한다. 장벽 뒤 동일 host와 원 범위·lease/state·표시 key·focus·settled 상태를 확인한다. clipboard 쓰기 뒤와 삭제 pending 직전에도 current guard를 검사하며, stale·거부·close 뒤에는 삭제하지 않는다. cut과 밑줄/취소선은 기존 canonical 범위 capability·원본 owner 검증과 단일 거래를 사용한다. readonly copy는 허용하되 cut/format은 거부한다. null/unknown 서식을 false로 바꾸지 않으며 request true는 접수이지 Native 완료가 아니다.

### 검증 범위와 남은 한계

초기 A→Core update 대기→B 선택 반례는 B 쓰기로 실패했고, 최초 범위 캡처 수정 뒤 쓰기0·삭제0으로 거부됐다. 최종 집중12와 기존47은 모두 최종8626 제품 바이트에서 별도로 통과했으며 앱14는 별도 통제 검사다. 모의 Runtime과 실제 SDK05 Core의 이 결과를 Native/E2E로 바꾸어 부르지 않는다. [최종 source와 반례](../zig-out/verification/multiblock-clipboard-candidate-r1/CAPTURE-FINAL-SOURCE-GATE.json), [최종 바이트 기존47 재실행](../zig-out/verification/multiblock-clipboard-candidate-r1/CAPTURE-FINAL-REGRESSION-RECEIPT.json), [명시 검사 명령](development-commands.md#surface-다문단-clipboard서식-선택-회귀)을 따른다.

Noori HWP5/HWPX 본문 문단18·19에서 도구4개 활성, cut 본문 변경·undo/redo를 관측했다. 취소선 저장본은 [r4](../zig-out/verification/multi-paragraph-saved-reopen-r4/FINAL-HANDOFF.json), 밑줄은 [r5](../zig-out/verification/multi-paragraph-underline-r5/FINAL-HANDOFF.json)에서 새 로딩 전환·파일명·ready를 확인한 뒤 같은 범위를 재선택해 저장된 서식을 확인했다. r2/r3의 이전 재열기 완료 주장은 철회 상태로 보존하고 r4/r5로만 닫는다. HWP5 reflow 뒤 첫 오선택도 보존하고 정상 재선택 결과만 성공 범위다. 밑줄의 독립 구조 검증은 [밑줄 주제](headless-underline-formatting.md#surface-밑줄의-실제-검증-범위)가 소유한다.

실제 clipboard 내용 readback은 미검증이다. copy 완료 문구와 cut 본문 변경은 clipboard 문자열 증거가 아니다. 추가 fallback1작업의 events=[]·paste0·기대124/실제0은 정상 paste 입력 자체가 없었으므로 제품 실패로 단정하지 않으며 재시도하지 않았다. modern HWP5 strike profile/enum의 독립 전체 oracle과 HWPX 다문단 XML 독립 검증도 미완료다. 인쇄·OS IME·모든 범위·전체 조판 동등성은 이 검증 범위가 아니다.

공식 WebHwpCtrl 참조는 빈 문서·편집 메뉴와 Cmd+C/Cmd+X 표시만 관측했다. 두 번의 환경 중단으로 다문단 clipboard·밑줄·취소선 기능은 실행하지 않았고 제품 실패로 판정하지 않았다. [참조 r1](../zig-out/verification/webhwp-live-clipboard-textstyle-audit-r1/FINAL-HANDOFF.json)과 [r2](../zig-out/verification/webhwp-live-clipboard-textstyle-audit-r2/FINAL-HANDOFF.json)를 우리 제품 실제 동작이나 API 동등성 증거로 승계하지 않는다.

source69e8c379와 공개 d54의 Quality/Docs 성공·HTTP manifest 일치는 메인이 확인했다. [최종 공개 HWP5 spot](../zig-out/verification/multi-paragraph-public-live-r1/FINAL-HANDOFF.json)은 gallery101의 Noori p18u2→p19u26에서 도구4개 활성→밑줄1회·current/busy false/paint false/pressed true를 확인했다. Worker1f2·WASMd849·fixtureb18 요청은200이고 관측 DOM/리소스 URL의 private 참조는 없었다. favicon404 한 건은 보존하며 전 번들 개인정보 검사는 별도 builder validator 범위다. private73bfa5d6 운영과 공개 c44d0f84 반영은 이 유한 범위의 배포 증거이며 clipboard readback·전체 기능 완료가 아니다. 공개 spot은 clipboard/저장을 반복하지 않았고 소유 Chrome은 모두 종료했다.

## 다문단 서식 이력 뒤 현재 가용성 알림

다문단 밑줄 undo 뒤 선택이 유지돼도 큐가 대기 중일 때 그려진 비활성 도구의 최종 갱신이 누락될 수 있었다. 현재 geometry 복원 성공 경로는 report token을 기록하고, 실제 paint 해제와 의도 큐 wake 뒤 microtask에서 같은 report revision·미폐기·큐/paint/history/명령 대기 없음 조건을 확인해 현재 가용성을 알린다. 선택 캐시·Core 단일 target·Native 권위를 추가하지 않으며 원본 owner/문자 경계와 선택 복원·paint 확인 조건은 유지한다. reset·dispose는 옛 알림을 무효화한다.

[통제 gate](../zig-out/verification/multiblock-format-history-selection-r1/SOURCE-GATE.json)의 before는 직접 캡처의 유효한 false와 마지막 표시 null 차이를 실패로 남겼다. 수정 뒤 집중6·기존47은 별도로 통과했다. [실제 QA216f](../zig-out/verification/multi-paragraph-undo-toolbar-after-r1/FINAL-HANDOFF.json)는 Noori H5/HX 밑줄 적용→CmdZ→redo에서 재선택0·현재 범위/caret·도구 활성과 true→false→true를 확인했다. [private 운영079](../zig-out/verification/multi-paragraph-undo-toolbar-private-live-r2/FINAL-HANDOFF.json)은 H5 한정이며 앞선 실패와 최초 cleanup 실패도 보존하고 최종 잔류0을 확인했다. 이 결과는 font/size 표시·저장·clipboard·속도·전체 픽셀 동등성의 검증이 아니다.

sourceadfd·CI41841397408 성공 및 private127 manifest6a7ed589 운영·HTTPS4 exact는 메인 확인 범위다. 공개 sourcef156과 manifest a45dc538의 urgent undo 번들은 별도 공개 세대이며 font/size 후속을 포함한 성공으로 확대하지 않는다. 공개 산출물 근거는 [후보 인계](../zig-out/verification/feature-followup-build-coordination-r1/undo-presentation-public-final-execution-r1/FINAL-PUBLIC-CANDIDATE-HANDOFF.json)를 따른다.
