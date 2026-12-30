# 셀 높이를 같게

`EQUALIZE_SOURCE_TABLE_CELL_HEIGHT_COMMAND`는 현재 F5 셀 블록에서 소유 Surface가 발급한 `SourceTableCellHeightTarget`으로 실행합니다. 표 메뉴와 우클릭 메뉴는 같은 Surface·Core·Worker 경로를 쓰며 Vanilla·React·Svelte가 공유합니다. 저장은 Native의 원자적 셀 크기 배치를 씁니다.

## 규칙

HWP와 HWPX에 같은 계획(`web/preview/source-table-cell-height.mjs`)을 씁니다.

- 대상은 선택이 걸친 행 전체입니다. 한 행의 셀은 높이가 같아야 하므로 일부 열만 선택해도 그 행의 모든 셀에 적용합니다.
- 행의 현재 높이는 저장된 셀 높이와 내용에 필요한 높이 가운데 가장 큰 값입니다. 이 높이들의 합을 행 수로 나누고, 나머지 HWPUNIT은 위쪽 행부터 1씩 더합니다.
- 나눈 높이보다 내용이 더 필요한 행이 있으면 모든 행을 그 높이로 늘립니다. 이때만 표가 커집니다.
- 병합 셀은 자기가 차지한 행들의 높이를 모두 받습니다. 선택한 행 밖까지 걸친 병합 셀은 안쪽 행이 변한 만큼만 조정합니다.
- 잠긴 표와 크기를 고정한 표는 거부합니다(`ProtectedSourceTableSize`).

셀 안의 표, 병합 셀, 셀 간격이 있는 표도 대상입니다. 너비, 셀 내용과 선택하지 않은 행의 다른 값은 바뀌지 않습니다. 두 행 이상, 최대 4,096셀이며 [대기 표](source-table-insertion.md#두-가지-삽입-방식)와 일부만 읽은 표는 아직 지원하지 않습니다. 형식별 저장 차이는 [HWP 셀 크기](hwp5-cell-size-equalization.md)에 있습니다.

공식 [셀 높이를 같게](<https://help.hancom.com/docs/ko-KR/mergedProjects/hoffice_hwp/topics/hancomoffice/hwp/table/table(eqheight).htm>)의 직사각형 선택 의미와 [표/셀 속성: 셀](<https://help.hancom.com/hoffice130/ko-KR/Hwp/table/tableattribute/table(cellattribute).htm>)의 행 높이·내용 성장·안여백 의미를 기준으로 했습니다. 나머지 배분 순서는 이 프로젝트가 정한 규칙입니다.

## 내용 측정

`source-table-cell-height-measurement.mjs`는 저장 높이를 0으로 둔 복사본을 화면과 같은 셀 조판기로 재고, 셀마다 텍스트·개체 높이와 안여백을 더해 필요한 높이를 구합니다. 셀보다 넓은 표가 안에 있어도 잽니다. 원본 저장값은 측정값으로 덮어쓰지 않습니다. 유한하지 않은 높이와 빠지거나 겹친 측정값은 거부하며 편집과 이력은 그대로입니다.

선택·문서·배치·글꼴·입력 상태가 바뀌면 대상은 만료되고, 측정 시점을 알 수 없는 호스트는 접수할 때 다시 잽니다. 바뀌는 값이 없으면 다시 실행 이력을 보존하며, 반영 뒤 응답이 잘못되면 refresh-required로 처리합니다.

## 검증

`tests/hwpx/source-table-cell-band.test.mjs`가 병합 셀·경계에 걸친 셀·내용 성장·나머지와 선형 접근 횟수를, 형식별 `source-table-cell-height.test.mjs`가 저장 바이트·이력·측정·경합을 검사합니다. 저장 결과는 독립 Python 검사기와 대조합니다.

공개 예제의 두 행 이상 표(HWP 42개, HWPX 39개)에 모두 적용해 행 높이, 내용이 들어가는지, 실행 취소·다시 실행, 저장·재열기와 이어지는 행 삽입을 확인했습니다. 한글과 픽셀 단위로 같은 배치인지는 확인하지 않았습니다.

## 변환한 표의 행 높이

HWP에서 변환한 HWPX의 `cellSz`에 음수 높이의 비트가 부호 없는 32비트 정수로 남기도 합니다. 표와 셀의 노드가 확인되면 `table-source-cell-size.mjs`는 부호 비트가 켜진 높이를 행의 최소 높이에 더하지 않습니다. 내용과 같은 행의 다른 셀을 측정하고 저장된 원값은 그대로 둡니다. HWP5의 레코드와 목록 소유 관계 검사는 유지합니다.

`tests/hwpx/source-table-row-minimum.test.mjs`는 4294948384, 부호 경계 양쪽, 최댓값과 범위 초과, 내용과 이웃 셀의 높이를 확인합니다. 원본 안쪽 여백을 쓰는 표에 화면의 최소 행 높이 28을 적용한 비교군은 이제 해당 옵션을 명시합니다. 기본 측정과 중첩 표의 행별 측정값도 비교합니다.
