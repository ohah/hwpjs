# 그림 소유 위치의 임시 일괄 조회

## 가는 실선의 색 전달

`picture_image_source.zig`는 그림의 바로 아래에 `hp:lineShape`가 한 개일 때만 해석한다. 두께 0, `SOLID`, `ROUND`, `NORMAL` 윤곽, 불투명, 화살표와 효과가 없는 조합을 명시한 경우에 한한다. 효과 요소는 없거나 비어 있어야 한다. 중복·다른 네임스페이스·추가 속성·본문·필수값 누락은 지원하지 않는다.

`picture_owner_batch_report.zig`는 이 조합을 `border_state = hairline`과 24비트 정수 `hairline_rgb`로 전달한다. 빨강과 파랑 값이 다르면 첫 조회에서 문서의 색상 인코딩을 읽어 이 응답에서 재사용한다. 한컴 10.0.0.5060의 COLORREF는 RGB로 바꾼다. 해석에 실패하면 해당 선만 `unsupported`로 둔다. 두 채널이 같으면 순서를 바꿔도 같은 색이어서 별도 조회하지 않는다.

`js/hwpx-picture-owners.mjs`는 `hairline`에만 유효한 색을 요구하며 기존 `absent`·`unsupported` 응답도 읽는다. 잘못된 조합은 이미지 부가 정보의 오류로만 처리한다. 원본 그림의 소유 문단·노드와 저장 XML은 수정하지 않는다. [그림 테두리 표시 및 검증](hwp5-picture-border-color.md)에 확인 범위를 기록했다.

그림 내부 caption 문단의 소속은 [그림 캡션 코어](hwpx-picture-caption-core.md)에 분리합니다.

## main f8ff0b26 기반 분리 검증 (2026-10-16)

최종 정규40파일은 같은9e8197bb 후보·Node 동시성2로106/106·실패/취소/skip0·187254.975833ms·exit0입니다. 아래 진행 중 표기는 이전 시점이며 이번 정규 실행은 종료했습니다. 기존98검사에 그림 관련8검사를 추가한 결과로, 집중8개를 별도 합산하지 않습니다. 코드 게시와 기본 WASM 교체는 구분합니다.

새 후보 `/tmp/hwpjs-picture-batch-publication.TiVmVF/zig-out/bin/hwpjs.wasm`의 SHA-256은 `9e8197bbd41998aed69501c6f558137314859d49f4ec2419d44b5a1c252243fc`입니다. main의 기존 단일 그림 소유 조회를 `readCurrent`로 공유하고, 요청별 임시 현재 문단 view 하나로 batch 결과를 만듭니다. 영구 캐시나 별도 좌표 계산을 만들지 않습니다. 그림별 정책 오류는 행에 남기며 OOM은 전체 오류입니다. 새 optional export는 기존 JS decoder/UI 부착 경로를 연결하고 JSON 출력 예산도 확인합니다. source 수리 eebf201f는 테스트 한 줄/기록만 바꿔 이 후보의 제품 의존성과 구분합니다.

native root 포함3/3·fail/skip/log/leak0·exit0입니다. 전체 실패 주입·빈 요청의 첫 할당 실패 대조·범위 밖/정상/중복 요청·report/JSON 할당 실패를 검사했습니다. 감시 interval 안에서 footprint sample이 수집되지 않았으므로 보고된 peak0을 실제0바이트 사용으로 해석하지 않습니다.

공개 집중 네 파일8/8·실패/취소/skip0·21452.275125ms·exit0입니다. 실제3문서의 모든 scalar/batch 결과·원문 저장/이력 불변, split/Unicode 접두/merge 뒤 현재 문단·앵커 위치, undo/redo·재열기·객체 subtree/비대상 ZIP payload(normal/-O), 그림 속성 변조 음성 대조를 확인했습니다. 최초 실행7/8은 독립 검사기 파일을 분리 폴더에 포함하지 않아 ENOENT로 실패한 harness 오류이며 해당 검사기를 함께 포함한 뒤 재검사했습니다.

별도 기본 데모 산출물 `cbaaf27f858229fedd01b9996ce152bd31aa6d6f346481b7887bcc510ef68346`과 같은3문서 그림94개의 batch 응답/원문 저장 bytes가 같음을 확인했습니다. 전체949개 문서·모든 편집/레이아웃 또는 실제 브라우저 증거가 아닙니다. export 차이는14개에서13개로 줄었지만 기본 WASM은 교체하지 않았고 정규40파일 검증은 아직 진행 중입니다. 아래 과거 확장 후보의 실측은 이 새 후보로 소급하지 않습니다.

## 병목과 계약

[자동 번호 화면 snapshot 조사](hwpx-automatic-number-display-snapshot.md)의 실제 load에서 picture_owner82회/21,424ms를 관측했습니다. 기존 `picture_owner.read`는 매 그림마다 display_current_paragraphs를 생성·해제합니다. 이는 전체 화면 시간이 아닌 호출 추적의 부분 비용입니다.

로컬 `picture_owner.readMany`는 요청한 그림들에 현재 문단 view 하나만 생성합니다. 기존 단일 read와 새 batch는 같은 readCurrent·picture_display_host 함수를 공유하여 문단·소유 그룹 앵커·UTF-16 위치 계산을 복제하지 않습니다. batch 결과는 입력 순서이며 그림별 정책 오류를 failure로 유지하고, OutOfMemory는 전체 batch 오류로 반환합니다. 구역 오류는 시작 전에 거부합니다. 결과 배열은 caller 소유이며 임시 view는 반환 전에 해제합니다. 다음 편집 이후 재사용하는 영구 캐시를 만들지 않습니다.

## 현재 검증과 미연결 경계

`zig test src/picture_owner_batch_regression_test.zig -O ReleaseSafe --test-filter 'picture owner batch'`는2/2 exit0입니다. 실제 sample-5017-pics의 모든 그림에서 기존 단일 조회와 batch의 owner/오류가 같고 원문 저장 byte-exact를 확인했습니다. 작은 합성 그림의 전체 할당 실패 sweep·범위 밖 요청과 정상/중복 요청의 분리·원문 불변도 검사했습니다. 정규 root에 두 회귀를 등록했고 build.zig/src 전체 fmt 검사도 exit0입니다.

`src/picture_owner_batch_benchmark.zig`는1/1 exit0으로 대형 형광펜 원본82개 그림의 기존 단일/일괄 결과와 저장 바이트가 같음을 확인했습니다. native std.testing allocator의 단일162,518ms/일괄5,160ms 실측이며 Worker/WASM 시간과 직접 비교하거나 전체 UI 개선 비율로 사용하지 않습니다.

## WASM·JS·UI 연결

선택적 `hwpx_edit_picture_owners(section)`는 구역 원본의 정확한 pic 노드를 열거하고 기존 readMany를 재사용합니다. JSON row는 picture_node와 owner 또는 failure이며 failure 문자열은 정적 errorName입니다. JS는 UTF-8·응답 크기/개수·u32 필드·중복 node·owner/error 상호 배타·0문단을 검사하고 camelCase 응답으로 변환합니다. native 요청/보고서의 그림 수 한도는 picture_owner.max_pictures가 소유합니다.

UI 부착은 구역별 한 번 조회하며 그림별 오류를 유지합니다. 기존 ABI 부재일 때만 단일 조회로 돌아가고, OOM·응답 누락·기타 오류를 재조회로 숨기지 않습니다. 첫 공개 비교 테스트는 존재하지 않는 editor.sectionCount 메서드를 호출한 검사 오류로2개 실패했으며, open의 sectionCount 반환값으로 교정했습니다.

첫 연결 후보 SHA256 `4ab991122bd15f82e74e3aed609c8e35e531bb0716d0d2d810aec42eb43a61e3`는 ReleaseSafe6/6 및 그림 관련8/8 exit0입니다. 기존44문서 Worker 그림 연결/bytes-on-demand 검사와 실제 일반/그룹 그림의 일괄-단일 비교, 순수 ABI/오류/기존 ABI fallback을 포함합니다. 대형 원본82개를 포함한 별도 공개 비교는3/3 exit0이며 이력 revision·원문 저장 불변도 확인했습니다.

같은 후보의 대형 원본 Canvas 입력/독립 XML/save/undo/redo는1/1 exit0,45.6초입니다. 앞선 자동 번호 공유만 적용한 실행143.6초보다 단축됐지만 각각 단회 실측으로, 실제 브라우저 E2E 또는 모든 문서의 속도 개선 보장은 아닙니다. 구 ABI를 가진 df16a06 후보도 기존 그림 부착/순수 회귀6/6 exit0으로 확인했습니다.

그림 수 한도를 상수로 공유한 후속 후보 SHA256 `100483796a4f80452e96cc5761f7949da13f35e0cdcf8f4e9d5d7824c2bd2a9a`도 ReleaseSafe6/6입니다. 새 후보로 집중 재검사9/9 exit0, skip/fail/cancel0을 확인했습니다. 앞선4ab의 Canvas45.6초 결과는 이 후보로 자동 소급하지 않습니다. 기본 검증 등록·소스 전체 fmt·누락 방지 검사도 확인했으나 최신 전체 gate는 여전히 남습니다. native 코드 커밋과 제품 승격은 보류합니다.

## 후속 편집 이력과 빈 요청 경계

같은10048379 후보의 `picture-owners-history.test.mjs`는1/1 exit0입니다. 실제 shapepict-scaled에서 split으로 소유 문단이+1, 앞😀 입력으로 앵커 위치가+3, merge로 소유 문단이 원래 번호로 돌아옴을 확인했습니다. 각 상태에서 batch/단일 조회·이력 revision·save 불변을 대조하고, 독립 객체 XML/ZIP normal/-O·undo/redo·재열기/재저장도 검사했습니다. 재열기 뒤 원본 노드 번호는 동일하다고 가정하지 않고 문단 소유 관계를 확인합니다.

로컬 native는 빈 요청에서 구역/한도 검증 후0길이 결과를 즉시 반환하도록 수정했습니다. 첫 할당부터 실패하는 allocator에서도 빈 요청이 성공해 불필요한 문단 모델 할당이 없음을 확인했습니다. 보고서의 node/owner/failure를 직접 확인하는 검사도 추가했고 native2/2 및 후속 실패 allocator 집중1/1 exit0입니다. 이 변경은 앞선10048379 WASM 빌드 이후의 source 수정이며 제품/전체 gate에 소급 반영하지 않습니다. 새 이력 회귀를 기본 목록에 등록한 누락 방지 검사와 전체 fmt도 통과했습니다.

추가 native 집중1/1 exit0에서 보고서의 node 열거·임시 view·결과 배열·JSON valueAlloc까지 실패 할당 sweep을 확장했습니다. OOM은 성공 행이나 부분 JSON으로 바꾸지 않으며 caller 임시 메모리 해제와 원문 저장 불변을 확인했습니다. 이는 native report/직렬화 경로의 검사이지 WASM heap 강제 실패나 모든 문서의 OOM 검증은 아닙니다.

JS wire와 UI 부착 회귀4/4 exit0에서 정상 packet의 모든 절단 길이, 네 수치 필드의 음수·소수·u32 초과·안전 정수 초과·문자열/Boolean/null, 빈 배열과 u32 최댓값 경계를 검사했습니다. malformed packet·오류 응답을 단일 조회 성공으로 덮어쓰지 않는 기존 부정 대조도 유지했습니다.

## 2026-12-30 · 회전 정보와 실제 행렬이 다른 그림

그림 바로 아래에 `rotationInfo`와 `curSz`가 하나씩 있고 각도가 90도나 270도이면, 원본 그림의 선택 정보에 `quarter_turn`을 함께 전달할 수 있습니다. 회전 여부·현재 크기·중심 좌표를 모두 읽을 수 있을 때만 전달합니다. 회전을 끈 경우와 값이 없는 경우를 구분합니다. 선택 정보가 없어도 그림의 소유 문단과 위치, 기존 그림 속성 및 저장 XML은 유지합니다. 기존 변환용 바이너리 형식은 그대로 둡니다.

본문의 독립된 그림에서 원본 회전이 켜져 있고 회전·이동 행렬이 항등이며 두 축 배율이 양수인 경우를 확인합니다. 원본의 현재 폭과 높이를 맞바꾼 크기가 절대 크기의 바깥 틀과 일치하고 중심이 틀의 중앙이어야 합니다. 전체 그림을 쓰며 뒤집기, 자르기, 테두리, 추가 효과가 없고 실제 네 꼭짓점도 원점에서 시작하는 사각형이어야 합니다. 이때만 바깥 틀에 그림을 바로 그립니다. 행렬 자체가 회전한 그림의 꼭짓점은 기존 경로로 처리합니다.

- HWPX 454개에서 90도와 270도 그림은 258번과 377번에 각각 하나 있었습니다. 수정 후 258번은 미표시 그림이 한 개에서 0개로 줄었습니다. 377번은 수정 전후 Chrome 출력 PDF 15쪽의 SHA-256이 같았습니다.
- 258번의 단색 그림을 네 모서리가 서로 다른 색인 시험용 그림으로 교체하고 한컴오피스 한글 Viewer 12.31.10으로 인쇄했습니다. 회전이 켜진 90도·270도에서 한컴과 웹의 네 색 방향이 일치했습니다. 긴 변 720픽셀로 출력한 네 지점의 채널별 최대 차이는 2였습니다. 원본에서는 그림 시작 위치가 웹에서 세로로 1픽셀 아래였습니다.
- 회전 설정만 끈 시험 사본에서는 한컴이 빈 쪽을 출력했고 웹은 미표시 안내를 유지했습니다. 각도만 0으로 바꾸고 뒤바뀐 크기를 그대로 둔 시험 사본도 표시 크기가 달랐습니다. 이 두 인위적 변형은 해결 범위에 포함하지 않습니다.
- 직접 자식 중복과 누락, 회전 해제 및 90도와 270도의 구분을 Zig로 검사했습니다. 소유 정보의 보존과 잘못된 값, 실제 회전·뒤집기·혼합 변환의 별도 처리는 `picture-owners-wire.test.mjs`와 `print-picture-raster.test.mjs`에서 확인합니다.
