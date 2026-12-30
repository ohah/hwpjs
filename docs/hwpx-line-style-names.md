# 선 종류의 이름과 그리기

셀 테두리·대각선, 도형 윤곽선, 밑줄·취소선, 글상자 테두리가 함께 쓰는 선 종류의 이름, 저장 값, 그리는 비율을 소유합니다.

## HWPX의 DOT과 DASH

한글은 **파선을 `DOT`, 점선을 `DASH`로 저장합니다.** 명세의 이름과 반대이며 버전과 무관합니다. 다른 이름은 명세와 같습니다.

| 그려지는 선 | HWPX | HWP5 셀 테두리 |
| --- | --- | --- |
| 파선 (긴 토막) | `DOT` | 2 |
| 점선 (짧은 토막) | `DASH` | 3 |

- `underline-styles.hwpx`는 줄마다 밑줄 이름을 본문에 적어 두었습니다. "대시밑줄"이 `DOT`, "점선밑줄"이 `DASH`입니다.
- `복학원서.hwpx`의 PDF에서 `DASH` 0.12mm는 0.48pt 토막과 0.72pt 간격이고, 시험지 PDF에서 `DOT` 0.2mm는 4.08pt 토막과 2.52pt 간격입니다.
- `shaperect`처럼 HWP, HWPX, 한글 HTML이 모두 있는 문서에서도 같습니다.

[line_style_values.zig](../src/hwpx/line_style_values.zig)의 `exchanged`가 파일의 이름과 뜻을 서로 바꿉니다. Native가 읽을 때와 쓸 때 한 번씩만 거치므로 조회 결과, API, 화면은 뜻 그대로의 이름(`DASH`는 파선, `DOT`은 점선)을 씁니다.

## 취소선의 `3D`

한글은 취소선이 없는 글자를 `<hh:strikeout shape="NONE">` 또는 `shape="3D"`로 저장합니다. 표본 HWPX의 글자 모양 29,866개 가운데 7,853개가 `3D`이고, 모두 평범한 글자입니다. 그래서 `3D`는 취소선이 꺼진 것으로 읽습니다. 켜면 `SOLID`로 바꾸고, 끈 채로 두면 원래 값을 그대로 둡니다. 판정은 `character_strike_values.zig`의 `enabled` 하나가 합니다.

## HWP5 셀 테두리의 번호

셀 테두리와 대각선의 종류는 명세 표 25의 값에 1을 더한 번호이고 0은 선 없음입니다. [border-fill-values.mjs](../js/border-fill-values.mjs)의 `HWP5_BORDER_LINES`와 [border_fill_patch.zig](../src/model/border_fill_patch.zig)의 `hwp5_styles`가 같은 순서입니다.

| 번호 | 이름 | 번호 | 이름 | 번호 | 이름 |
| --- | --- | --- | --- | --- | --- |
| 0 | NONE | 6 | LONG_DASH | 12 | WAVE |
| 1 | SOLID | 7 | CIRCLE | 13 | DOUBLEWAVE |
| 2 | DASH | 8 | DOUBLE_SLIM | 14 | THICK3D |
| 3 | DOT | 9 | SLIM_THICK | 15 | THICKREV3D |
| 4 | DASH_DOT | 10 | THICK_SLIM | 16 | 3D |
| 5 | DASH_DOT_DOT | 11 | SLIM_THICK_SLIM | 17 | REV3D |

12번부터는 아직 그리거나 새로 넣지 않습니다. 문서에 있으면 그대로 보존합니다.

## 그리는 비율

[line-strokes.mjs](../web/preview/line-strokes.mjs)가 굵기의 배수로 비율을 소유합니다. 화면, 인쇄, 새 표, 도형, 취소선이 같은 표를 씁니다.

| 종류 | 토막과 간격 |
| --- | --- |
| DOT | 1.42, 2.15 |
| DASH | 7.2, 4.4 |
| DASH_DOT | 15.5, 4.33, 1.42, 4.33 |
| DASH_DOT_DOT | 15.5, 4.33, 1.42, 4.33, 1.42, 4.33 |
| LONG_DASH | 15.5, 4.33 |
| CIRCLE | 지름이 굵기인 원, 중심 간격 2 |
| DOUBLE_SLIM | 중심에서 ±0.37에 굵기 0.24인 두 줄 |
| SLIM_THICK, THICK_SLIM | 0.24와 0.5인 두 줄 |
| SLIM_THICK_SLIM | 0.16, 0.4, 0.16인 세 줄 |

이중선까지는 한글 HTML과 PDF의 좌표에서 잰 값입니다. 굵기가 다른 두 줄과 세 줄은 좌표를 잴 표본이 없어 정한 값입니다.

## 모서리

한글 HTML의 좌표에서 확인한 규칙입니다.

- 가로 실선은 만나는 세로 선 굵기의 절반만큼 양 끝이 더 나갑니다. 세로 실선은 늘이지 않습니다.
- 이중선이 이중선과 만나면 바깥 줄은 길게, 안쪽 줄은 짧게 끝나 모서리가 맞물립니다(`chart.HTML`). 만나는 이중선이 없으면 자기 줄 굵기의 절반만큼 나갑니다(`noori.html`).
- 이웃 셀이 같은 자리에 그리는 파선은 표의 원점부터 무늬를 세어 토막이 겹칩니다.

## 검증

[선 비율](../tests/line-strokes.test.mjs), [HWP와 HWPX 짝의 셀 510개](../tests/table-paint-formats.test.mjs), [테두리 선](../tests/hwpx/table-border-paint.test.mjs), [대각선](../tests/hwpx/table-diagonal-paint.test.mjs), [인쇄](../tests/hwpx/print-nested-table.test.mjs) 회귀가 있습니다. 편집 범위는 [셀 테두리 편집](cell-border-editing.md)과 [대각선](table-cell-diagonal.md)을 따릅니다.

## 화면의 가는 선

한글은 화면에서 한 픽셀보다 가는 선도 한 픽셀로 긋고, 파선과 점선의 토막도 그 굵기에 맞춥니다. HWPX에 든 첫 쪽 그림(`Preview/PrvImage.png`)과 견줘 확인했습니다. [device-lines.mjs](../web/preview/device-lines.mjs)가 표 테두리와 쪽 테두리를 화면 픽셀에 맞추고, 이중선은 두 줄 사이를 한 픽셀 이상 띄웁니다. 도형 윤곽선과 직선은 굵기만 한 픽셀 이상으로 합니다. 인쇄에서는 저장된 굵기를 그대로 씁니다.

## HWP5 글자 모양의 취소선

표 35의 bit 26–29는 표 25의 선 종류를 가리킵니다. `strike-style.mjs`는 취소선이 켜져 있으면 `underline-style.mjs`와 같은 0부터 시작하는 선 번호를 사용하고, 취소선 자체의 COLORREF를 읽습니다. 셀 테두리의 번호 보정은 적용하지 않습니다. 0·1 외에 점선, 겹선, 물결선 등 2–12도 해석합니다. 13–15와 해석할 수 없는 색은 표시하지 않습니다. 기존 HWPX 모양과 원본 저장 값은 유지합니다.

58번 HWP의 글자 모양 17은 취소선이 켜져 있고 선 번호가 7입니다. 웹에서 이 값이 빠져 24쪽 ‘장치는’ 뒤 공백과 110쪽 ‘843℃’ 뒤 괄호에 가는 이중선이 보이지 않았습니다. 한컴오피스 한글 Viewer 12.31.10의 원본과 변환본 인쇄에서 두 위치 모두 선이 있습니다. 수정 후 웹 두 형식에서 해당 부분을 긴 변 5,400픽셀로 확대해 비교한 결과 두 부분 모두 같았습니다. 한컴과의 선 굵기·간격 차이는 남았습니다. 전체 114쪽을 긴 변 1,350픽셀로 그리면 두 웹 형식의 차이는 104쪽에만 있고 채널당 최대 3입니다. `tests/line-strokes.test.mjs`에서 번호, 이중선 두 획, 색상 순서, 꺼진 상태와 미지원 값을 검사합니다.
