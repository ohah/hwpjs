# HWP5 차트 생성 UI 경계

이 UI는 [기존 HWP5 차트 읽기](hwp5-modern-chart-readonly.md)와 별개인 새 생성 요청의 임시 입력과 미리보기를 준비한다. 실제 생성·ABI·Native 자원·Worker·이력은 SDK lane 소유다. 기존 HWPX16종과 wire/disabled 정책을 변경하지 않는다.

브라우저 provider는 기존 renderHwp5ChartCreatePreview와 실제 Canvas만 사용한다. fixture 이미지, cached previewValue, screenshot 또는 PNG data URL을 생성 입력으로 받지 않는다. 임시 Canvas는 converter가 해제한다. UI PNG는 미리보기용이며 최종 생성은 Worker OffscreenCanvas가 fresh current reference/epoch/text를 확인하고 다시 그린다.

입력 lane은 기존 ChartCreateOptions validator로 draft를 비동기 작업 전에 복사한다. 같은 SDK owner/caret current를 Native preview, encode 및 take 직전 확인한다. 취소/문서 교체/폐기/중복 제출은 결과를 버린다. take에는 Native capture와 options만 있고 PNG bytes가 없다.

선택적 readonly port는 정식 hwp5ChartCreatePreviewMessage와 readResource를 사용한다. profile은 명시적으로 제공해야 하고 선택한 profile을 지원하는 hwp5ChartCreateProfileVersion, chartCreationAvailable, 현재 body owner/caret와 History2 및 Core availability가 필요하다. API/권한을 추정하거나 option/disabled를 우회하지 않는다. 명시 HWPX family 옵션을 HWP5 기본 bar로 몰래 바꾸지 않는다.

raster planner는 문서 크기를 보존하며 SDK nearest-pixel half-up 규칙과64..2048/4M 예산을 따른다. 일반 밀도는 기존 HWPUNIT CSS 변환을 사용한다. 극단적 비율이 두 축 범위를 만족하지 못하면 거부한다.

집중 소스 검사는 node --experimental-transform-types --test apps/demo/tests/hwp5-chart-create-input-lane.test.mjs apps/demo/tests/hwp5-chart-create-preview-port.test.mjs apps/demo/tests/hwp5-chart-raster-size.test.mjs 이며 Socrates의 확정 SDK source dependency를 먼저 결합해야 한다. 신규31개와 기존 HWPX11개를 구분한다. 실제 DOM collect/Canvas/PNG 검증은 합성 Native DTO를 사용했으므로 실제 Native 생성·이력·저장·재열기 완료가 아니다.

기존 차트 메뉴는 실제 chartCreationAvailable, 선택한 profile을 지원하는 hwp5ChartCreateProfileVersion, History2, 현재 body caret 및 Core availability를 확인한다. 모달을 여는 시점의 caret owner를 보존하고 미리보기와 비동기 생성 중 같은 owner를 확인한다. 문서나 세대 교체, 취소, 폐기 뒤의 늦은 결과는 기존 대화상자, 상태 메시지 또는 focus에 반영하지 않는다.

HWP5 생성 방식은 빈 선택으로 시작하며 사용자가 기본 세로 막대, 기본 꺾은선, 또는 엔진이 지원하는 가로 묶은 막대 중 하나를 선택한다. 미선택 시 생성과 미리보기를 거부한다. 기존 HWPX 대화상자와 차트 종류는 유지한다. 기존 readonly HWP5 차트 속성은 생성 권한과 별개다.

추가 hwp5-chart-create-wired.test.mjs는 실제 메뉴 port, 입력 도구, grid collector, SDK helper 및 converter 연결을 검사한다. 합성 응답과 mock Canvas 검사이므로 실제 Worker, Native, 브라우저 화면 또는 저장 성공을 대신하지 않는다. 일반 SDK dist를 사용하는 보존 검사와 실제 브라우저 결과는 격리 검증 패킷에 분리한다.

현재 SDK의 spec24 생성과 observed26 읽기는 별개 계약이다. 생성 응답이 성공해도 실제 표시와 저장 후 재열기를 각각 확인해야 한다. 미지원 읽기 profile을 다른 형식으로 바꾸거나 등록을 우회하지 않는다.

## 원형 차트가 있는 본문에 표 삽입

본문의 인라인 HWP5 차트 뒤에 표를 삽입할 때, 생성 표와 저장 후 다시 연 원본 표 모두 기존 차트의 물리 소유자와 본문 앵커를 사용합니다. 표와 차트의 측정은 같은 문단 흐름에 반영합니다. 차트 앵커가 중복되거나 원본 소유자와 일치하지 않으면 기존 배치 거부 정책이 적용됩니다.

공개 원형 차트 예제에서 기본 5×5 표를 삽입하면 이전 구현은 생성 표에서 `UnsupportedCreatedTableHostControls`, 새로 연 저장본에서 `InvalidInlineTableHostAnchors`를 반환했습니다. 현재 회귀 검사는 실제 WASM에서 얻은 삽입 전·삽입 직후·재열기 상태를 사용합니다. 세 상태의 용지 기하와 차트 앵커가 같고, 편집 후 두 상태 모두 25개 셀이 너비 480 CSS 픽셀로 배치됩니다. 독립 CFB 검사로 표의 행·열과 기존 차트 레코드·BinData 보존도 확인했습니다.

## 일반 셀과 병합 셀의 차트 삽입

현재 문서에 `hwp5_edit_cell_chart_insert_version` 기능이 있으면 본문 외에 단순한 표의 일반 셀에서도 같은 입력 창을 사용한다. 저장 전인 새 표의 셀은 편집기가 발급한 대상과 현재 커서를 함께 확인한다. 기존 셀은 현재 문단 참조를 사용한다. 삽입 전에 셀의 안쪽 크기를 표시하고 초과한 축을 알려 준다.

가로·세로·양방향 병합 셀에 삽입하려면 추가로 `hwp5_edit_merged_cell_chart_insert_version()`이 1이어야 한다. 이 함수가 없는 엔진은 일반 셀 경로를 유지한다. 글자처럼 배치한 최상위 표에서 셀 간격이 0이고 병합 전 행 수와 열 수의 곱이 4,096 이하인 경우에 전체 격자를 확인한다. 모든 칸을 각각 하나의 LIST가 덮고 행과 열의 경계가 원본 치수와 일치해야 한다. 대상 LIST가 차지하는 전체 너비와 높이에서 안쪽 여백을 뺀 크기를 사용한다.

미리보기와 실제 삽입은 각각 현재 셀과 문단을 다시 확인한다. 표를 처음 저장하는 경로에서도 셀 테두리와 그림 자원 번호를 함께 확정한다. 같은 글자가 다른 셀에 있어도 문단과 셀 소유자가 일치해야 한다. 삽입한 차트는 글자처럼 배치한다. 인쇄에는 해당 셀 안에 들어가는 배치와 해당 페이지에서 실제로 그려진 차트가 필요하다.

편집기와 인쇄 경로 모두 같은 셀의 병합 범위와 실제 배치를 대조한다. 표가 한 페이지의 같은 단에 들어가고 각 셀의 좌표가 원래 격자와 일치해야 한다. Chrome에서 2행 2열을 하나로 병합한 HWP의 `A😀A` 뒤에 세로 막대 차트를 삽입해 취소·다시 실행·저장·재열기를 확인했다. 원본 표와 LIST는 그대로 유지됐고, 저장한 HWP의 차트 데이터와 미리보기 PNG, PDF의 세 막대에서 10·20·30의 비율을 확인했다.

셀 차트의 기존 값 편집은 [차트 데이터 편집 조건](./hwp5-chart-literal-edit.md)을 따른다. 너비와 높이는 [셀 차트 크기 검증](./object-geometry-editing.md#hwp5-일반-표-셀의-차트-크기)을 따른다. 외부 한글 프로그램과의 표시 일치 여부는 별도 검증 대상이다.

## 일반 표 셀의 차트 삭제

선택형 `hwp5_edit_cell_chart_delete_version`이 1이고 기존 차트 삭제와 History 2를 사용할 수 있는 문서에서 셀 차트를 선택할 수 있다. 화면에서 표시한 차트와 현재 문단, 셀 LIST, 원본 앵커가 일치해야 한다. 선택은 데이터 편집이나 크기 조절 권한을 부여하지 않는다.

Native는 삭제 대상을 발급할 때와 실제 적용할 때 원본을 다시 검증한다. 선택한 글자 위치에서 8단위 GSO 앵커와 3개 물리 레코드를 제거하는 초안을 만든다. 남은 표가 같은 위치와 크기의 차트를 삽입할 수 있는지 확인하고, 원래의 인스턴스와 자원 번호로 재구성한 레코드와 원본을 비교한다. 다른 개체가 있는 표, 보호된 셀, 아직 반영되지 않은 표·배경 변경이나 이전 상태의 삭제 요청은 거부한다.

삭제는 편집 이력 한 단계다. 대상 구역의 본문만 바꾸고 DocInfo와 BinData는 유지한다. 저장 시 기존 레이아웃 확인 정책이 적용된다.

## 일반 표 셀의 차트 속성

편집 가능한 셀 차트를 더블클릭하거나 선택하고 `P`를 누르면 현재 차트의 제목 정보와 너비·높이를 표시한다. 표시 요청 전후에 문서와 소유자, 셀의 LIST와 차트 앵커를 확인한다. 차트가 속한 셀의 크기와 차트 자체의 크기를 구분하며, 표시한 차트의 너비와 높이가 현재 차트 프레임과 일치해야 한다.

선택 함수 `hwp5_edit_cell_chart_size_version`이 1이면 해당 셀 차트의 컴포넌트 번호로 크기 편집 가능 여부를 확인한다. 이전 엔진은 너비와 높이를 읽기 전용으로 표시한다. 위치 변경과 배치 전환은 허용하지 않는다. 현재 문서의 같은 차트에 발급한 `cellDataOnly` 캡처를 확인한 경우에만 데이터 편집 버튼을 제공한다. 데이터 편집 창은 대상 차트를 다시 조회한다.

데이터 편집 창에서 셀 차트의 구조 변경은 `cellStructureAvailable`이 참인 경우에만 제공한다. 계열은 선택한 플롯, 범주는 모든 계열, 좌표 점은 선택한 계열에 적용한다. 실제 지원 여부는 각 편집기가 현재 차트에서 다시 확인한다. 종류나 제목, 기존 값의 변경과 동시에 제출하지 않는다.

셀에서 제목을 편집하려면 [셀 차트 편집 조건](./hwp5-chart-literal-edit.md)에 더해 현재 차트의 `cellTitleEditable` 확인이 필요하다. 제목을 추가하거나 수정·삭제하면 한 단계로 이력을 남긴다. 제목을 입력하는 동안 데이터 편집으로 전환할 수 없다. 제목 편집을 지원하지 않는 조합에서도 데이터 편집이 가능하면 버튼을 제공한다.

셀에 삽입한 2D·3D 막대의 데이터 편집 창은 현재 캡처에 `barDirection`이 있으면 막대 방향을, `barGrouping`이 있으면 그룹 방식을 제공한다. 그룹 방식은 묶은 막대, 누적 막대, 100% 누적 막대 중에서 선택한다. 방향과 그룹 방식, 값이나 이름 편집은 각각 따로 적용한다. 제목과 차트 크기, 차원, 원래 계열과 범주 순서를 유지한다. 셀 안의 꺾은선·영역 차트는 현재 캡처에서 `chartKind`와 `lineAreaGrouping`을 모두 확인할 수 있을 때 같은 차원 내의 종류 전환과 표준·누적·100% 누적 설정을 제공한다. 각 변경은 따로 적용한다. 인쇄 가능 여부는 출력 시점에 별도로 확인한다.

셀의 세로 막대·꺾은선 조합은 명시된 오른쪽 축이 있는 경우에만 기존 데이터 편집 창의 축 범위 입력란을 표시한다. 원본 범위와 두 계열의 축 연결을 확인한 다음 두 경계만 별도로 적용한다. 공유 축에서 보조 축을 만들거나 기존 보조 축을 삭제하는 기능은 제공하지 않는다.
