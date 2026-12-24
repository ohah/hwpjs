# 도형과 셀의 원형 그라데이션

HWPX의 `gradation type="RADIAL"`과 HWP5의 종류 2 그라데이션을 도형, 타원, 표 셀에 그립니다. 결재 문서의 공 모양 글머리표처럼 작은 타원에 자주 쓰입니다.

- 첫 색이 중심(`centerX`, `centerY` 백분율)에 있고, 마지막 색은 중심에서 가장 먼 모서리에 닿습니다. 단계 수와 번짐 중심은 선형 그라데이션과 같은 `gradient-step-stops.mjs`로 나눕니다.
- 계획의 이름은 `center_gradient`입니다(`selected-fill-plan.mjs`, `hwp5-drawing-paint-plan.mjs`, `hwp5-table-border-plan.mjs`). 칠은 `drawing-fill-paint.mjs`의 `drawingFillStyle`이 만듭니다.
- 중심이 오른쪽 위인 두 회색 셀은 원본 미리보기와 띠 하나하나까지 맞춘 규칙(`radial_gradient`, `table-radial-fill.mjs`)이 따로 있고, 이것을 먼저 씁니다.
- Canvas에 원형 그라데이션이 없으면 다른 색으로 대신하지 않고 그리지 않습니다.

사각형(`SQUARE`)과 원뿔형(`CONICAL`), 투명도가 있는 그라데이션, 곡선 도형의 그라데이션은 아직 지원하지 않습니다. 한컴오피스 화면과 색 띠를 직접 대조하지는 않았습니다.

```sh
node --test tests/hwpx/center-gradient.test.mjs tests/hwpx/print-radial-table.test.mjs
```
