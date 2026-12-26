# 표 나누기·붙이기와 개체 회전·묶기

`rewriteSection`(`js/section-rewrite.mjs`)은 구역 하나의 표나 개체를 통째로 옮겨 적는 편집입니다. HWPX는 `src/hwpx/section_rewrite.zig`, HWP5는 `src/hwp5/edit/section_rewrite.zig`가 저장된 본문을 고쳐 이력 하나로 바꿉니다. 화면에서는 `EDIT_OBJECTS_COMMAND`의 `rewrite`로 부릅니다.

- **표 나누기**(`table-divide`, `value`는 둘째 표의 첫 줄): 둘째 표는 새 문단에 놓입니다. 캡션은 첫 표에 남습니다.
- **표 붙이기**(`table-join`): 바로 아래 문단의 표를 붙입니다. 사이의 빈 문단은 없어집니다. 칸 수가 같아야 하고, 붙은 줄은 위 표의 칸 너비를 따릅니다.
- **회전과 대칭**(`turn-by`, `turn-to`, `flip-horizontal`, `flip-vertical`): 회전 행렬과 회전각, 대칭 값, 바깥 상자의 크기와 위치를 함께 적습니다. 가운데는 움직이지 않습니다. 계산은 `src/model/section_rewrite.zig`에 있습니다.
- **묶기와 풀기**(`group`, `ungroup`): `members`는 묶음 안에서의 자리입니다. 묶음은 첫 개체의 문단에 놓이고, 푼 개체는 묶음이 있던 순서에 차례로 놓입니다.

여러 개체의 편집은 뒤에 있는 것부터 적용합니다. 줄 배치 기록을 지우면 그 뒤 노드의 번호가 바뀌기 때문입니다. 검사는 `tests/extended-edits.test.mjs`에 있습니다.

## 개체의 점, 캡션, 번호, 묶음 안의 개체

`caption`은 캡션의 쪽(`value` 0 왼쪽, 1 오른쪽, 2 위, 3 아래)과 간격(`x`), 크기(`width`), 여백까지 넓히기(`y`)를 쓰고 캡션 문단의 줄 정보를 지웁니다. `number-kind`는 번호 종류를, `drop-cap`은 첫 글자를 담은 글상자의 모양을 적습니다. HWP에는 그 이름이 없어 글상자의 안쪽 여백만 0으로 바꿉니다.

`points`는 돌리지 않은 다각형과 곡선의 점을 새 상자(`width`, `height`)의 좌표로 바꾸며, `x`, `y`는 상자가 옮겨 간 거리입니다. 점은 상자의 네 변에 모두 닿아야 하고, 곡선은 점마다 다음 점으로 부드럽게 이어지는지(1)를 셋째 수로 적습니다.

`inside`는 묶음 `node` 안의 개체를 가리킵니다. `line-look`, `fill`, `shadow`, `picture-look`이 받고, `shift`는 그 개체를 `x`, `y`만큼 옮긴 뒤 묶음의 상자와 안의 개체 행렬을 다시 맞춥니다. 돌리거나 뒤집은 묶음은 거절합니다.

화면은 `objectDetails(section)`(`js/object-details.mjs`)로 개체마다 보호, 캡션, 번호 종류, 첫 글자 장식, 돌리기 전의 크기와 각도, 묶음 안에서의 네 꼭짓점을 읽습니다.
