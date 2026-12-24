# 쪽 옆의 메모 칸

메모는 본문에 붙은 문단 목록입니다. 쪽에 인쇄되는 내용이 아니므로 본문을 배치할 때는 빼고, 배치가 끝난 쪽 오른쪽에 카드로 놓습니다. 메모가 있어도 쪽 나눔은 메모가 없는 문서와 같습니다.

## 자료

- HWP5는 문단 흐름의 `memo_node`로 묶습니다(`hwp5-memo-content.mjs`, `hwp5-memo-pane-content.mjs`).
- HWPX의 메모 문단은 `fieldBegin type="MEMO"` 안의 `subList`에 들어 있습니다. 엔진은 문단 흐름의 `memo_context`에 필드(`field_node`), 목록(`list_node`), 메모가 달린 문단(`anchor_node`)의 요소 번호를 적습니다(`memo_paragraph_context.zig`). 메모 안에 있는 표의 문단은 표의 것이므로 적지 않습니다.

`selectMemoPane`이 문서를 본문과 메모로 나누고, `attachMemoPane`이 배치된 본문에 카드를 붙입니다. 쪽 보기와 쪽으로 배치하지 못한 문서의 흐름 보기가 같은 함수를 씁니다.

## 자리

HWPX 메모는 달린 문단의 첫 줄과 같은 높이에 놓습니다. 앞 메모와 겹치면 그 아래로 내립니다. HWP5는 달린 문단을 아직 알 수 없어 구역의 첫 쪽부터 차례로 놓습니다.

## 남은 범위

- 표나 그림이 든 메모는 나누지 않으며, 이런 문서는 메모를 본문과 함께 흐름 보기로 표시합니다(`memoPaneError`).
- 메모와 본문을 잇는 선, 메모가 달린 글자의 강조, 작성자와 날짜는 표시하지 않습니다.
- 메모를 새로 넣거나 지우는 편집은 없습니다. 메모 안의 글은 고칠 수 있습니다.

```sh
node --test tests/hwpx/memo-pane.test.mjs
zig build test -- --test-filter "a memo paragraph names"
```
