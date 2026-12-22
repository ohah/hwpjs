# 셀 너비를 같게

`EQUALIZE_SOURCE_TABLE_CELL_WIDTH_COMMAND`는 소유 Surface가 현재 F5 직사각형 선택에서 발급한 `SourceTableCellWidthTarget`을 받아 실행합니다. 표 메뉴와 문맥 메뉴는 `Surface.registerCellBlockMenu`를 통해 선택을 보존합니다. 선택의 현재성·문서 token·원본 소유권·전체 사각형을 Core와 Worker에서 다시 검사하고 기존 Native 원자적 셀 크기 batch로 반영합니다.

## 규칙

HWP와 HWPX에 같은 계획(`web/preview/source-table-cell-width.mjs`)을 씁니다.

- 선택한 행마다 선택 영역의 너비 합을 그대로 두고 열 수로 똑같이 나눕니다. 나누어떨어지지 않는 HWPUNIT은 왼쪽 열부터 1씩 더합니다. 행마다 합이 달라도 각 행의 합을 지키므로 선택하지 않은 셀은 움직이지 않습니다.
- 병합 셀은 자기가 차지한 열들의 너비를 모두 받습니다.
- 너비 합이 서로 다른 행에 걸쳐 병합된 셀은 두 너비를 동시에 만족할 수 없으므로 거부합니다(`NonRectangularSourceTableCellWidthGeometry`).
- 새 너비가 셀 안여백보다 좁으면 거부합니다. 잠긴 표와 크기를 고정한 표도 거부합니다(`ProtectedSourceTableSize`).

셀 안의 표, 병합 셀, 셀 간격, 편집할 수 없는 내용이 있는 셀도 대상입니다. 셀 내용·높이·표 바깥 크기와 선택 밖의 값은 바뀌지 않습니다. 선택은 두 열 이상, 최대 4,096셀입니다. [대기 표](source-table-insertion.md#두-가지-삽입-방식)와 일부만 읽은 표는 아직 지원하지 않습니다. 형식별 저장 차이는 [HWP 셀 크기](hwp5-cell-size-equalization.md)에 있습니다.

나머지를 왼쪽부터 더하는 순서는 이 프로젝트가 정한 규칙이며 한글의 내부 반올림과 같다고 확인한 것은 아닙니다.

## 수명과 이력

다른 editor에서 받은 대상, 복제·만료된 대상, 해제된 lease, 문서 교체·실행 취소 후 대상은 거부합니다. 셀 합치기·나누기 대상과 너비 대상은 서로 바꿔 사용할 수 없습니다. 무변경은 redo를 보존하고, 실제 반영 뒤 응답이 잘못되면 refresh-required로 전환하며 같은 편집을 재전송하지 않습니다. 원본 셀 사각형 검증만 공통 함수가 소유하고 기능별 쓰기 권한은 분리합니다.

공식 기능의 메뉴·사각형 선택 의미는 [셀 너비 같게 도움말](https://help.hancom.com/hoffice130/ko-KR/Hwp/table/table%28eqwidth%29.htm)을 기준으로 했습니다. 표 구조 변경과 저장 계약은 [원본 셀 나누기](hwpx-source-cell-split.md)를 함께 참고합니다.

## 검증

`tests/hwpx/source-table-cell-band.test.mjs`가 병합 셀·행마다 다른 합·나머지·잠긴 표와 선형 접근 횟수를, 형식별 `source-table-cell-width.test.mjs`가 저장 바이트·이력·잘못된 대상·경합을 검사합니다. 저장 결과는 독립 Python 검사기와 대조합니다.

공개 예제의 두 열 이상 표(HWP 40개, HWPX 38개)에 모두 적용해 행별 너비 합, 실행 취소·다시 실행, 저장·재열기와 이어지는 행 삽입을 확인했습니다.
