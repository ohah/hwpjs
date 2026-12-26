# 개체 복사와 붙이기

도형, 차트, 수식, 표를 골라 복사하면 그 개체 하나만 커서가 있는 문단에 들어갑니다.

## 흐름

- 복사할 때 엔진이 문서를 저장한 것과 같은 바이트와 개체의 자리(구역, 문단, 글자 자리)를 돌려줍니다. 읽기 요청 `copy-object`입니다. HWP는 `hwp5_edit_copy_object`가 저장본에서의 문단 순서를 함께 정합니다. 본문 문단은 최상위 비트를 켜고 본문 문단끼리만 셉니다.
- `packages/vanilla/src/object-clipboard.ts`가 그 바이트를 페이지 안에 기억합니다. 시스템 클립보드에는 `data-hwpjs-object` 표시만 있는 HTML을 씁니다. 붙일 때 표시가 기억한 개체와 같으면 개체를 넣고, 아니면 평소처럼 글을 붙입니다.
- 붙이기는 `INSERT_DOCUMENT_COMMAND`에 `object`를 더한 요청입니다. 문서 끼워 넣기와 같은 길로 글꼴, 모양, 그림 자료를 합치고 번호를 다시 매깁니다. 이력은 하나입니다.
- 표 전체를 셀 블록으로 골라 오려 두면 엔진이 표를 내준 것을 확인한 뒤 `DELETE_ORIGINAL_TABLE_COMMAND`로 표를 지웁니다. 새로 만든 표처럼 내주거나 지울 수 없는 표는 셀의 글만 지웁니다.

## 엔진

- HWPX: `src/hwpx/object_paste.zig`. 개체 요소 하나를 `document_insert_body.single`로 옮겨 쓰고 커서 자리의 run에 넣습니다. 차트는 `hp:switch`째 옮깁니다.
- HWP5: `document_insert_source.object`가 컨트롤 레코드와 그 아래를 옮기고, `note_create_session.prepareObject`가 문단 글에 개체 문자를 넣습니다. 새 개체는 다른 개체 위에 놓입니다.
- 글상자와 머리말 안에서는 개체를 글자처럼 놓습니다.
- 확장자가 적히지 않은 HWP OLE 자료는 확장자 없는 이름으로 저장합니다. 문서 끼워 넣기로 들어온 차트도 이 이름이어야 다시 열립니다.

## 한계

- 저장하지 않은 새 표와 그 표가 있는 문단의 개체는 복사하지 않습니다.
- 양식 개체, 동영상은 복사하지 않습니다.
- HWP와 HWPX 사이에는 옮기지 않습니다.

검사는 `tests/object-paste.test.mjs`입니다.
