# 개체 복사와 붙이기

도형, 차트, 수식, 표를 골라 복사하면 그 개체 하나만 커서가 있는 문단에 들어갑니다.

## 흐름

- 복사할 때 엔진이 문서를 저장한 것과 같은 바이트와 개체의 자리(구역, 문단, 글자 자리)를 돌려줍니다. 읽기 요청 `copy-object`입니다. HWP는 `hwp5_edit_copy_object`가 저장본에서의 문단 순서를 함께 정합니다. 본문 문단은 최상위 비트를 켜고 본문 문단끼리만 셉니다.
- `packages/vanilla/src/object-clipboard.ts`가 그 바이트를 페이지 안에 기억합니다. 시스템 클립보드에는 `data-hwpjs-object` 표시가 있는 HTML을 씁니다. 붙일 때 표시가 기억한 개체와 같으면 개체를 넣습니다.
- 다른 창과 다른 탭에서도 붙도록, 개체만 담은 작은 문서를 같은 표시에 base64로 함께 싣습니다(`web/preview/object-clipboard-html.mjs`). 작은 문서는 워커가 새 문서를 만들어 그 개체를 붙인 뒤 저장한 것입니다(`web/preview/object-document.mjs`, 읽기 요청 `copy-object`의 `alone`). 원래 문서의 다른 글은 들어가지 않습니다. 4MB를 넘으면 싣지 않아 같은 창에서만 붙습니다.
- 표는 복사 키를 누른 순간 표시만 적고, 작은 문서가 준비되면 같은 내용을 한 번 더 적습니다. 그사이 다른 것을 복사했으면 적지 않습니다.
- 붙는 쪽은 형식과 크기, 자리 번호를 확인한 뒤 엔진의 문서 끼워 넣기 검사를 그대로 거칩니다. 표시가 없으면 평소처럼 글을 붙입니다.
- 붙이기는 `INSERT_DOCUMENT_COMMAND`에 `object`를 더한 요청입니다. 문서 끼워 넣기와 같은 길로 글꼴, 모양, 그림 자료를 합치고 번호를 다시 매깁니다. 이력은 하나입니다.
- 표 전체를 셀 블록으로 골라 오려 두면 엔진이 표를 내준 것을 확인한 뒤 `DELETE_ORIGINAL_TABLE_COMMAND`로 표를 지웁니다. 새로 만든 표처럼 내주거나 지울 수 없는 표는 셀의 글만 지웁니다.

## 여러 개체

- 함께 고른 개체는 아래에 있는 것부터 `copy-object`의 `others`로 함께 읽습니다. 워커가 새 문서 하나에 차례로 붙여, 같은 창에서도 다른 창에서도 이 작은 문서를 씁니다.
- 붙일 때도 `INSERT_DOCUMENT_COMMAND`의 `others`로 차례로 넣고(`web/preview/object-set-insert.mjs`), 워커가 실행 취소 한 번으로 묶습니다. 하나라도 거절되면 모두 되돌립니다.
- 문단에서 잰 개체는 원래 문단이 서로 다르면 자리 관계가 달라집니다. 복사할 때 문단 사이의 거리를 재어 두고(`sharedAnchorShifts`, HTML의 `data-hwpjs-shift`), 붙인 뒤 그만큼 옮깁니다. 이 옮기기도 같은 실행 취소에 묶입니다.

## 끌어서 옮기기

글자처럼 놓인 개체를 끌면 놓을 자리에 세로선이 보이고, 놓으면 그 자리의 글 사이로 들어갑니다(`packages/vanilla/src/inline-object-move.ts`). 떠 있는 개체는 전과 같이 쪽 위에서 움직입니다.

- 개체를 먼저 읽어 두고, 원래 자리에서 지운 뒤, 새 자리에 붙입니다. 붙이는 요청에 `undoWithPrevious`를 실어 워커가 두 편집을 하나의 실행 취소로 묶습니다.
- 지우면 뒤의 글자 자리와 문단 번호가 당겨집니다. `web/preview/object-drop-place.mjs`가 새 자리를 계산하고, 문서가 그 개체만 잃었는지 글로 확인합니다. 확인되지 않거나 붙이지 못하면 지운 것을 되돌립니다.
- 선택하기 전에 바로 끌 수 있으므로, 누른 개체가 선택될 때까지 기다렸다가 이어 갑니다.

## 엔진

- HWPX: `src/hwpx/object_paste.zig`. 개체 요소 하나를 `document_insert_body.single`로 옮겨 쓰고 커서 자리의 run에 넣습니다. 차트는 `hp:switch`째 옮깁니다.
- HWP5: `document_insert_source.object`가 컨트롤 레코드와 그 아래를 옮기고, `note_create_session.prepareObject`가 문단 글에 개체 문자를 넣습니다. 새 개체는 다른 개체 위에 놓입니다.
- 글상자와 머리말 안에서는 개체를 글자처럼 놓습니다.
- 확장자가 적히지 않은 HWP OLE 자료는 확장자 없는 이름으로 저장합니다. 문서 끼워 넣기로 들어온 차트도 이 이름이어야 다시 열립니다.

## 한계

- 저장하지 않은 새 표와 그 표가 있는 문단의 개체는 복사하지 않습니다.
- 양식 개체, 동영상은 복사하지 않습니다.
- HWP와 HWPX 사이에서는 복사한 작은 문서를 워커가 상대 형식으로 다시 만듭니다(`convert-object`, `web/preview/object-conversion.mjs`). 수식은 원문과 크기로, 사각형·타원·다각형·선·글상자는 자리, 선, 채우기, 글로 만들고(`web/preview/object-description.mjs`), 차트나 묶음처럼 만들 수 없는 것은 빼고 몇 개인지 알립니다. 표는 함께 실린 HTML 표로 붙입니다.

검사는 `tests/object-paste.test.mjs`입니다.
