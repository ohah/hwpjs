# HWPX 차트의 명시 주 눈금선

## 혼합 차트 보조축 검사

`tests/canvas/hwpx-combo-fixture.py`의 오른쪽 축은 900부터 1700까지 200 간격으로 바깥 눈금을 지정합니다. `tests/canvas/hwpx-combo-preview.test.mjs`에서 Reader Worker가 전달한 두 가지 혼합 차트 모두 다섯 위치에 각각 한 번씩 오른쪽으로 눈금이 그려지는지 검사합니다. 이 검사는 합성 문서의 Canvas 좌표를 다룹니다. 실제 이중 축 문서를 한컴 뷰어와 대조한 결과는 별도로 확인해야 합니다.

## 원값과 표시 계약

`chart_axis_values.Axis.major_tick_mark`는 기존 축 owner에서 읽는 선택적 `Field(TickMark)`입니다. `cross`/`in`/`none`/`out`을 구분하며 직접 child·namespace·중복·정수 node·할당자 정리는 기존 공통 계층을 재사용합니다. 미지 enum은 명시 오류, 원소 부재는 null, val 없는 원소는 value=null입니다. 저장 모델과 편집 권한을 만들지 않습니다.

기준은 Microsoft의 [MajorTickMark](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.drawing.charts.majortickmark?view=openxml-3.0.1)와 [TickMarkValues](https://learn.microsoft.com/en-us/dotnet/api/documentformat.openxml.drawing.charts.tickmarkvalues?view=openxml-3.0.1)입니다. schema 기본값을 raw 부재에 채우거나 미지 값을 none으로 바꾸지 않습니다. 외부 구현 코드를 도입하지 않았습니다.

기존 chart display wire의 axes 배열에 additive 필드가 포함됩니다. JS decoder는 구 Native의 필드 생략·null·val-null과 명시 값을 구분하고 전체 chart graph의 node alias를 검사합니다. 기존 응답 한도와 raw 원본 보존은 유지합니다. 새 export나 setter는 없습니다.

Canvas에는 축이 있는 모든 평면 차트와 3차원 막대가 이 값을 전달합니다. 기하는 원본 axPos가 아래/왼쪽 모서리와 일치할 때만 추가합니다. 불확실/다른 위치는 `unsupported_position` 진단과 함께 눈금선을 생략하고 자료는 보존합니다.

눈금선의 길이는 기본 크기에서 5 CSS px이고 cross는 양쪽으로 그립니다. 항목 축의 눈금선은 항목 사이에 있습니다. 세로축에서도 명시한 눈금선을 각 위치에 그립니다. [한컴 차트 모양](hancom-chart-layout.md)에 평면·입체 차트의 인쇄 대조 근거가 있습니다. 축 교차점과 tick skip의 원본 조판은 미완료이며 exact=false를 유지합니다. [전체 지원 경계](hwpx-chart-layout-coverage.md)를 따릅니다.

## 짧은 축

눈금의 수는 축의 길이가 정하므로 이웃한 숫자는 겹치지 않습니다. 로그 축처럼 눈금을 고를 수 없는 축은 숫자를 일정한 간격으로 솎습니다. 격자와 눈금선은 모두 그리고, 생략한 숫자 수는 미리보기 상태에 합산합니다. 이 경계는 `tests/hwpx/print-chart-cell-ticks.test.mjs`에서 확인합니다.

## 비용

새 기하는 n=수치 눈금 수+항목 눈금 수에서 한 번씩 순회하며 최대 n개의 segment를 만듭니다. 64/128/256 입력에서 fraction 읽기·출력 각n을 확인했습니다. 측정과 코드상 순회 상한은 구분합니다. 기존 XML·snapshot·축 연결·데이터 정렬과 Set 기반 DTO 검증까지 전체 pipeline의 최악 O(n)을 증명한 것은 아닙니다. 임시 표시 축 보고서 바이트가 증가하고 기존 allocator·응답 예산에 청구됩니다. Session/history/checkpoint·문서 수명 cache는 추가하지 않습니다.

## 실제 검증과 배포 경계

격리 source9/19805218 기준 전용 Native는 실제6개 통과·건너뜀0입니다. 모델 회귀4+실fixture1+wrapper1이며 정규 root에는 모델4만 등록합니다. 할당 실패 회귀는 시험 안에 포함됐지만 failpoint 회차수를 별도로 계수하지 않았습니다. Native가 출력한 typed 축 DTO를 독립 Python XML 기대값 및 기존 d849 응답의 나머지 모든 축 필드와 비교하고 같은 DTO로 JS8을 통과했습니다. 정규 순수5와 중복되므로 합산하지 않습니다. 명령은 [개발·검증 명령](development-commands.md#chart-major-ticks)을 따릅니다.

실 `묶은세로막대형.hwpx`(SHA256 e8ffa2ef81e630b5ac7e0a230c101924b96bd4d61be958cf608161bfe9a7365a)에서 원본 out 두 개·수치 눈금5+항목 눈금4=segment9를 확인했습니다. Canvas 대역에서 막대12와 좌표는 그대로이고 lineTo는7→16입니다. 반전·음수 범위·한 점·0치수·숨김·미지/부재/legacy·node 충돌·오류/한도를 검사했습니다.

원본 저장 byte 동치는 기존 d849 editor의 읽기 전용 대조입니다. 새 Native Session 저장·새 전체 WASM/SDK/Worker·실 Canvas 픽셀·독립 변경 ZIP/XML oracle 결과가 아닙니다. source 추가만으로 운영/공개 데모 반영을 주장하지 않으며, 새 WASM과 source graph가 일치하는 공식 SDK 및 실브라우저 fixture 검증이 별도로 필요합니다. 첫 음수0 비교 실패와 수정 후 결과는 별도 보존했습니다.

공식 단독 검증은 고정 입력에서 root 5,036통과·1skip, 별도 text9 통과(합계 5,045통과·1skip), ReleaseSafe 6/6 단계로 종료했습니다. cached 참조 테스트는 이번 통과 수에 더하지 않았습니다. 새 WASM `0071ef3d5d47aa93fe9cf10f73ad376777c47534dc179a299db1602d0c785a2c`는 ABI 이름·서명 보존을 확인했으며, SDK·실제 Canvas·운영 반영은 별도입니다.
