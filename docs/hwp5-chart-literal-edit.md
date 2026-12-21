# HWP5 차트 데이터 편집 계약

이 문서는 HWP5 차트 값과 범주 편집의 지원 범위, 원본 소유권, 저장과 검증 경계를 소유한다. exact `176a14bfbb893fe036d89e904feb0417edf856a5`의 공식 Core/Vanilla/public/gallery와 WASM `9f383a8c3c16d85570e4a994a92e5468d74238f7150b6917f897f349713bbe45`를 사용한 격리 SDK와 실제 브라우저 검증을 아래에 기록한다. Root 반영, npm 게시 또는 공개 배포 완료를 뜻하지 않는다. 기존 HWPX 데이터 편집과 HWP5 읽기 및 생성은 각각의 계약을 유지한다.

## 표준 2D 도넛 리터럴 편집

편집 프로필 `spec24_standard_doughnut_literals_v1`은 원본 OOXML을 자체 생성기로 재생성해 바이트가 일치할 때만 허용합니다. 편집 버전 5부터 한 고리, 버전 32부터 여러 고리의 값과 공통 범주 이름을 수정할 수 있습니다. 각 계열의 합과 조각 각도를 독립적으로 검사합니다. 계열 추가와 삭제는 값 편집과 별도 작업이며 마지막 계열은 삭제할 수 없습니다. 구멍 크기는 50%로 유지합니다.

Chrome에서 두 번째 계열의 값 하나를 바꾸고 세 번째 계열을 추가한 다음 가운데 계열을 삭제했습니다. 각 저장 파일의 OLE에서 이름, 순서, 모든 계열의 범주와 값을 확인했습니다. 삭제를 실행 취소하고 다시 실행한 저장본은 각각 추가 직후와 삭제 직후의 파일과 바이트가 같습니다.

## 표준 2D 영역 리터럴 편집

편집 capability 6의 `spec24_standard_area_literals_v1`은 기본 영역 생성기가 저장한 표준 2D 영역 차트를 지원합니다. 계열별 숫자와 모든 계열에서 공유하는 기존 범주 이름을 한 변경으로 적용합니다. 기존 계열 이름·개수와 범주·값 축 연결을 유지합니다. 누적 계열이나 외부 데이터 링크가 있는 영역 차트는 이 프로필의 원본 재생성 검사를 통과하지 않습니다.

## 2D 분산형 좌표 편집

편집 capability 7의 `spec24_marker_scatter_literals_v1`은 기본 분산형 생성기가 기록한 원형 점 차트를 지원합니다. 캡처는 빈 `categories`와 계열마다 원문의 X 문자열 `x_values`, Y 문자열 `values`를 반환합니다. 각 계열 안에서 X와 Y는 같은 점 번호로 대응하며 계열마다 점 개수는 다를 수 있습니다. 변경은 `{ coordinate: { axis, series, point, expected, value } }`로 지정합니다. X와 Y는 별도 주소이며 같은 점의 두 좌표를 한 거래로 바꿀 수 있습니다. 점 수, 계열 이름, 두 값 축은 유지합니다.

## 2D 거품형 좌표·크기 편집

편집 capability 8의 `spec24_standard_bubble_literals_v1`은 기본 거품형 생성기가 기록한 OOXML을 재생성해 일치할 때 편집을 허용합니다. 빈 `categories`와 계열별 X·Y·크기 원문을 캡처합니다. `coordinate.axis`가 `size`이면 해당 점의 `bubble_sizes` 값을 수정합니다. 크기는 음이 아닌 숫자이며, X·Y·크기는 같은 점을 가리키더라도 서로 다른 주소입니다. 기존 점 수, 계열과 두 값 축을 보존합니다.

## 표준 2D 원형 리터럴 소스 후보

exact `338723f1a1c49b8564942f3ddb884bfa07681df2`에서 분리한 후속은 own 생성기의 정확한 표준 2D 원형 한 계열만 허용한다. 원본과 수정 XML 전체를 기존 생성기로 재생성해 바이트가 같아야 한다. 기존 owner·보호·field·자원·ticket 검사를 유지하며 스타일, 계열·범주 개수와 계열 이름은 편집하지 않는다.

원형에서는 기존 `create_pie_admission`을 canonical 재생성으로 재사용한다. 음수, 전부 0, 원문 nonzero가 binary64 0이 되는 값과 표현 불가능한 양의 부채꼴을 preview/commit 공통 준비 단계에서 거부한다. NaN과 무한대도 기존 숫자 문법을 통과하지 못한다. UI draft와 공개 edit의 expected/value는 문자열 그대로 유지하며, 원형에서만 전체 수정 후 벡터를 숫자 변환 전에 검증한다. 거부된 UI draft를 삭제하거나 0으로 바꾸지 않는다. 기존 세 프로필과 HWPX에는 이 원형 정책을 적용하지 않는다.

소스 회귀에는 불변 own 공개 fixture `f0419e00552b521c72188064820ddf5a0b268a37e5cc24a18c8dfd510f4619fd` 11776바이트, 범주 가/나/다와 값 1/2/3을 사용한다. COW 원본 자원·geometry 유지, 기본 저장 거부, 명시 저장/재열기, undo/redo, 거부 후 이전 redo를 준비한다. Native의 시험 PNG는 기존 합성 transport 입력이며 제품 fallback이나 실제 painter 증거가 아니다. 실제 Native·WASM·SDK 저장·Worker PNG·GUI 검증은 아직 실행하지 않았다.

## 가로 묶은 막대 편집 소스 후속

`spec24_clustered_horizontal_bar_literals_v1`은 own 가로 생성기의 정확한 2D `barChart` / `bar` / `clustered` 직렬화만 대상으로 한다. 리터럴 capability version3은 기존 세로 막대와 꺾은선도 유지하며, version1/2 엔진에서는 가로 리터럴을 거부한다. optional ABI의 함수 및 wire schemaVersion1은 유지한다. Native는 plot 방향으로 프로필을 구분한 뒤 편집 전후 canonical 전체 바이트를 재검증한다. JS는 lease/preview 프로필과 가로 방향을 확인하고 기존 private Worker painter, COW, 단일 History, 저장 거부 정책을 재사용한다. 사용자나 화면 데이터가 프로필 또는 PNG를 지정할 수 없다.

공통 series/category grid에는 방향별 분기를 추가하지 않는다. 값과 범주 이름만 바꾸고 계열 이름·개수와 범주 개수, 스타일·종류·방향·크기는 바꾸지 않는다. 일반 읽기나 painted hit는 편집 권한이 아니다. stacked/percentStacked/3D/혼합 plot, 누락 방향, 외부 workbook, unknown 스타일과 stale 원본은 계속 거부한다.

이 후속의 Native 시험은 소스 준비이며 실행 완료가 아니다. 자체 생성 입력과 공개 134번 own 예제의 값·범주, 단일 History/undo/redo, COW/재열기, 실패 원자성과 할당 실패 검사를 별도로 준비한다. 실제 SDK, Worker PNG, 독립 저장 비교와 GUI의 가로 편집 성공은 후속 실행 증거가 필요하다. 기존 아래 세로·꺾은선 증거와 합산하지 않는다.

## 2D 세로 막대·꺾은선 조합 편집

편집 프로필 `spec24_column_line_combo_literals_v1`은 capability 20에서 지원합니다. 공용 값 축과 별도 오른쪽 값 축을 사용하는 조합 모두 같은 기존 데이터 편집 화면에서 열립니다. 범주 이름은 모든 계열에 함께 반영됩니다. 값 편집의 계열 번호는 막대 플롯부터 꺾은선 플롯까지 저장된 순서대로 매깁니다.

Native는 편집 전후 OOXML 전체를 기존 생성기로 재생성해 계열 순서와 축 연결, 오른쪽 축의 상한·하한이 유지되는지 확인합니다. 계열별 값과 기존 범주 이름을 한 번에 저장하며, 오른쪽 값 축의 범위를 벗어나는 변경은 거부합니다. Worker는 변경된 데이터의 PNG를 다시 그립니다. 기존 계열 수와 차트 구조는 유지합니다.

공개 예제와 같은 168개 갤러리 번들의 Vanilla에서 공용 축과 오른쪽 축 파일을 각각 예제 선택기로 열었습니다. 꺾은선의 두 번째 값을 공용 축은 40에서 41로, 오른쪽 축은 1500에서 1490으로 바꿔 다운로드하고 다시 열었습니다. 독립 CFB·XML 검사에서 두 저장본 모두 해당 값 한 곳만 바뀌었고, 원본 OLE와 대상 외 스트림은 그대로였으며 새 OLE의 PNG가 갱신됐습니다. 별도 오른쪽 축 브라우저 사례에서는 범주와 막대·꺾은선 값의 일괄 적용, 이전 파일과 같은 실행 취소 결과, 편집 파일과 같은 다시 실행 결과도 확인했습니다.

## 기존 차트의 계열 추가·삭제

SDK는 계열 탐색 결과와 계열·범주·데이터 점 편집 대상에 문서의 현재 참조 세대와 이력 번호를 함께 기록합니다. 실행 취소로 이력 번호가 돌아와도 기존 대상은 만료됩니다. 다시 편집할 때는 현재 문서에서 대상을 새로 조회합니다.

자체 생성 템플릿과 원본 OOXML이 일치하는 2D 세로 막대·꺾은선 조합은 기존 차트 데이터 편집 대화상자의 계열 패널에서 편집합니다. 공유 값 축과 오른쪽 값 축에서 각각 막대 또는 꺾은선 플롯을 고를 수 있습니다. 기존 범주 수만큼 값을 입력해 계열 하나를 추가하거나 선택한 계열 하나를 삭제합니다. 각 플롯에는 계열이 하나 이상 남아야 합니다. 값·범주 수정과 계열 추가·삭제는 각각 적용합니다.

단일 플롯에서는 자체 생성 템플릿이 확인된 2D·3D 세로·가로 막대(묶은 막대·누적·100% 누적), 2D·3D 꺾은선과 영역(기본·누적·100% 누적), 방사형, 2D·3D 표면형의 계열을 편집할 수 있습니다. 방사형은 범주가 세 개 이상, 표면형은 범주와 계열이 각각 두 개 이상이어야 합니다. 표면형 계열이 두 개 남으면 삭제할 수 없습니다.

자체 생성 원문이 확인된 표식·직선·직선과 표식·곡선·곡선과 표식 분산형과 기본 거품형도 계열을 추가하거나 삭제할 수 있습니다. 새 계열에는 점별 X·Y 좌표와 거품형 크기를 입력합니다. 각 계열의 점 개수는 독립적이며, 현재 차트의 남은 점 한도 안에서 입력할 수 있습니다. 삭제 후에도 계열이 하나 이상 남아야 합니다.

Native는 현재 History와 물리 차트·플롯·계열을 결합해 대상과 원본을 확인합니다. 저장할 때 모든 플롯의 `idx`와 `order`를 연속해서 매기므로 순번 기반 기본 색은 달라질 수 있습니다. 살아남은 계열의 값, 범주, 축 연결과 축 범위는 보존합니다. Worker가 변경 XML 해시에 묶인 PNG를 그리며 원본 OLE 자원과 실행 취소 경로를 보존합니다. 다른 원본 차트 구조에서 계열 패널 사용 여부는 Native의 지원 판정을 따릅니다.

공유축·보조축 공개 HWP5 예제 각각에서 막대와 꺾은선 계열을 추가한 뒤 기존 계열을 제거했습니다. 네 조합 모두 실제 SDK와 CanvasKit으로 저장·재열기, 오래된 캡처 거부, 적용별 실행 취소·다시 실행의 전체 바이트를 확인했습니다. Vanilla 브라우저에서도 두 축 예제의 막대 계열을 실제 메뉴에서 추가·삭제하고 저장 파일을 다시 열었습니다. 독립 OLE 검사에서 상대 꺾은선 계열의 값과 등록 PNG를 확인했습니다.

## 계열 이름 수정

차트 데이터 편집에서 현재 계열 하나를 선택해 이름을 수정합니다. Native가 지원하는 직접 OOXML 이름만 편집합니다. 현재 계열과 기존 이름을 확인하고 해당 텍스트만 바꿉니다. 범주·값·축·계열 순서를 보존하며 변경 후 등록 PNG를 다시 그립니다. 이름은 UTF-8 4096바이트까지 입력할 수 있고 빈 이름도 저장할 수 있습니다. 이름 수정은 숫자·범주 수정 및 계열 추가·삭제와 별도 적용합니다.

공유축과 보조축 HWP5 예제에서 실제 WASM을 통해 한글, XML 특수 문자, 리터럴 `_x0020_`과 이모지가 포함된 이름을 저장했습니다. 새로 열었을 때 수정 이름, 기존 데이터와 상대 계열을 검증했고, 실행 취소·다시 실행의 전체 파일 바이트를 대조했습니다. Vanilla 데모에서 같은 편집 경로와 이름·숫자 혼합 적용 거부를 확인했습니다. 배포 패키지의 CLI와 MCP는 동일한 변경에서 바이트가 같은 파일을 저장했고, 기존 이름이 일치하지 않으면 출력을 만들기 전에 거부했습니다.

## 현재 제품 연결

대상은 Native가 현재 문서에서 소유권과 원문을 다시 검증한 자체 생성기 템플릿과 일치하는 spec24 표준 2D 세로 묶은 막대 또는 표준 꺾은선 차트와, 위에서 명시한 자체 생성 차트 프로필이다. 읽어서 표시할 수 있는 모든 HWP5 차트가 편집 가능한 것은 아니다. 일반 본문 또는 아래 조건을 만족하는 표 셀에서 소유자, 원본 XML, 자원과 보호 조건을 모두 검증한다. 리터럴 편집은 값, 기존 범주 이름과 위에서 다룬 계열 이름을 수정하며 계열 수와 범주 수를 유지한다. 임의 스타일, 기재된 프로필 밖의 차트 종류와 조합, 크기나 위치 변경과 완전 재조판은 이 기능에 포함되지 않는다.

Core의 `createHwp5ChartDataEditor(editor)`는 현재 상태에서 `presentation()`, `targets()`, `capture(target)`, `current(capture)`, `apply(capture, edits)`를 제공한다. 실제 OffscreenCanvas painter가 있는 내장 Worker의 검증된 모듈과 private transport 관측, History protocol2, 현재 전체 HWP5 view와 실제 원본 소유자를 요구한다. capability boolean이나 직렬화한 State/lease만으로 승인하지 않는다. 모듈을 직접 compile하거나 위조한 상태는 거부한다. `presentation()`은 사용할 수 없으면 false와 사유를 반환하고, `targets()`와 `capture()`는 거부 오류를 낸다.

내장 Reader와 Worker는 같은 private read-source lifecycle을 사용한다. 문서나 변경 요청이 await에 들어가기 전에 이전 scope를 폐기하고, 검증된 새 응답으로만 현재 상태를 게시한다. mutation과 undo/redo의 Core revision 재예약은 정확한 요청 context와 새 publication에 묶는다. 저장 완료는 내용과 문서, operation/view가 같은 경우에만 관측을 상속한다. 변경 없음이나 예측 가능한 거부 뒤에는 검증된 unchanged 응답, 같은 요청 fence와 Native read binding의 정확한 재조회가 모두 맞을 때 새 scope를 발급한다. 이전 상태의 권한을 되살리지 않으며 redo를 실행해 복원하지 않는다.

Worker는 capture에 묶인 Native preview를 받아 실제 OffscreenCanvas와 공용 painter로 PNG를 만든다. preview, paint, blob, arrayBuffer의 비동기 단계와 commit 직전 현재성을 다시 확인한다. 공개 apply는 값과 범주 변경만 받으며 호출자 PNG, 임의 painter, trusted flag를 받지 않는다. 선택형 export와 portable wire 계약은 [ABI 문서](hwp5-chart-literal-edit-abi.md), 사용자 조작은 [데모 안내](../apps/docs/docs/guide/demo.md#hwp5-기존-차트-데이터-편집)를 따른다.

일반 in-process Reader는 실제 Worker painter가 없으면 같은 모듈과 파일을 읽더라도 차트 데이터 편집 capability가 비활성화될 수 있다. Reader의 비활성 결과로 Worker 데모의 qualification을 추정하지 않는다. 공개 `hwp5-chart-create.hwp`는 생성과 미리보기 예제로만 연결하며 위의 승인 입력과 동일 파일이 아니다. 공개 예제 자체의 Worker 편집 성공이나 공개 배포를 이 검증으로 주장하지 않는다. 실제 Worker에서 지원하는 2D 차트를 직접 만들고 저장해 다시 연 뒤 현재 편집 버튼의 활성 여부를 확인할 수 있다.

## Native 요청과 소유권

`src/hwp5/chart/literal_edit_request.zig`의 `Plan`은 Native가 검증한 `spec24_clustered_column_literals_v1` 또는 `spec24_standard_line_literals_v1` profile, 현재 `HistoryTicket`, 선택 소유자들의 전체 `ole_sites.Site`, physical ID, 자원 SHA256, 원본 XML SHA256과 리터럴 편집 목록을 받는다. `Session.hwp5ChartLiteralEditPreview`는 새 XML hash, 기존 PNG pixel 치수, 공통 chart display data와 `executionAuthority:false`를 반환한다. `Command.edit_chart_literals`는 같은 Plan과 명시 rendered PNG를 받는다. 요청 데이터는 호출 동안 빌리며 Session에 보관하지 않는다.

숫자 값은 `{series,category,expected,value}`, 범주 이름은 `{category,expected,value}`이다. series/category 수와 series 이름은 바꾸지 않는다. 범주 이름 하나는 모든 series의 대응 category leaf span으로 확장한다. 현재 literal 값과 expected가 다르면 거부한다. 논리 키 중복, 잘못된 인덱스와 숫자, 오래된 epoch·owner·자원·XML은 거부한다.

소유자는 최대128개, 리터럴 요청은 최대20480개, expected와 value의 합계는4MiB다. 숫자 문자열은 각각128바이트, 범주 문자열은 각각4096바이트다. 차트 shape 자체의 기존 series64/category4096/points16384/XML8MiB 한계도 유지한다. 문자열·누적 예산은 빼기 전에 검사하므로 overflow를 통한 초과 허용이 없다. 이 제한의 구조 검사는 실제 현재 소유권 증명과 별개다.

선택 소유자는 같은 물리 자원과 SHA를 가져야 한다. spec24/attributes1/꼬리 없음/비영 ordinal·instance ID만 허용한다. Native가 다시 얻은 전체 Site와 대조한다. 본문 최상위 문단 외에는 일반 셀이나 병합 셀의 인라인 차트 한 개에만 아래의 추가 검증을 적용한다. 같은 구역의 중복 instance ID는 거부한다. 기존 source protection과 모든 readable field span을 검사한다. 필드 속성 비트를 해석해 허용하거나 source/current unit을 UI anchor로 재해석하지 않는다. 잠금·배포·서명·변경 이력 등 기존 저장 불가 기능은 거부한다.

## XML·PNG·컨테이너 경계

소스 XML은 현행 own `chart_create_xml.create`의 2D clustered column 직렬화와 정확히 일치해야 한다. 해석된 모델을 재직렬화한 바이트 동등성으로 unknown 스타일·구조·외부 workbook·다른 profile을 거부한다. 변경은 기존 `chart_point_write`를 사용한 정확한 leaf span 교체다. 바꾼 XML도 같은 canonical profile을 다시 증명한다. 임의 기존 차트의 편집 지원을 주장하지 않는다.

내부 OLE는 size-prefix CFB의 `/OOXMLChartContents`와 `/\x02OlePres000` 두 스트림만 허용한다. 미지 스트림·storage·legacy Contents는 편집 대상에서 거부한다. 기존 PNG presentation header, PNG 구조·CRC,64..2048 치수와4M pixel cap을 검증한다. 변경에는 새 XML hash에 묶이고 기존 pixel 치수와 같은 명시 PNG가 필요하다. 값이 같은 no-op은 rendered가 없어야 하며 History 변경을 만들지 않는다. no-op에 PNG만 붙이는 요청은 거부한다.

hash와 CRC는 painter의 진위를 증명하지 않는다. 제품 연결은 Native preview를 실제 shared chart model painter에 전달하고 결과를 현재 Worker owner/epoch와 묶어야 한다. Native 테스트의 own64 PNG는 명시 transport 입력일 뿐 제품 기본 그림이나 실제 그림 내용의 증거가 아니다.

## 원자적 저장과 History

항상 그룹 단위 copy-on-write를 사용한다. 기존 DocInfo에 uncompressed BinData 행 하나를 추가하고 새로운 physical path 하나를 만든다. 선택한 소유자들의 tag84 payload에서 ordinal2바이트만 바꾸고, 원본 자원과 선택하지 않은 alias의 ordinal은 유지한다. 새 OLE는 기존 내부 컨테이너 메타데이터를 보존하며 XML과 PNG presentation만 교체한다. pending chart 자원과 원본 자원의 경로·ID 충돌을 함께 검사한다. pending entry 수128 제한을 유지한다.

선택 Section은 deep clone하며 문단·표·서식 등의 기존 semantic intent를 보존한다. source basis만 같은 크기로 수정한다. prospective State의 section/decoded/style-offset 배열은 독립 배열을 사용한다. 실제 Session save 경로에서 전체 HWP 초안을 만든 다음 fresh Source로 재열어 검증한다. DocInfo는 예상 append 결과와 정확히 같아야 하며 새 resource를 다시 읽어 ID와 bytes를 검사한다. 기존 directory metadata, 모든 비대상 stream, 원본 자원과 비선택 alias를 보존한다. 선택 Section도 저장 전 materialized Section에서 예상 ordinal만 바뀐 바이트와 비교한다.

모든 검증 후 Section과 `chart_resources`를 한 번 교환한다. 이 값들은 기존 History checkpoint deep clone/equality/restore에 포함되어 한 이벤트로 undo/redo된다. 실패는 게시 전에 반환한다. History 자체의 실패 rollback/epoch 규칙을 유지하며 유효 prior redo 보존은 별도 회귀 대상이다. 기본 save의 `LayoutReflowRequired` 정책을 바꾸지 않는다. Native 내부 초안 검증에는 기존 명시 `allow_stale_layout:true`를 사용하며 사용자 저장 동의는 위의 실제 저장 정책을 따른다.

## 실제 검증과 제한

소스 lifecycle/Core 회귀는 40/40, skip0이다. 공식 Core와 Vanilla JS, public 선언 및 runtime, gallery producer는 각각 exit0으로 종료했다. 동일 바이트 직접 compile과 unknown module을 거부하는 profile 시험은 2/2이다. normal package-name import를 사용한 실제 Native Reader 시험에서 두 번째 본문 편집, undo/redo, 저장 후 관측, fresh reopen과 검색, 예측 가능한 차트 거부 뒤의 동일 내용과 prior redo 보존이 통과했다. 최초 runtime 명부는 3/4이며 마지막 위조 상태 시험의 harness가 `targets()`의 정상 거부 예외 대신 빈 배열을 기대했다. 이를 보존하고 별도 단일 시험에서 presentation false, 정확한 targets 예외와 capture 거부를 1/1로 확인했다. 두 결과를 같은 cohort의 4/4로 바꾸지 않는다.

실제 전용 브라우저의 fresh load에서 차트를 더블클릭하고 **차트 데이터 편집**을 열었다. 기존 값 `20`을 `73`, 범주 `항목 2`를 `항목 2-N9`로 수정해 **변경 일괄 적용**을 한 번 눌렀다. Native revision은 `0 -> 1 -> undo 0 -> redo 1`이었다. Worker의 native OffscreenCanvas와 `renderHwp5ChartLiteralEditPreview`, `renderPreview`, `paintChartPreview` 실행을 각각 1회 관측했다. 함수 대체, caller PNG 또는 가짜 Canvas를 사용하지 않았다.

기본 저장은 `LayoutReflowRequired`로 거부되고 다운로드는 없었다. 사용자가 **줄 배치가 달라질 수 있는 HWP 저장 허용**을 직접 선택한 뒤 저장했다. 이는 기존 `save({ allowStaleLayout: true })` 정책이며 줄 배치를 재계산하는 옵션이 아니다. 내려받은 파일의 fresh reopen과 다시 연 데이터 grid에서 `10/73/40` 및 `항목 2-N9`를 확인했다. 원본 차트 크기나 임의 스타일 편집, 외부 한글 프로그램의 상호운용 완료로 확대하지 않는다.

공식 gallery manifest SHA256은 `4f0c35c2fa294abd664c399a5b764c44591058b50902dfa20f9356ec58258d08`, 실제 Worker SHA256은 `14db9bd7c967d4c1712c76f94722a1c4c71107c059049dc4462e22b98be96574`다. 승인 입력은 13,824바이트 SHA256 `681855503c0955301636bf938ab2678dcdec25a0201edb830964cd93b9e22fbf`, 저장 결과는 25,600바이트 SHA256 `18452e6f76a8c2eac726d836f11011295f58e2c3280a4e51022f3713c8708a24`다. binary를 문서 패치나 공개 fixture 목록에 추가하지 않는다.

Peirce의 별도 독립 raw oracle은 위의 승인 입력과 저장 결과에서 첫 positive 1회 PASS와 잘못된 값 `74`, 잘못된 이전 범주 `항목-N9`의 음성 2회 거부를 확인했다. 기대값은 저장 결과를 읽기 전의 Native capture와 trusted UI 입력 및 적용 전 초안에서 정했다. before만으로 physical2와 ordinal2를 계획했으며 원본 `BinData/BIN0001` 보존, 새 `BinData/BIN0002` COW, DocInfo append와 선택 OLE ordinal의 정확한 변경, 비대상 stream과 XML 나머지 바이트 보존을 확인했다. XML은 숫자와 범주의 두 구간만 변경됐고 PNG는 기존 267x160 치수와 CRC를 유지하면서 decoded pixels가 달라졌다. 이는 시각적 정확성, Runtime 권한, History, OOM 또는 외부 상호운용을 독립 raw 검사만으로 증명한다는 뜻이 아니다. apply request payload를 직접 관측했다고 주장하지 않는다. GUI undo/redo는 실제 화면과 Native 응답으로 확인했으며 각각의 별도 HWP 저장 파일을 만들었다고 주장하지 않는다. 실제 GUI의 apply는 한 번이고 두 번째 차트 apply는 이 cohort에 포함하지 않는다. 소유 browser/server는 전체 PG terminal과 세션 inactive, 포트 종료를 확인했고 source/dependencies/raw/WASM 및 gallery 전후 핀은 동일했다.

## 최초 Native 후보의 준비 기록

`src/hwp5_chart_literal_edit_probe.zig`는 synthetic own 입력만 사용하는 집중 Native 명부다. 데이터·범주 편집, multi-series 범주 확장, 중복·unknown XML 거부, 실제 파일 write/read/fresh reopen, pending와 재열기 원본, 단일 History와 전체 saved bytes undo/redo, 선택/그룹 COW, no-op·PNG-only·누락 PNG, stale owner/XML/PNG, exact/+1 요청 예산과 유효 prior redo를 준비한다. allocation-failure sweep은 별도 필터로 구분한다. 테스트를 준비했다는 사실은 실행 통과와 다르다.

검증 순서는 source fmt/AST와 정확한 diff 검사 → 별도 승인된 집중 Native → 실제 shared painter payload를 이용한 독립 raw oracle → 별도 optional ABI/JS/SDK/Worker → GUI/save/reopen이다. 최초 db614 후보에는 ABI export, schema, JS, SDK와 UI 변경이 없었다. 이후 연결과 실제 결과는 위의 현재 계약과 검증 문단을 따른다. 이 준비 명부 자체를 전체 Native, protection/field 음성 cohort 또는 전체 OOM sweep의 통과 증거로 사용하지 않는다. 실행 명령과 pin·슬롯 gate는 격리 패킷 `EXECUTION-PLAN.json`에서 관리하며 자동 실행하지 않는다.

## 일반 표 셀의 기존 데이터 편집

병합 셀은 [삽입과 같은 격자 검증](./hwp5-chart-create-ui.md#일반-셀과-병합-셀의-차트-삽입)을 통과해야 한다. 선택형 `hwp5_edit_cell_chart_data_version()`이 1이고 기존 데이터 편집을 지원할 때 표 셀 차트를 조회한다. 현재 구역, 문단, 셀 LIST, 표시 앵커와 원본 개체의 연결을 확인한다. 데이터 편집 가능 여부는 선택·삭제와 별도로 확인하며 제목이나 크기 변경에는 쓰지 않는다.

Native는 캡처와 변경 계획을 검증할 때 같은 위치의 차트로 원래 레코드를 복원할 수 있는지 임시 사본에서 확인한다. 셀 안과 표 바깥의 보호 조건, 현재 이력과 원본 바인딩도 확인한다. 한 번에 차트 하나만 편집한다. 다른 셀의 차트, 수식, 그림은 [같은 표의 개체 검사](./hwp5-chart-create-ui.md#같은-표의-다른-셀에-차트와-수식-삽입)를 거친다. 기존 값과 범주명, 좌표, 계열명을 변경할 수 있으며 계열명은 별도 요청으로 적용한다. 축 연결 변경은 차단한다. 셀 안에서는 같은 차원의 꺾은선과 영역 사이에만 종류 전환을 허용한다.

셀 차트의 계열·범주·점 추가와 삭제는 `hwp5_edit_cell_chart_structure_version()`이 1이고 해당 구조 편집기를 지원할 때 제공한다. 현재 리터럴 캡처로 시작하고, 미리보기와 적용 시점에 이력과 대상 하나, 셀의 원래 배치, 보호 구간, 리소스와 표시 크기를 다시 확인한다. 구조별 요청에서 원래 XML과 계열·범주·점의 식별자 및 최소 개수를 검증한다. 범주와 좌표 점은 서로 다른 편집 명령을 쓴다.

셀의 세로 막대·꺾은선 조합에서 별도 오른쪽 값 축의 기존 상한과 하한은 한 번에 변경한다. 셀 데이터 편집을 지원하고 `hwp5_edit_cell_chart_right_axis_version()`이 1이며 리터럴 편집 버전이 24 이상일 때 제공한다. 축 연결과 숫자의 원문을 확인하고 모든 꺾은선 값이 들어가는 유한한 오름차순 범위만 허용한다. 공유 축과 다른 차트의 범위 변경은 차단한다.

셀의 꺾은선·영역 차트 편집은 셀 데이터 편집을 지원하고 `hwp5_edit_cell_chart_line_area_version()`이 1이며 리터럴 편집 버전이 31 이상인 모듈에 한정한다. 2D·3D에서 표준·누적·100% 누적을 구별한다. 종류를 바꿀 때 그룹 방식을 유지하고, 그룹 방식을 바꿀 때 종류를 유지한다. 두 변경은 한 요청에 섞을 수 없다.

셀의 막대 방향은 `hwp5_edit_cell_chart_direction_version()`이 1이고 리터럴 편집 버전이 26 이상일 때 제공한다. 그룹 방식 변경을 지원하지 않는 이전 모듈에서는 표준 2D 묶은 막대의 가로·세로 방향만 바꿀 수 있다.

셀의 막대 그룹 방식은 방향 전환을 지원하면서 `hwp5_edit_cell_chart_bar_grouping_version()`이 1이고 리터럴 편집 버전이 30 이상인 모듈에서 제공한다. 원본 차트의 방향과 그룹 방식이 확인된 2D·3D 막대 12개 프로필에 한한다. 한 요청은 현재 값과 일치하는 `expected`를 포함한 `bar_direction` 또는 `bar_grouping` 한 건이다. 방향 전환 시 축 위치를 함께 변환하고 그룹 변경 시 본문과 동일한 규칙으로 겹치기 설정을 처리한다. 차원과 데이터, 셀 소유자와 차트 프레임은 유지한다. 복합 차트에는 적용하지 않는다.

표 셀의 제목 변경은 `hwp5_edit_cell_chart_title_version()`이 1이고 기존 제목 추가·삭제 기능이 확인된 경우에만 제공한다. 현재 제목은 직접 소유한 표준 한 줄이거나 명시적으로 없는 상태여야 한다. `chart_title`은 단독 요청으로 제출하며 현재 제목과 기대값이 다르면 거절한다. 추가는 기존 값이 `null`, 삭제는 새 값이 `null`이다. 셀의 위치와 차트 크기는 보존한다.

적용하면 기존 BinData를 보존하고 새 차트 자원을 추가한다. 표가 든 구역에서는 대상 OLE 레코드의 참조 번호만 바뀐다. 본문과 표, 다른 셀의 내용은 유지한다.

### 셀 안의 꺾은선·영역 편집 검증

빌드한 Core와 WASM으로 2D와 3D의 꺾은선·영역 차트에서 표준·누적·100% 누적 12가지 상태를 저장하고 다시 열었다. 두 계열 `[3, -2, 0]`과 `[4, 5, 0]`의 원문 및 인접 셀을 확인했다. 차원이 바뀌는 요청, 그룹 방식의 기댓값이 다른 요청, 종류와 그룹을 한꺼번에 바꾸는 요청, 변경 전의 캡처를 재사용하는 요청은 거부됐다. 새 선택 기능이 없는 이전 엔진에서도 이 두 설정을 변경할 수 없고 거부 전후의 저장 바이트가 같았다.

Chrome에서는 2×2 표의 첫 행 오른쪽 셀에 `앞😀`과 `뒤` 사이로 기본 꺾은선을 삽입했다. 영역으로 전환해 실행 취소·다시 실행과 재열기를 확인했고, PDF 한 쪽에서 값 10·20·30에 해당하는 두 영역과 범례를 각각 확인했다. 꺾은선으로 되돌린 뒤에는 CFB의 새 차트 스트림에서 원래 OOXML과 동일한 바이트 및 동일한 등록 PNG 픽셀을 확인했다. 원본 스트림을 유지하므로 문서 전체 바이트는 달라진다. 이어서 100% 누적으로 저장한 단일 계열은 세 값 모두 같은 높이로 표시됐다. 3D 사례는 Core와 엔진에서 검증했다.

### 셀 안의 조합 차트 오른쪽 값 축 검증

Chrome에서 2×2 표의 오른쪽 셀에 세로 막대와 꺾은선을 삽입하고 오른쪽 범위를 900–1700에서 800–1800으로 넓혔다. 저장 후 다시 열고 PDF를 내보냈다. 각 계열은 왼쪽의 10·20·30과 오른쪽의 1000·1500·1300을 유지했다. 그리기 기록에서 꺾은선 세 점의 높이는 플롯 위쪽을 기준으로 80%, 30%, 50%였다. PDF의 오른쪽 눈금과 막대·선의 픽셀을 확인했다.

독립적으로 읽은 CFB에서 새 차트의 OOXML은 오른쪽 두 경계만 달라졌고 기존 스트림을 유지했다. 원래 축 범위를 다시 적용했을 때 차트 XML과 등록 PNG 픽셀이 원본과 일치했다. 별도 축이 없는 경우와 이전 엔진에서는 편집을 거부하고 원래 저장 바이트를 유지했다. 기존 범위의 원문이 다르거나 꺾은선 일부가 잘리는 범위, 다른 변경을 섞은 요청도 거부했다.

### 셀 차트의 계열·범주·점 편집 검증

기존 엔진은 일반 표 셀에서 공유 축·별도 축 조합 차트의 계열과 범주, 분산형의 계열과 점을 조회할 때 `UnsupportedChartHost`를 반환했다. 새 엔진은 같은 셀에서 조회와 적용을 모두 허용하며, 이전 엔진에 연결한 편집기는 셀의 구조 변경 메뉴를 열지 않는다. 앵커의 예약 바이트, 컨트롤 오프셋, 변환 행렬, OLE 꼬리, LIST 보호, 너비 또는 인접 셀의 보호 정보가 다른 사본 7개는 조회를 거부했다. 거부한 문서의 이력과 저장 바이트는 유지됐다.

Native에서 다른 문단을 지정한 요청과 이전 이력의 요청을 거부했다. 빌드한 Core로 막대 차트 계열과 범주, 분산형과 거품형의 점을 각각 추가하고 삭제했다. 매 단계에서 저장, 실행 취소·다시 실행의 바이트, 재열기와 이웃 셀의 텍스트를 확인했다. 공유 축과 별도 오른쪽 축 조합 차트에서는 꺾은선 계열을 추가한 뒤 전체 계열에 범주를 추가했다.

Chrome에서 2×2 표의 첫 행 오른쪽 셀에 들어 있는 차트를 선택해 다음 세 가지를 따로 적용했다. 변경을 저장해 다시 열고 PDF에서 데이터 위치와 실제 픽셀, 문서에 포함된 JPEG와의 일치를 확인했다. 저장 파일을 새로 열어 추가한 항목을 삭제하고 다시 저장했다.

- 두 축 조합 차트에 범주 ‘넷’을 추가했다. 네 번째 막대가 40, 오른쪽 축의 네 번째 점이 1100이었다.
- 세로 막대에 15·30·45로 구성된 ‘비교’ 계열을 추가했다. 기존 10·20·30과 구분된 막대 여섯 개를 확인했다.
- 분산형에 점 (7, 10)을 추가했다. 플롯의 경계까지 확인한 결과 점이 세 개에서 네 개로 늘고 삭제 후 세 개로 돌아왔다.

독립적으로 읽은 CFB에서 기존 스트림은 유지됐고 본문 구역은 대상 OLE의 참조 번호만 달라졌다. 세 예제 모두 삭제 후 차트 XML은 처음과 바이트가 같았다. 범주와 계열 예제는 등록 PNG의 픽셀도 복원됐다. 분산형의 최초 입력은 테스트용 검은 PNG를 사용했으므로 PNG 간 동일성은 주장하지 않는다. 실제 편집기에서 삭제 전후 저장한 PNG의 점 개수와 재열기 후 세 점의 위치를 별도로 검증했다.
