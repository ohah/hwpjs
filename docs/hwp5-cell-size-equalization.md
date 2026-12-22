# HWP 셀 크기를 같게

[셀 너비를 같게](cell-width-equalization.md)와 [셀 높이를 같게](cell-height-equalization.md)를 HWP에도 씁니다. 메뉴·Surface·target·Core·Worker·Native 배치 이력과 분배 계산, 내용 측정이 HWPX와 같습니다. 이 문서는 HWP에만 있는 저장 규칙을 적습니다.

## 원본 값

- 뜻을 확인하지 않은 표 속성 비트, 셀 속성 비트와 셀 확장 바이트는 그대로 둡니다. 이런 값이 있어도 크기는 바꿀 수 있습니다. 표 속성을 모두 해석하지 못한 표에서는 표 레코드에 적힌 안여백을 씁니다.
- 셀 확장 바이트의 첫 4바이트가 셀 너비와 같으면 새 너비를 함께 씁니다. 한글이 저장한 문서의 셀은 여기에 너비를 한 번 더 적습니다. 이 값이 어긋나면 [행·열 편집](hwp5-source-table-grid.md)이 확장 바이트를 확인하지 못해 거부합니다.
- 음수 높이(부호 비트가 켜진 값)는 높이를 정하지 않은 것으로 보고 내용 높이를 씁니다. 높이 0도 내용 높이로 계산합니다.
- 사용하지 않는 셀 안여백의 저장값은 바꾸지 않습니다.

원본 해석의 근거는 공식 HWP5 revision 1.3의 표·LIST_HEADER 구조와 [한컴 셀 속성](<https://help.hancom.com/hoffice130/ko-KR/Hwp/table/tableattribute/table(cellattribute).htm>)입니다. 다른 구현의 코드나 분배 알고리즘을 채택하지 않았습니다.

## 저장·이력

기존 HWP5 owned setCellSizes 배치를 한 번 실행합니다. 마지막 대상의 오류에도 앞선 변경과 history가 함께 롤백되어야 합니다. 문서·선택·lease·IME settlement 후 현재성을 재확인하며 무변경은 redo를 보존합니다. 실제 반영 후 응답 오류는 refresh-required이고 같은 변경을 재전송하지 않습니다.

HWP5 저장의 `LayoutReflowRequired`와 ‘줄 배치가 달라질 수 있는 HWP 저장 허용’ 동의는 유지합니다. 크기 편집 성공이 저장된 line segment cache 재생성 완료를 의미하지 않습니다.

## 검증

`tests/hwp5/source-table-cell-width.test.mjs`와 `source-table-cell-height.test.mjs`가 알 수 없는 비트 보존, 활성·비활성 여백, 음수·0 높이, 확장 바이트 뒤 행·열 삽입, 이력과 잘못된 대상을 검사합니다. `noori.hwp`와 `table-bug.hwp`는 한글이 저장한 문서입니다.

`tools/hwp5-cell-width-oracle.py`와 `tools/hwp5-cell-height-oracle.py`는 CFB와 레코드를 독립적으로 해석해 지정한 크기 4바이트 밖의 Section 전체, 다른 stream과 directory metadata가 같은지 대조합니다.
