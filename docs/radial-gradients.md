# 도형과 셀의 원형 그라데이션

HWPX의 `gradation type="RADIAL"`과 HWP5의 종류 2 그라데이션을 도형, 타원, 표 셀에 그립니다. 결재 문서의 공 모양 글머리표처럼 작은 타원에 자주 쓰입니다.

- 첫 색이 중심(`centerX`, `centerY` 백분율)에 있고, 마지막 색은 중심에서 가장 먼 모서리에 닿습니다. 단계 수와 번짐 중심은 선형 그라데이션과 같은 `gradient-step-stops.mjs`로 나눕니다.
- 계획의 이름은 `center_gradient`입니다(`selected-fill-plan.mjs`, `hwp5-drawing-paint-plan.mjs`, `hwp5-table-border-plan.mjs`). 칠은 `drawing-fill-paint.mjs`의 `drawingFillStyle`이 만듭니다.
- 중심이 오른쪽 위인 두 회색 셀은 원본 미리보기와 띠 하나하나까지 맞춘 규칙(`radial_gradient`, `table-radial-fill.mjs`)이 따로 있고, 이것을 먼저 씁니다.
- Canvas에 원형 그라데이션이 없으면 다른 색으로 대신하지 않고 그리지 않습니다.

## HWP5 타원의 채우기

표 28의 채우기 비트와 표 30의 종류를 구분합니다. 표 95~97에 따라 읽은 타원에서 원형 그라데이션을 그릴 때 선이 없더라도 칠을 유지합니다. 단색과 원형 그라데이션을 함께 저장한 경우에는 양쪽 모두 불투명하고 단색에 무늬가 없으며 색과 단계가 유효할 때만 HWPX와 같은 순서로 원형 그라데이션을 그립니다. 원본의 두 채우기 정보는 바꾸지 않습니다. 원뿔형, 투명도, 무늬 조합과 지원하지 않는 색을 임의의 단색으로 바꾸지 않습니다.

97번 변환 HWP의 세 타원은 두 채우기를 함께 썼고 155번의 아홉 타원은 원형 그라데이션만 썼습니다. 두 경우 모두 중심은 가로 38%, 세로 30%입니다. 이전에는 타원 배치가 빠져 혼합 개체 단계에서 `UnsupportedHwp5RectangleRoot`로 인쇄를 거절했습니다. 수정 후 Chrome에서 두 문서를 인쇄했습니다. 97번은 웹에서 변환본 67쪽, 원본 68쪽이고 한컴 인쇄본은 두 형식 모두 68쪽입니다. 155번의 [표지 빈 칸 배치](hancom-line-layout.md#표지의-마지막-빈-셀)와 구분합니다. 색 띠별 한컴 일치는 확인하지 않았습니다. `tests/hwp5/preview-drawing-styles.test.mjs`에서 타원과 채우기의 연결, 색상 순서, 투명도와 무늬의 거부를 검사합니다.

```sh
node --test tests/hwpx/center-gradient.test.mjs tests/hwpx/print-radial-table.test.mjs
```
