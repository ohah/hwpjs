# 쪽 옆의 메모 칸

메모는 본문에 붙은 문단 목록입니다. 쪽에 인쇄되는 내용이 아니므로 본문을 배치할 때는 빼고, 배치가 끝난 쪽 오른쪽에 카드로 놓습니다. 메모가 있어도 쪽 나눔은 메모가 없는 문서와 같습니다.

## 자료

- HWP5는 문단 흐름의 `memo_node`로 묶습니다(`hwp5-memo-content.mjs`, `hwp5-memo-pane-content.mjs`). 필드의 끝 표식에 적힌 메모 번호로 달린 문단(`memo_anchor`)과 본문에서 나오는 차례(`memo_order`)를 찾습니다. 메모 목록은 만든 순서로 저장되므로 이 차례로 다시 늘어놓습니다.
- HWPX의 메모 문단은 `fieldBegin type="MEMO"` 안의 `subList`에 들어 있습니다. 엔진은 문단 흐름의 `memo_context`에 필드(`field_node`), 목록(`list_node`), 메모가 달린 문단(`anchor_node`)의 요소 번호를 적습니다(`memo_paragraph_context.zig`). 메모 안에 있는 표의 문단은 표의 것이므로 적지 않습니다.

`selectMemoPane`이 문서를 본문과 메모로 나누고, `attachMemoPane`이 배치된 본문에 카드를 붙입니다. 쪽 보기와 쪽으로 배치하지 못한 문서의 흐름 보기가 같은 함수를 씁니다.

## 자리

메모는 달린 글이 시작하는 줄과 같은 높이에 놓습니다. 앞 메모와 겹치면 그 아래로 내립니다. 달린 글의 자리는 두 형식의 엔진이 문단 흐름에 함께 적습니다(`memo_text_ranges.zig`, HWP5는 `memo_text`). 화면은 그 글의 바탕을 칠하고 카드까지 점선으로 잇습니다(`memo-text-marks.mjs`, `memo-pane-paint.mjs`). 표 셀의 배경에 가려지지 않도록 쪽을 다 그린 뒤 곱하기로 칠합니다. 인쇄와 PDF에는 나오지 않습니다. 달린 문단을 알 수 없는 HWP5 메모는 구역의 첫 쪽부터 차례로 놓습니다. 카드의 제목은 본문에서 나오는 차례, 작성자, 넣은 시각입니다. 작성자와 시각은 필드 명령 `MEMO/…/시각/시각/작성자/\;;`에서 읽습니다(`src/model/memo_writer.zig`). 저장된 시각은 UTC이고 읽는 사람의 시간대로 표시합니다. 값이 없으면 번호만 보입니다.

카드의 제목이나 여백을 눌러도 커서는 그 메모의 가장 가까운 줄에 놓입니다(`memoCardRows`).

## 남은 범위

- 표나 그림이 든 메모는 나누지 않으며, 이런 문서는 메모를 본문과 함께 흐름 보기로 표시합니다(`memoPaneError`).
- 메모를 [새로 넣고](control-insertion.md) [지우고](field-removal.md) 메모 안의 글을 고칠 수 있습니다.

```sh
node --test tests/hwpx/memo-pane.test.mjs tests/list-selection-owner.test.mjs
zig build test -- --test-filter "a memo paragraph names"
```

## 긴 문서의 본문과 메모

`attachMemoPane`은 기본 행 수 한도를 본문과 같은 `DISPLAY_BOUNDS.maxRows`에서 가져옵니다. 본문을 먼저 센 뒤 남은 자리만 메모에 씁니다. 호출자가 더 작은 한도를 정하면 그대로 적용합니다. `tests/hwpx/memo-pane.test.mjs`는 본문이 2만 행을 넘는 경우와 명시한 한도가 본문 또는 메모를 수용하지 못하는 경우를 검사합니다.

2026-12-30 로컬 재현에서 62번 HWP의 HWPX 변환본은 [각주 반올림](plain-footnote-continuation.md#쪽-아래에-맞춘-각주의-반올림), 9개 구역 65곳의 [셀 높이](cell-height-equalization.md#변환한-표의-행-높이), 메모 한도 순으로 조판이 막혔습니다. 세 가지를 수정한 웹 편집기에서 Chrome으로 받은 PDF는 417쪽이고 전 쪽에서 글자가 추출됐습니다. 한컴 뷰어는 원본과 같은 변환본을 각각 416쪽으로 인쇄했습니다. 한 쪽 차이가 남습니다.
