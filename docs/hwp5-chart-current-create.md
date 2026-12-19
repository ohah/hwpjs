# HWP5 현재 caret의 명시 차트 생성 transport

제품 통합 기준은 dcc4652b08c4adb8fda7e640100c0e141e843e02이며 현재 각주·검색을 보존한 chart overlay다. 독립 Native5+익명1의 기준은 be97d3b211e54a8a47a551c7d56bb5e0934ab812다. 그 Native 증거는 Section/Session·파일 재열기·managed History의 별도 근거이며, 이 ABI/SDK 파생 후보의 WASM 또는 built package 통과를 뜻하지 않는다. Root·공유 index·배포는 변경하지 않는다.

## optional ABI

js/abi-schema.mjs가 단일 출처다. tools/generate-abi.mjs로 src/wasm/abi_schema.zig를 생성한다. ABI6 필수 함수와 기존 hwp5_edit export 시그니처는 유지하며 다음3개만 추가한다.

| export                                 | Wasm params                                     | result |
| -------------------------------------- | ----------------------------------------------- | ------ |
| hwp5_edit_chart_create_profile_version | 없음                                            | i32    |
| hwp5_edit_chart_create_preview         | ref_ptr, ref_len, request_ptr, request_len: i32 | i32    |
| hwp5_edit_create_chart_current         | 위4개 + PNG_ptr, PNG_len: i32                   | i32    |

profile_version1은 기본값 없는 실험 profile `spec24-registered-png-presentation-v1`만 뜻한다. 2D clustered column authored data만 받으며 HWPX의 다른 chart-family profile을 HWP5로 전달하지 않는다. profile_version2는 기존 막대 profile과 `spec24-registered-png-presentation-line-v1` 표준 2D 꺾은선 profile을 함께 노출한다. 새 SDK는 version1 엔진에서 막대만 노출하고 version2 엔진에서 두 형식을 노출한다. version1만 인식하는 구형 SDK는 version2 WASM에서 HWP5 차트 생성을 활성화하지 않으므로 같은 번들의 SDK와 WASM을 함께 사용한다. PNG는 shared painter의 실제 Canvas encoder 결과이며 OLE 안의 등록 PNG presentation에 저장된다. 외부 HWP 앱 지원은 아직 미증명이다.

가로 묶은 막대 생성은 `spec24-registered-png-presentation-horizontal-bar-v1`을 사용한다. 이 프로필을 인식하는 엔진은 앞선 세로 막대와 꺾은선도 계속 제공한다. Native는 OOXML literal의 `barDir=bar`와 `grouping=clustered`를 기록한다. 범주 축은 왼쪽, 값 축은 아래쪽에 두고 서로 교차하도록 작성한다. Worker 미리보기는 같은 방향과 그룹을 검증한 뒤 공통 Canvas 경로에서 PNG를 만들고, Native는 XML 지문을 확인해 한 이력으로 저장한다. 기존 가로 막대의 데이터 편집과 외부 한글 프로그램의 표시 호환성은 별도 범위다.

preview 입력은 `{start,profile,data}`이고 결과는 기존 Native create_preview.zig의 JSON bytes다. schemaVersion1, scope hwp5-chart-create-preview, executionAuthority false, authored XML SHA256과 실제 chart display_values를 포함한다. owner/reference·열린 Session·HistoryV2가 필요하며 읽기만 한다. 결과가 삽입 권한을 부여하지는 않는다.

create 입력은 `{start,profile,width,height,expected_text_utf16le,data,source_xml_sha256,pixel_width,pixel_height}`와 별도 PNG bytes다. unknown/duplicate JSON 필드는 거부한다. 현재 view epoch의 source reference를 해석하고, 실제 Session 명령에 현재 History ticket을 전달한다. body/field/lock·current source witness·XML hash·PNG·직렬화 보존·원자적 게시 검사는 be97 Native 명령에 그대로 남는다. code0은 거부,1은 적용,3은 불확실/poison이며 불확실 결과를 자동 재시도하지 않는다.

전송의 명시 한계는 reference1KiB, preview request4MiB, create JSON16MiB, PNG8MiB, expected UTF16 bytes1MiB다. 이는 기존 Session semantic text budget이나 read retained budget의 재정의가 아니다.

표준 2D 원형 생성은 프로필 `spec24-registered-png-presentation-pie-v1`과 capability 4를 사용한다. 버전 4는 이전 세 가지 생성 방식을 함께 제공한다. 원형은 계열 하나와 같은 수의 범주·숫자를 받는다. Native는 표준 `pieChart` 한 개를 축 없이 기록한다. 정확한 음수, 전체 0, 양수가 binary64의 0으로 변하거나 정규화 뒤 양의 각도가 사라지는 경우를 거부한다. Worker는 같은 profile의 OOXML 구조를 확인한 뒤 공통 원형 painter를 사용한다. 기존 원형 차트 편집과 외부 한글 프로그램 호환은 추가 검증 범위다.

## 누적·100% 누적 차트 생성

`hwp5_edit_chart_create_profile_version()`이 21을 반환하면 HWP5 본문에 다음 12종을 삽입할 수 있습니다. 이전 버전에서는 해당 선택지를 숨기고 새 프로필의 생성 요청을 거부합니다.

| 종류         | 누적                | 100% 누적                   |
| ------------ | ------------------- | --------------------------- |
| 3D 세로 막대 | `stacked-column-3d` | `percent-stacked-column-3d` |
| 3D 가로 막대 | `stacked-bar-3d`    | `percent-stacked-bar-3d`    |
| 꺾은선       | `stacked-line`      | `percent-stacked-line`      |
| 영역         | `stacked-area`      | `percent-stacked-area`      |
| 3D 꺾은선    | `stacked-line-3d`   | `percent-stacked-line-3d`   |
| 3D 영역      | `stacked-area-3d`   | `percent-stacked-area-3d`   |

표의 이름 앞에 `spec24-registered-png-presentation-`을, 뒤에 `-v1`을 붙입니다. 예를 들어 가로 3D 누적 막대는 `spec24-registered-png-presentation-stacked-bar-3d-v1`입니다. 범주는 모든 계열에서 공유하며 각 계열에 이름과 범주별 유한한 숫자를 입력합니다. 꺾은선과 영역 입력표는 범주 두 개로 시작합니다.

문서에는 부호와 0을 포함한 입력값과 `stacked` 또는 `percentStacked` 설정을 함께 저장합니다. Canvas는 막대에서 양수와 음수를 따로 쌓고 꺾은선과 영역에서는 계열 순서대로 부호를 포함해 더합니다. 100% 누적에서는 범주별 절댓값 합을 분모로 사용하며 합이 0인 범주는 0으로 표시합니다. 3D 막대는 상자 모양이며 미리보기에서 누적 막대의 기본 겹치기는 100입니다. 등록 PNG와 PDF는 축을 생략하는 공통 3D 근사 투영을 사용합니다.

SDK와 Worker는 생성 요청의 프로필과 Native 미리보기의 종류·누적 방식·막대 방향을 대조한 뒤 등록 PNG를 만듭니다. 저장한 차트는 기존 리터럴 편집 계약으로 다시 열어 계열 값을 바꿀 수 있습니다. 삽입과 값 변경은 각각 하나의 실행 취소 단위입니다.

## 표준 2D 도넛 생성

생성 프로필 버전 5~19에서 `spec24-registered-png-presentation-doughnut-v1`은 계열 한 개를 받습니다. 버전 20부터 각 계열이 고리 하나가 됩니다. 범주는 모든 고리에서 같은 순서로 사용하며 각 고리에 범주 수만큼 값을 입력합니다. Native는 축이 없는 `doughnutChart`에 시작 각도 0도와 구멍 크기 50%를 기록합니다.

각 고리에서 음수와 전부 0인 값, 양수 조각의 각도 차이를 표현할 수 없는 입력을 거부합니다. 0인 항목은 해당 범주 자리에 보존합니다. 계열은 최대 64개, 범주는 최대 4,096개이며 범주와 값의 전체 캐시 항목 수가 16,384개 이하여야 합니다. 원형과 보조 원형 계열의 개수는 한 개로 유지합니다.

집중 ReleaseSafe 검사에서 생성 파일의 실제 OLE 내 OOXML을 고정 기대 XML과 비교하고, 새 Session과 디스크 재열기, 정확한 undo/redo 바이트를 확인했습니다. 이 Native 검사는 Worker가 만드는 PNG의 시각 검증과 구분합니다.

## 표준 2D 영역 차트 생성

생성 capability 6의 `spec24-registered-png-presentation-area-v1`은 2개 이상의 범주와 같은 수의 값을 가진 한 개 이상의 계열을 받습니다. Native는 표준 그룹의 `areaChart`와 서로 연결된 범주·값 축을 기록합니다. 기존 꺾은선과 같은 저장 경로를 쓰며, 양수·음수가 섞인 두 계열의 생성·저장·재열기와 정확한 undo/redo 바이트를 집중 Native 검사에서 확인했습니다.

## 기본 2D 분산형 차트 생성

`spec24-registered-png-presentation-scatter-v1`은 생성 capability 7에서 기존 여섯 프로필과 함께 활성화됩니다. SDK와 데모는 빈 `categories`와 하나 이상의 계열을 받습니다. 각 계열의 유한한 X 좌표 `x_values`와 Y 좌표 `values`는 같은 길이로 짝을 이룹니다. 미리보기와 커밋 모두 두 배열을 decimal 문자열로 전달합니다. Worker는 `scatterChart`의 `scatterStyle=marker`를 확인한 뒤 공용 분산형 painter를 사용합니다.

JS 생성 transport 회귀는 Node 38개(+2), Bun 6개, 데모 Node 32개(+1)가 통과했습니다. 생성 단계에는 고정 개수 조건이 없으며, 리터럴 편집 136개 및 차트 소스 Bun 17개·Node 84개의 고정 개수는 그대로 통과했습니다. 이 검증은 소스와 제어된 Native 응답을 사용했습니다. 실제 WASM 저장·재열기는 공개 SDK 통합 검증 범위입니다.

## 기본 2D 버블 차트 생성

생성 capability 8은 `spec24-registered-png-presentation-bubble-v1`과 이전 프로필을 지원합니다. `categories`는 비어 있어야 하며 각 계열의 `x_values`, `values`, `bubble_sizes`는 같은 길이여야 합니다. 계열 간 길이는 달라도 됩니다. 기존 버블 입력 검증은 음수 크기를 거부하고, X·Y·크기 값을 모두 입력 한도에 포함합니다.

미리보기와 저장 요청의 좌표·크기는 각각 decimal 문자열로 전달됩니다. Worker는 `bubble3D=0`, `bubbleScale=100`, `showNegBubbles=0`, `sizeRepresents=area` 및 완전한 X·Y·크기 조합을 확인한 뒤 공용 버블 렌더러를 사용합니다.

JS 소스 생성 회귀는 Node 40개, Bun 6개, 데모 Node 33개가 통과했습니다. 고정 개수 검사인 HWP5 리터럴 편집 139개와 차트 소스 Bun 17개·Node 84개도 통과했습니다. 실제 버블 저장·재열기는 Native 통합 검증에서 확인합니다.

### 거품형 숫자 축과 자동 표시 여백

Canvas는 기존 OOXML의 X·Y 숫자 축을 위치와 숨김 상태에 맞춰 표시합니다. 자동으로 정한 축 끝에는 원의 반지름만큼 여백을 확보합니다. 명시한 최솟값과 최댓값은 기존대로 유지합니다. 이 여백은 화면과 새로 그린 내장 이미지에 적용되며, 파일의 좌표·크기·축 범위를 바꾸지 않습니다.

## JS와 현재 owner 수명

createHwp5CurrentReferenceApi가 기존 encode/reference scope를 공유한다. 새 helper가 scoped reference를 다시 만들거나 scope를 제거하지 않는다. cell reference는 거부한다. 생성 전 실제 Native current UTF16 bytes를 소유 복사하고 PNG 인코딩 전후마다 같은 reference/epoch/text와 host current를 검사한다. 다른 editor·닫힌 editor·도중 epoch 변경이면 Native mutation에 도달하지 않는다.

`editor.chartCreatePreview(request)`는 읽기 전용 JSON wire bytes를 반환한다. `await editor.createChart(request,{createCanvas,current})`는 기존 renderHwp5ChartCreatePreview와 공통 projector/painter를 직접 실행한다. 외부 precomputed PNG를 public JS 요청에 넣을 수 없다. final PNG는 재검사 후 Native에 전달하며 completion/cleanup/poison 분류는 기존 applyNativeEdit를 재사용한다.

## 공개 SDK와 Runtime

Hwp5ChartCreateOptions는 `{profile,width,height,categories,series,preview:{width,height}}`다. 공개 CREATE_CHART_COMMAND의 기존 payload `{target,selectionVersion,options}`를 재사용한다. HWP5는 현재 display caret의 source currentReference와 display→raw unit 변환을 사용한다. Native paragraph ordinal이나 HWPX owner를 꾸며내지 않는다. capability·History2·readOnly·현재 token/selection·full document·body owner 검사를 Core 큐와 Runtime에서 반복한다. 기존 HWPX wire는 그대로다.

픽셀 각 변64..2048/총4M을 유지한다. 임의 HWPUNIT 크기는 정수 PNG와 정확한 기약비를 갖지 않을 수 있으므로 긴 변을 기준으로 짧은 변을 가장 가까운 정수 픽셀로 반올림한다. half-up 정수식을 JS와 Native ABI에서 공유하며 문서 width/height는 바꾸지 않는다. 예:20001x12000과270x162는 허용,270x163은 거부한다. 실패 기대를 없앤 것이 아니라 새 exact-ratio 정책의 불필요한 거부를 독립 반례로 교정했다.

`hwp5ChartCreatePreviewMessage(payload,state)`는 동일 admission으로 `{kind:'hwp5-chart-create-preview',request}`를 만든다. 공개 Core.readResource(message,{token})로 보내면 RuntimeReply.preview가 Uint8Array다. history/revision·내용 mutation은 없다. UI의 DOM Canvas PNG는 미리보기 전용이다.

최종 create-chart는 Worker reader-runtime이 소유한 OffscreenCanvas를 주입한다. Runtime의 editor identity/History2/poison current 검사와 JS의 Native reference/epoch/text 검사가 비동기 구간을 함께 보호한다. OffscreenCanvas가 없으면 chartCreationAvailable은 false다. content.hwp5ChartCreateProfileVersion, 선택한 profile 및 chartCreationAvailable을 함께 확인해야 한다. 실험 profile을 UI에서 자동 opt-in하지 않는다.

## 증거와 열린 gate

Node transport mock11개, Bun Core source10개(직접 admission7/실제 공개 dispatch/readResource 큐3)는 별도 증거다. Node의 최초 Core import 실패2건은 누락된 own 추적 defaults.json과 JSON import attribute 문제였으며 원 오류를 보존했다. own baseline JSON을 정확히 materialize한 뒤 CI와 같은 Bun으로 전체 Core source imports를 검사했다. 이것은 Node built package/declaration 통합 검사로 대체하지 않는다.

기본 HWP5 chart read 경로는 여전히 observed26이다. be97의 spec24 출력은 명시 layout Native 조회가 필요하다. 이 후보는 혼합24/26과 fresh-open UI 표시를 해결했다고 선언하지 않는다. Peirce의 UI는 별도 변경이며 기존 options/disabled를 자동으로 풀지 않는다. spec24 표시 adapter·실제 UI→Worker→WASM·실제 PNG 시각 일치·full Command OOM 및 외부 앱 gate는 열린다.

새 artifact hash를 Native module profiles에 자동 등록하지 않는다. whole WASM 컴파일·실제 optional/기존 시그니처 비교, 등록 기준 검증, 정상 built package 산출물 후 Node 선언/import/SDK 실행과 real UI는 각 별도 승인·증거가 필요하다. 이번 준비에는 새 Native/WASM/browser/배포 실행이 없다.

## 레코드별 읽기 후보와 기존 raw 호환

b9ab 파생 소스 후보의 기본 candidates/display는 각 owned tag84를 독립 선택한다. 정확24바이트는 spec24, 26바이트 이상은 기존 observed26 prefix와 borrowed opaque tail을 유지한다. 0..23 및25바이트는 UnexpectedEnd다. 문서 전체 재시도나 tail 내용 추측은 없다. attributes/aspect/baseline/objectKind/reserved bit에 새 허용목록을 추가하지 않는다. 기존 validator 진단, owner/anchor/ordinal/resource 검사와 registry는 유지한다. 명시 WithLayout 조회와 optional ABI 시그니처는 불변이다.

사용자 승인 local77c의 payload30은 observed26 본문과 4바이트0 꼬리다. exact24/26 초안은 이를 거부하므로 폐기했으며 최초 초안 증거는 패킷에 보존한다. 승인7a4 raw에는 tag84가 없어 legacy OLE 표시 근거로 세지 않는다. 새 own 저장681855는 payload24이며 observed26 최종 필드가2바이트 부족한 최초 실패를 보존한다.

opaque tail은 기존처럼 원시 보존할 뿐 차트 소유권이나 자원 실행 권한이 아니다. 새 허용목록이나 tail 제한은 별도 근거 없이 도입하지 않는다. synthetic mixed24/26/30 및 미지 tail/raw enum, 잘림·잘못된 ordinal 반례와 실제681855/77c sidecar parity를 준비한다. 이 절은 소스 계약이며 Native/WASM/UI 실행 통과 선언이 아니다.

## 주식형 차트 생성

HWP5 본문 커서의 차트 삽입에서 고가·저가·종가형과 시가·고가·저가·종가형을 선택한다. 두 형식은 HWPX와 공유하는 날짜 범주와 역할별 가격 검사를 사용한다. 저가는 고가 이하여야 하고, 시가와 종가는 저가와 고가 사이여야 한다. 고가·저가·종가형은 종가에 가로 표식을 그린다. 시가·고가·저가·종가형은 시가와 종가 사이를 막대로 그린다.

공개 SDK에서 두 형식의 생성, 실행 취소·다시 실행, 저장 후 재열기와 차트 데이터 일치를 확인했다. 이 방식으로 생성한 주식형은 차트 데이터 편집에서 날짜와 기존 가격을 한 번에 바꿀 수 있다. 반영 시 가격 관계를 다시 검증하며, 오류가 있으면 문서와 실행 취소 이력을 보존한다. 계열 추가·삭제와 임의의 외부 주식형 개체 수정은 이 경로의 범위 밖이다.

Vanilla 브라우저에서 두 공개 예제의 종가와 날짜를 일괄 변경하고 저장 후 다시 열었다. CFB 내부를 독립적으로 검사해 이전 OLE 저장소 바이트와 시가·고가·저가, 역할별 계열 순서 및 새 XML·PNG를 대조했다.

## 분산형 선과 곡선

HWP5 분산형 새 차트는 표식, 직선, 직선과 표식, 곡선, 곡선과 표식 중에서 고른다. 직선과 곡선에서 표식이 없으면 선을 그릴 수 있도록 계열마다 점이 두 개 이상 필요하다. 기존 표식형은 점 하나도 허용한다. 곡선 미리보기에는 HWPX와 같은 Catmull–Rom 근사를 사용한다.

차트 데이터 편집은 기존 점의 X·Y 값만 갱신한다. 스타일은 저장한 원본 XML에서 판별하며, 새 파일을 다시 열 때도 동일한 스타일과 계열 순서를 적용한다.

공개 SDK는 네 가지 새 스타일에서 생성, X 좌표 편집, 실행 취소·다시 실행 및 저장 후 스타일 보존을 검사한다. 공개 곡선과 표식 예제는 Vanilla에서 생성·저장했다. 동일 파일에서 X·Y를 일괄 편집하고 저장 후 재열어 원래 OLE 저장소, 두 계열의 축과 곡선 스타일, 변경된 좌표와 새 PNG를 별도로 대조했다.

## 방사형 차트

본문 커서에서 기본, 표식, 채움 방사형을 만들 수 있다. 범주가 세 개 이상 필요하다. 생성한 차트는 차트 데이터 편집에서 범주 이름과 기존 값을 함께 변경할 수 있다. 저장할 때 선택한 방사형 스타일을 유지한다.

Canvas 미리보기는 가로·세로에 같은 배율을 적용하고, 문서 데이터 예산 안에서 범주가 13개 이상인 채움형도 그린다. HWP5와 HWPX의 공유 Canvas는 방사축, 값 눈금과 범주명을 표시한다. 계열·축은 같은 중심과 배율을 사용하며, 값·범주 축의 숨김과 방향을 반영한다. 공간이 좁으면 표시할 범주명과 숫자 눈금 수를 줄인다. 눈금 간격, 글꼴과 위치는 미리보기용이다. 새 HWP5 차트와 데이터 편집 시 저장하는 등록 PNG에도 같은 렌더링을 적용한다. 공개 SDK에서 세 스타일을 생성하고, 범주와 값을 변경한 뒤 실행 취소·다시 실행 및 저장·재열기를 확인했다.

## 3D 묶은 막대 차트

HWP5 본문에서 박스형 3D 묶은 막대를 세로 또는 가로로 삽입할 수 있다. 범주 이름과 기존 값을 일괄 변경하며, 저장 후 방향, 계열 축, 상자 모양과 직각 카메라 설정이 유지된다. 모든 값이 0이어도 문서와 미리보기를 생성할 수 있다.

Canvas의 깊이와 면 순서는 근사값이다. 3D 축의 화면 표시, 원근 카메라와 박스 이외의 모양은 이 경로에서 지원하지 않는다. 공개 SDK에서 두 방향의 생성·편집, 저장·재열기 및 실행 취소·다시 실행을 검사했다.

## 3D 원형 차트

HWP5에서 단일 계열의 3D 원형을 삽입하고 범주 이름과 값을 함께 편집한다. 적어도 한 값은 양수여야 하며, 0인 개별 항목은 데이터에 보존한다. 축 없이 공용 OOXML의 3D 원형 및 카메라 설정을 저장한다. 미리보기는 타원과 조각의 측면을 근사한다.

공개 SDK에서 0을 포함한 예제의 생성·편집·저장·재열기와 실행 취소·다시 실행을 확인했다. 모든 값이 0으로 바뀌는 편집은 거부되며 문서 바이트가 유지된다.

## 자동 분할 원형·막대의 Native 계약

생성 capability 14는 `spec24-registered-png-presentation-pie-of-pie-v1`과 `spec24-registered-png-presentation-bar-of-pie-v1`을 추가한다. 공유 직렬화는 축 없이 `ofPieChart`에 보조 플롯의 종류와 `splitType=auto`를 기록한다. 리터럴 편집 capability 14는 그 정규 XML에 대해 각각 `spec24_pie_of_pie_literals_v1`과 `spec24_bar_of_pie_literals_v1`로 기존 범주·값의 변경을 허용한다.

계열 하나에 범주가 두 개 이상 필요하다. 값은 유한한 비음수 decimal이고 전체에 양수가 하나 이상 있어야 한다. 보조 플롯은 뒤쪽 최대 두 값으로 구성하며 주 플롯에 범주 하나 이상을 남긴다. Native는 원본 순서로 합산한 전체 비율을 사용해 주 플롯의 개별 비율과 꼬리 합산 비율을 구한다. 보조 플롯에는 꼬리 원값을 입력한다. 두 플롯은 꼬리 합산 비율에 π를 곱한 각도에서 시작한다. 값이 모두 0인 보조 플롯은 허용하며, 양수 구간이 binary64 비율 또는 각도 계산에서 소실되면 거부한다.

생성 미리보기는 `family_unparsed_children`이 이전 판독기의 `null`이거나 현재 판독기의 `false`이면 이 검사를 통과한다. 미해석 자식이 있는 `true`와 필드 누락, 숫자 또는 문자열은 거부한다. 이 호환 처리는 인쇄 조건에는 적용하지 않는다.

공개 SDK를 로컬 Chromium의 Worker에서 실행해 두 종류 모두 생성하고 두 번째 값과 세 번째 범주를 `2.5`와 `새 범주`로 편집했다. 생성·편집 각각 실행 취소와 다시 실행의 저장 바이트가 일치했고 다시 열어 값을 대조했다. 이 검사는 SDK 경로에 한정한다.

편집기에서 보조 원형과 보조 막대 중 하나를 선택한다. 미리보기는 자동 분할의 규칙으로 마지막 두 범주를 사용한다. 범주가 두 개면 마지막 한 범주만 보조 그룹에 들어간다. 외부 HWP 앱의 자동 분할이 같은 항목을 선택하는지는 별도 확인이 필요하다.

공개 SDK에서 두 유형의 생성, 값·범주 이름 편집, 실행 취소·다시 실행 및 저장·재열기를 확인했다. 보조 그룹이 모두 0인 문서에서 보조 값을 편집하는 경우도 포함한다.

## 표준 3D 꺾은선·영역의 Native 계약

생성 capability 15는 `spec24-registered-png-presentation-line-3d-v1`과 `spec24-registered-png-presentation-area-3d-v1`을 추가한다. 공유 직렬화가 표준 그룹, 고정 직각 카메라, 범주·값·계열 축과 `gapDepth=150`을 기록한다. 범주 두 개 이상과 계열별로 대응하는 유한 숫자 원문을 받으며 음수와 0도 허용한다. 리터럴 편집 capability 15는 정규 XML을 확인한 뒤 `spec24_standard_line_3d_literals_v1`과 `spec24_standard_area_3d_literals_v1`에서 기존 범주·값 편집을 허용한다.

공개 SDK에서 3D 꺾은선과 영역의 생성, 값·범주 이름 편집, 실행 취소·다시 실행 및 저장·재열기를 확인했다. 0만 있는 꺾은선과 영역도 저장할 수 있다. 미리보기의 3D 깊이는 계열 평면을 전단해 근사하며, 선분은 이동 전에 원래 축 범위로 자른다.

## 표면형 차트의 Native 계약

생성 capability 16은 `spec24-registered-png-presentation-surface-v1`, `spec24-registered-png-presentation-surface-3d-v1`, `spec24-registered-png-presentation-surface-3d-wireframe-v1`을 추가한다. 계열을 행으로, 공통 범주를 열로 사용하는 2×2 이상의 직사각형 데이터가 필요하다. 유한한 음수와 0을 허용하며 `-0`을 원문으로 보존한다. 공유 직렬화는 명시적 와이어프레임 값과 범주·값·계열 축을 기록하며, 3D 형식에만 고정 직각 카메라를 기록한다.

리터럴 편집 capability 16은 각각 `spec24_filled_surface_literals_v1`, `spec24_filled_surface_3d_literals_v1`, `spec24_wireframe_surface_3d_literals_v1`을 사용한다. 정규 XML에서 범주 이름은 모든 계열의 같은 열에 반영하고, 숫자 편집은 지정한 계열과 범주의 값에 적용한다.

평면 와이어프레임은 생성 capability 17의 `spec24-registered-png-presentation-surface-wireframe-v1`과 리터럴 편집의 `spec24_wireframe_surface_literals_v1`을 사용한다. 동일한 범주·값·계열 축을 기록하며 3D 카메라는 생성하지 않는다. Canvas는 값 범위의 25%, 50%, 75%에 등고선을 그린다. 값이 누락된 셀에는 선을 만들지 않으며, 인접한 셀이 공유하는 경계선은 한 번만 그린다.

## 누적 세로·가로 막대

생성과 편집 capability 18은 2D 일반 누적 막대의 두 방향을 지원한다. OOXML에는 `barDir=col` 또는 `barDir=bar`, `grouping=stacked`, `overlap=100`을 기록한다. 각 범주의 양수와 음수를 0에서 따로 누적한다. 같은 부호의 합이 유한 범위를 벗어나는 생성·편집은 변경을 적용하기 전에 거부한다. 기존 범주 이름과 계열별 값은 다른 정규 막대 차트와 같은 데이터 편집 경로로 수정한다.

## 2D 100% 누적 막대의 Native 계약

생성과 편집 capability 19는 2D 100% 누적 막대의 두 방향을 지원한다. OOXML은 공유 직렬화의 `grouping=percentStacked`, `overlap=100`과 방향별 축을 사용한다. 범주와 계열별 숫자 원문은 저장·편집에서 그대로 다룬다. 정규 XML을 다시 확인한 뒤 기존 값 편집을 게시한다.

HWPJS 미리보기는 범주별 절댓값 합으로 비율을 계산해 양수와 음수를 0에서 따로 누적한다. 전부 0인 범주의 막대 길이는 0이다. 미리보기 눈금은 비율을 퍼센트로 표시한다. 공유 XML 직렬화는 값 축의 `numFmt`를 생략하며, 퍼센트 표시와 혼합 부호·0 처리의 외부 작성기 동등성은 검증 범위 밖이다.

## 조합 차트의 Native 생성 후보

명시적 Native 프로필 `native_spec24_registered_png_column_line_combo`는
공통 범주를 사용하는 2D 세로 묶은 막대와 꺾은선을 생성합니다. 계열별
종류·값 축, 좌우 축 범위는 공유 OOXML 작성기의 조합 데이터 계약을
사용합니다. 현재 HWP5 호스트 제한과 이력 경로를 그대로 사용하며,
최소 두 범주가 필요합니다. 기존 프로필에서는 조합 데이터를 거부합니다.

HWP5는 HWPX 패키지 대신 본문 OLE 개체와 DocInfo의 BinData 등록을
사용합니다. 새 BinData 안의 CFB에는 `OOXMLChartContents`와 등록 PNG
프레젠테이션을 작성합니다. Native는 PNG 형식·크기와 생성 XML의
해시를 확인합니다. 생성 미리보기는 XML에서 읽은 축 배치 관측을
공통 Canvas 조합 primitives에 전달할 수 있습니다.

WASM 문자열 프로필은 `spec24-registered-png-presentation-column-line-combo-v1`입니다.
조합 생성은 일반 프로필 버전과 별개로 선택적 WASM 조회
`hwp5_edit_chart_create_combo_version() → 1`과 SDK
`chartCreateComboVersion()`이 조합 생성을 협상합니다. Core 투영 키는
`hwp5ChartCreateComboVersion`입니다.

SDK 요청은 `combo: {}` 또는 `combo: { secondary_axis: { minimum, maximum } }`과
계열별 `family`(`column` 또는 `line`)·`value_axis`(`primary` 또는
`secondary`)를 받습니다. 미리보기와 삽입은 같은 `data`를 전송하며,
Native wire에서는 값과 축 경계를 숫자 문자열로 보냅니다. 등록 PNG는
기존 Canvas painter에서 만들고, 삽입은 PNG 크기와 OOXML 해시를 다시 확인합니다.

Canvas 데모는 조합 capability가 있을 때 세로 막대·꺾은선 입력 그리드를
제공합니다. 다시 연 HWP5는 OLE의 OOXML에서 축 배치를 읽고, 공통
Canvas 조합 경로로 막대와 꺾은선을 표시합니다.
