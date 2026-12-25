# 넣는 즉시 원본 표가 되는 새 표

`INSERT_TABLE_COMMAND`의 `options.sourceTable: true`는 새 표를 만들면서 바로 구역 원본에 넣습니다. 저장하고 다시 연 표와 같으므로 셀 합치기·나누기, 행·열 편집, 셀 크기와 너비·높이 같게, 테두리·배경·대각선, 안쪽 여백, 정렬, 표 삭제를 곧바로 쓸 수 있습니다. 웹 데모는 이 옵션을 켭니다.

## 두 가지 삽입 방식

|              | 기본값                                     | `sourceTable: true`                   |
| ------------ | ------------------------------------------ | ------------------------------------- |
| 저장 전 위치 | 구역 밖의 대기 표(`content.createdTables`) | 구역 안의 일반 표(`content.tables`)   |
| 응답         | `identity`                                 | `table: { section, paragraph, node }` |
| 삽입 뒤 선택 | 없음                                       | 첫 셀의 맨 앞                         |
| 편집 명령    | 생성 표 전용 명령                          | 원본 표 명령                          |

저장한 파일은 두 방식이 바이트까지 같습니다. SDK·CLI의 `insertTable`과 대기 표 명령의 의미는 바뀌지 않았습니다.

구역에 저장하지 않은 대기 표가 남아 있거나 WASM에 새 ABI가 없으면 기본 방식으로 삽입하고 `identity`를 돌려줍니다. 호출자는 응답의 `table` 유무로 구분합니다. 이 판단은 `web/preview/source-table-insert-command.mjs`가 맡습니다.

## 구현

- HWPX `src/hwpx/source_table_insert.zig`: 지금 상태를 저장본으로 확정하고 표를 넣은 뒤 다시 저장·재열기한 세션으로 문서를 교체합니다. 이전 세션은 이력에 남습니다. 저장본에서 표 요소와 첫 셀 문단 번호를 다시 찾아 응답합니다.
- HWP5 `style_preservation.zig`의 `insertSourceTable`: 복사본에서 표를 만들고 저장과 같은 writer로 구역 레코드까지 적은 뒤 구역을 교체합니다. 기존 원본 구역 교체 이력을 그대로 씁니다.
- optional ABI: `hwpx_edit_insert_source_table`, `hwp5_edit_insert_source_table`. 요청 JSON은 기존 표 생성과 같고 응답은 `{"table_node":N,"paragraph":N}`입니다. HWPX 문단 번호는 문서 전체에서 1부터, HWP5는 구역 안에서 0부터 셉니다.
- SDK: 두 형식 모두 `supportsSourceTableInsertion()`과 `insertSourceTable()`을 제공합니다.

## 셀, 글상자, 머리말·꼬리말에 넣기

커서가 본문 밖에 있으면 이 방식만 씁니다. 대기 표는 본문에만 놓입니다. 어느 글에 넣을 수 있는지는 `packages/core/src/commands/text-owner.ts`의 `holdsTable`이 정하고, Core는 본문 밖의 요청에 `inList`를 붙입니다. 런타임은 이 요청이 거부되면 대기 표로 바꾸지 않습니다. 두 엔진 모두 바깥 셀 가운데 하나라도 보호되어 있으면 `ProtectedCell`로 거부합니다.

들어간 표는 원본 표이므로 행·열 편집, 합치기, 나누기, 삭제가 본문의 표와 같습니다. 바깥 목록을 따라 올라가는 규칙은 `src/hwp5/edit/text_list_owner.zig`와 `src/hwpx/text_list_owner.zig` 한 곳씩에 있습니다. 셀, 머리말·꼬리말, 도형의 글만 알고, 각주·미주와 캡션 안의 표는 고치지 않습니다. 표의 크기가 바뀌면 본문에서 그 표를 담은 개체 안의 줄 배치 기록과 그 개체가 놓인 본문 줄의 기록을 지웁니다. 머리말과 꼬리말은 본문 줄에 영향을 주지 않으므로 본문 줄의 기록은 남깁니다.

화면은 `web/preview/list-tables.mjs`가 그립니다. 글상자와 머리말의 글을 배치할 때 표 자리에 표 크기의 상자를 두고, 줄이 정해진 뒤 그 자리에 셀을 놓습니다. 머리말은 쪽마다 반복되므로 쪽마다 놓습니다. 표 하나만 든 머리말은 기존 경로(`page-area-table-projection.mjs`)가 맡습니다. 회전한 글상자와, 셀 안에 도형이 든 표는 쪽으로 그리지 못합니다.

데모의 표 만들기 창은 `apps/demo/src/table-insert-width.ts`로 커서가 있는 자리의 안쪽 너비를 처음 값으로 넣습니다.

한 번의 삽입은 이력 한 단계입니다. 준비가 실패하면 문서와 이력은 바뀌지 않습니다. 삽입이 끝난 뒤 첫 셀을 화면에서 선택할 수 없으면 선택만 비우고 삽입 결과는 유지합니다.

## 검증

- `src/hwpx/source_table_insert_tests.zig`와 `src/hwp5_settled_cell_tests.zig`: 저장하지 않은 글자·문단 나누기·서식이 있는 상태에서도 저장 바이트가 대기 표와 같은지, 이력과 잘못된 요청의 거부를 검사합니다.
- `tests/table-grid/source-table-insertion.test.mjs`: 두 형식의 Core 명령, 첫 셀 선택, 이어지는 입력·셀 합치기, 실행 취소·다시 실행, 대기 표가 있을 때와 구형 엔진의 동작을 검사합니다.
- `tests/table-grid/nested-table-insertion.test.mjs`: 두 형식의 셀, 글상자, 머리말에 표를 넣고 입력, 쪽 배치, 행 추가, 합치기, 저장·재열기, 표 삭제를 한 뒤 실행 취소로 원본 바이트까지 돌아가는지 검사합니다.
- 공개 예제(HWPX 74개, HWP5 93개)에 새 표를 넣고 행·열 삽입과 삭제, 합치기, 나누기, 크기, 너비·높이 같게, 테두리·배경, 여백, 정렬을 차례로 적용해 실행 취소·다시 실행과 저장·재열기를 확인했습니다. `chart.hwp`의 합치기와 나누기는 구역 컨트롤 때문에 거부합니다(`UnsupportedSectionControl`).
- 같은 예제의 새 표 첫 셀에 그림·수식·차트를 넣은 저장 바이트는 두 방식이 같았고, 거부하는 문서와 이유도 같았습니다.

한컴오피스에서 연 결과는 이 검증에 들어 있지 않습니다.
