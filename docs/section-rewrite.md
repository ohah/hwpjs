# 표 나누기·붙이기와 개체 회전·묶기

`rewriteSection`(`js/section-rewrite.mjs`)은 구역 하나의 표나 개체를 통째로 옮겨 적는 편집입니다. HWPX는 `src/hwpx/section_rewrite.zig`, HWP5는 `src/hwp5/edit/section_rewrite.zig`가 저장된 본문을 고쳐 이력 하나로 바꿉니다. 화면에서는 `EDIT_OBJECTS_COMMAND`의 `rewrite`로 부릅니다.

- **표 나누기**(`table-divide`, `value`는 둘째 표의 첫 줄): 둘째 표는 새 문단에 놓입니다. 캡션은 첫 표에 남습니다.
- **표 붙이기**(`table-join`): 바로 아래 문단의 표를 붙입니다. 사이의 빈 문단은 없어집니다. 칸 수가 같아야 하고, 붙은 줄은 위 표의 칸 너비를 따릅니다.
- **회전과 대칭**(`turn-by`, `turn-to`, `flip-horizontal`, `flip-vertical`): 회전 행렬과 회전각, 대칭 값, 바깥 상자의 크기와 위치를 함께 적습니다. 가운데는 움직이지 않습니다. 계산은 `src/model/section_rewrite.zig`에 있습니다.
- **묶기와 풀기**(`group`, `ungroup`): `members`는 묶음 안에서의 자리입니다. 묶음은 첫 개체의 문단에 놓이고, 푼 개체는 묶음이 있던 순서에 차례로 놓입니다.

여러 개체의 편집은 뒤에 있는 것부터 적용합니다. 줄 배치 기록을 지우면 그 뒤 노드의 번호가 바뀌기 때문입니다. 검사는 `tests/extended-edits.test.mjs`에 있습니다.
