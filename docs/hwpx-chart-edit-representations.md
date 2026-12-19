# HWPX 차트 편집의 이중 표현

## 표준 막대의 방향과 그룹 방식

HWPX에서 차트를 선택하고 **개체 속성 → 데이터 편집**을 열면 막대 방향과 그룹 방식을 각각 변경할 수 있습니다. hwpjs가 생성한 2D·3D 막대 차트 중 원본 구조와 축 연결을 확인한 차트에서는 표준, 묶은 막대, 누적 막대, 100% 누적 막대를 선택할 수 있습니다. 방향과 그룹 방식은 한 번에 한 항목씩 적용합니다.

2D 막대를 표준이나 묶은 막대로 변경하면 겹침은 0, 누적이나 100% 누적으로 변경하면 100입니다. 3D 막대에는 겹침을 추가하지 않습니다. 방향 변경은 축 위치를 함께 바꾸며 계열 순서, 범주, 숫자와 제목을 유지합니다. 저장 시 차트 XML과 연결된 OLE의 차트 내용을 함께 갱신합니다.

방향과 그룹 방식의 기존 캡처는 스키마 1을 유지합니다. 선택적 `hwpx_edit_chart_bar_direction_capture_v2`와 `hwpx_edit_chart_bar_grouping_capture_v2`는 지원하는 생성 구조에서 스키마 2를 반환합니다. 기존 작성 프로그램의 제한된 구조에는 스키마 1이 유지됩니다. 표준 전환은 스키마 2로 발급된 현재 편집 권한이 있어야 하며, 적용·해제 호출과 적용 요청 형식은 기존과 같습니다.

## Native 조합 플롯 계열 구조 편집

`History.captureChartSeriesSelected`는 현재 Chart XML의 SHA-256과 물리 플롯 노드를 받아, 저장된 chart/OLE 쌍과 기존 History scope에 결합합니다. 기존 `chart_series_structure` 명령은 선택된 플롯을 동일한 원본에 다시 확인합니다. WASM과 SDK의 단일 플롯 capture는 기존 경로를 사용합니다.

초기 범위는 같은 plotArea의 direct 묶은 세로 막대＋표준 꺾은선, 일치하는 literal 범주, 기존 canonical 계열 원문과 허용된 단순 스타일, 확인된 공유 범주 축 연결입니다. 전역 `order`가 0부터 연속이고 각 플롯 안의 계열이 연속 순번을 가져야 합니다. 두 플롯 중 어느 쪽에서도 계열을 편집할 수 있습니다. 새 `idx`는 두 플롯에서 관측한 최댓값 다음으로 배정합니다. 추가 위치 또는 삭제 위치 뒤의 전역 순번만 조정하며, 물리 XML 위치가 전역 순번과 반대여도 같은 규칙을 적용합니다. Chart XML과 OLE 사본의 일치, 단일 소유자, History 검사를 유지합니다. 순번 변경에 필요한 숫자와 선택한 계열 외의 XML 바이트, 다른 ZIP 항목을 보존합니다.

### 플롯 선택 WASM 및 Worker 전송

`hwpx_edit_chart_series_plot_version()`으로 별도 ABI 버전 1을 확인합니다. `hwpx_edit_chart_series_plot_discover(section, wrapper)`는 strict Chart/OLE 검사 후 `chartSha256`과 두 플롯의 물리 노드·종류·`canAdd`/`canRemove`를 반환합니다. 이 탐색은 lease를 발급하거나 기존 lease를 소비하지 않습니다. `hwpx_edit_chart_series_plot_capture(section, wrapper, plotNode, shaPtr, shaLen)`은 정확히 32바이트의 해시를 받으며, 성공하면 선택 노드·범주·계열과 일회용 `leaseKey`를 반환합니다. JS는 두 조회 모두에서 Native 출력 버퍼를 해제합니다.

Worker는 `hwpx-chart-series-plot-discover`와 `hwpx-chart-series-plot-capture`를 읽기 요청으로 연결합니다. 적용과 해제는 기존 `hwpx-chart-series-structure-apply` 및 `-release`를 사용합니다. 두 capture 방식은 같은 단일 lease 슬롯을 공유합니다. 슬롯과 별개로 기존 ABI v1의 대상과 응답 형태는 유지합니다. 이 단계에는 플롯 선택 UI가 없습니다.

## 기존 차트의 계열 구조 편집

Core의 `createHwpxChartSeriesStructureEditor(editor)`는 편집기마다 하나를 사용합니다. `available()`은 계열 구조 ABI v1과 관리 이력이 제공되는 HWPX 세션을 확인합니다. 이후 `capture({ section, wrapper })`가 Native의 단일 canonical 막대·꺾은선·도넛 구조 및 대상 자원 소유권 검사를 거쳐 범주와 계열을 반환합니다. 혼합 차트와 공유 자원은 이 범위에서 제외합니다. HWP5는 별도 형식 경로입니다.

- `apply(capture, { add: { name, values } })`는 이름과 기존 범주 순서의 숫자 문자열을 받습니다. 범주마다 값 하나가 필요합니다.
- `apply(capture, { remove: idx })`는 캡처에서 조회한 안정적인 OOXML `c:idx`를 사용합니다. 목록 순번과 별개이며 마지막 계열 삭제는 거부합니다.
- 현재 문서와 이력 revision에서 유효한 캡처를 한 번 사용합니다. 취소할 때는 `release(capture)`를 호출하고, 문서 또는 이력이 바뀌면 다시 조회합니다. 적용 한 건은 관리 이력 한 단계이며 HWPX 저장과 새 세션 재열기를 지원합니다.

검증한 후보의 ReleaseSmall WASM SHA-256은 `eda3516bb7895cd7709ffc1da1a306e4bd6ace27b44dc99aa3e857247314a8fa`입니다. 막대·꺾은선 추가와 도넛 삭제를 직접 SDK 3건과 Node `worker_threads`의 실제 제품 Worker 진입점을 경유한 Core 3건에서 실행했습니다. 저장 전후 undo/redo 바이트와 재열기 후 범주·계열·값을 대조했습니다. 별도 wire·계약 검사 6건도 통과했습니다. Vanilla 브라우저에서 같은 세 예제의 적용·다운로드·실행 취소·다시 실행·재열기를 확인했으며, 독립 ZIP·CFB 검사에서 XML과 내장 OLE의 일치 및 비대상 ZIP 항목 보존을 확인했습니다.

## 2026-10-16 포인트 밖 계열명·제목의 누락 조사

독립 census에 cache 포인트와 별도로 직접 `c:ser/c:tx/c:v` 계열명과 `c:tx/c:rich` 아래 DrawingML `a:t` 개수를 추가했습니다. namespace와 직접 소유자를 구분하며 cache 범주 값을 직접 계열명으로 세지 않습니다. normal/-O 반례는 수정 전 함수 부재로 실패했고, 수정 후 작업 트리1/1·140.619625ms·격리 후보1/1·129.548459ms·exit0입니다. 새 테스트는 HWPX 정규 목록에 등록했지만 기존62파일194개 실행 이후의 추가이므로 그 실행에 포함됐다고 보지 않습니다.

참조975경로 재조사는 ZIP436·차트92문서/93association byte-aligned·비차트343·암호 검사 거부1로 기존 원본 분류와 같으며, `nonPointTextCounts`는 직접 계열명10·rich-text 텍스트2입니다(`chart-text-census.jsonl`). 직접 계열명은 issue6037의10문서에 각각1개, rich-text는 issue2006 원본의두 차트에 각각1개 있습니다. 기존2296개 cache 포인트 전수 편집 검증은 이12개 leaf의 편집을 포함하지 않습니다. 현 모델은 이들을 보존하지만 조회/수정 포인트로 노출하지 않으므로 전체 차트 텍스트 편집은 미완료입니다. 추후 직접 텍스트·rich run 소유권을 별도 타입으로 연결해야 하며 없는 OOXML idx를0으로 만들어 기존 포인트에 합치지 않습니다.

## 현재 상태

표 형태 값 목록의 책임·페이지/선택 계약·검증 경계는 [차트 값 목록 UI](hwpx-chart-table-ui.md)가 소유합니다. 순수 표 모듈·테스트는 별도 공개하고 chart-controls/HTML 연결과 제품 승격은 후속 gate로 구분합니다.

새 역할 후보 SHA256 `50cabdb019974d12a6545d44281cf51cbabb86df5d987e185b41a11b3ccc2c24`의 `--all-points --require-source-roles --normalize-observed-chart-ole` 재검사는 exit0으로 완료했습니다. `/tmp/hwpjs-chart-role-all-points-probe.log`의92문서/93연결·2296시도 모두 편집/독립 normal/-O XML·ZIP·OLE/비대상 보존·undo/redo·재열기를 통과했고 refused/failures/missingPointKinds는0입니다.2296개 역할 조회도 원본 XML과 독립 대조했으며 값 변경과 저장본 재열기 전후 역할 배열이 동일했습니다. 이전 첫186개 편집 및 이전 정책 후보의2296개 전수와 별도 실행으로 유지합니다. 명시적 CFB 정규화 정책·cache/literal 값 범위이며 기본 strict·시리즈 구조·모든 차트 필드·원본 렌더링 완료는 아닙니다.

이전 전체 native gate PID52319의 후속1초 stack sample(`/tmp/hwpjs-native-52319-followup.sample.txt`)은 chart callback에서 `editor_history_batch_tests`의 underline batch 전수 할당 실패로 진행했음을 확인했습니다. checked allocator의 trace0은 유지되며 전체 종료 결과는 아직 없습니다. raw OS physical footprint146.6G는 RSS/누수의 확정 근거가 아니며 프로세스를 중단/재시작하지 않았습니다. 새 역할 후보 전체 native/public 검증은 이 이전 바이너리와 구분합니다.

역할 후보 `50cabdb0…`의 실제 Chromium `hwpjs-chart-roles`에서 계열명·범주·값 라벨 표시와 폼 입력/적용·다운로드·undo/redo 버튼을 검사했습니다. 수정 Blob304732바이트 SHA256 `3e231d4a44238b7212a01eb0312ca4775252fb1a9198e215a77dcb99e6e9abce`는 독립 XML/ZIP/OLE normal/-O와 잘못된 목표값 부정 대조를 통과했습니다. undo Blob49911바이트는 원문 byte-exact(SHA256 `0e49c61f369b4519b0dd22b90f9192394eb095e9b1ec459423e20ace89542305`)이고 redo는 수정본과 같은 SHA 및 독립 검사를 통과했습니다. 새 실행의 browser errors는 비어 있었고 소유 브라우저와 서버 PID65197을 종료했습니다. OS 다운로드 파일 확보·물리 Canvas 선택·다른 문서 역할 UI 검증으로 확대하지 않습니다.

초기 browser 자동화의 화면 밖 클릭은 CLI 성공 응답에도 trusted click/Worker 요청이 없었고, 저장 검증은 MissingSaveBlob 또는 실제 첫 변경값/기대값 불일치로 실패했습니다. DOM option.disabled는 false인데 snapshot에 disabled로 표시되는 관측도 있었습니다. 버튼 scrollintoview 뒤 trusted click/Worker 요청을 확인했으며 후속 키보드 실행 중 about:blank 이동 원인은 확정하지 않았습니다. 이 초기 실행은 통과로 계수하지 않았고 다시 원본을 열어 한 번의 입력/적용 및 위 독립 저장/이력 검증을 완료했습니다.

명시적 정규화 경로의 `chart normalized Session History` 전수 할당 실패 검사는37,926회 호출(성공 포함)·1/1 exit0으로 완료했습니다. 실제 InvalidFat 원본의 open·최초/두 번째 소유 값 변경·저장·undo/redo와 실패 시 원문/소유 상태 보존을 순회합니다. real1305.33초·maxRSS1,393,672,192바이트이며 fail 지점 축소 없이 실행했습니다. 이 독립 바이너리는 역할 Snapshot 추가 전에 컴파일됐으므로 새 역할 조회의 전수 할당 실패1/1 및 최신 전체 gate와는 별도 근거입니다.

역할 조회를 포함한 `50cabdb0…` 후보의 전체 참조 재검사(`/tmp/hwpjs-chart-role-reference-probe.log`)는 exit0입니다. `--require-source-roles`로 응답 누락을 실패 처리하고92파일/93연결의2296포인트 역할을 독립 XML normal/-O로 모두 대조했습니다. 각 연결의 첫 숫자/문자열186개 편집은 저장·독립 사본/비대상 보존·undo/redo·재열기를 통과했으며 변경/재열기 전후 역할 배열도 동일했습니다. refused/failures/missingPointKinds는0입니다. **역할 조회2296개와 편집186개는 서로 다른 범위**이며 이전 `4911d895…`의2296개 전수 편집을 이 후보의 전수 편집 결과로 소급하지 않습니다.

순수 UI 표시 모듈 `web/preview/chart-point-label.mjs`와 자체 단위 테스트만 별도 runtime 커밋 `b0032edf`로 main에 푸시했습니다. JS 문법·정상 역할7종·누락/미지/프로토타입 이름/잘못된 ordinal·미분류 값 반례1/1 exit0을 확인했습니다. 이 모듈은 DOM·WASM·네이티브 import가 없고 이전 역할 없는 응답에도 캐시 라벨을 제공하므로 자체 검증/커밋 경계를 분리했습니다. 조회 ABI와 UI 연결·기본 제품 WASM 승격은 여전히 전체 gate 후속입니다.

차트 값 조회 Snapshot에 `bindings`를 추가했습니다. 배열은 각 point ordinal과 같은 순서로 source `series_node`·`plot_node`·`role_node`·role을 소유하며 기존 `chart_point_roles`가 단일 판정 출처입니다. 현재 편집값은 owner clone에서 읽고 역할은 그 값의 원본 source binding을 검증한 트리에서 읽으므로 UI에 XML 해석/가변 값 캐시를 복제하지 않습니다. UI의 별도 `chart-point-label`은 계열명·범주·값·X/Y·거품 크기·미분류를 표시하며 역할 부재/알 수 없는 role/ordinal 불일치는 기존 캐시 라벨로 되돌립니다. source series node는 진단 주소이며 사용자용 계열 순번으로 추측하지 않습니다.

후보 `chart-role-bindings` SHA256 `50cabdb019974d12a6545d44281cf51cbabb86df5d987e185b41a11b3ccc2c24`는 ReleaseSafe 빌드6/6 exit0입니다. native 현재값/소유 역할 회귀와 변경 owner의 조회 전수 할당 실패는 각각1/1 exit0이며 실패 뒤 저장 bytes·원본 불변도 확인했습니다. 공개 역할·UI·Worker·Canvas10/10 exit0(14038.934833ms)은28실파일586포인트 역할을 독립 ElementTree oracle normal/-O로 비교하고, 잘못된 point ordinal을 각 모드에서 정확한 ChartRoleMismatch/exit1로 거부합니다. 값 변경·undo/redo에서 역할 유지와 조회/undo 원문 저장도 검사했습니다. 최초 공개 실행은 검사기가 numeric_cache만 선택해 numeric_literal 전용 표본에서 InvalidInteger로 실패했으며, 두 숫자 종류를 명시적으로 선택하고 inventory assertion을 유지한 재실행이 이 결과입니다. JS 문법·Zig fmt·diff 공백·정적490모듈 연결을 통과했습니다. 이 변경은 진행 중인 이전 전체 gate snapshot에 포함되지 않으며 제품 승격·런타임 커밋·실제 브라우저 역할 UI 확인은 아직 없습니다.

UI 적대적 검토에서 지원되는 point가 없는 차트도 fieldset이 활성화되는 문제를 테스트 실패로 재현했습니다. 숫자 전용 ABI에서 문자열만 있는 차트와 빈 point 목록이 해당합니다. `chart-controls`의 선택 판정을 단일 helper로 통합해 빈/음수/분수/비유한/범위 밖 ordinal을 거부하고, 지원되는 현재 point가 있을 때만 입력·제출을 활성화합니다. 빈 적격 목록은 지원 값이 없다는 안내를 표시합니다. 수정 뒤 단위6/6 및 같은 `4911d895…` 후보의 실제 Worker/WASM·Canvas/정규화 정책 회귀 포함10/10 exit0(3857.809959ms), JS 문법·diff 공백 검사·정적489모듈 연결을 통과했습니다. 단위/Canvas에는 DOM 대역이 있으며 이 수정의 실제 브라우저 확인·전체 gate·런타임 커밋은 아직 없습니다.

최신 명시적 정규화 후보 SHA256 `4911d8955d3fdeef0cebdef74c266d1156cebbceeae1bc0e9fa0f6e0745871cf`의 전체 참조 cache/literal 감사는 종료코드0으로 완료했습니다. 독립 XML census의92문서/93연결·2296포인트 inventory와 native 종류별 개수를 먼저 비교했고,2296번 개별 변경 모두 독립 normal/-O XML/ZIP/OLE·비대상 보존·undo/redo·재열기를 통과했습니다. refused/failures/missingPointKinds는 모두0입니다. 숫자 cache1050/literal31·문자열 cache1208/literal7이며 multilevelCache 실파일 양성은 없습니다. 로그는 `/tmp/hwpjs-chart-all-point-probe.dYRidt`입니다. 기본 strict 정책이나 직접 tx/v·rich-text·시리즈 구조·차트 렌더링 완료로 확대하지 않습니다.

현재 작업 트리의 UI 모듈은 `node --experimental-vm-modules tools/preview-module-link-audit.mjs`에서489개 정적 연결을 통과했습니다. 별도 소유 loopback 서버에서 `node tools/preview-module-audit.mjs http://127.0.0.1:10015`도489개 모두 HTTP200·JavaScript MIME·로컬 소스 SHA 일치를 확인했고 서버를 종료했습니다. 이는 새 차트 UI 모듈의 import/export와 개발 서버 제공 경로 증거이며 실제 브라우저 초기화·제품 배포·전체 문서 편집 증거는 아닙니다.

연결 검사기 자체의 `node --test tests/hwpx/module-link-audit.test.mjs`는1/1 exit0입니다. 순환 import의 연결과 module body 미실행을 확인하고 잘못된 export·누락 파일·외부 import·root 밖 경로를 각각 실패로 확인했습니다. HTTP 검사기의 변조 반례나 실제 브라우저 검증을 이 결과로 대체하지 않습니다.

전체 native/public 및 명시적 정규화 경로의 전수 할당 실패 검사는 아직 최종 결과를 확보하지 못했습니다. 런타임 코드 커밋과 기본 제품 WASM 승격은 보류 상태입니다. 아래 실행 기록의 당시 “진행 중/미연결” 표현은 현재 완료 집계를 덮어쓰지 않습니다.

## 실행 시점별 기록

진행 중 native gate PID52319의1초 stack sample(`/tmp/hwpjs-native-52319-current.sample.txt`)은 현재 chart Session/History 전수 할당 실패 callback의 applyBatch→chart setter→save/ZIP/해제 경로를 관측했습니다. checked allocator는 stack_trace_frames0이며 이전 tabdef의 stack trace10 비용과 다른 상태입니다. sample physical footprint128.4G는 원시 OS 보고 수치이고 현재 RSS/누수나 중단 근거로 단정하지 않습니다. gate를 재시작하거나 실패 지점을 줄이지 않았습니다.

별도 암호 문서 Worker 정책 회귀2/2 exit0은 false/true 양쪽에서 잘못된 암호 retry/암호 값 정리·unlock 후 정책 유지·본문 입력·보호 해제 저장 동의 유지·undo/redo와 바이트 복원·일반 파일 새 load의 정책/보호 상태 초기화·암호 원본 바이트 불변을 확인했습니다. 해당 암호 fixture에는 정규화 차트 저장 양성 사례가 없으므로 이 결과를 암호 차트 편집 증거로 확대하지 않습니다.

호환 정책의 전체 allocation-failure gate를 별도 `chart normalized Session History` 검사로 추가했습니다. 실제 InvalidFat 원본의 Session.open·최초/두 번째 변경·정규화/저장·undo/redo 실패 지점을 순회하며 실패 시 현재 owner/값과 입력 불변을 확인합니다. strict 검사는 같은 공통 callback에 false 정책으로 남겼고 범위를 줄이지 않았습니다. 확대 실행은 아직 진행 중이며 이전 strict35,646회 성공을 이 새 호환 경로의 통과로 계산하지 않습니다.

`--all-points` 감사는 각 원본 chart XML의 독립 pointCounts를 native 전체 종류별 inventory와 먼저 비교하고 모든 point를 개별 수정합니다. 새 `/tmp/hwpjs-chart-all-point-census.DGAr3o`의92문서/93참조 쌍에는 숫자 cache1050/literal31·문자열 cache1208/literal7,합계2296포인트가 있습니다. multilevelCache 실파일 양성은 이번 inventory에 없습니다. `4911d895…` 명시적 정규화 후보에서 `/tmp/hwpjs-chart-all-point-probe.dYRidt` 실행이 진행 중이며 최종 통과/거부 집계는 아직 없습니다. cache/literal 모든 위치 감사이지 직접 tx/v·rich-text 등 모든 차트 필드 편집으로 확대하지 않습니다.

정책 ABI 누락·JS options 타입/boolean·native flag2/u32최대·입력 크기 초과·빈 새 open 실패를 기존 편집 세션에서 검사했습니다. 기존 저장 bytes/revision/undo/redo가 유지됐고 UI 단위와 합계7/7 exit0입니다. `chart-ole-policy-boundary.test.mjs`는 실패한 open이 기존 Session/history를 닫지 않음을 실제 WASM export로 확인합니다. 정책 추가 이후 전체 native/public은 이전 시작 snapshot과 구분해 추가 최종 검증이 필요하며 런타임 코드·기본 제품 WASM은 아직 커밋/승격하지 않았습니다.

실제 browser `hwpjs-chart-policy`/`4911d895…` 후보의 InvalidFat 원본에서 기본 정책은 Worker InvalidFat과 저장 원문 byte-exact를 확인했습니다. 호환 checkbox 선택/재열기 후 제목 keyboard 입력·DOM 적용/저장 Blob302,345바이트 SHA256 `bc99c18b41e1ad32a8f84e92c470a51dc83ad292e017a13eb8ae6a530e232a92`는 normal/-O 독립 XML/ZIP/OLE와 부정 대조를 통과했습니다. undo Blob42,433바이트 SHA `780f98753e6c73d744455e9f7bdfa509b909bafbedca00ba94ff7ccbfa813b80`는 원문 byte-exact이고 redo는 최초 수정본 SHA와 같았습니다. browser errors는 비어 있었고 브라우저/서버 PID7905를 종료했습니다.

이 browser 검증 중 같은 파일 재선택은 file input change가 발생하지 않아 새 옵션이 적용되지 않았습니다. `chart-ole-policy-controls`가 옵션 change 시 file 선택값만 비워 다음 재선택을 가능하게 하며 현재 세션은 변경하지 않습니다. 단위5/5 exit0과 실제 checkbox uncheck의 빈 file.value/기존 활성 정책 true/다음 열기 안내를 확인했습니다. 초기 Blob oracle는 예제의 ole1 경로를 고정해 실제 image1.OLE 변경을 비대상 mismatch로 오분류했습니다. 독립 ZIP 차이는 chart1.xml/image1.OLE뿐임을 확인하고 OPF/switch 참조로 목표 경로를 도출해 다시 통과했습니다. 실패 기대값을 완화하지 않았습니다. 물리 Canvas 클릭·모든 문서·OS 다운로드 완료와는 구분합니다.

Worker load가 boolean `allowObservedChartOleDeviations`를 받아 native open과 암호 해제 후 open에 전달합니다. 잘못된 타입·HWP5에 대한 true는 이전 editor를 닫기 전에 거부합니다. 표시 응답의 `chartOleObservedRepairsAllowed`는 현재 열린 세션의 정책이며 입력 폼이 이 값을 표시합니다. 데모 체크박스는 기본 해제이고 다음 파일 열기에만 적용됩니다. 체크박스 상태 변경을 현재 세션의 정책 변경으로 혼동하지 않습니다. 실제 InvalidFat/InvalidRoot Worker 및 공개 정책4/4 exit0은 strict 거부·명시적 변경/독립 저장·잘못된 load 후 편집본 보존·undo/redo·정책 유지까지 확인했습니다. 실제 브라우저 옵션 선택/암호 해제 시 정책 연결·최신 전체 gate는 아직 완료되지 않았습니다.

동일 정책 후보의 전체 참조 chart probe `/tmp/hwpjs-chart-reference-policy-probe.GsxDHa`는92파일/93pair·첫 숫자/문자열186시도 모두186독립 저장/이력/재열기 확인·refused/failures/missingPointKinds0·exit0입니다. 명시적 copy-normalization 정책을 사용한 결과이며 기본 strict 성공으로 바꾸지 않습니다. 모든 point·모든 편집 명령·모든 문서·원본 렌더링 완료로 확대하지 않습니다.

명시적 편집 정책을 native `Options.allow_observed_chart_ole_deviations=false`와 공개 `hwpx_edit_open_with_chart_ole_policy`/JS `open(data,{allowObservedChartOleDeviations:true})`로 연결했습니다. 기본 open은 계속 strict입니다. 옵션만 켜는 무편집 저장은 원본 ZIP이고 실제 차트값 변경 후보에만 기존 정규화·완전 strict 재검사를 적용합니다. InvalidFat/InvalidRoot 실제2파일의 native 정책1/1과 공개2/2 exit0은 strict 거부/저장 불변·옵션 no-op·숫자/문자열 독립 두 사본·정규화 허용 없는 oracle의 root metadata 차이 거부·undo 원문/redo 수정본/strict 재열기·잘못된 옵션 거부를 확인했습니다. 후보 `4911d8955d3fdeef0cebdef74c266d1156cebbceeae1bc0e9fa0f6e0745871cf` 빌드6/6 exit0입니다. 이 옵션은 아직 Worker/데모 UI에 연결하지 않았고 전체92문서/93pair 정책 재검증은 실행 중입니다.

동일 독립 검사 Python -O 재실행도 exit0이며34후보·68부정 대조가 모두 확인됐습니다. 검사에 assert 문을 쓰지 않아 최적화 모드에서도 진단/데이터/메타데이터 검증을 생략하지 않습니다. 기존93pair native 조사와34개 독립 후보 검사는 서로 다른 범위로 유지합니다.

`chart-observed-ole-edit-oracle.py` 일반 모드 exit0은 실패했던34개 OLE 변경 후보를 독립 olefile로 재검사했습니다. 원본 헤더/실제 FAT·MiniFAT raw 바이트로 root 생성 시각/EOF 밖0슬롯/용량 밖0슬롯과 native 진단을 비교하고 추가 정규화 카운터가 모두0임을 확인했습니다. 출력의 storage/stream inventory·version·이름/종류/CLSID/state/시각과 모든 비대상 stream bytes를 비교합니다. 허용된 메타데이터 차이는 명시적 root 생성 시각0뿐이며 target XML은 독립 전체 XML 목표값과 같습니다. 잘못된 목표값·원본 시각 진단68조건도 거부됐습니다. Python -O 재실행은 진행 중이며 이것은 OLE 후보 검증이지 기본 Session/ZIP publish가 아닙니다.

현재93pair native OLE candidate 전용 조사1/1 exit0은 원본 strict 오류를 그대로 유지한 채 명시적 allow_observed_deviations 후보를 재생성하고 모든 출력의 strict 재열기·target XML 동치·no-op 원본 byte-exact·원본 OLE 버퍼 불변을 확인했습니다. 34개 모두 root 생성 시각이 비영이고,14개는 EOF 밖 FAT0슬롯·2개는 mini-stream 용량 밖 MiniFAT0슬롯이 있습니다. 기존 복사본 정규화로 수정 후보는93개 모두 strict 통과했습니다. 이는 기본 Session 자동 복구/편집 성공이 아니며 복사본의 독립 stream/metadata 대조와 명시적 편집 정책 연결은 남았습니다. 새 진단 진입점은 `src/chart_observed_ole_edit_survey_test.zig`이며 `/tmp/hwpjs-chart-reference-census.n45Z7q` 주소 census가 선행해야 합니다.

교정한 전체 참조 chart probe `/tmp/hwpjs-chart-reference-edit-probe.k71ILX`는92파일/93pair에서152개 첫 숫자/문자열 시도 중118개를 저장·독립 normal/-O·메타데이터/비대상 payload·undo/redo·재열기로 확인했습니다. 나머지34pair는 최초 숫자 edit 단계에서 `InvalidFat`14개·`InvalidRoot`20개로 거부돼 후속 문자열은 시도하지 않았습니다. verification_failed0·missingPointKinds0이지만 exit1이므로 전체 성공으로 계수하지 않습니다. native 조회는 byte-aligned 원문 pair를 모두 해석했고 CFB strict 저장 경계에서 거부됐습니다. 실제 FAT/root 편차 위치/명세 대비 원인과 허용된 복사본 정규화 적격성은 추가 native 재현이 필요합니다. 전용28개 folder 결과를 전체92파일로 확대할 수 없다는 실측입니다.

범위를 전용 chart 폴더 밖으로 확대한 read-only census는 참조975후보 경로에서 ZIP 서명436개·차트 문서92개·사본쌍93개를 확인했고93쌍 모두 raw XML byte-aligned입니다. 차트 없음343개와 암호화 원본1개의 XML 조회 거부를 분리합니다. 이것은 native 편집 결과가 아닙니다. 초기 native probe는 OPF header를 section으로 계산하고 editor.close를 파일 루프 안에서 호출한 조사 도구 오류로93거부를 잘못 집계했습니다. 이를 제품 거부/성공 근거에서 제외하고 주소 계산과 수명을 교정해 다시 실행 중입니다. 독립 census의 section 범위는 현재 canonical Contents/section*.xml spine 항목이며 arbitrary OPF part 이름의 지원 증거는 아닙니다.

실제 Chromium `hwpjs-chart-blob`의 최신 문자열 후보에서 키보드 입력·DOM 적용 뒤 다운로드에 전달되는 실제 Blob을 `browser-chart-blob-proof.mjs`로 읽어 독립 검사기에 전달했습니다. 수정본304,732바이트 SHA256 `3e231d4a44238b7212a01eb0312ca4775252fb1a9198e215a77dcb99e6e9abce`는 두 사본·ZIP/OLE 메타데이터/비대상 payload normal/-O와 잘못된 예상값 거부를 통과했습니다. DOM undo 후 저장 Blob49,911바이트는 원본과 byte-identical(SHA256 `0e49c61f369b4519b0dd22b90f9192394eb095e9b1ec459423e20ace89542305`)입니다. DOM redo 후 저장 Blob SHA가 최초 수정본과 같고 독립 검사도 다시 통과했습니다. browser errors는 비어 있었고 소유 브라우저·서버 PID60508을 종료했습니다. 자동화 metadata의 origin 필드가 origin URL이 아니라 전체 page URL을 반환해 초기 helper가 실패했으며 정확한 허용 page URL 검사로 수정했습니다. 실제 저장 bytes 증거이지만 물리 Canvas 클릭/버튼 클릭·OS 파일 다운로드 성공·모든 문서나 원본 차트 렌더링 완료로 확대하지 않습니다.

실제 Chromium `hwpjs-chart-string`에서 `6c30661a…` 후보로 문서를 열고 DOM enable/속성 패널 toggle/focus/select 후 키보드로 `브라우저😀<&_x0008_` 제목을 입력했습니다. DOM form submit 뒤 native 현재값 재조회와 입력 유지까지 확인했습니다. 다운로드는 처음 구형 selector를 사용해 실패했고 menu-save 자동화도 결과 파일을 확보하지 못했습니다. DOM download click의 UI 상태는 요청 완료였지만 `/tmp/hwpjs-chart-string-browser.hwpx`가 없으므로 브라우저 저장본 독립 검증이나 물리 버튼 성공으로 계수하지 않습니다. 브라우저와 서버 PID35010을 종료했습니다.

같은 `6c30661a…` 후보의 숫자289포인트·파일별이력·최신 Canvas/Worker/UI 재실행은35/35 exit0(55,551.795083ms)입니다. 문자열 경계 검사10/10 exit0은 필수 export2개 누락, native 한도0/-1/NaN/Infinity/비정수/u32초과/UTF8바이트초과, 짝 없는 surrogate·비문자열, 잘못된 구역/wrapper/point·크기 초과를 거부하고 저장/revision/기존 redo 유지 여부를 확인합니다. 이 숫자/문자열 전수 결과는 동일 artifact의 개별 포인트 편집으로만 집계합니다.

문자열297포인트 전수 실행은1/1 exit0,45,089.100917ms입니다. 고정28파일에서 모든 문자열 point의 개별 저장/독립 두 사본 normal/-O·ZIP/OLE 메타데이터와 비대상 데이터·undo/redo·재열기 검사를 확인했습니다. 한 포인트씩 독립 변경한 결과이며 여러 포인트 일괄 편집·시리즈 증감·원본 렌더링·모든 문서 문자열 편집의 완료 증거는 아닙니다.

참조 차트 경로 inventory는 테스트 helper `chart-fixture-paths.mjs`로 공유하되 독립 Python XML/ZIP 검사는 별도 구현을 유지합니다. 고정28파일의 문자열297포인트 전수 공개 검사를 추가해 각 포인트를 특수문자 또는 빈 문자열로 수정·독립 normal/-O·비대상 point 보존·undo/redo·재열기 어휘로 검사합니다. `6c30661a…` 후보에서 문자열 전수와 숫자289포인트/최신 UI·Worker·Canvas 재실행은 진행 중입니다. 실제 multilevel 원본이 corpus에 있는지는 이 문자열 총수만으로 주장하지 않습니다.

문자열 공개 후보 `6c30661a…`에서 문자열 API·일반 Worker 명령·폼 회귀6/6 exit0입니다. `chart-point`는 동일 native setter/이력 경로를 사용하며 capability가 있는 후보의 UI는 숫자/문자열/multilevel point를 표시합니다. 값 입력은 textarea이고 수정하지 않은 native 원문과 화면 정규화 문자열을 구분하여 CR/LF가 자동 재저장되지 않게 합니다. 명시적 입력 이벤트 또는 바뀐 초안만 새 값으로 제출합니다. 기존 숫자 전용 후보는 숫자 명령을 유지합니다. 실제 Worker 문자열 두 사본 normal/-O·숫자 편집 이후 제목 변경 undo/redo·수정 없는 textarea CR 보존 회귀가 포함됩니다. 모든 문자열 포인트/실제 브라우저 문자열 입력/시리즈 구조/렌더링 완료는 아직 검증하지 않았습니다.

실제 첫 차트 string Session/History 제목 검사1/1 exit0은 한글/emoji/XML문자/리터럴 escape/NUL/CR/LF/탭 변경·빈 no-op history·저장 재열기·비대상 값·InvalidUtf8 원자 거부·undo/redo ZIP 동치·원본 입력 불변을 확인합니다. 공개 `hwpx_edit_set_chart_point`·`hwpx_edit_chart_point_max_bytes`/JS `setChartPoint`는 native의 단일 max_value_bytes를 조회합니다. 기존 숫자 전용 API는 유지합니다. 공개 후보 SHA256 `6c30661a76ae925ca6886ae13d81fccf8a0e7c5578bed41b5137db11c0b257a7` 빌드6/6 exit0이며 문자열 독립 저장·Worker/Canvas 기존 숫자 회귀는 실행 중입니다. 독립 저장 검사기는 cache 종류를 XML 부모로 판정하고 문자열 expected XML만 독립 ST_Xstring encode를 적용하며 target 빈 문자열은 XML의 empty text(None)와 동등하게 구성합니다. 문자열 Worker/UI는 아직 연결하지 않았습니다.

공통 `chart_point_session`은 같은 clone→전체 save 검증→swap transaction으로 문자열/숫자 현재값을 변경합니다. 기존 `chart_numeric_point_session`은 숫자 전용 facade이며 일반 `Session.setChartPoint`와 History 마지막 enum `chart_point`를 추가했습니다. 공통 resource save가 일반 point writer를 사용해 문자열도 ZIP XML/OLE 사본을 함께 준비합니다. 기존 숫자 Session 및 문자열 XML 실패 경로2/2 exit0입니다. 실제 제목 특수문자·재열기·이력 회귀는 실행 중이며 문자열 공개 WASM/JS/Worker/UI는 아직 연결하지 않았습니다.

공통 `chart_point_write.zig`로 기존 XML candidate 알고리즘을 옮겼습니다. 숫자 facade는 `writeNumeric`/`validateNumeric`를 재사용하면서 기존 숫자 전용 kind 거부를 유지합니다. 공통 writer의 문자열 cache/literal/multilevel 값 변경은 UTF8/한도를 검사하고 ST_Xstring content encoder를 거친 임시 어휘를 공통 XML writer에 넘긴 뒤 전체 포인트를 다시 대조합니다. 임시 인코딩 버퍼는 candidate 생성 동안만 소유합니다. 기존 숫자 집중1/1 exit0이며 문자열/숫자 혼합·모든 실패 지점 검사는 진행 중입니다. 문자열 Session·ZIP/OLE publish·이력·WASM/UI는 아직 연결하지 않았습니다.

최신 `chart-empty-sites` 후보 SHA256 `b44a98d265abee12a3be4e9bd419b39932961446c2a9693d4e3b8b7d9c4d5d58`의 차트 숫자 전수/위치/Canvas/Worker/UI와 기존 수식·수동 결과·체크박스 Worker 선택 실행은39/39 exit0,fail/cancel/skip/todo0,56,382.238167ms입니다. 포인트289 전수도 포함합니다. 문자열 point는 조회만 가능하며 현재 ST_Xstring 모듈에는 저장용 encoder가 없어 숫자 setter로 문자열을 수정하지 않습니다.

차트 없는 구역의 조기 반환 및 올바른 음성 상태 재실행은 native2/2 exit0이며 새 ReleaseSafe `chart-empty-sites` 빌드6/6도 exit0입니다. 이 후보로 차트 전수·Canvas·Worker와 기존 수식/체크박스 Worker 회귀를 함께 실행 중입니다.

최초 no-chart 음성 회귀는 first_paragraph만0으로 만들고 기존 source_first_paragraph를 남겨 둬 unrelated projection이 정상 반환했습니다. 실패 원인은 검사의 상태 구성 실수이며 예상 밖 성공 view를 정리하지 않아 검사 자체 누수도 보고됐습니다. 두 출처 상태를 함께 설정하고 예상 밖 성공도 deinit하도록 교정했습니다. 재실행 결과는 아직 진행 중이며 실패를 제품 조회 오류로 계수하지 않습니다.

후속 검토에서 차트가 없는 구역도 현재 문단 projection을 생성하던 경로를 교정해 빈 대상 즉시 반환으로 바꿨습니다. 별도 no-chart 회귀는 unrelated display를 의도적으로 실패시키는 음성 상태에서도 차트 사이트0개를 반환하는지 확인합니다. 현재 native 검증 중이며 이전 sites 후보 결과를 이 소스 변경에 소급하지 않습니다. 최신 선택 포인트 유지와 Canvas 확대 클릭 회귀는4/4 exit0입니다.

차트 hit 적대적 단위 검사는 원본 U+FFFC 불일치·capability 없음·위치 진단·비유한 좌표·특이행렬·회전·페이지 클립을 검사합니다. renderer/Worker 클릭 검사는0.5/1/2배율에서도 같은 native wrapper 조회를 확인해 관련4/4 exit0입니다. 별도 검토에서 재조회 때 숫자 선택이 첫 포인트로 돌아가던 문제를 수정했습니다. 같은 물리 차트의 선택 ordinal만 UI 상태로 보존하며 현재값은 새 응답에서 다시 읽습니다. 포인트2 선택→모델 응답 값 갱신 후 선택2 유지 회귀를 추가했으며 최신 재실행은 진행 중입니다.

실제 renderer/controller/Worker/WASM을 공유하는 `chart-current-canvas.test.mjs`는 Unicode prefix와 시작 분할 뒤 현재 표시 문단1/anchorUnit6의 hit를 확인하고 캡처 포인터 선택→조회→숫자 변경→독립 ZIP/OLE normal/-O→undo baseline·redo 변경본까지1/1 exit0입니다. DOM·폰트 메트릭은 대역이며 브라우저 E2E나 원본 차트 렌더링 증거는 아닙니다. 공통 변환 hit로 변경된 체크박스 renderer/Worker 회귀도 포함한 실행3/3 exit0은 체크박스9 view scale을 포함합니다.

확대 Session/History 할당 실패 실행은35,646회(성공 포함),1/1 exit0,real1119.22초,maxRSS1,498,349,568바이트입니다. 기존 숫자 owner에서 두 번째 값 변경 실패 시 첫 값 유지와 연속 undo/redo 저장 동치를 확인했습니다. 이는 공통 Context/위치 helper 분리 전에 컴파일된 검사 결과이며 최신 소스 전체 할당 실패 gate를 대체하지 않습니다.

sites 후보 SHA256 `0ab21eac3163c7bb74bac172878b8699ec362102586fa6e0efe6f1932c82086c` 빌드6/6 exit0, 위치 응답을 포함한 공개31/31 exit0(56,675.665625ms)이며 숫자289포인트도 다시 확인했습니다. 이후 UI에서 `chartAnchorAtPoint`는 native 현재 위치의 U+FFFC가 실제 문단 텍스트와 일치할 때 공통 selectionRects로 hit 영역을 계산합니다. 차트/체크박스의 변환·클립 hit 공식은 `transformed-box-hit.mjs`로 공유합니다. Canvas capture pointer가 적격 차트를 선택하면 데이터 폼이 대상을 조회하고 속성 패널을 엽니다. 변경은 숫자 setter에만 전달합니다. 좌표·폼·기존 체크박스 회귀4/4 exit0이며 실제 renderer/Worker 클릭과 브라우저 클릭 검증은 아직 남았습니다.

차트 위치 집중 검사1/1 exit0은 원본 문단1/위치0에서 `본문😀<&` 입력 후 시작 분할 시 문단2/위치6을 확인하고 모든 위치 조회 할당 실패를 순회했습니다. 공통 helper로 변경된 기존 폼 current sites 회귀도1/1 exit0입니다. 위치 ABI는 `hwpx_edit_chart_sites`, JS는 `chartSites(section)`이고 Worker targets는 표시 문단의 0-based 인덱스로 변환합니다. 최신 sites 후보 빌드와 공개 위치 응답 검증은 아직 진행 중이며 Canvas 포인터 선택은 구현 전입니다.

공통 원본 Context 변경 후 ReleaseSafe 후보 `chart-source-context` SHA256 `ab0d72b3be5afb4eb0ca35b8a2d35c2fe093bf90c317aaca6f5d464913f519bd` 빌드6/6 exit0, 공개 editor/Worker/UI31/31 exit0(59,470.860125ms)입니다. 숫자289포인트 전수도 포함하며 native Session 현재값과 공통 Context 할당 실패 집중 검사는 각각1/1 exit0입니다.

현재 앵커 소유 문단 선택은 `protected_display_host.currentAnchorOrdinal`로 분리하여 기존 폼과 새 `chart_display_sites`가 공유합니다. chart 사이트는 source wrapper 식별자와 현재 문단/UTF-16 anchorUnit 또는 위치 실패 진단을 반환합니다. Canvas 클릭/ABI 연결은 아직 없으며 prefix/분할·할당 실패와 기존 폼 회귀를 진행 중입니다. 이 변경은 위 `ab0d72b3…` 빌드 이후 소스이므로 후보의 공개 통과 결과에 포함하지 않습니다.

조회와 숫자 setter의 원본 패키지/사본 대상 해석·XML decode/소유 트리 생성은 `chart_source_context.zig`로 공유합니다. Context가 소유 pair/tree를 반환하고 package/decoded 임시 버퍼는 반환 전에 정리합니다. 현재값 조회는 pair 소유권만 Snapshot에 넘기며 setter는 Context 전체를 해제합니다. 이 책임 분리 변경의 native 집중 회귀·독립 할당 실패·ReleaseSafe 새 후보 검증은 진행 중이며 이전 후보 결과를 변경된 소스에 소급하지 않습니다.

로컬 후보 구현은 차트 소유 포인트·숫자 편집·ZIP/OLE 동시 저장·Session checkpoint/history·WASM/JS·Worker·속성 폼까지 연결돼 있습니다. 기본 제품 WASM 승격과 runtime 코드 커밋은 아직 하지 않았습니다. 최신 후보와 실측은 아래 검증 기록을 따릅니다. 28개 참조 차트 숫자 포인트289개 각각의 편집·저장·재열기·undo/redo와 독립 두 사본 검사가 통과했지만, 이는 모든 문서/차트 구조 편집·Canvas 클릭·렌더링 완료가 아닙니다.

남은 항목은 값이 채워진 owner의 확대 할당 실패 결과, 최신 소스 전체 native/public 검증, 문자열·시리즈 구조 편집, 사본 직렬화가 다르거나 리소스가 공유된 문서 처리, 실제 브라우저 저장 파일 독립 대조, Canvas 선택·차트 렌더링입니다. 아래 초기 단계의 “후속/미연결” 표현은 해당 단계 실행 당시의 기록이며 현재 상태를 덮어쓰지 않습니다.

## 구현·검증 이력

차트 주변 텍스트·문단 편집은 [조건부 개체 주변 입력](hwpx-switch-anchor-edit.md)이 소유합니다. 개체의 내부 데이터 편집은 별도 계약이며 현재 구현 완료가 아닙니다. 기존 `chart_cache`/`chart_formula`는 진단 개수와 텍스트 길이를 관측하고, 값 행렬을 소유하는 편집 모델이나 Canvas 차트 renderer를 제공하지 않습니다.

참조 RHWP 리비전 `e8800c8def63449808a4092798442652ed460552`의 `document_core/commands/object_ops/chart.rs`는 ZIP 차트 XML과 OLE의 `OOXMLChartContents`를 별도로 읽고 논리 차트 일치를 확인합니다. 변경 계획을 양쪽에 적용하고 재읽기 목표 일치를 확인한 뒤, 중첩 CFB 재포장을 먼저 성공시켜 두 결과를 반영합니다. no-op/dry-run/거부는 쓰지 않고 실제 변경 시 페이지 캐시를 무효화합니다. Studio `core/chart-data-target.ts`는 전체 컨테이너 경로와 단일 매칭을 사용하며 애매한 주소를 거부합니다. 이는 해당 소스의 관측이며 우리 구현이나 모든 RHWP 문서의 완료 주장으로 옮기지 않습니다.

`python3 tools/hwpx-chart-representation-survey.py reference/rhwp/samples/chart`는 설치된 독립 `olefile 0.47`로 실제 ZIP/OPF의 chart/OLE 연결과 길이 봉투·`OOXMLChartContents`를 읽었습니다. 28파일·28쌍 모두 XML 바이트가 같았고 파일 입력 불변도 검사했습니다. 첫 표본은 ZIP XML·중첩 XML 각각 5,274바이트, SHA256 `1930ab4fbfe2f1513c93fbc3306049afade003f553b908da29b02d46d5ac37dc`, OLE 길이 선언·CFB 실제 길이 각각 276,480바이트입니다. 값 의미·내부 표/그림 표현·외부 한글 렌더링 또는 전체 참조의 모든 차트에 대한 증명은 아닙니다. 도구는 원본을 수정하지 않고 production 의존성에 연결하지 않습니다.

## 구현 순서와 단일 소유권

정식 `History.Command.chart_numeric_point`는 source wrapper와 point 주소 및 숫자 어휘를 기존 Session mutator로 전달합니다. text start/deleted는0만 허용합니다. 실제 Session 회귀를 정식 History apply/undo/redo, invalid numeric·no-op·배치 후반 invalid numeric 후 rollback과 기존 redo 보존으로 확장했고 집중 1/1 통과(exit0)했습니다. 앞의 수동 checkpoint 교환 결과와 구분합니다. 현재 명령은 native 내부 계약이며 아직 WASM ABI·JS/Worker/UI에는 노출하지 않았습니다. 전체 Session/History OOM·snapshot clone/budget과 후보 재빌드 회귀는 후속입니다.

숫자 현재값은 `chart_resource_values.zig`의 physical chart/OLE pair별 소유 points가 관리합니다. 원본 XML은 Session의 immutable ZIP에서 저장 시에만 재구성하며, 원본 decoded points를 현재값의 mutable cache로 유지하지 않습니다. 같은 pair를 참조하는 wrapper는 같은 현재 owner를 쓰고, 한쪽 path만 겹치는 다중 사본은 현재 `AmbiguousChartPair`로 거부합니다. 다중 사본 전체 갱신은 남아 있습니다. clone/byteSize/deinit는 이 소유 계층이 담당합니다.

`Session.setChartNumericPoint`는 pair/source·숫자 입력을 검사하고 현재 owner를 clone해 수정한 뒤 proxy의 전체 save가 성공할 때만 swap합니다. 기존 text/header/shape 변경과 차트 XML/OLE replacement는 같은 ZIP writer 호출에 조합합니다. checkpoint도 차트 owner를 clone/size/swap/deinit에 포함했습니다. `chart_resource_save.zig`는 transient 원본과 현재값의 diff를 만들며 current 텍스트를 두 번째 저장 캐시로 복제하지 않습니다. 첫 실제 Session 집중 검사 1/1 통과(exit0)는 선행 본문 입력 보존·차트 현재값·저장/재열기·no-op/잘못된 수치 뒤 ZIP 보존·checkpoint 양방향 교환 ZIP 복원·원본 Session.source 불변을 확인했습니다. 이는 수동 checkpoint 교환이며 정식 History 명령·WASM/Worker/UI 및 전체 실패 지점 검증은 아직 후속입니다. 관측 편차의 Session 저장 옵션도 아직 기본 strict만 지원합니다.

`chart_pair_target.zig`는 실제 source section·wrapper에서 chartIDRef와 binaryItemIDRef를 읽고 기존 package/structure 및 OPF ID resolver로 정확한 경로 쌍을 소유합니다. section ordinal/item/source bytes와 SHA 바인딩을 확인하고 여러 case는 모호함으로 거부합니다. 실제 표본에서 OPF `isEmbeded=0`을 재현해, 기존 OLE payload의 정확한 안전한 BinData ZIP 사본 선택을 `ole_payloads.packagedEntry`로 추출해 공유했습니다. Pair의 `declared_external`은 그대로 true이며 외부 URL/파일을 읽거나 선언을 내장으로 고치지 않습니다. 패키지 사본이 없는 외부 대상은 거부합니다. UI에서 외부 원본이 아니라 패키지 사본만 수정한다는 표시·정책 연결은 아직 남아 있습니다.

실패 주입에서 새 resolver의 `Invalid free`도 재현했습니다. borrowed Document의 archive.decode 결과는 archive allocator 소유인데 scoped 실패 allocator로 해제한 오류였습니다. 해당 버퍼를 archive allocator로 정리하도록 수정했습니다. source 변조와 잘못된 Document 연결도 거부합니다. 이 resolver의 실제 집중 검사는 1/1 통과(exit0)이며 이 검사에서 borrowed archive의 decode는 원래 할당자를 사용한다는 점을 전수 실패 범위와 구분합니다. Document 열기까지 실패 할당자로 소유하는 end-to-end 검사는 후속입니다.

원자 후보의 전수 할당 실패 검사도 추가했습니다. 작은 합성 HWPX에 실제 공통 CFB writer로 만든 OOXMLChartContents/형제 stream OLE를 넣고, package/protection·XML 값/변경·CFB 재포장·ZIP 조립·전체 entry 재검사 경로의 모든 실패 인덱스를 공통 검사기로 순회합니다. callback의 성공/실패 모두 입력 전체 바이트가 baseline과 같은지 확인하며 실패 집합을 제한하지 않습니다. `zig test src/chart_tree_regression_test.zig -O ReleaseSafe --test-filter 'chart ZIP candidate'`는 합성과 실제 첫 문서의 2/2 통과, exit0, real9.41초, 최대RSS499531776바이트입니다. 합성 문서를 원본 픽스쳐 수에 더하지 않으며 아직 Session/history publish 검사가 아닙니다.

후속 독립 normal/-O 조사도 각각 exit0이며 28개 전체 ZIP 후보를 확인했습니다. Python ZIP CRC·inventory·comment와 entry의 이름/시각/압축 방식/flags/creator·extract version/attributes/extra/comment, 두 target 목표 바이트·나머지 payload를 대조했습니다. 숫자 XML289변경·OLE28·ZIP28, 값/역할586을 확인하고 변경을 빠뜨린 원본 ZIP을 결과로 내놓는 반례까지 합계140 부정 대조를 실행했습니다. 모든 원본 OLE는 strict 통과이고 정규화0입니다. 원본 input SHA/inventory도 유지됐습니다. 이는 caller가 해결한 고정 chart1/ole1 쌍의 메모리 ZIP 후보 증거이며 arbitrary pair 선택·편집 Session/history·WASM/UI publish나 차트 렌더링 완료가 아닙니다.

`chart_zip_candidate.zig`는 caller가 이미 해결한 정확한 chart/OLE 경로 쌍과 명시적 숫자 변경을 받아 패키지·암호 정책과 두 사본을 검사합니다. XML/OLE 후보가 모두 준비된 뒤 기존 ZIP replace writer를 한 번 호출하고 전체 entry를 재열어 두 대상의 목표 바이트와 비대상 payload를 확인합니다. 반환되는 새 바이트는 caller 소유이며 원본/Session을 수정하지 않습니다. 경로 선택·모호한 여러 사본 해결은 이 writer의 책임이 아니고 아직 상위 resolver/Session API가 없습니다. 첫 실제 차트의 집중 `chart ZIP candidate` 검사는 1/1 통과(exit0)이며 두 사본 반영·no-op 원본 바이트·누락 OLE·출력 한도 거부·입력 불변을 포함합니다. 아직 ZIP 후보의 독립 전수·전체 실패 지점·편집 세션 이력/UI 검증은 후속입니다.

차트 OLE 재포장 후보도 native corpus emitter와 독립 `olefile 0.47`로 전수 대조했습니다. normal/-O 명령 각각 exit0이며 28 OLE 후보의 envelope 길이·CFB 버전·전체 storage/stream inventory·비대상 stream bytes·이름/종류/CLSID/state/시각 메타데이터, target `OOXMLChartContents`와 XML 후보의 바이트 동일성을 확인했습니다. 28개 실제 OLE 원본은 모두 strict 통과했고 정규화 사본은 0개였습니다. 따라서 이 corpus 결과를 관측 편차 경로의 실제 파일 검증으로 계산하지 않습니다. 값·series 주소·변경 XML·OLE target 예상값의 부정 대조는 합계112조건입니다. 독립 도구의 첫 실패는 `olefile`의 state 속성을 `userflags`로 잘못 지정한 도구 오류였으며 실제 `dwUserFlags` 필드를 확인해 교정하고 전체를 다시 실행했습니다. 아직 외부 ZIP 문서에 후보들을 publish하지 않습니다.

`chart_ole_candidate.zig`는 byte-aligned ZIP XML/중첩 XML 사본만 대상으로 새 OLE 메모리 후보를 생성합니다. 기본 strict 실패를 우회하지 않으며 `allow_observed_deviations=true`를 caller가 명시할 때만 기존 HWPX의 InvalidRoot/InvalidFat 복사본 정규화를 사용하고 원본 오류·편차 보고를 결과에 남깁니다. 다른 원본 사본은 `ChartRepresentationMismatch`로 거부하며 논리적으로 같은 다른 직렬화 표현의 대응은 아직 미지원입니다. 새 CFB를 strict 재열어 버전·활성 엔트리·이름별 메타데이터·target 및 비대상 stream bytes를 확인합니다. root의 mini-stream은 재생성되는 집합이므로 독립 stream bytes와 혼동하지 않습니다. no-op은 원본 envelope/CFB 바이트를 그대로 반환합니다. ZIP 문서 publish·이력은 아직 없습니다.

실제 첫 차트 OLE 집중 검사는 처음 `ChartOleEntryMismatch`로 실패했습니다. 새 자체 검사 코드가 표시 경로 `Root Entry/`를 루트 상대 `findExact` 주소로 잘못 사용한 것이며, 파서 실패가 아닙니다. CFB `File.rootRelativePath`로 변환 책임을 한 곳에 두고 root 메타데이터와 kind2 stream 내용의 보존 경계를 구분했습니다. 수정 후 `zig test src/chart_tree_regression_test.zig -O ReleaseSafe --test-filter 'actual chart OLE candidate'`는 1/1 통과(exit0)입니다. explicit 진단·기본 strict 거부·no-op 바이트 동치·사본 불일치 거부·입력 불변을 포함합니다. 독립 OLE 재포장 실파일 전수와 전체 할당 실패는 후속입니다.

중첩 사본 재생성의 기반은 새 공통 `src/ole/stream_replace.zig`입니다. 기존 HWP5 OLE 재생성 구현을 이 계층으로 옮기고 HWP5 진입점은 re-export로 유지하여 CFB/envelope 알고리즘을 HWPX에 복제하지 않습니다. 계약과 7/7 집중 회귀는 [OLE 내부 스트림 교체](hwp5-ole-stream-replacement.md)가 소유합니다. HWPX chart 사본의 명시적 정규화·원본 오류 진단·두 결과의 원자 publish는 아직 연결하지 않았습니다.

`chart_numeric_point_write.zig`는 숫자 cache/literal 포인트의 명시적 변경 목록에서 새 XML 후보를 만듭니다. 아직 세션이나 ZIP/OLE 저장에 반영하지 않습니다. source 바인딩·중복/범위·십진 유한 값·출력 한도를 검사하고 기존 XML source writer를 재사용합니다. `xml_leaf_text_changes.zig`가 target leaf의 콘텐츠 이벤트만 변경해 사이의 comment/PI는 유지하며, UTF-8 변경만 허용하고 다른 인코딩을 추측해 쓰지 않습니다. 후보를 다시 파싱해 모든 포인트와 명시적 목표값이 같은지 확인한 뒤 반환합니다. no-op은 원문 바이트를 그대로 보존합니다. 집중 32/32 통과(exit0)는 comment/PI·CDATA·원문 불변·전수 할당 실패·잘못된 수치 8조건·중복/범위/한도 거부를 포함합니다. 실제 포인트 변경의 독립 전체 XML 대조·두 사본 원자 저장·세션 이력/Worker/Canvas는 후속입니다.

`chart_point_roles.zig`는 같은 원본 트리에 각 소유 포인트의 가장 가까운 series와 직접 역할(`tx/cat/val/xVal/yVal/bubbleSize`) 및 plot 부모를 연결합니다. series 밖 title 포인트는 미분류로 보존하고, 계열의 직접 역할이 아닌 중첩 유사 요소를 계열 값으로 추측하지 않습니다. 이 관계는 원본 주소이며 축 계산·시리즈 행렬 조립·OOXML 호환 분기 선택을 수행하지 않습니다. 집중 회귀는 31/31 통과(exit0), 소유 모델·역할 검사는 root 테스트 목록에도 연결했습니다. 독립 Python normal/-O 대조는 28차트·586포인트·586역할 연결과 잘못된 값/series 주소 56조건을 검증하여 각각 exit0입니다. 이전 전체 native 스냅샷에는 이번 추가를 소급하지 않습니다.

`chart_point_values.zig`는 기존 캐시 Scanner 진단을 통과한 직접 pt/v의 소유 문자열과 cache/level/point/value 원본 노드, idx 및 종류를 수집합니다. XML 콘텐츠 디코딩·Xstring 디코딩·unsigned 어휘 판정은 기존 공통 계층을 재사용합니다. 포인트를 정렬하거나 빈 인덱스를 채우지 않고 `4.30`·`-0` 표기를 유지합니다. 원본 노드와 연결할 때 `validateSource`는 원문 SHA256과 chart kind를 확인해 다른 트리에 값 인덱스를 적용하지 않습니다. 문자열은 소유하지만 노드 조회에는 원본 트리가 필요합니다. 수집 수와 Scanner 포인트 수가 다르면 거부하며 구조 진단도 자동 복구하지 않습니다. 소유 수집·문자열 디코딩·원본 바인딩의 OOM/변조 반례를 추가했습니다. 아직 시리즈/축/라벨 관계·편집 API·저장 writer는 없습니다.

값 수집기에 캐시 종류 분류를 복제하지 않도록 `chart_cache_kind.zig`를 추가하고 기존 `chart_cache.Scanner`가 이 공통 expanded-name 분류기를 사용하도록 변경했습니다. 숫자/문자열 캐시·리터럴·다단계 캐시의 이름과 namespace 판정은 이 모듈 한 곳이 소유합니다. 트리·캐시·수식 집중 회귀 `zig test src/chart_tree_regression_test.zig -O ReleaseSafe --test-filter 'chart'`는 28/28 통과, exit0입니다. 기존 부재/중복/범위 밖 인덱스·다단계·Xstring·할당 실패 회귀를 포함하며, 소유 포인트 값 모델은 아직 구현 중입니다. 이 source 변경도 실행 중인 이전 스냅샷 검증 결과에 소급하지 않습니다.

공통 `xml_part_tree.PartKind`에 chart root를 추가하고 `chart_tree.zig`는 `chartSpace` namespace/ordinal 정책만 위임하도록 만들었습니다. XML 토큰·namespace·원문/span 저장은 기존 구현을 재사용합니다. 합성 전수 할당 실패·잘못된 root/namespace·바이트/node 한도·ordinal 반례는 집중 검사에서 통과했습니다. 실제 28 chart XML의 원문 불변 검사도 추가했으며, 초기 테스트가 `sourceOf(root)`에 XML 선언까지 포함된다고 잘못 기대한 실패를 확인했습니다. element span은 선언을 제외하고 Tree.source가 전체 선언을 보존하므로, 전체 source 바이트 동일성과 root의 해당 원본 범위를 구분해 검사하도록 정정했습니다. 이 트리 기반 계층 자체는 값 모델·변경 저장·WASM/Canvas 지원 완료가 아닙니다.

- ZIP 경로와 OPF/OLE 연결은 기존 패키지·참조 계층을 재사용하고 차트 편집 모델에 독립 경로 해석기를 만들지 않습니다.
- 공통 패키지 사본 선택기 적용 후 `zig test src/chart_tree_regression_test.zig -O ReleaseSafe --test-filter 'actual chart pair' --test-filter 'HWPX OLE'`는 10/10 통과, exit0입니다. 기존 외부 선언/정확 ZIP 사본·원격 경로/위조 binding·내장 mismatch·strict/정규화·모든 할당 실패 회귀를 함께 확인했습니다. 새 기능을 실행 중인 이전 native/public snapshot 결과에 합산하지 않습니다.
- 실제 원본의 strict 통과만으로 편차 분기가 검증됐다고 하지 않도록 첫 표본의 메모리 파생본에 root 생성시각1을 넣었습니다. 기본 strict `InvalidRoot` 거부·명시적 사본 정규화의 원본 오류/시각1 진단·재포장 성공, 추가 root 이름 변조의 `UnsupportedObservedDeviation` 거부를 검사한 후 같은 OLE 집중 명령 1/1 통과(exit0)입니다. 파생본은 추가 원본 픽스쳐가 아니며 실제 파일의 정규화 개수를 바꾸지 않습니다.
- 소유 포인트 모델과 source 바인딩 추가 후 위 chart 집중 명령은 30/30 통과, exit0입니다. 숫자 어휘·역순 idx·XML/CDATA/Xstring·전수 할당 실패·중복/누락/중첩 값 거부·원문 변조 바인딩 거부를 포함합니다. 모델의 실제 corpus 값 전체 대조와 저장 검증은 후속입니다.
- XML 후보 변경의 후속 독립 normal/-O 대조도 각각 exit0입니다. 28차트의 숫자 cache/literal 포인트 289개를 명시적 목표 어휘로 변경한 후보에 대해, Python이 원본 전체 XML에서 해당 v의 값만 변경한 예상 트리와 비교했습니다. 586포인트·586역할 연결, 값·series 주소·변경 XML의 잘못된 예상 84조건도 검사했습니다. 문자열 포인트·수식·서식/확장 요소는 전체 XML 비교 범위에 남습니다. 원본 ZIP/OLE 파일은 변경하지 않으며 이 후보는 이중 표현 세션 저장·이력·렌더링 검증이 아닙니다.
- 실제 값 대조는 `python3 tools/hwpx-chart-point-values-oracle.py /absolute/zig`와 `python3 -O`로 실행하여 각각 exit0입니다. 도구가 `src/chart_point_corpus_test.zig`의 현재 소스로 native 값을 산출하고 Python ElementTree의 독립 원본 노드·idx·Xstring 값과 비교합니다. 28파일·28차트·586포인트 전체가 일치했고 잘못된 값 28조건은 거부됐습니다. 검사 전후 inventory·파일 SHA256 불변도 확인합니다. 검증기/native 종료 오류·누락 inventory를 통과로 축소하지 않습니다. 현재 모델의 값/소유 노드 대조이며 이전 전체 cache inventory 93차트·2296포인트와 합산하거나 편집·저장·시리즈 의미·렌더링 완료로 계수하지 않습니다.
- `zig test src/chart_tree_regression_test.zig -O ReleaseSafe --test-filter 'owned chart tree'`의 최종 집중 결과는 2/2 통과, exit0입니다. 실제 28파일·28 XML도 포함하지만 진행 중인 이전 전체 native snapshot이나 `e4a1` 공개 후보 결과에 이번 트리 확장을 소급하지 않습니다.
- 소유 시리즈/라벨/값 모델에서 원본 숫자 어휘·희소 인덱스·부재와 기본값을 구분합니다. 관측 report를 현재 편집값의 대체 캐시로 쓰지 않습니다.
- 두 표현의 연결·일치와 변경 계획을 확인한 뒤 기존 CFB/ZIP writer로 새 컨테이너를 만듭니다. 한쪽 성공·후반 실패를 세션에 부분 반영하지 않습니다.
- 두 새 표현을 재파싱하고 목표값·비대상 스트림/ZIP 보존을 독립 oracle로 검사합니다. no-op·실패·undo/redo·모든 할당 실패도 검증합니다.
- Worker의 현재 차트값과 Canvas 표시/선택은 같은 모델 revision을 소비합니다. 변경 뒤 원본 OLE 그림이나 과거 SVG를 새 값의 렌더링으로 사용하지 않습니다.

차트 XML 하나만 수정하는 구현으로 전체 차트 편집을 완료 처리하지 않습니다. 값 편집·구조 편집·차트 유형별 렌더링 및 실제 한글 저장/변환 동치는 모두 남은 목표입니다.

## Session/History 할당 실패 실측

강화된 독립 도구가 고정된 이후 숫자 포인트289개 전수 재실행도 1/1 exit0(54,384.720792ms)입니다. 모든 포인트에 ZIP entry 메타데이터/CRC/comment·OLE version/storage/stream inventory 및 entry 이름/종류/CLSID/state/시각 비교가 적용됐습니다. 같은 도구의 파일별 첫 포인트·이력 on/off·반례 검사는 28/28 exit0(23,321.166875ms)입니다. 모두 `1da28e21…` 후보 결과이며 전체 문서 편집이나 기본 제품 승격 증거가 아닙니다.

참조28파일에서 모든 숫자 포인트289개를 개별 수정하는 공개 검사도 1/1 exit0(56,194.286542ms)입니다. 지수 어휘 `1.234e+2`와 음수0 어휘 `-0.00`을 번갈아 적용하며 각 저장 ZIP/중첩 XML을 독립 normal/-O 검사하고 비대상 point 유지·undo 원문·redo 변경본·재열기 원어휘를 확인합니다. 이 실행 중 독립 도구에 ZIP 메타데이터와 OLE 버전/전체 storage inventory/entry 메타데이터 검사를 추가했으므로, 강화된 메타데이터 검사가 최초부터289개 모두에 적용됐다고 주장하지 않습니다. 도구 수정 이후 동일 전수 명령을 다시 실행 중이며 최종 결과는 아직 없습니다.

후속 실제 Chromium `hwpjs-chart-dom`에서 동일 후보로 새 페이지를 열고 실제 app/Worker를 검증했습니다. DOM enable/속성 패널 toggle 후 값 `6.70`과 form.requestSubmit을 통해 Worker 적용·현재값 재조회를 확인했습니다. DOM undo로 `4.3`, redo로 `6.70` 복원을 기다려 확인했고 URL은 유지됐으며 browser errors는 비어 있었습니다. 입력칸 scrollIntoView/focus/select 후 CDP keyboard inserttext `8.90`은 실제 입력값 `8.90`을 만들고 form.requestSubmit 후 현재값 재조회에서도 유지됐습니다. 이는 실제 DOM/Worker와 키보드 입력 증거이나 물리 버튼 클릭·Enter 제출·브라우저 저장 ZIP 독립 검사 완료는 아닙니다. 후속 Enter 시도는 eval의 동일 const 이름 재선언 오류로 선택 준비가 실패했으므로 통과로 계산하지 않습니다. 브라우저와 서버 PID84790을 종료했습니다.

후속 브라우저 조사에서 입력칸이 hidden 속성 패널 아래 있어 rect0·focus 불가였음을 확인했습니다. DOM toggle로 패널을 연 뒤 rect가 생겼지만 CLI fill 뒤 목표값 유지/적용은 아직 확인하지 못했습니다. 후속 관측에서는 기록 객체와 대상 DOM이 사라져 탐색/자동화 상태가 안정적이지 않았습니다. 숨김 패널 원인은 확인했으나 전체 입력 현상의 루트 원인을 확정하지 않으며 제품 수정이나 브라우저 통과로 계수하지 않습니다. 소유 `hwpjs-chart-trace` 브라우저와 서버 PID44473을 종료했습니다. 별도로 app pagehide에 차트 controls.close를 연결했고 단위1/1·JS 문법 검사는 통과했습니다.

실제 Chromium `hwpjs-chart-ui`에서 최신 후보로 첫 차트 load/편집 enable/숫자 원값 `4.3` 표시까지 확인했습니다. `agent-browser fill` 뒤 입력값이 빈 문자열로 관측되며 제출 시 Worker `InvalidChartNumericValue`, 이후 재조회 원값 `4.3`을 확인했습니다. 직접 DOM value 대입은 `6.70`을 유지했으므로 모델값 손실이나 저장 성공으로 해석하지 않습니다. 실제 입력 이벤트/단축키 충돌과 자동화 동작의 루트 원인은 아직 미확정이며 브라우저 UI gate는 실패/미완료입니다. 소유 브라우저와 포트10014 테스트 서버(PID24421)는 종료했습니다.

대상 조회 ABI `hwpx_edit_chart_nodes`와 JS `chartNodes(section)`는 같은 native switch 적격성 판정으로 source wrapper 인덱스를 반환합니다. 최신 `chart-nodes` 후보 SHA256 `1da28e2168ba3737deb4ec07390fef105514850391a531dfcb6b4dd272a15b5a` ReleaseSafe6/6 exit0, 공개 editor28/Worker1 합계29/29 exit0(17,071.234709ms)이며 Python 독립 wrapper inventory와 native 대상 목록도 비교합니다.

`chart-controls.mjs`는 문서 내 대상과 숫자 포인트 선택·입력 폼을 소유하고 적용 후/undo/redo에 현재값을 다시 조회합니다. Worker 조회 응답은 requestId·section·wrapper를 반환하며 오래된 응답은 UI에서 무시합니다. UI 초안은 model 값을 덮어쓰지 않습니다. DOM 대역 단위 검사1/1과 최신 Worker 검사1/1 exit0입니다. 실제 브라우저 동작·Canvas 객체 클릭 연결·차트 렌더링은 아직 검증/구현 완료가 아닙니다. 기본 제품 WASM은 이 후보로 승격하지 않았습니다.

공개 적대적 회귀를 추가한 최신 실행은 editor28 + Worker1 =29/29, fail/cancel/skip/todo0, exit0, 16,691.155958ms입니다. 잘못된 section/wrapper/point 인덱스, 빈 값·Infinity·오버플로·공백/태그 혼입·1MiB 초과·문자 point 수정 거부와 실패 후 저장 불변을 확인합니다. 각 이력 세션에서 두 번째 값 `6.70`을 적용한 뒤 단계별 undo/redo와 기존 첫 변경 복원을 확인했습니다.

native 전체 할당 실패 순회도 최초 `314.159` 변경 후 이미 채워진 owner에서 `6.70`을 적용하고 undo하는 경로를 추가했습니다. 두 번째 변경 실패 시 리소스1개와 이전 `314.159` 값 유지 여부를 검사합니다. 이 확대 실행은 아직 진행 중이며, 아래 25,968회 통과는 확대 전 최초 변경만 포함한 결과입니다.

같은 `56a33ca9…` 후보에서 공개 API 검사를 명시적 참조 chart 폴더 28파일 전체로 확대했습니다. 최신 실행은 28/28 통과, fail/cancel/skip/todo0, exit0, 15,649.35975ms입니다. 각 파일에서 이력 off/on 두 경로와 독립 normal/-O 양성·잘못된 예상값 음성을 실행합니다. 한 파일의 첫 숫자 포인트 편집이며 모든 포인트/시리즈 구조 편집 전수로 확대 해석하지 않습니다.

Worker는 `chart-points` 조회와 `chart-numeric-point` 명령을 공개 editor API로 전달합니다. HWPX·열린 이력 세션을 요구하고 변경 후 기존 display 재생성과 현재값 응답을 반환합니다. `tests/hwpx/chart-current-worker.test.mjs` 첫 실제 파일 검사 1/1 exit0은 변경값·NaN 거부 뒤 저장 불변·undo/redo 저장과 조회값 복원을 확인합니다. 현재 조회 명령은 source wrapper 인덱스를 명시적으로 받으며 자동 선택/Canvas 편집 폼·차트 렌더링은 연결되지 않았습니다.

현재값 조회는 `chart_current_snapshot.zig`가 pair와 소유 point 복사본을 반환합니다. 이미 편집된 물리 리소스는 canonical owner를 우선하고, 조회만으로 리소스를 등록하지 않습니다. 공개 ABI는 `hwpx_edit_chart_points`·`hwpx_edit_set_chart_numeric_point`, JS는 `chartPoints`·`setChartNumericPoint`입니다. 숫자 입력 한도는 1MiB이며 문자열 어휘를 유지합니다.

ReleaseSafe 후보 `zig-out/verification/chart-query/bin/hwpjs.wasm` SHA256 `56a33ca9ae5402eeee451c26423d261a26a484186c21274096013e97529e20f2`는 6/6 빌드 단계 exit0입니다. `tests/hwpx/chart-current-editor.test.mjs`는 실제 첫 차트에서 이력 on/off·조회 불변·이전 응답 소유권·숫자 편집·NaN 거부·저장/재열기와 이력 on undo/redo를 검사해 1/1 exit0입니다. `hwpx-chart-session-oracle.py` normal/-O 각각 전체 XML 의미와 두 사본 바이트·비대상 ZIP/OLE stream을 독립 검사하고 잘못된 예상값 거부도 확인합니다. 이 검사는 28파일 전수·전체 ZIP 메타데이터·Worker/Canvas UI 완료 증거가 아닙니다. native 현재값 복사 회귀도 1/1 exit0입니다.

`zig test src/chart_tree_regression_test.zig -O ReleaseSafe --test-filter 'chart Session History owns'`는 exit0, 1/1 통과했습니다. 실제 차트 파일의 Session.open부터 최초 숫자 편집·저장·undo/저장·redo/저장까지 성공 경로를 포함한 25,968회 할당 실패 순회를 실행했습니다. 원본 입력 불변, 최초 편집 실패 시 빈 리소스 상태, undo 원본 바이트와 redo 변경 바이트 동일성을 검사합니다. 실측 real586.76초, 최대 RSS1,494,040,576바이트입니다. 이미 차트 리소스가 채워진 상태에서 두 번째 변경의 checkpoint capture 실패, 공개 WASM API와 Worker/Canvas UI는 이 검사의 범위 밖입니다.

WASM의 이력 비활성 dispatch도 `chart_numeric_point`를 native Session setter로 전달하도록 연결했습니다. 최신 소스 ReleaseSafe 후보 빌드는 `zig-out/verification/chart-session`에 별도로 생성하며, 빌드 완료나 기본 제품 승격을 이 실측으로 주장하지 않습니다.
