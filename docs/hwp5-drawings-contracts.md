# HWP5 그리기·개체 계약

[모듈 인덱스](hwp5-modules.md) · [과거 공통 기록](hwp5-foundation.md)

이 문서는 해당 주제의 현재 책임·소유권·미지원 경계를 소유합니다. 계약과 새 검증 결과는 해당 주제에서 관리하고, 내용이 커지면 별도 문서로 분리하여 연결합니다.

- [동영상 레코드 조사·연결 경계](hwp5-video-evidence.md)는 집계 순서의 편향 수정과 실제 표본 조사, 문서 검사 미연결 범위를 관리합니다.
- [OLE 참조 ID 대응 증거](hwp5-ole-reference-evidence.md)는 HWP/HWPX 짝의 내부 XML 대조와 순번·저장 ID의 미확정 범위를 관리합니다.

- `equation.zig`는 EQEDIT 전용 payload이며 eqed의 object_common 헤더를 중복 소비하지 않습니다. 관측 version_only/with_font 배치는 명시적이고 baseline 뒤 미지 u16을 보존합니다. counted UTF-16은 utf16_string을 공유하며 폰트 부재/null과 빈 문자열을 구분합니다. `equation_validation.zig`는 Tree의 직접 부모/서브트리 경계로 eqed당 EQEDIT 하나와 고아·중복·누락을 검사합니다. 문서 equation_layout 기본값은 version_only이고 이후 폰트 바이트는 extra입니다. 수식 언어 실행/조판은 별도입니다.

- `ole.zig`는 SHAPE_COMPONENT_OLE의 spec24/observed26 payload를 명시적으로 구분합니다. 속성은 각각 u16/u32이지만 BinData ID는 두 배치 모두 u16이며 테두리 색을 ID에 섞지 않습니다. `ole_validation.zig`는 첫 ID가 $ole인 SHAPE_COMPONENT의 직접 payload 한 개를 검증합니다. `owned_record.find`는 수식/OLE가 공유하는 직접 자식 검색 SSOT입니다. 문서 ole_layout 기본값은 observed26이고 `ole_references` 기본값은 uninspected라 pending_references로 남습니다. 명시적 observed_ordinal 정책에서는 양수 ID의 DocInfo 항목 범위만 검사하며 ID 0과 실제 저장 경로·내부 콘텐츠 의미는 미확정입니다([OLE 참조 계약](hwp5-ole-reference-evidence.md)). 별도 [BinData OLE 선택 검사](hwp5-ole-binaries.md)도 본문 ID와 저장 대상의 완전한 의미 연결은 아닙니다. 상위 도형의 전체 계층/기하 의미나 외부 링크·임베디드 프로그램 실행은 검사하지 않습니다.

- `shape_component.zig`는 명시적 single_id/double_id와 42바이트 구성요소 필드를 소유합니다. 동일한 인접 DWORD를 보고 ID 개수를 추정하지 않습니다. `rendering.zig`는 translation 및 scale/rotation 쌍을 소유하고 binary.record_array로 96바이트 쌍의 borrowed 접근을 공유합니다. `shape_validation.zig`는 gso의 직접 구성요소 하나와 $con 아래 그룹 구성요소를 검증하며 부모에 따라 ID 배치를 선택합니다. 이중 ID 불일치·미지 비트·비유한 행렬 값은 별도 진단입니다. 문서 검사에 연결했지만 종류별 꼬리·행렬 합성·조판 의미는 아직 남았습니다.

- `shape_border.zig`는 명시적 spec11/observed13 선 두께 배치와 원문 꼬리를 소유합니다. `line_attributes.zig`는 표 87 비트 view의 SSOT이며 OLE의 borderAttributes도 공유합니다. 예약값·색상 상위 비트·signed 두께를 정규화하지 않습니다. 테두리는 선택된 drawing_style 검사를 통해 문서에 연결합니다.

- `drawing_style.zig`는 관측 테두리→기존 Fill→종류별 alpha→그림자 배치를 조립합니다. Fill의 기본 파서를 복제하지 않습니다. `docinfo/fill_alpha.zig`는 pattern/gradient/image 순서의 선택 원시 바이트, `shadow.zig`는 16바이트 관측 블록을 소유합니다. 미지 Fill 비트가 있으면 뒤 위치를 추정하지 않고 unknown tail로 남깁니다.

- `drawing_style_validation.Report.add`는 그리기 종류 선택과 스타일 진단을 담당합니다. shape_validation.inspectDetailed가 이미 파싱한 Component를 전달하므로 계층/Rendering/ID 배치를 다시 계산하지 않습니다. document.drawing_style=null은 supported 중 unselected로 보고하며 완료로 세지 않습니다. 명시적 옵션을 주면 해당 배치의 오류가 문서/CFB까지 전파됩니다. 활성 이미지 채우기는 reference_rules.one_based와 DocInfo 실측 BinData 수로 범위를 검사하며 image_references에 집계합니다. 미지 Fill/미선택/다른 종류는 이미지 참조 완료로 세지 않으며 조판 의미는 별도입니다.

- `drawing_style.Style.parseWithTail`은 fill_only/alpha_shadow 배치를 호출자가 명시적으로 선택합니다. fill_only의 꼬리는 raw slice이며 alpha/그림자를 0으로 만들지 않습니다. 기존 parse는 alpha_shadow를 유지하고 짧은 입력에 자동 fallback하지 않습니다. 실제 5.0.0.6/5.0.1.7의 fill_only 표본은 검증했으나 전환 버전이나 문서 자동 선택 규칙은 아직 확정하지 않았습니다.

- `drawing_metadata.zig`는 관측 instance_id(u32)/reserved(u8)/shadow_alpha(u8)의 6바이트를 원자적으로 읽습니다. 명시적 alpha_shadow_metadata 배치에서만 해석하고 기존 alpha_shadow에서는 metadata=null과 전체 extra를 유지합니다. 기존 필드명 `reserved`와 원시 값은 유지합니다. 이 배치에서만 `lineAlpha()`로 해당 바이트를 읽어 선의 투명도를 내보냅니다. 채우기 투명도는 그림자 정보 앞에 있고 선과 그림자의 투명도는 instance ID 뒤에 차례로 옵니다. [Mac 뷰어에서 개별 효과를 바꾼 대조 결과](hwpx-to-hwp.md#2026-12-30-양방향-변환과-한컴-인쇄-검증)를 근거로 하며 다른 배치와 instance ID의 전역 유일성으로 확대하지 않습니다.

- `shape_line.zig`는 일반 선의 태그 78 payload(표 92)를 소유합니다. 네 signed 좌표와 u16 속성 원값을 보존하며, 후반부를 속성에 합치거나 bool로 축소하지 않습니다. `line_validation`은 태그 78의 $lin/$col 소유권 분기를 한곳에서 처리하고 owned_record.find로 직접 자식 한 개와 고아/누락/중복을 검사하며 문서/CFB에 연결됩니다. payload 길이로 종류를 추정하지 않습니다. 비boolean 일반 선 속성은 오류가 아닌 원값 진단입니다.

- `shape_connector.zig`는 $col의 관측 태그 78 payload를 일반 선과 분리합니다. Point와 record_array를 공유하며 40바이트 헤더/10바이트 제어점 배열/미지 extra를 보존합니다. 종류 u32와 대상 ID·인덱스 원값을 축소하지 않고 개수는 남은 바이트로 검사한 뒤 곱합니다. 잘린 배열의 개수를 줄이거나 0으로 보충하지 않습니다. line_validation에서 문서에 연결하며 connectors/control_points/unknown_connector_kinds를 집계합니다. extra_bytes는 일반 선과 연결선의 미지 꼬리 합계입니다. pending_subject_slots는 ID 0도 포함한 두 끝의 미검증 슬롯 수이며 대상 개체 참조·조판 검증을 뜻하지 않습니다.

- `group_info.zig`는 표 121의 u16 개수/u32 자식 컨트롤 ID 배열과 명시적 ids_only/with_instance 배치를 소유합니다. record_array로 원본 ID 순서·중복·미지 값을 보존하며 instance 부재와 0을 구분합니다. 실제 $con은 Component의 Rendering 뒤 extra에 이 정보를 담고 있으며 태그 86을 무조건 요구하지 않습니다. `group_validation.Report.add`는 shape_validation이 이미 파싱한 Component를 받아 ids_only 목록과 Tree의 직접 자식 개수/ID 순서를 대조하고 문서에 연결합니다. 자손을 직접 자식으로 세지 않고 개수 오류를 ID 불일치보다 우선합니다. shape_groups는 groups/children/empty_groups/extra_bytes이며 선택하지 않은 instance 등 꼬리는 extra로 남습니다. instance 전역 의미·별도 태그 86 배치는 아직 별도입니다.

- `video_data.zig`는 표 123~126의 로컬/웹 동영상 payload 코어입니다. 로컬의 두 u16 ID와 extra, 웹의 raw UTF-16/썸네일 ID를 보존합니다. WebLayout.specified_remainder는 명세의 나머지 payload 배치이고 explicit_units는 호출자가 별도로 아는 길이이며 새로운 길이 접두사 형식이 아닙니다. 길이 없는 배치의 짝수 잘림/꼬리 모호성을 숨기지 않습니다. utf16_string.readUnits를 counted 문자열과 공유하며 고립 서로게이트·NUL을 치환하지 않습니다. 실제 동영상 표본·문서 소유권·BinData 연결은 미검증이고 웹 태그/URL을 실행하거나 외부 파일에 접근하지 않습니다.

- `shape_rectangle.zig`는 태그 79의 round_rate와 네 꼭짓점을 소유합니다. specified_axes/observed_points를 명시적으로 선택하며 대칭 좌표나 길이로 추정하지 않습니다. `shape_point.Point.read`는 signed XY 읽기를 일반 선과 공유하고 실패 시 커서를 보존합니다. `rectangle_validation`은 owned_record.find로 $rec의 직접 자식 한 개와 고아/누락/중복을 검사하며 문서 rectangle_layout 기본값은 observed_points입니다. round_rate>100은 원문을 보존하는 진단이며 조판 유효성 오류로 강제하지 않습니다.

- `shape_ellipse.zig`는 태그 80의 속성과 center/axis1/axis2/start1/end1/start2/end2를 소유하고 Point.read를 공유합니다. bit 0/1/2~9 view와 unknownBits를 제공하되 원시 u32·모든 signed 좌표를 보존합니다. isArc=false여도 시작/끝 좌표를 지우지 않습니다. `ellipse_validation`은 $ell의 직접 자식 한 개와 고아/누락/중복을 문서에서 검사합니다. `owned_record.componentChild`를 사각형과 공유하며 좌표/속성 해석을 복제하지 않습니다. arcs/interval_updates는 독립 비트 진단이며 조판 의미 검증이 아닙니다. 닫힌 타원의 점 조회는 단독 도형과 소유권을 확인한 그룹 자식을 포함합니다. 그룹 자식의 `owner_node`는 직계 그룹 컴포넌트이며 형제 타원이 공유할 수 있습니다. 각 타원의 컴포넌트·타원 레코드 번호는 서로 달라야 합니다. 조회는 자식의 affine 변환을 적용한 점을 반환하며 Canvas는 최상위 그룹의 배치 원점을 더합니다.

- `shape_arc.zig`는 태그 81의 명시적 specified_u32(28바이트)/reference_u8(25바이트) 배치를 구분합니다. Header tagged union으로 속성/종류 필드의 원시 폭을 보존하고 세 Point와 extra를 빌립니다. 명세 표 참조의 불일치를 타원 비트 규칙으로 추정 보정하지 않습니다. `arc_validation`은 owned_record.componentChild로 직접 소유권·누락·중복·고아를 항상 검사합니다. 문서 arc_layout 기본값 null은 unselected/원문 길이로 보고하며 parsed로 세지 않습니다. 명시적 배치 선택 시 잘림이 문서/CFB까지 전파됩니다. 실제 호 표본·조판 검증은 아직 없습니다.

- `shape_polygon.zig`는 태그 82의 specified_i16_axes/observed_i32_points 개수·좌표 배치를 명시적으로 구분합니다. 음수 개수는 오류이며 입력에 맞춰 clamp하지 않습니다. `shape_points.Points`는 사각형과 공유하는 borrowed XY 배열·축별 배열 view이며 Reader/record_array/Point.read를 재사용합니다. 개수는 남은 바이트로 나눈 한도와 비교한 뒤 곱하며 읽기 실패 시 커서를 유지합니다. 0/1/2점·반복점·원문 순서와 extra를 보존하고 최소 3점/닫힘/꼬리 4바이트를 임의로 강제하지 않습니다. `polygon_validation`은 공통 owned_record.componentChild로 직접 소유권·누락·중복·고아를 문서에서 검사합니다. 문서 polygon_layout 기본값은 실제 짝 대조한 observed_i32_points이며 short_point_sets는 3점 미만의 개수 진단이지 조판 오류가 아닙니다.

- `shape_curve.zig`는 태그 83의 점 배열·구간 종류·extra를 소유합니다. 다각형과 CountedLayout/Points.readCounted를 공유하며 signed 개수·배치·음수 검사를 복제하지 않습니다. 0/1점은 인접 구간이 없고 n>=2는 n-1개의 구간 바이트가 필요합니다. 알려지지 않은 종류도 u8로 보존하며 잘린 필드를 0으로 채우지 않습니다. 실제 곡선 꼬리 4바이트의 의미는 미확정이고 원문 extra로 보존합니다. `curve_validation`은 공통 owned_record.componentChild로 직접 소유권·누락·중복·고아를 문서/CFB에서 검사합니다. 문서 curve_layout 기본값은 실제 짝 대조한 observed_i32_points이며 short_point_sets/unknown_segments는 원값 진단입니다. 곡선 보간·닫힘·조판 의미는 별도입니다. 그룹 내에서 선분만 있는 경로는 원본 점을 연결하고, 곡선 구간만 있는 경로는 원본 점을 통과하는 보간 미리보기를 사용합니다. 원본 한글의 보간식과 동치인지는 확인하지 않았습니다. 열린 경로의 그룹 선택은 실제 그린 선을 사용합니다. 섞인 구간을 포함한 구조적으로 유효한 그룹은 다른 구성원으로 선택해 삭제할 수 있습니다.

- `shape_picture.zig`는 태그 85의 테두리·4점·자르기·안쪽 여백·그림 정보와 선택 고정 확장을 소유합니다. Points.read/Picture.read/line_attributes를 공유하며 좌표 배치는 separate_axes/interleaved, prefix는 base73/with_opacity74/with_instance78을 명시적으로 선택합니다. 부재는 null이며 길이/버전으로 자동 전환하거나 잘린 값을 0으로 채우지 않습니다. 실제 밝기/명암 비영 값은 짝 HWPX로 검증했고 미지 effect/꼬리는 보존합니다. 그림 효과·추가 크기/투명도는 별도 picture_tail 코어로 해석합니다. BinData 항목 범위는 picture_validation에서 검사하며 이미지 내용·외부 링크 검증은 별도입니다.

- `picture_validation.zig`는 owned_record.componentChild로 $pic의 직접 태그 85 한 개·누락·중복·고아를 검사하고 문서에 연결합니다. 기본 Options는 interleaved/base73/tail=null이며 선택하지 않은 꼬리는 extra_bytes로 남깁니다. tail 선택은 with_instance78 prefix를 요구하며 옵션 검증 규칙을 공유합니다. 선택한 확장의 오류는 문서/CFB까지 전파합니다. DocInfo 개수가 없으면 pending_references, 있으면 공통 optional_one_based 규칙으로 ordinal_references/absent_references를 구분하고 범위 초과를 거부합니다. 그림 ID 0의 부재를 다른 활성 이미지 채우기 규칙으로 일반화하지 않습니다. ordinal은 항목 범위 검증이지 이미지 디코딩/외부 링크/스트림 해결 완료가 아닙니다. parsed_tails/additional_properties/alpha_values는 명시적으로 읽은 단계의 개수입니다.

- `picture_color_effect.zig`는 표 114~115의 signed 종류/float 원시 비트와 알려진 종류 view를 소유합니다. `picture_color.zig`는 관측 type 0의 4바이트 색상 값과 counted 효과 배열을 원자적으로 읽으며 record_array를 공유합니다. 미지 종류·NaN·음의 0은 보존하고 배열 개수는 남은 바이트 한도와 비교한 뒤 곱합니다. 미확정 색상 타입은 UnsupportedPictureColorType이며 실패 시 커서를 유지합니다. RGB/CMYK 등의 타입 번호·채널 의미나 효과 조판을 임의 추정하지 않습니다.

- `picture_effect_fields.zig`는 그림자 44/네온 8/반사 56바이트의 이름 있는 고정 필드를 소유하며 float는 원시 u32 비트로 보존합니다. `picture_effects.zig`는 flags의 그림자→네온→soft edge→반사 순서와 optional 블록 조립을 소유하고 색상은 picture_color를 재사용합니다. 표 112의 53바이트 총길이를 필드 합계 56바이트 대신 쓰지 않습니다. 미지 효과 비트/색상 타입은 명시적 오류이며 중간 실패도 호출자의 커서를 유지합니다. 확장 크기·투명도나 그림 payload 배치를 자동 선택하지 않습니다.

- `picture_additional.zig`는 최초 이미지 크기 u32 두 개와 선택 INT8 투명도를 소유합니다. dimensions8/with_alpha9를 명시적으로 선택하며 null과 0·-1을 구분합니다. alphaByte는 같은 비트의 unsigned view이지 백분율 변환이 아닙니다. `picture_tail.zig`는 명시적 instance-id prefix 이후의 Effects→선택 Additional 조립을 소유하고 두 읽기 전체의 커서를 원자적으로 갱신합니다. 효과가 가변 길이인데 마지막 바이트나 고정 offset에서 크기/투명도를 추정하지 않습니다.

- `object_common.zig`는 tbl/gso/eqed 헤더의 공통 속성만 해석합니다. ID는 control_rules를 공유하고 UTF-16 길이 검사는 utf16_string을 재사용합니다. 설명 부재/빈 값, signed 위치와 unsigned 크기, 원시 플래그/꼬리를 보존하며 캡션·셀·도형 자식 레코드를 인라인 속성으로 소비하지 않습니다.

## 현재 계약 재검증 (2026-09-28)

[한컴 HWP5 revision 1.3](https://cdn.hancom.com/link/docs/%ED%95%9C%EA%B8%80%EB%AC%B8%EC%84%9C%ED%8C%8C%EC%9D%BC%ED%98%95%EC%8B%9D_5.0_revision1.3.pdf)의 개체 공통/테두리/묶음 표와 현재 `document/types.zig`의 명시적 배치·기본 미선택 정책, `ole_validation.zig`·`picture_validation.zig`·`drawing_style_validation.zig`의 진단/참조 책임을 재대조했습니다. ReleaseSafe `--test-filter 'style diagnostics'`는 2/2개(root 포함·직접 1) 통과했습니다. 이 집중 테스트는 나열한 모든 그리기 payload·실파일·종류별 스타일을 전수 검증하지 않으며 과거 세 모드 전체 audit와 변이도 이번에 재실행하지 않았습니다. 특히 OLE 순번 범위 확인과 BinData 내부 CFB 검사 성공을 렌더링·실행 또는 임의 HWP의 무손실 저장으로 확대하지 않습니다.

## 5.0.2.4 도형과 선이 없는 테두리의 미리보기

2026-12-29에 74번 문서의 도형 스타일 21건을 대조했습니다. `web/preview/hwp5-drawing-style-content.mjs`에서 이 버전의 한 구역 전체가 알려진 채우기 0, 1, 4이고 추가 채우기 길이까지 맞으면 `fill_only`의 잔여 길이를 검사합니다. 채우기 없음은 22바이트, 단색과 그라데이션은 23바이트입니다. 모두 일치할 때만 `alpha_shadow_metadata`를 명시해 다시 읽습니다. 순서, 소유자, 구성 요소와 채우기 플래그가 동일하고 예약 값과 남은 길이가 모두 0이어야 합니다. 네이티브 파서의 기본 선택과 구형 원문은 유지합니다.

51번에서 선 종류가 0인데 끝 화살표 값이 1인 테두리 10곳을 확인했습니다. `0xc0010040`은 선과 끝 화살표를 그리지 않습니다. 선이 있는 같은 화살표, 다른 화살표 값과 시작 화살표는 계속 거절합니다. `tests/hwp5/preview-drawing-styles.test.mjs`에서 두 번의 읽기 결과가 다른 경우, 길이와 버전 경계, 선 표시 조건을 검사합니다.

## 묶음 안의 곡선 글자

`hwp5-group-geometry-projection.mjs`에서 검증한 묶음의 최상위·직접 소유자, 문단의 개체 위치, 원래 크기와 행렬을 사용합니다. `hwp5-group-curve-content.mjs`에서 같은 구역의 본문 목록 하나와 도형 글자 연결 하나가 가리키는 개체와 제어 레코드를 대조합니다. HWP5의 본문 목록 노드가 표시용 글자의 소유자입니다. 회전, 반전, 중복·누락된 소유 관계, 지원하지 않는 구간은 거절합니다. 글자 틀은 변환한 원래 너비와 LIST_HEADER의 마지막 너비 차이가 1 HWPUNIT 이내여야 합니다. 화면에 표시한 틀은 미검증 상태를 유지합니다.

직선 구간은 다음 점까지 선으로 잇고, 연속된 곡선 구간마다 보간을 새로 시작합니다. 57번에서 관측한 전체 417구간 중 직선 9개를 곡선에 포함한 진단본은 왼쪽 경계를 약 0.10픽셀 넘었습니다. 경계 검사를 유지하고 각 구간을 구분했습니다. 쪽 번호가 있는 문서는 검증된 미주에 연결된 글자처럼 놓인 묶음의 곡선 글자에만 이 조합을 추가했습니다. `tests/hwp5/group-curve-text.test.mjs`와 [실제 편집·인쇄 대조](hancom-line-layout.md)에서 확인합니다.

## 묶음 안의 세로쓰기 글상자

문단 리스트 헤더의 글 방향은 명세 4.3.7 표 65-1을 따릅니다. 묶음 안에서 네 모서리가 쪽의 축과 나란한 글상자에는 `layoutVerticalDrawingText`의 줄 배치와 글자 회전을 적용합니다. 줄은 글상자 안의 좌표와 변환을 유지하고, 마지막 줄을 연장한 범위는 `affineBox`로 쪽 좌표로 환산해 묶음의 충돌 경계에 반영합니다. 기울인 상자는 기존 변환 경로를 유지합니다.

71번의 다섯 번째 구역에서 그래프 두 개의 세로축 제목이 있는 묶음을 확인했습니다. 글자 영역의 좌표를 변환하지 않은 실험은 실제로 높이가 약 314픽셀인 그래프의 충돌 영역을 약 2,817픽셀로 잘못 산출했습니다. `tests/vertical-text-box.test.mjs`는 원점에서 떨어진 쪽에서 네 여백이 다른 세로 글상자, 왼쪽으로 넘친 줄, 넘침을 허용하지 않는 경우를 검사합니다. 그래프·본문의 쪽 차이는 [한컴 대조 기록](hancom-line-layout.md)에 남깁니다.

## 5.1.0.0 그림의 기준 크기와 투명도

명세 4.3.9.4 표 107·108·116을 기준으로 `hwp5-picture-tail-profile.mjs`는 버전 5.1.0.0에서 기존 `with_alpha9` 읽기를 선택합니다. 추가 속성에서 기준 크기 두 개와 부호 있는 투명도를 읽어야 하며, 남는 바이트가 있거나 속성이 빠지면 해당 구역의 꼬리를 채택하지 않습니다. 길이에 따라 다른 배치로 재시도하지 않습니다. `tests/hwp5/picture-tail-5100.test.mjs`는 명시한 0과 -1, 부재, 여분, 인접한 미선택 버전을 검사합니다.

59번 HWP의 SHA-256은 `72d3be39c8af8779387e7657cb9cd5823fda62dff1c8700ab1bfe73592baf793`입니다. CFB 보정에 동의하기 전에는 원본을 직접 편집할 수 없습니다. 원본과 보정본의 압축 해제한 첫 구역이 같고, 보정본을 그대로 저장한 바이트도 보정본과 같았습니다. 독립적으로 읽은 태그 85 다섯 개는 각각 91바이트입니다. 오프셋 73·74·78·82·86·90의 테두리 투명도, 식별자, 효과, 가로·세로, 투명도가 공개 API 및 Worker 결과와 일치했습니다. 노드 14, 1944, 1965, 5138, 5145의 기준 크기는 차례로 88560×44340 한 개, 104040×78000 두 개, 60480×34740 두 개였습니다. 모두 효과와 투명도가 0입니다. [실제 화면 대조](hancom-line-layout.md)에는 쪽수 차이와 표의 남은 제한도 기록합니다.

## 다단 미주 안에서 글자처럼 놓인 개체

`endnote-line-scenes.mjs`는 단 안에서 측정한 본문 줄의 높이와 시작점이 빈틈없이 이어질 때만 줄 단위로 나눕니다. 글자처럼 놓인 그림은 해당 줄에 남깁니다. 묶음은 한 배치에서 한 줄의 앵커와 단일 소유자를 확인한 경우에 허용합니다. 자식 글자와 도형 및 곡선의 세로 경계가 그 줄 안에 있어야 합니다. 개체와 줄 좌표를 같은 원점으로 옮기고 실제 단에서 결정한 쪽과 위치를 함께 적용합니다. 수동 쪽·단 나눔, 표, 겹치는 소유자, 변환된 글자, 경계를 넘는 자식에는 이 분할을 적용하지 않습니다. `tests/canvas/endnote-line-scenes.test.mjs`는 단을 옮긴 뒤의 위치, 원본 불변, 경계와 소유 관계의 거절을 확인합니다.

## 다단 미주에서 글이 그림을 돌아가는 경우

`picture-endnote-lines.mjs`는 직접 소유하는 그림과 배치 결과를 구역·그림·문단·앵커 위치로 대조합니다. 한 배치에 떠 있는 그림이 하나이고 다른 묶음과 표가 없으면, 그림의 바깥 여백과 겹치는 모든 줄부터 그림 표식을 포함하는 줄까지를 함께 옮깁니다. 표식 위나 아래에 확보한 공간도 그 묶음에 남깁니다. 캡션, 복수 배치, 불명확한 소유자, 줄 경계 밖으로 나가는 그림이 있으면 해당 미주의 기존 배치 단위를 유지합니다.

한 미주에 글자처럼 취급하는 묶음과 별도 그림이 함께 있을 때는 각 묶음 그림의 소유자와 그리기 레이어가 하나씩인지 확인합니다. 자식 그림의 변환 후 경계는 묶음 바깥 사각형을 기준으로 각 변의 차이를 가장 가까운 HWPUNIT으로 반올림해 대조합니다. 사각형 안에 들어가는 그림만 묶음과 함께 옮깁니다. 별도 그림과 겹치지 않는 마지막 글줄의 아래 간격만 단을 넘어도 줄별로 나눌 수 있습니다. 이때 해당 단마다 마지막 줄을 독립적으로 배치할 수 있어야 합니다. 51번 21쪽에서 양쪽 단의 큰 구 그림과 왼쪽 단의 작은 삼각형이 각각 한 번씩 보이는 것을 한컴 인쇄본과 대조했습니다.

다단의 텍스트 미주는 미주 사이 간격을 명시한 경우에 마지막 글줄 아래의 여분을 제외합니다. 간격이 0인 경우에도 같습니다. 단이 바뀌어 다음 미주가 맨 위에 놓이면 두 미주 사이 간격을 반복하지 않습니다. 첫 미주 앞의 구분선과 위아래 간격은 유지합니다.

단 끝에 미주 앞 간격과 첫 줄이 함께 들어가는지 판단할 때는 첫 줄에서 실제 표시하는 높이를 씁니다. 뒤에 빈 간격이 남아도 다음 줄의 시작 위치는 원래 줄 높이만큼 진행합니다. 다음 줄과 붙여 두는 줄, 상자나 통째로 배치하는 미주는 기존 기준을 유지합니다. 51번과 55번의 10번 풀이 제목은 11쪽 왼쪽 단에서 10쪽 오른쪽 단으로 돌아왔습니다. 51번의 제목 위쪽은 한컴 809.37pt, 웹 809.43pt입니다.

## 미주 앞 빈 문단과 단 마지막 줄의 여백

`endnote-column-prefix.mjs`는 본문 마지막 문단이 변환되지 않은 빈 글줄이고 미주 앞에 별도 간격이 있을 때만 줄 아래의 여백을 제외합니다. 폭이 없는 빈 글줄도 그 단에 포함하며, 실제로 놓인 표나 그림이 더 아래로 내려가면 그 위치까지 남겨 둡니다. `object-footnote-content-layout.mjs`는 측정과 배치에서 같은 미주 간격을 사용합니다.

`endnote-line-scenes.mjs`는 줄의 실제 높이를 `plainDocumentTextInkHeight`로 확인한 경우에만 단 경계에서 줄 간격을 뺍니다. 글자와 수식 중 큰 높이가 들어가야 하며, 묶음의 자식이 있거나 경계를 확인할 수 없으면 전체 줄 높이를 요구합니다. 다음 줄을 놓을 때는 원래 진행 높이를 유지합니다. `tests/canvas/endnote-line-scenes.test.mjs`에서 남은 공간 33픽셀에 32픽셀 수식은 들어가고 34픽셀 수식은 미주 구분선과 함께 다음 단으로 넘어갑니다. [실제 배치 비교](hancom-line-layout.md)에서 49번의 줄과 수식을 확인합니다.

## 본문에서 글자처럼 놓인 글상자의 바깥 여백

캡션이 없는 글상자는 `inline-drawing-measurement.mjs`에서 본문이 확보할 영역과 실제 도형을 구별합니다. 도형은 내부 글자에 필요한 높이까지 늘릴 수 있습니다. 이 크기에 음수가 아닌 네 바깥 여백을 더한 영역을 한 글자의 자리로 사용합니다. 내부 글과 표, 도형은 그 안에서 왼쪽과 위쪽 여백만큼 한 번 이동합니다. 여백이 없으면 원래 크기를 사용하고 잘못된 여백은 오류로 돌려줍니다. 캡션이 있으면 기존의 캡션 포함 영역을 사용합니다.

`inline-drawing-page-content.mjs`는 실제 도형이 확보한 영역 안에 있는지 확인합니다. 그 결과를 표와 도형이 섞인 본문에서도 그리기 경계로 사용합니다. 바깥 여백을 더한 크기로 테두리나 배경을 그리지 않습니다. `tests/hwp5/line-spacing-compat.test.mjs`에서 네 방향의 여백, 위치와 크기, 중복 이동, 영역을 벗어나는 경계와 음수 입력을 검사합니다.

## HWPX에서 변환한 도형의 웹 인쇄

- 표 83의 가로·세로 반전과 함께 변환기가 `rotateimage`를 기록하는 19번 비트를 구분한다. 다각형은 원래 점에 이미 적용된 행렬을 유지한다. 회전이나 반전이 없는 도형에 19번 비트만 세워도 비정상 행렬 검사를 통과할 수 없다. 표에 없는 다른 비트는 허용하지 않는다.
- 표 87의 화살표는 선의 양 끝에 붙는다. 같은 구역에서 도형 종류와 소유자, 모서리 레코드가 모두 일치하는 사각형은 닫힌 테두리이므로 시작과 끝의 화살표를 그리지 않는다. 원본 속성과 선 굵기는 보존한다. 확인되지 않은 종류나 표에 없는 화살표 값은 거부한다.
- 무늬 없는 단색은 배경색을 사용한다. 사용하지 않는 무늬색에 한해 색 없음 값 0xffffffff를 허용한다. 선이 없는 5.1.0.1 도형의 경우 전체 꼬리에서 선 투명도 바이트가 255여도 채우기를 그린다. 선이 있는 도형, 다른 버전이나 중간 투명도에 이 조건을 확대하지 않는다.

2026년 12월 30일 변환 HWP로 쪽 배치를 확인했다. 다각형 112·178번, 단색 135번과 외곽선이 없는 395번은 각각 1·1·2·5쪽이다. 139번은 한컴 18쪽과 달리 웹 31쪽이다. 사각형의 화살표가 남은 144·380번은 웹에서 27·47쪽으로 배치됐다. 원본 변경 없이 표시 속성을 검사하는 반례는 `tests/hwp5/preview-drawing-styles.test.mjs`와 `tests/hwp5/effects-only-picture-tail.test.mjs`에 있다.

## 단색 바탕과 그림이 함께 있는 사각형

HWPX의 같은 사각형 안에 불투명 단색과 `TOTAL` 그림이 차례로 있는 경우 바탕을 먼저 그리고 그 위에 그림을 맞춘다. 회전·반전·그룹 변환이 없는 축 정렬 사각형에 한정한다. 무늬, 그림자, 밝기·대비 변경, 반투명, 타일 모드는 이 경로에 포함하지 않는다. HWP5는 5.1.0.1에서 닫힌 사각형과 모서리, 13바이트 테두리와 전체 꼬리, 채우기 플래그 3, 모드 5를 확인한다.

그림 요청은 표 배경 요청과 같은 메모리 한도 및 해제 절차를 따른다. 구역 번호와 `0xe0000000 + 도형 노드`를 사용한다. 상한은 `0xefffffff`다. HWPX는 현재 구역의 사각형에서 선택된 fillBrush, imgBrush, img와 내장 항목을 다시 찾는다. HWP5는 제어와 구성 요소, 스타일의 소유자를 다시 대조한 후 BinData를 읽는다. 외부 링크는 열지 않는다. 사진을 읽지 못한 화면 인쇄는 누락 개체 수에 포함한다. 인쇄 전용 도형 검증 범위를 넓히지 않았다.

2026년 12월 30일 150번의 3쪽 회의실 사진은 수정 전 HWPX에서 빠지고 변환 HWP에서 `UnsupportedHwp5DrawingFill`로 인쇄가 중단됐다. 수정 후 Chrome의 두 PDF와 한컴 뷰어 변환본은 모두 8쪽, 공백 제외 3,652자다. 웹 두 형식의 쪽별 추출 텍스트가 같고 사진은 오른쪽 아래에 있다. 글자 굵기와 줄바꿈 차이는 남는다.

문서번호 셀 앞에 한글과 이모지를 붙이고 실행 취소, 다시 실행, 저장, 새 세션 열기까지 매 단계에서 두 형식의 사진 1,235,187바이트가 원본 JPEG와 일치했다. HWP 저장은 기존 줄 배치 허용 옵션을 사용했다. Mac 한글 Viewer 12.31.10과 Chrome에서 각 편집본을 다시 인쇄했다. 각 제품의 편집 전후 96dpi RGB는 두 형식 모두 1쪽만 달라졌다. 입력한 이모지는 한컴 PDF에서 보이지 않고 웹에서는 주변 글자와 겹친다. 이 비교에는 원본 ZIP의 사진과 편집본 부품 확인, 제품에서 출력한 결과가 포함되며 그림 자체의 편집은 포함하지 않는다.

## 다른 개체를 참조하지 않는 연결선

HWP5 5.1.0.1에서 태그 78의 상위 구성 요소가 `$col`이면 일반 선과 구별한다. `hwp5_edit_drawing_connector_paths`는 현재 구역의 소유 관계와 레코드를 검사한 뒤 직선(종류 1)과 꺾인 선(종류 4)을 읽는다. 양 끝의 연결 대상과 인덱스가 0이어야 한다. 제어점이 있으면 처음과 끝은 3과 26, 중간 두 점은 2여야 한다. 43바이트의 확인된 선 속성에 채우기와 그림자가 없을 때만 변환 행렬을 한 번 적용한다. 미지원 연결 대상의 위치를 추측하지 않는다. 이 경로로 연결선을 편집할 수는 없다.

표시는 구성 요소, 바깥 묶음, 문단 표식이 한 곳으로 이어질 때만 허용한다. HWPX의 `STROKE_ONEWAY`도 네 점을 확인하고 마지막 구간을 따라 화살촉을 돌린다. 꺾인 곳까지 선의 경계에 포함한다. `tests/hwp5/connector-paths.test.mjs`에서 중복된 소유자와 잘못된 제어점, 꺾인 선의 실제 그리기 순서, 오목한 화살촉을 확인한다. 오목한 부분의 깊이와 화살표 크기는 근삿값이다.

### 일부 화살촉의 실측값

한컴 한글 Viewer 12.31.10으로 인쇄한 313번 변환본 45쪽의 채움 경로 9개를 확인했다. 600 dpi에서 폭 33 한글 단위의 작은 삼각형은 48 × 48, 폭 42 한글 단위의 중간 오목 화살촉은 96 × 96이었다. 오목한 부분은 끝에서 길이의 2/3 지점에 있었다. 해당 크기의 채운 단색 한쪽 화살표에는 각각 576과 1,152 한글 단위를 쓴다. 축이 짧거나 양 끝에 화살표가 있으면 기존 크기 계산을 유지한다.

## 2026-12-30 · 크기 보호 글상자와 그림을 둘러싼 선

60번 변환본의 마지막 글상자는 명세 4.3.9의 공통 개체 크기가 16968 × 1284이고 표 83의 초기·현재 크기 및 네 꼭짓점은 69504 × 6768이다. 원본 HWPX의 `curSz`는 두 축 모두 0이었다. 큰 값을 줄에 예약하면서 용지 바깥으로 넘어가 문서 전체가 대체 배치로 전환됐다.

- 글자처럼 놓이고 크기가 보호되는 위아래 배치 사각형에서 공통 개체의 절대 크기가 양쪽 모두 더 작을 때, 한 쌍의 합성 행렬이 항등이고 원본·변환 꼭짓점이 모두 초기 및 현재 크기와 일치하는지 확인한다. 19번과 24번 비트, 영점, 각도, 캡션 부재와 둥글기까지 확인한 뒤 표시 좌표에만 공통 크기를 쓴다. 원본 점과 레코드는 유지한다. `tests/hwp5/line-spacing-compat.test.mjs`가 이 구분을 검증한다.
- 이 수정만 적용한 중간본에서 1쪽 그림 테두리가 31.68픽셀 아래로 밀렸다. 같은 본문 문단의 그림과 그 앞에 놓인 채움 없는 직사각형이 모두 겹침을 허용하고, 네 변의 간격이 선 굵기의 절반 안에 드는 그림이 하나일 때만 그 그림을 해당 선의 충돌 검사에서 제외한다. 본문 경계와 다른 개체는 그대로 검사한다. `tests/hwpx/protected-paper-table.test.mjs`에서 겹침 금지·다른 문단·순서 역전·채움·두 후보 등을 검사한다.
- 한컴 한글 Viewer 12.31.10과 Chrome에서 60번 원본·변환본은 모두 24쪽이다. 웹 변환본은 미표시 경고 1개가 사라졌고 공백 제외 20209자를 유지했다. 수정 전후 변환본을 긴 변 1260픽셀로 비교했을 때 1쪽과 18쪽만 바뀌었다. 한컴 변환본과의 RGB 평균 절대 오차가 1쪽 9.608806에서 9.603401로, 18쪽 7.030039에서 6.791983으로 줄었다. 원본과 변환본의 웹 텍스트는 23쪽에서 일치한다. 18쪽의 주소가 두 줄로 나뉘어 추출 순서가 달라졌다. 한컴에서는 이 내용이 17쪽에 있고 쪽 테두리의 농도도 다르다.

### HWPX의 보호된 글상자 표시

같은 현상이 60·97번 HWPX의 사각형 네 곳에서도 발생했다. 현재 크기 두 값은 0이고, 절대 크기로 지정한 너비와 글상자의 마지막 너비는 같았다. 97번의 문단 227은 7312 × 1300 자리에 30880 × 6832를 차지하면서 8쪽 표가 통째로 다음 쪽으로 넘어갔다.

- `drawing-text-content.mjs`는 글자처럼 놓인 크기 보호 사각형의 줄 배치가 위아래이고, 글상자와 공통 너비가 같고, 두 축의 크기가 모두 원래 점보다 작을 때 표시용 사본의 네 꼭짓점만 조정한다. 회전 중심과 각도가 0이고 항등행렬이며 원본 점과 표시 좌표가 일치해야 한다. 묶음과 캡션, 둥근 모서리, 편집 가능한 글상자를 제외한다. 원본 점과 편집용 스냅숏은 바꾸지 않는다.
- 97번 8쪽 표가 한컴과 같은 쪽에 들어갔다. 로컬 Chrome에서 공백을 제외한 쪽별 텍스트를 비교하면 한컴과 원본 HWPX가 같은 쪽은 5쪽에서 17쪽으로 늘었다. 60번은 HWP·HWPX 사이의 일치 쪽이 23쪽에서 24쪽이 됐다. 한컴의 링크는 웹보다 한 쪽 앞에 있다. 글상자 표시만 수정한 단계의 결과다.
