# HWP5 표의 앞뒤 순서와 문단 정렬

명세 4.3.9 개체 공통 속성의 `z-order`는 부호 있는 32비트 정수입니다. `hwp5TableGeometry`는 글자처럼 놓지 않고 글 앞이나 뒤에 놓는 표의 `layoutSource.z_order`를 표시 위치 정보로 전달합니다. `projectOverlayTablePage`는 값이 없으면 계속 거절합니다. `tests/hwp5/table-size-protection-geometry.test.mjs`에서 음수와 양수, 0, 부호 있는 정수의 경계 및 범위 밖 값을 확인합니다.

문단을 기준으로 놓는 개체 하나의 위치는 `projectFloatingPicturePage`에서 구합니다. 명시적인 `flowParagraphBox`를 우선합니다. 한 단 너비를 차지하는 한 줄이 개체 표식으로만 구성됐다면 글자 정렬로 이동한 커서의 가로 좌표를 문단 시작점에 더하지 않습니다. `tests/hwpx/picture-paragraph-page-fragment.test.mjs`에서 너비 100, 시작점 20인 단 가운데 너비 10인 개체의 왼쪽 좌표가 114.5에서 65로 돌아왔습니다. 명시적인 문단 상자를 준 경우도 확인합니다.

[양식이 있는 월간 달력](hwp5-form-source-query.md)의 2010년 3월 제목은 이전에 오른쪽 가장자리로 밀려 일부가 잘렸습니다. [Chrome과 한컴 인쇄 대조](hancom-line-layout.md)에서 달력 위쪽 가운데에 표시되는 것을 확인했습니다.

## 5.1.0.0의 표 끝에 남는 2바이트

59번 CFB 보정본의 표 71개를 레코드 단위로 읽었을 때 각각 표 끝의 두 바이트가 0이었습니다. 미리보기에서 사용하는 네이티브 정보는 길이만 제공합니다. 따라서 이 두 바이트의 값이나 의미를 확정하지 않습니다.

`projectOpaqueHwp5Tables`에서 구역 버전 5.1.0.0, 영역 수 0, 개체 추가 길이 0, 표 추가 길이 2, 알려진 플래그이며 표 노드와 단일 오류의 원값이 일치하는 경우만 미리보기를 만듭니다. `tableExtraBytes`를 남기고 미검증으로 표시합니다. 기본 `hwp5TableGeometry`의 거절과 원본은 유지합니다. `tests/hwp5/table-size-protection-geometry.test.mjs`에서 길이, 버전, 표 노드, 오류 중복 및 원본 보존을 검사합니다.
