# HWPX 본문 수식 원문·script 검사

절대 크기 수식의 표시용 `inline_margins`와 두 형식의 공통 검증 조건은 [글자처럼 놓인 수식의 가로 여백](hwp5-equation-rendering.md#글자처럼-놓인-수식의-가로-여백)에서 관리합니다.

`src/hwpx/equation.zig`는 구조 검사에서 선택한 2011 section 트리의 `hp:run` 직접 자식 `hp:equation`만 순서대로 검사합니다. `Document.inspectEquations()`는 트리를 임시로 읽어 보고서를 독립 소유하고, `XmlTrees.inspectEquations()`는 이미 읽은 트리를 재사용합니다. `Document.inspectKnown()`도 같은 검사기를 사용합니다. `Report.deinit()`은 내부 arena와 모든 수식 원문·필드·script 문자열을 해제합니다. 호출자가 문서·ZIP 바이트·XML 트리를 먼저 해제해도 보고서는 유효합니다.

[인라인 수식 출력](host-print.md)에서는 본문 run의 직접 자식 중 문단 기준 왼쪽 위, 양축 오프셋 0, 절대 크기, 바깥 여백 56·56·0·0인 배치를 추가로 인식합니다. 이때 `treatAsChar`가 참이고 `affectLSpacing`이 거짓이며 캡션이 없어야 합니다. 원문과 스타일은 그대로 보존하며 SDK의 기본 위치 조회에는 출력용 표시를 추가하지 않습니다.

삽입기가 본문에 만든 수식은 문단 기준 왼쪽 위, 줄 간격에 반영하는 인라인 배치, 양축 오프셋과 네 여백 0을 함께 검사합니다. 크기와 기본 단위는 양의 32비트 부호 있는 정수 범위이며 기준선은 1~100, 겹침 순서는 0입니다. `Equation Version 60`과 `HYhwpEQ`, 글자 모드에 적용합니다. 두 배치 모두 `textColor`에는 `#RRGGBB` 형식을 허용합니다. 색상의 여섯 자리만 편집하면 수식의 인라인 배치 자격이 유지됩니다. 도형 설명이나 캡션이 붙거나 알려진 속성이 빠진 경우 인쇄를 승인하지 않습니다. 작성기가 저장하는 XML과 기존 SDK 조회의 기본 필드는 유지합니다.

셀에 삽입한 수식은 본문 수식과 별도로 검사합니다. 구역의 본문 문단에서 직접 시작하는 표의 행, 셀, 목록, 문단과 실행 구간을 순서대로 따라갑니다. 목록의 양방향 연결과 본문·번호 참조가 모두 명시적으로 0이어야 합니다. 이 경로에서는 삽입기가 만든 줄 간격 반영 배치만 인정합니다. 기존 본문용 `inline_print_source`는 거짓으로 유지합니다.

Reader가 `includeCellInlinePrintSource`를 요청하면 `equationSites`에서 `cell_inline_print_source`의 `table_node`와 `list_node`를 읽습니다. 기본 조회에는 이 항목이 없습니다. 구형 엔진에서 해당 근거를 제공하지 않으면 셀 수식의 인쇄를 허용하지 않습니다. 이 조회 결과만으로는 편집할 수 없습니다.

[병합 셀의 PDF 출력](host-print.md)은 원본 표의 모든 행·열과 실제 페이지의 셀 경계가 일치할 때 지원합니다. 병합된 셀의 안쪽 여백을 뺀 영역과 수식의 배치 상자, 각 글자와 분수선의 실제 경계를 대조합니다. 편집 시에는 현재 화면 위치와 문서의 보호 설정을 별도로 검사합니다.

## 표 셀 수식의 선택과 변경

Canvas는 수식이 그려진 행의 표와 목록 번호, 페이지와 단, 문자 위치를 현재 문단과 대조합니다. 줄바꿈을 허용한 가로쓰기 셀에서 수식의 영역이 셀 안에 들어갈 때 선택할 수 있습니다. 가로·세로·양방향으로 병합한 셀은 표의 모든 원본 셀과 현재 화면의 사각형이 같은 페이지와 단에서 일치해야 합니다. 수식의 선택 영역은 병합된 셀의 안쪽 여백을 제외한 범위로 제한합니다. 여러 문단이 있으면 원본 목록의 직접 자식이 모두 문단인지 검사하고 화면에 표시된 문단의 순서와 셀 주소를 대조합니다. 반복 머리행, 분할된 셀, 잘린 행과 변환된 행은 제외합니다.

색상 변경과 삭제는 같은 원본 검사 절차를 거칩니다. 엔진이 표의 전체 격자, 셀 보호, 표 잠금과 크기 보호, 상위 요소의 잠금, 필드와 참조를 검사합니다. 문서가 저장될 때는 수식 ID와 XML 원문뿐 아니라 문단까지 이어지는 표·행·셀·목록의 순서와 셀 주소, 셀이 차지하는 행과 열의 개수도 다시 대조합니다. 선택 이후 문서가 변경되면 새로 대상을 확인해야 합니다.

색상 변경은 선택한 수식의 RGB 여섯 자리를 바꿉니다. 삭제는 수식 요소와 해당 셀 문단 및 표를 담은 본문 문단의 검증된 줄 배치 정보만 제거합니다. 주변 텍스트와 다른 문단의 줄 배치 정보는 유지합니다. 두 명령 모두 실행 취소와 다시 실행을 지원합니다.

삽입기로 만든 문서의 XML에서 병합 범위와 셀 크기를 조정한 검증 자료를 사용했습니다. Chrome에서 2행 2열을 합친 셀과 차트 아래의 가로 병합 셀에 들어 있는 분수를 각각 선택해 색을 바꾸고 저장했습니다. 다시 열어 삭제한 뒤 두 명령의 실행 취소와 다시 실행 결과를 저장 파일 단위로 확인했습니다. 줄 배치 캐시가 없는 이 문서들에서 색상 변경은 RGB 여섯 자리, 삭제는 수식 요소만 바꿨습니다. PDF에서는 분자·분모와 분수선에 선택한 색이 적용됐고 차트 영역이 보존됐습니다.

## 수식 원문 편집과 보호

수식 원문을 변경할 때는 수식과 조상의 잠금, 수식 및 표의 크기 보호, 중첩 표를 포함한 모든 상위 셀의 보호를 확인합니다. 셀의 `protect` 값이 없으면 `UnsupportedInlineObjectOwner`, 보호된 경우에는 `ProtectedEquationScriptOwner`를 반환합니다. 원문 조회와 같은 값의 재입력은 허용합니다.

세션은 변경값을 등록하기 전에 검사하고, XML을 만들 때도 현재 수식의 위치에서 다시 검사합니다. 거부 시 원문과 실행 취소 기록은 유지됩니다. 이 검사는 수식 원문 변경에만 적용되며 셀의 병합이나 배치에 관한 삭제 조건과는 별개입니다.

원문을 편집한 뒤 새로 선택한 수식은 같은 세션에서 색상을 바꾸거나 삭제할 수 있습니다. 저장에 사용할 원문 교체 범위를 원본 수식 안에 한정하고, 해당 교체를 적용한 전체 수식 XML을 실제 저장 시점의 요소와 바이트 단위로 대조합니다. 앞서 선택한 수식의 편집 권한은 재사용하지 않습니다.

[한컴 공개 OWPML 모델의 EquationType](https://github.com/hancom-io/hwpx-owpml-model/blob/1453388472c703a4b299a0834f425cdac16644b9/OWPML/Class/Para/EquationType.cpp)은 공통 도형 자식 `sz`, `pos`, `outMargin`, `caption`, `shapeComment`, `parameterset`, `metaTag`와 직접 `script`, 전용 속성 `version`, `baseLine`, `textColor`, `baseUnit`, `lineMode`, `font`를 구분합니다. [AbstractShapeObjectType](https://github.com/hancom-io/hwpx-owpml-model/blob/1453388472c703a4b299a0834f425cdac16644b9/OWPML/Class/Para/AbstractShapeObjectType.cpp)은 상속 속성 일곱 개를, [Script 타입](https://github.com/hancom-io/hwpx-owpml-model/blob/1453388472c703a4b299a0834f425cdac16644b9/OWPML/Class/Para/script.h)은 문자열 값 객체를 정의합니다. 이 코드는 해당 모델의 구현을 복사하지 않고 XML 원문을 관측합니다.

## 반환 계약

공통 도형 자식의 소유 필드와 진단은 [수식 도형 자식·필드](hwpx-equation-shapes.md)가 별도 계약을 소유합니다. 아래 기타 자식 개수의 기존 의미는 유지합니다.

- 각 수식은 section 순번·요소/부모 run 인덱스, 정확한 수식 요소 XML 조각, 여섯 전용 속성의 부재/빈 값/정규화된 UTF-8 값, 직접 script의 시작 인덱스·개수, 기타 직접 자식 개수를 보존합니다. XML 조각은 조상에 선언된 namespace를 따로 복제하지 않으므로 독립 XML 문서라고 주장하지 않습니다.
- 각 직접 script는 수식과 요소 인덱스 및 문자 참조·CDATA를 정규화한 직접 문자 내용을 소유합니다. 빈 script와 중복 script를 버리지 않고 구분합니다. 직접 script에 하위 요소가 있으면 `InvalidEquationScriptChild`로 거부합니다. 이는 수식 문법 검사나 수식 렌더링이 아닙니다.
- 공통 도형 속성 일곱 개는 `shape_xml_fields.zig`의 기존 어휘 검사·집계를 재사용하며 값 자체는 수식 XML 원문에 남습니다. 전용 `baseLine`·`baseUnit`은 unsigned32를 검사하고, `textColor`의 여섯 자리 16진수 어휘는 브러시와 같은 `xml_values.zig`를 사용합니다. 모르는 `lineMode`·`#RRGGBB`가 아닌 `textColor`, 모르는 직접 자식·속성, script 부재/중복, run 밖 수식은 별도 진단합니다. 미지 값을 임의 기본값으로 치환하지 않습니다.
- 기본 상한은 수식·script 각각 100,000개, 기타 직접 자식 1,000,000개, 단일 속성 해독 4 KiB, 단일 script 정규화 1 MiB, 복제한 원문·속성·script 바이트 합계 128 MiB입니다. `max_owned_bytes`는 이 복제 바이트의 상한이며 배열·해시맵·arena 메타데이터의 실제 할당량 상한은 아닙니다. XML 트리 자체는 별도 `XmlTreesOptions`가 제한합니다.

## 검증과 남은 범위

합성 테스트는 XML 원문·CDATA/문자 참조, 기본 namespace와 두 UTF-16 바이트 순서, 속성 부재/빈 값, 상속 필드, namespace/부모 위장, 중복/누락 script, 숫자 경계, 모든 할당 실패, 독립 수명 및 패키지/known 호출을 검사합니다. 최초 독립 ZIP/ElementTree oracle은 각 실파일의 section 순번·여섯 속성의 부재/값·직접 script 문자열과 순서·기타 직접 자식 개수를 SHA-256으로, 추가 속성은 개수로 비교했습니다. 이후 확장한 도형 자식의 종류·위치·필드 대조는 [별도 검증 계약](hwpx-equation-shapes.md)이 소유합니다. 재현 명령은 [개발·검증 명령](development-commands.md)에 둡니다.

로컬 두 corpus의 `.hwpx` 484개 중 ZIP 종료 레코드 거부 6개와 암호화 2개를 분리한 476개/section 544개를 ReleaseFast Zig 조사와 독립 Python 조사로 대조했습니다. 수식이 있는 문서 28개에서 run 직접 수식 23,236개, 직접 script 23,236개, 정규화 UTF-8 script 429,953바이트가 파일별로 일치했습니다. 직접 기타 자식 69,819개, 추가 속성 0개, script 부재/중복 0개도 일치했습니다. Zig 조사기는 파일마다 2 GiB 한도를 가진 별도 디버그 할당자로 검사하고 반환 후 요청 메모리 0바이트를 확인합니다. 이 corpus의 script 문자 수와 UTF-8 바이트 수는 다르며, 바이트 수를 글자 수로 보고하지 않습니다. 비준수 XML·다른 OWPML 버전 및 수식 문법의 올바름은 이 대조로 증명하지 않습니다.

최초 script 구현 단계의 전체 Debug `zig build test --summary all`은 2,561/2,561, 수식 집중 테스트는 Debug·ReleaseSafe·ReleaseFast에서 각각 8/8, `zig build -Doptimize=ReleaseSafe`와 `zig fmt --check build.zig src`도 통과했습니다. `inspectKnown`의 선택 실파일 8개 shard도 별도 ReleaseFast 프로세스로 모두 통과했으며, 이 실행은 기본 전체 테스트에 포함되지 않습니다. 후속 표 검사 실패 시 수식 보고서의 메모리 회수도 합성 테스트의 디버그 할당 회계에서 0바이트로 확인했습니다.

최초 단계는 직접 script 문자열의 보존을 증명했고, 이후 [공통 도형 자식·필드](hwpx-equation-shapes.md)의 원값 검사가 추가됐습니다. script 문법·수식 의미, `sz`/`pos`/여백/색상 적용, 글꼴 연결, 조건부 분기의 활성 선택, 중첩 도형 의미, 마스터페이지 수식, 편집·저장·무손실 왕복 및 2011 이외 OWPML namespace는 남아 있습니다. `inspectKnown()` 성공이나 raw XML 보존만으로 전체 HWPX 문서가 유효하거나 완전하게 해석됐다고 판정하지 않습니다.

2026-09-27 재검증: 한컴 고정 버전 EquationType의 일곱 공통 자식·직접 `script` 및 전용 속성과 현재 `equation.zig`의 run 직접 선택·소유 경계를 대조했습니다. `HWPX equation` 필터는 Debug·ReleaseSafe·ReleaseFast 각각 24/24, 독립 오라클의 일반·`-O` 변이 자체검사는 각각 통과했습니다. 전체 파일별 대조는 허용 476개·ZIP 거부 6개·암호화 2개, section 544개·수식/script 각각 23,236개·script UTF-8 429,953바이트·도형 자식 69,819개로 일치했습니다. 앞서 같은 제품 코드에서 통과한 known-inspections 8개 shard는 이번에 다시 실행하지 않았습니다. 수식 문법·렌더링·저장은 이 결과로 검증되지 않습니다.
