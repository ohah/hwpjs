# HWPX 차트 레이아웃 지원 경계

`chart_plot_kind`는 OOXML 차트 종류 16개를 읽습니다. `chart-preview-primitives`는 각 단일 플롯 종류를 표시 함수에 연결하며, 표시 가능한 입력 조건은 종류별로 다릅니다. 아래 표는 구현 경계와 집중 검사 범위를 기록합니다.

| 축            | 현재 소스 근거                                               | 구현과 미완료                                                                                                                                                                                                                                 |
| ------------- | ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 타입          | chart_plot_kind.zig / chart-preview-primitives.mjs           | 단일 플롯 16종과 [범주 축을 공유하는 2D 세로 막대·꺾은선 조합](hwpx-inline-object-creation.md#기존-hwpx-조합-차트-미리보기)에 표시 경로가 있습니다. 값 축 하나 또는 별도 좌우 값 축을 지원합니다. 지원 범위를 넘는 3D 조건이나 필수 설정이 누락된 입력은 거부할 수 있습니다. |
| 축            | chart_axis_values / chart_axis_scaling / chart-value-scale   | ID·cross 링크·위치·삭제·스케일 읽기, 기본 눈금 preview. 지원되는 2D 묶은 막대에서 majorTickMark 원값을 주 눈금선에 반영합니다. major/minor unit·교차좌표·숫자 서식·minor tick/원본 tick skip 미완                                             |
| 범례          | chart-preview-legend-layout / preview-text-layout            | 현재 계열명과 제한된 preview 줄 배치. 원본 legend 위치·overlay·서체·정밀 wrap 미반영                                                                                                                                                          |
| 데이터 레이블 | chart_display_snapshot / preview annotations                 | 값·이름 조회와 텍스트 데이터는 있으나 원본 dLbls 위치/형식·leader lines의 일반 레이아웃/paint 없음                                                                                                                                            |
| 좌표          | chart-bar-layout / chart-series-data / createChartValueScale | 제한 타입의 현재 숫자·간격·반전·clip 좌표. 원본 전체 스타일·plot manualLayout·정밀 자동 축/글꼴은 미완                                                                                                                                        |
| 개체 배치     | chart-preview-layers / chart-anchor-geometry                 | 기존 host 크기·앵커와 명시 기준 영역 재사용, 불확실 owner/transform 거부. chart 내부 레이아웃의 완전 동치 아님                                                                                                                                |
| 페이지        | chart-page-layout / chart-inline-page-reservations           | 지원 owner/배치·reservation 조건하에 페이지/inline 연결. 모든 표셀·모든 대체 표현·전체 문서 조판 지원 아님                                                                                                                                    |
| 원본/unknown  | chart_resource_values / chart_source_context                 | 표시 snapshot은 저장 SSOT가 아님. 원문/지원 편집은 Native 소유. unknown 보존과 parser/표시 지원은 별개; 전체 unknown 편집·저장 완료를 주장하지 않음                                                                                           |

[주 눈금선 계약](hwpx-chart-major-ticks.md)의 변경은 2D 묶은 막대의 원본 명시 주 눈금 종류를 기존 preview 축에 반영하는 작은 구현입니다. 전체 차트 레이아웃, 웹한글기안기 동일 렌더링, 모든 타입 지원으로 확대하지 않습니다.

`node --test tests/hwpx/chart-family-completion.test.mjs`는 16종의 분기 목록, 대표 입력의 도형·Canvas 호출, 거부 경계를 검사합니다. 실제 문서 전체 조판과 HWP5 저장·편집의 검증 범위는 해당 기능별 문서를 따릅니다.

입력 중 표시 자원의 수명과 임시 화면의 경계는 [차트 입력 화면 유지](chart-input-display-continuity.md)가 소유합니다.
