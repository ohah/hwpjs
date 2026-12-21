# HWP5 기존 그림의 원본 자르기

새 그림 삽입 시 원본 좌표 계약은 [HWP5 그림 삽입](hwp5-image-source-crop.md)에 둔다.

## 인쇄할 때의 끝 좌표

HWP 5.0.3.0의 가운데 정렬 그림 중 원본 크기 필드가 없고 효과 정보만 있는 경우에는 저장된 끝 좌표가 소수 픽셀에 놓일 수 있다. 인쇄할 때는 기존처럼 75 HWPUNIT을 1픽셀로 환산한다. 왼쪽과 위가 0이고 오른쪽과 아래가 모두 60 HWPUNIT의 정수 배수이면 각 끝이 실제 크기와 반 픽셀 미만으로 차이 나는지도 확인한다. 이 조건이면 모든 픽셀의 중심이 원본 범위에 남는다.

예를 들어 가로 127픽셀, 세로 45픽셀인 그림에 저장된 범위는 127.2 × 44.8픽셀이다. 이 값을 그대로 Canvas에 전달해 원본을 벗어난 부분만 대응하는 출력 영역과 함께 자른다. 원본 파일의 자르기 좌표나 그림 편집 범위는 바꾸지 않는다. 적용 대상은 [본문과 셀의 그림 출력](host-print.md)에서 설명한 소유 관계와 배치를 모두 확인한 그림으로 제한한다.

## 대상과 좌표

Session.pictureCrop({section,picture_node})로 현재 물리 picture/control/component/문단/앵커를 조회한다. Command.set_picture_crop은 {before,rect}를 받는다. before는 원본 구역 SHA256, 내부 리소스 ordinal/SHA256, 정확 버전, 현재 history ticket과 source rectangle/extent를 묶는다. instance ID만으로 대상을 찾거나 표시 좌표로 문단을 추정하지 않는다.

rect는 named left/top/right/bottom이며 HWP5 raw INT32 저장 순서도 같다. source 좌표이며 표시 HWPUNIT 크기나 bitmap 픽셀 수가 아니다. 공통 picture_crop_rectangle.Rectangle.fits를 그대로 공유하되 HWP5의 i32 인코딩 제한은 유지한다. 전체 범위 또는 한 단위 폭도 허용하며 음수·역전·면적0·원본 초과를 거부한다. clamp·리사이즈·좌표 재해석을 하지 않는다.

5.0.3.0은 명시 effects-only tail, 5.0.3.4/5.0.5.0은 명시 dimensions8 tail만 선택한다. tail 완전 소비와 effects flags0을 요구한다. 명시 원본 크기 쌍이 양수일 때만 그 좌표계를 사용한다. 완전 부재는 기존 구조 검사기가 읽은 PNG/JPEG dimensions와 기존75단위 host 정책을 사용한다. 75를 공식 명세의 보편적 픽셀 상수로 해석하지 않는다. 5.1.0.1은 완전한 `with_alpha9` tail을 읽는다. 이 버전에서 구성 속성이 `0x20000000`이고 원본 크기 쌍이 0, 0이면 그림 교체와 동일하게 래스터 크기로 좌표 범위를 계산한다. 양수 쌍은 명시 크기로 읽으며, 다른 0 크기 조합과 다른 5.1 버전은 거부한다.

PNG eXIf/APNG 및 JPEG APP1은 첫 프로필에서 거부한다. 이것은 EXIF가 모두 회전이라는 판정이 아니다. 단일 wellformed EXIF Orientation1과 일관된 XMP 정책은 기존 exif_tiff/marker inspector를 사용하는 별도 후속이다. 원본 픽셀 전체 디코딩·DPI·EXIF 변환·한컴 화면 동치는 증명하지 않는다.

## 표의 일반 셀과 병합 셀

HWP5 5.0.3.0과 5.1.0.1에서 [편집기가 셀에 삽입하는 형식](live-picture-insertion.md)의 인라인 PNG·JPEG도 자를 수 있다. 그림을 선택하고 `P`를 눌러 그림 속성에서 원본의 왼쪽·위·오른쪽·아래 좌표를 입력한다. 64 × 32픽셀 그림의 전체 범위가 (0, 0, 4800, 2400)이면 오른쪽 아래 4분의 1은 (2400, 1200, 4800, 2400)이다. 선택 영역을 기존 표시 크기에 맞춰 그리므로 같은 줄의 수식과 차트 위치를 유지한다.

**가려진 부분도 문서에 남는다.** 자르기는 원본 이미지 파일을 보존한다. 민감한 부분을 없애려면 해당 부분이 제거된 이미지로 교체해야 한다.

- 최상위 표의 격자와 병합 범위, 셀 목록, 문단과 그림의 제어 문자, 그림 레코드와 현재 선택이 일치해야 한다. 같은 셀에 그림이 여러 장이면 선택한 그림 레코드만 바꾼다. 글자처럼 놓인 수식과 차트도 표 안의 현재 소속과 크기를 확인한다.
- 그림만 있는 표도 새 개체를 추가하기 전에 기존 그림의 BinData와 실제 PNG·JPEG 크기를 확인한다. 삽입 형식에서 1픽셀은 원본 좌표 75단위다. 명시 크기는 파일의 픽셀 수와 일치해야 한다. 현재 자르기 범위의 끝 좌표로 전체 원본 크기를 추정하지 않는다.
- 셀 그림은 프레임·제어 정보가 삽입 형식과 일치하고 보호되지 않은 경우에 지원한다. 중첩 표, 그룹, 변환된 그림, 캡션, 효과, 누락되거나 중복된 자원, 원본 경계를 벗어난 영역은 거부한다.

5.0.3.0 브라우저 예제에서 수식·차트 앞과 뒤에 둔 그림을 각각 왼쪽 위와 오른쪽 아래로 잘랐다. 실행 취소, 다시 실행, 줄 배치 변경 동의 후 저장, 다시 열기와 PDF에서 해당 영역을 확인했다. 공개 SDK로는 소수 픽셀에 걸치는 좌표도 포함해 그림 33개를 각각 편집했다. 저장 후 CFB를 비교해 해당 그림의 좌표 네 개 외에 달라진 데이터가 없음을 확인했다.

## 보존과 거부

본문 그림은 최상위 문단에 속한 단일 그림의 정확한 현재 control anchor와 field fence를 사용한다. inline/floating 자체를 바꾸지 않는다. 그룹·중첩 셀/도형·캡션·회전/flip·비대각/비양수 transform·상대 크기·sizeProtected·읽기 전용·보호 field를 거부한다. field fence는 기존 picture_replacement_current.validateOwner를 재사용한다. 새 범용 lock bit를 만들거나 기존 가드를 완화하지 않는다.

writer는 검증 후 구역을 복제하고 tag85 payload offset44의16바이트만 바꾼다. BinData/DocInfo/불투명 tail/테두리/quad/control/component/display geometry는 그대로다. publishFixedSection.keep으로 pending current-size/matrix intent와 다른 모델 값을 보존한다. source cache를 새 표시 기하로 굽지 않는다.

관리 HistoryV2 단일 거래만 허용한다. stale/변조/외부 세션과 정상 no-op은 capacity 준비 전에 판정한다. direct Session/V1/혼합 batch는 거부한다. 저장은 기존 경로를 사용하며 기본 LayoutReflowRequired를 완화하지 않는다. focused 시험의 allow_stale_layout은 명시 보존 저장 증거이며 기본 엄격 저장 성공이 아니다.

## 준비 시험과 남은 경계

functional probe는 신규9개, 기존 삽입 source-crop6개, 공통 rectangle2개를 선택한다. own blank factory와 승인 own64x32 PNG/JPEG, SHA6b201022의 공개 picture-resize를 사용한다. 독립 raw record walk가16바이트만 바뀌고 다른 picture/stream이 그대로인지 검사한다. 전체 저장 바이트의 undo/redo와 재열기, 변조/foreign/replay/no-op/invalid/V1/protection/pending-size/exhausted-counter 시험을 준비했다.

별도 OOM probe2개는 정상 성공 control과 일반/NoResize 전 할당 실패를 준비한다. fault는 mutation 시작에만 주입하고 사후 저장/redo oracle 전에 해제한다. 실패 뒤 원본/redo/revision 및 세션 해제 후 per-trial allocated/freed를 검사한다. 준비만으로 실행 성공을 뜻하지 않는다.

공개 paired sample-5017-pics/latex는 5.1.0.1이며 현재 프로필 밖이다. sample의 명시 원본0도 raster extent로 바꾸지 않는다. 실제 query 허용 이전에11그림 보존 성공을 주장하지 않는다. Noori의 APP1, BMP 리소스, 표/캡션/transform 자격도 실제 query와 별도 후속으로 분류한다.

현재 optional ABI/JS/Core/Worker/UI는 이 Native 패치에 포함하지 않는다. 합의된 후속 optional4의 wire basis는 original_dimensions를 explicit_pair, raster_96dpi를 absent_75_policy로 명시 매핑한다. Native full witness는 내부에 유지한다.

## 5.1.0.1 공개 예제 검증

`shapepict-scaled.hwp`에서 첫 그림의 원본 범위 37500 × 22500을 확인한 뒤 개체 속성에서 왼쪽 7500, 위 2250, 오른쪽 30000, 아래 20250을 적용했다. 브라우저에서 파일 메뉴의 줄 배치 변경 가능성에 동의해 저장했고 새 세션에서 다시 열었다. 독립 CFB 비교에서 첫 그림의 자르기 좌표 16바이트만 바뀌었고 두 번째 그림과 BinData를 포함한 나머지 스트림은 동일했다. 관리 이력 테스트는 실행 취소와 다시 실행에서 각각 원본과 저장본 전체 바이트를 확인했다.
