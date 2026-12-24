# 표가 있는 본문의 글 속 개체

본문 배치기는 문서에 든 개체의 종류에 따라 나뉘어 있고, 가장 많은 경우를 다루는 것은 표 본문 배치기(`table-body-content-layout.mjs`, `floating-table-body-layout.mjs`)입니다. 새 개체를 지원할 때 배치기를 하나 더 만들지 않고, **글 속 개체를 크기가 정해진 글자로 재서** 이 배치기에 맡깁니다.

1. 개체의 크기를 구해 그 자리(`￼`)의 글자 폭과 높이로 돌려줍니다.
2. `inlineObjectAnchors`에 자리를 적습니다. 배치가 끝난 뒤 다른 코드가 개체를 놓을 자리에는 `placedLater: true`를 적습니다.
3. 배치된 줄에서 그 글자의 자리를 찾아 개체를 놓습니다.

| 개체 | 모듈 |
| --- | --- |
| 글자처럼 취급하는 도형 | `mixed-table-drawing-body.mjs` |
| 글자처럼 취급하는 묶음 | `table-group-body-layout.mjs` |
| 글자처럼 취급하는 타원 | `ellipse-body-layout.mjs` |

재는 함수가 받는 글자는 `￼`가 아니라 표시용 글자로 바뀐 뒤일 수 있습니다. 개체인지는 글자가 아니라 문단과 자리로 판단합니다.

묶음은 원래의 `inline-group-body-layout.mjs`를 먼저 쓰고, 표가 있어 배치하지 못할 때만 위 방식을 씁니다. 묶음 안의 그림·도형·글과 캡션은 두 경우 모두 원래 모듈이 놓습니다. 묶음 안의 글이 도형보다 조금 길면 도형 아래로 넘치게 둡니다.

각주가 있는 쪽은 `columnBottom`으로 아래쪽 자리를 비웁니다. 이 옵션은 도형이나 묶음이 섞인 본문에도 전달됩니다. 머리행을 반복하는 글 속 표가 나뉘는 경우만 아직 `UnsupportedPageColumnReservation`입니다.

## 남은 범위

- 글상자나 표 셀 안의 묶음, 글상자 안의 표와 섞인 묶음
- 묶음 안의 곡선 글상자가 표와 함께 있는 경우
- 셀 안에서 글이 둘러싸는 그림이 있는 떠 있는 표

```sh
node --test tests/hwpx/page-overflow-objects.test.mjs
```
