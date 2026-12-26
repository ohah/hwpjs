# 도형의 위아래 본문 예약

[도형 내부 그림 소속](drawing-picture-scope.md)은 내부 인라인 그림을 본문 그림과 분리하는 계약과 후속 실제 참조 조사 결과를 소유합니다.

[혼합 표 앵커](inline-table-host-anchors.md)는 같은 문단의 표·도형·그림 표시 문자를 구분하는 계약을 소유합니다.

개체의 자리와 비어 있는 자기 줄의 규칙은 [한컴 조판 규칙](hancom-line-layout.md#떠-있는-개체의-자리)이 소유합니다.

## 책임

`drawing-page-reference.mjs`는 현재 UTF-16 앵커와 완전한 문단 행을 확인해 기준 영역을 선택합니다. 실제 도형 projection과 예약이 같은 함수를 사용합니다. 문단 기준 TOP_AND_BOTTOM·상단 정렬에서는 `flowAnchorY`를 사용해 예약 때문에 이동한 행을 다시 도형의 시작점으로 삼지 않습니다. 좌표 산술은 기존 `placeFloatingDrawing`을 재사용합니다.

`drawing-wrap-body-flow.mjs`는 원본 본문 재조판 콜백에 `rowY`와 `minimumRowPage`를 전달합니다. 페이지별 도형 예약은 기존 `intersectPictureLineRegions`에 위임하며, 가로 위치에 관계없이 위아래 감싸기의 전체 줄 제외와 외부 여백을 적용합니다. 예약이 바뀌면 원본에서 다시 조판하고 최대32회에 수렴하지 않으면 명시적으로 실패합니다. 기존 출력 행을 누적 이동하지 않습니다.

하위 조판기가 예약 옵션을 무시하거나 후속 표 배치가 예약 영역에 들어오면 `IncompleteDrawingWrapFlow`입니다. 본문 행뿐 아니라 제공된 표 collision footprint도 확인합니다. 변환된 본문 행은 별도 지원 전까지 거부합니다. 이 검사는 실제 표 외곽 inventory가 완전하다는 독립 보증을 대신하지 않습니다.

## 검증과 현재 연결 상태

`tests/hwpx/drawing-wrap-body-flow.test.mjs`의4개 검사는 원문·입력 불변, 예약과 실제 도형 좌표 일치, 앵커 유지, 외부 여백, 잘못된 예산, 비유한 기준점, 비수렴, 하위 본문 오류 전파, 옵션 무시 및 후속 표 침범 거부를 다룹니다. 기존 그림 정렬 회귀와 합쳐 격리 게시 소스5/5가 통과했습니다. 정규 HWPX 검사에 등록합니다.

2026-10-19 작업 트리에서는 본문·표 페이지 경로에 콜백을 연결한 후보를 검사했습니다. 추적 HWPX는 암호 기본 거부1개를 제외한45개가 기존과 같이 paginated입니다. 고정 폭/높이 측정의 Worker/페이지 검사이며 실제 글꼴 조판 동치나 전체 편집 검증은 아닙니다.

참조 `copay_cap_tac_table_leading.hwpx`와 `issue5543_carried_anchor_ladder.hwpx`는 도형 감싸기 정책 거부를 지난 뒤 `UnsupportedTablePagePictures`에서 중단됩니다. 도형 내부 문단에도 인라인 그림이 있으며 기존 본문 그림 분류·투영 순서와의 조합을 더 확인해야 합니다. 두 문서의 정상 페이지/화면 지원으로 집계하지 않습니다.

위 문단들은 예약 엔진의 초기 게시 기록입니다. 52faef85에서 본문/표 진입점 연결과 그림 캡션 복합 흐름을 게시했고 issue5543의 실제 Canvas 입력·저장 왕복을 확인했습니다. 현재 계약·고정 소스별 검증은 [그림 캡션 흐름](captioned-picture-flow.md)을 따릅니다. copay의 전체 페이지 지원은 여전히 완료되지 않았습니다.

## 폭 없는 문단 간격 행

문단 앞뒤 간격의 gap 행은 잉크 width가 없어도 배치된 referenceBoxes.column의 전체 폭을 점유합니다. 최종 도형 충돌 검사는 이 단의 x/width와 행의 y/height를 사용합니다. 폭 부재를 비유한 기하로 오인하지 않으며 간격 행을 검사에서 제외하지도 않습니다. 실제 예약 침범·단 좌표 누락은 계속 IncompleteDrawingWrapFlow입니다.

추가 회귀를 포함한 drawing-wrap-body-flow.test.mjs의5개 검사는 정상 폭 없는 간격·강제 침범·단 좌표 부재를 확인합니다. 문단 switch 값을 복원한 별도 native 후보에서 실제 간격 행이 나타나던 거부를 재현해 이 경계를 확인했습니다. 그 후보의 native 전체 검증과 제품 기본 WASM 승격은 별개입니다.

## 글이 없는 도형

HWPX의 글이 없는 사각형과 타원은 어울림이나 자리 차지일 때 윤곽 위의 점으로 된 다각형으로 바꿔(`web/preview/wrapped-shapes.mjs`) 다각형과 같은 길로 놓습니다. 타원은 글 뒤에서도 그렇게 합니다. HWP의 다각형, 호, 곡선도 같은 길을 씁니다. 비켜 가지 못한 줄이 남으면 빈 상자를 그리는 대신 그 도형을 제자리에 그립니다.
