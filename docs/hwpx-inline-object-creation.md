# HWPX 새 차트·수식 생성

새 생성과 기존 개체 편집은 다른 명령이다. Core는 `INSERT_EQUATION_COMMAND`와 `CREATE_CHART_COMMAND`를 제공하며, 소스 SDK facade는 `insertEquation()`과 `createChart()`를 제공한다. 기존 차트 데이터·수식 스크립트 편집 API의 존재로 새 생성 지원을 추측하지 않는다. 설치 패키지·배포 엔진은 해당 버전과 ABI를 별도로 확인한다.

## 대상과 권한

- 일반 선택으로 요청할 때는 HWPX 첫 구역 `section=0`의 본문 커서가 대상이다. Core의 일반 선택은 문단 번호가 0부터 시작한다. 별도의 위치 조회 API에서는 문서 전체의 첫 문단을 1로 센다.
- 현재 상태의 owner·문서·세대·선택 버전과 UTF-16 scalar 경계를 검사한다. 전체 문단 텍스트를 원문 증인으로 사용하며 서로게이트 내부, stale 위치·상태를 거부한다.
- 전체 편집 문서와 Native history v2가 필요하다. HWP5, clipped/window/limited·읽기 전용, 복잡한 소유자와 기존 개체가 섞인 문단은 이 생성 계약의 대상이 아니다. Native는 field-free section·원본 cache·보안 메타데이터·parked document 예산을 추가로 검사한다.
- 일반 본문으로 표시됐다는 사실만으로 생성이 성공하는 것은 아니다. availability는 현재 SDK/Native 지원과 대상의 사전 관측이며, 최종 요청도 Native에서 거부될 수 있다. 생성 뒤의 임의 입력·문단 분할·연속 생성 조합은 별도 편집 계약이다.

## 셀 또는 다른 구역에 삽입하기

`inlineObjectPlacementVersion === 1`인 HWPX에서 `editor.getInlineObjectInsertTarget(selector, unit)`으로 현재 위치를 조회한다. 기존 문단은 `{ section, paragraph }`를 사용한다. 아직 저장하지 않은 새 표의 셀은 `{ section, created_cell: { identity, row, column } }`을 사용한다. 구역·행·열은 0부터 시작한다. 현재 표의 identity를 그대로 사용하며 임의의 문단 번호를 배정하지 않는다. `unit`은 해당 텍스트 안의 UTF-16 위치다. 결과를 명령의 `target`으로 넘기고 위치나 문서가 바뀌면 다시 조회한다.

새 표의 기본 테두리와 셀별 서식에 쓰이는 테두리 ID는 저장하면서 결정될 수 있다. 수식·차트·그림·[각주와 미주](hwpx-note-creation.md)는 같은 검증을 거친다. 현재 세션의 서식과 글꼴로 헤더와 표를 별도로 계산해 저장 후보의 헤더, 표 XML, 표가 속한 문단과 위치를 대조한다. 다른 셀이나 같은 본문을 대상으로 해도 모든 대기 중인 표가 일치해야 한다. 불일치하면 요청을 거부한다. 성공 시 한 번의 실행 취소로 삽입 전의 생성 표 상태를 복구한다.

데모에서 새 셀의 커서는 일반 문단 선택과 별도로 관리한다. 메뉴는 현재 편집 화면의 커서가 확인될 때만 이 위치를 표시 근거로 인정한다. 실제 삽입 요청은 Native가 돌려준 현재 대상과 실행 직전 커서 검사를 거친다.

### 기본 테두리 회귀 검증

수정 전에는 기본 테두리가 있는 새 표가 남아 있으면 셀과 본문에서 각각 네 종류 모두 `SourceBindingMismatch`가 발생했다. 저장 시 확정한 테두리 번호가 검증 시점의 임시 번호와 달랐다. 별도 계산으로 비교 기준을 맞춘 뒤 공개 SDK의 [삽입 검사](../tests/hwpx/created-grid-insertion.test.mjs) 8건에서 저장, 실행 취소와 다시 실행, 새 세션 열기를 확인했다. 셀 서식이 달라진 저장 후보는 계속 거부한다.

Chrome에서 새 문서의 기본 테두리 2행 2열 표 첫 셀에 수식, 차트, 각주, 미주를 각각 넣었다. 실행 취소한 파일과 다시 실행한 파일을 내려받아 네 테두리, 나머지 세 셀, 첫 셀의 해당 개체 한 개를 XML로 대조했다. 차트는 연결된 차트 XML과 OLE, 각주와 미주는 이모지를 포함한 본문도 확인했다. 초기 검증에서는 셀 차트와 미주를 넣으면 문단별 편집 화면으로 돌아갔다.

### 셀 차트의 크기와 페이지 배치

HWPX 데모는 새 표와 저장된 표 모두 현재 셀에서 좌우 안쪽 여백을 제외한 너비를 구할 수 있을 때 그 범위로 차트 너비를 제한한다. 초기 너비는 최대 20000 HWPUNIT이고 초기 높이는 너비의 60%와 6000 HWPUNIT 중 큰 값이다. 차트가 높으면 행이 늘어날 수 있다. 작은 차트는 축과 범례를 포함해 같은 비율로 그리며, 화면에서의 축소 한도는 절반이다. 이 배율은 문서에 저장하는 크기를 바꾸지 않는다.

페이지 배치와 인쇄는 글자처럼 취급한 최상위 표의 가로쓰기 셀에서 직접 문단과 차트의 OLE 대체 개체를 연결한다. 셀이 병합되거나 나뉘지 않고 현재 문단의 행과 셀 상자가 같은 페이지와 단에 하나씩 있어야 한다. 인쇄 단계에서 다시 계산한 차트 영역이 그 셀 안에 들어가는지 확인한다. 표를 가리키는 본문 문단에는 차트를 그리지 않는다.

Chrome에서 기본 5행 5열 표와 2행 2열 표의 첫 셀에 기본 묶은 세로 막대 차트를 넣고 2행 2열 표에서는 55 × 17 mm로 직접 지정한 경우도 확인했다. 삽입 및 재열기 후 모두 한 개의 차트가 배치됐다. 세 PDF에서 값 10, 20, 30에 맞는 막대 높이와 범주·계열 이름, 셀 안의 표시 범위를 확인했다. 이 검증은 다른 차트 조합이나 한컴과의 조판 일치까지 다루지 않는다.

### 셀 수식의 페이지 배치와 편집

새 표에 수식을 넣은 경우 [수식 소속 확인](hwpx-equations.md)과 [인쇄 범위 확인](host-print.md)을 모두 통과해야 PDF를 생성한다. 두 셀에 같은 문자열을 넣고 두 번째 셀의 이모지 뒤에 수식을 삽입하는 검사로 문단 번호, UTF-16 위치, 표와 목록의 번호를 대조한다. 본문 문단을 가리키는 기존 수식의 식별 정보는 셀에 사용할 수 없다.

새로 삽입한 셀 수식에 [색상 변경과 삭제](hwpx-equations.md)를 적용할 때는 현재 표와 저장 후보의 셀 주소를 대조한다. 수식 앞뒤의 문자와 다른 셀은 유지한다.

## 공통 caret과 빈 anchored 본문 예외

최종 Core의 내부 current-caret 검사는 selectionVersion, target/live의 collapsed caret·token·owner·affinity·UTF-16 경계를 공통으로 확인한다. 문서 삽입은 그 뒤 기존 strict plain body owner 규칙을 유지한다.

차트·수식 생성은 첫 구역 본문의 text가 빈 문자열이고 anchorEditable=true이며 caret0인 행도 허용한다. plainEditable 값을 바꾸거나 가짜 state를 만들지 않는다. 이 본문 예외는 비어 있지 않은 anchored 문단·셀·미편집/제한 행에 적용하지 않는다. 이 예외가 INSERT_DOCUMENT_COMMAND의 허용 범위를 넓히지 않는다. saved/live의 빈 두 번째 본문, 기존 문서 삽입 거부 및 이력 보존은 별도 r9 실제7개와 shared4/empty6 합성으로 구분한다.

## 차트 제목

제목을 지원하는 엔진은 `chartCreateTitleVersion` 1을 제공합니다. `options.title`을 지정하면 생성 명령이 차트 XML과 OLE 안의 차트에 같은 제목을 기록합니다. 생성 제목은 유니코드 스칼라 1~128개, UTF-8 512바이트 이하이며 탭과 개행을 허용하지 않습니다. 앞뒤 공백과 `_x0041_` 같은 문자 자체는 보존합니다. 제목을 생략한 요청은 기존 차트 생성 경로를 사용합니다.

## Core API

문서가 열린 뒤 `createParagraphSelection()` 또는 Surface가 만든 현재 선택을 사용한다. 다음 예시는 새 HWPX의 첫 일반 본문 커서에 차트 한 개를 생성한다. 이후 다른 개체를 만들 때는 최신 상태와 지원되는 별도 커서를 다시 관측한다.

```ts
import {
  createParagraphSelection,
  CREATE_CHART_COMMAND,
  getInlineObjectInsertAvailability,
} from '@ohah/hwpjs';

const coordinates = { section: 0, paragraph: 0, startUnit: 0 };
await editor.setSelection(createParagraphSelection(editor.getEditorState(), coordinates));
const state = editor.getEditorState();
const availability = getInlineObjectInsertAvailability(state, 'chart');
if (!availability.enabled) throw Error(availability.reason);
const result = await editor.dispatchCommand(CREATE_CHART_COMMAND, {
  target: createParagraphSelection(state, coordinates),
  selectionVersion: state.stateVersion,
  options: {
    width: 20000,
    height: 12000,
    categories: ['가', '나'],
    series: [{ name: '계열 1', values: [10, 20] }],
  },
});
```

`INSERT_EQUATION_COMMAND`도 `{target, selectionVersion, options}`를 받는다. 수식 options는 다음처럼 모든 geometry·metadata를 명시한다.

```ts
const options = {
  script: 'x over y',
  width: 6000,
  height: 2000,
  baseLine: 85,
  baseUnit: 1000,
  version: 'Equation Version 60',
  font: 'HYhwpEQ',
};
```

크기·baseUnit은 HWPUNIT 원값이다. 수식 스크립트는 원문으로 저장하며 크기를 자동 계산하지 않는다. 빈 스크립트도 허용한다. `chart`를 생략하면 기존 2D 묶은 세로 막대형 요청을 유지한다. 명시한 `chart`는 아래 종류별 계약을 사용한다. Core `values`는 유한한 number 배열이다. 범주·계열의 순서를 유지한다. 범주형·주가·표면형은 각 계열의 값 수가 범주 수와 같아야 한다. 분산형·버블은 categories가 빈 배열이고, 각 계열의 X·Y 값 수와 버블 크기 값 수가 같아야 한다. 범주 최대4096·계열 최대64·총 점 최대16384, 수식 스크립트 최대1MiB, 직렬화 요청 최대8MiB의 제한을 적용한다.

큐 진입 전에 배열·문자열·target을 소유 복사하고, 큐 및 Runtime admission에서 현재성을 다시 검사한다. 같은 캡처의 두 번째 요청이 첫 생성 뒤 stale이 되면 거부한다. 앞선 생성의 이력을 취소하거나 두 번 실행하지 않는다.

## 소스 SDK facade와 구형 ABI

`js/hwpx-editor.mjs`의 `createHwpxEditor(wasmModule)`로 연 세션에서 history v2를 활성화한다. 수식은 `{section, paragraph, start, expectedText, script, width, height, baseLine, baseUnit, version, font}`, 차트는 아래 wire DTO를 사용한다.

```js
const request = {
  target: { section: 0, paragraph: 1, unit: 1, expected_text: 'a😀b' },
  size: { width: 20000, height: 12000 },
  data: {
    categories: ['가', '나'],
    series: [{ name: '계열 1', values: ['1.50', '-2e2'] }],
  },
};
const outcome = sdk.createChart(request);
```

SDK의 차트 wire 값은 검증된 유한 숫자 문자열이며 Core의 number options와 구별한다. 반환값의 `application`은 applied/unapplied/unknown으로 분류한다. 거부·불확실 결과를 자동 재시도하지 않는다. 성공은 단일 parked history edge이고, undo/redo는 생성된 host·OPF·차트/OLE 자원을 함께 복원한다. 생성 시 preview는 stale이며 reflow가 필요하다.

생성 ABI는 `hwpx_edit_insert_equation`·`hwpx_edit_create_chart` 두 개다. old879는 history v2가 있어도 이 ABI가 없으며 SDK는 `InlineObjectInsertionUnavailable`, Core는 `rejected-unapplied`로 거부한다. 기존 bytes·history가 보존되는지 실제 구 엔진 회귀로 확인한다. export 이름만으로 전체 생성 지원을 선언하지 않는다.

## 조합 차트 공개 생성

HWPX에서 기존 `CREATE_CHART_COMMAND` 옵션에 `combo`를 지정합니다. `chart`는 단일 유형용이므로 함께 지정할 수 없습니다. 기존 생성 대상, 원문 증인, 선택 버전과 history v2 계약을 적용합니다. `getInlineObjectInsertAvailability(state, 'chart', 'combo')`로 현재 위치의 가용성을 확인합니다.

- `combo: {}`는 공유 값 축입니다. `combo: { secondary_axis: { minimum, maximum } }`는 오른쪽 값 축을 생성합니다.
- 모든 계열에 `family: 'column' | 'line'`과 `value_axis: 'primary' | 'secondary'`가 필요합니다. 세로 막대 계열과 꺾은선 계열을 각각 하나 이상 순서대로 입력합니다. 막대는 항상 기본 축을 사용하고 꺾은선은 오른쪽 축이 있을 때만 보조 축을 사용합니다.
- 오른쪽 축의 최솟값은 최댓값보다 작아야 하고 모든 꺾은선 값은 경계를 포함한 범위에 있어야 합니다. Core는 수를 받고, SDK `createChart()` 요청의 `data.combo` 경계와 계열의 `values`는 숫자 문자열입니다.
- SDK `chartCreateComboVersion()`과 Core content의 같은 필드는 별도 optional Native capability의 정확한 값 1을 요구합니다. 기존 단일 유형 profile v1만 있는 엔진에서는 조합을 보내지 않습니다. 데모 차트 종류에서 조합을 고른 뒤 각 계열 종류와 값 축을 지정합니다.

CLI의 `apply`와 MCP의 `apply_document_changes`는 같은 `chart-create` 작업과 SDK 페이로드 검증기를 사용합니다. 입력은 `payload.size`와 `payload.data`이며 조합 설정은 `payload.data.combo`에 둡니다. CLI는 원본 위치를 조회하거나 편집하기 전에 조합 기능 버전 1을 확인합니다. 후보 공개 패키지의 실제 WASM으로 두 경로에서 공유 축·오른쪽 축 파일을 저장했으며, 독립 검사에서 본문 참조, 플롯 순서와 축 범위, 원본 숫자 문자열, Chart XML과 OLE 사본의 일치를 확인했습니다. [CLI 작업 예제](../apps/docs/docs/guide/cli.md#hwpx-조합-차트-만들기)

Native는 기존 본문 배치와 이력 경로를 사용하고 OOXML을 Chart XML과 OLE에 같은 바이트로 저장합니다. 통합 WASM에서 공유 축과 좌우 축의 생성·저장·재열기·실행 취소를 검증했습니다. Chromium 데모에서는 새 HWPX에서 오른쪽 축 범위 900–1700과 꺾은선 값 1000·1500·1300을 입력해 생성했습니다. 저장본의 독립 ZIP·CFB·XML 검사와 재열기에서 축, 값, 두 OOXML 사본을 확인했습니다.

## 현재 입력 메뉴

데모 `입력 → 차트`와 `입력 → 수식`, 추가 도구의 차트·수식 버튼은 같은 생성 경로를 사용한다. 기존 `도구 → 기존 차트 데이터 편집`·`기존 수식 편집`과 구별한다. 차트 창은 종류·종류별 옵션과 범주·계열·숫자 grid를 제공한다. 분산형·버블은 X·Y를, 버블은 크기도 직접 입력한다. 주가형은 HLC/OHLC 역할 순서를 입력한다. 값을 다른 종류로 자동 추정하지 않는다. 수식 창은 script와 명시 크기, 고급 metadata를 받는다. UI 크기 입력은 mm, baseUnit 입력은 pt를 기존 단위 helper로 변환한다.

창을 열 때 현재 selection/state를 캡처하고 실행 직전에 다시 검사한다. 미지원 엔진·이력·owner 또는 선택 변경은 이유와 함께 비활성화/거부한다. 기존 개체 편집 버튼이 활성이라는 이유로 생성 버튼을 활성화하지 않는다. 메뉴 항목이 존재한다는 사실은 권한이나 GUI 통과 증거가 아니다.

## 검증 계층

다음 기본 생성 검증과 16종 확장 검증은 별도 분모다. 확장은 포맷을 적용한 소스의 Native 집중25개와 실제 Core 배포 산출물16종·소스 facade16종에서 생성·저장·undo/redo·재열기를 확인했다. 저장한32개의 ZIP/XML·내장 OLE/CFB·종류별 데이터·축 연결은 독립 비교기로 일반/최적화 모드에서 확인했다. 구형 엔진 거부·할당 전 입력 거부·기존 기본 요청 보존도 별도로 검사했다. 실제 공개 umbrella 패키지의 표준 exports 경로는 막대·버블·주가·표면형4개의 생성·저장·재열기·undo/redo로 별도 확인했다. 앞의32개를 umbrella32개로 합산하지 않는다. 이는 설치한 npm 패키지나 브라우저32개 검사라는 뜻이 아니며, 실제 Canvas·공개 배포는 각각 별도 확인한다.

- 합성27: DTO·optional ABI·소유 복사·큐/현재성·결과 분류. 실제 WASM·GUI 검사가 아니다.
- 실제 일반 SDK13: 소스 facade6/Core7의 단일 이력, 저장·재열기·undo/redo, 구879 부재 거부·Native 거절 후 redo 보존. 명시 WASM과 고정 합성 HWPX를 사용한 Node 검사다.
- 독립 ZIP/XML: 원문·삽입 위치·geometry·값·자원·비대상 payload·이력 바이트를 normal/`-O`로 판정하고 잘못된 기대값을 반려한다. OLE 내부의 전체 CFB stream 비교는 별도 증거다.
- Native 집중29와 NoResize OOM은 해당 Native 소스·엔진·검사 분모의 증거다. 위13개나 GUI 검사로 이름을 바꾸거나 합산하지 않는다.
- GUI 생성·저장·편집·fresh reopen은 실제 브라우저/엔진/소스와 종료 기록을 별도로 갖는다. headless·합성·Native 통과는 모든 HWPX/한컴 상호운용·전체 편집 지원을 뜻하지 않는다.

정규 명령과 CI 입력은 [개발·검증 명령](development-commands.md#hwpx-inline-object-creation)을 따른다. 최종 공개 채택 전에는 새 WASM의 기존 HWP5 profile/owner-window 회귀도 별도로 유지한다.

## 차트 종류와 데이터

명시적 종류는 Native `hwpx_edit_chart_create_profile_version()`의 값이 1인 엔진에서만 사용한다. 구 엔진에서 종류를 무시하고 기본 막대형으로 만드는 fallback은 없다. Core의 `getInlineObjectInsertAvailability(state, 'chart', profile)`에도 같은 profile을 전달할 수 있다.

| 종류              | `chart.kind`                                           | 추가 필수 옵션·데이터                                                                       |
| ----------------- | ------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| 2D·3D 막대        | `barChart`, `bar3DChart`                               | `bar_direction: 'col' 또는 'bar'`, `grouping`                                               |
| 2D·3D 꺾은선·영역 | `lineChart`, `line3DChart`, `areaChart`, `area3DChart` | `grouping`                                                                                  |
| 2D·3D 원형        | `pieChart`, `pie3DChart`                               | 계열 1개, 음수 불가                                                                         |
| 도넛              | `doughnutChart`                                        | 계열별 고리, 음수 불가                                                                      |
| 보조 원형         | `ofPieChart`                                           | `of_pie_type: 'pie' 또는 'bar'`, 계열 1개, 음수 불가                                        |
| 방사형            | `radarChart`                                           | `radar_style: 'standard', 'marker', 'filled'` 중 하나                                       |
| 분산형            | `scatterChart`                                         | `scatter_style`, 빈 `categories`, 계열별 `x_values`                                         |
| 버블              | `bubbleChart`                                          | 빈 `categories`, 계열별 `x_values`, 음수가 아닌 `bubble_sizes`                              |
| 주가형            | `stockChart`                                           | `stock_layout: 'highLowClose' 또는 'openHighLowClose'`, 정확한 HLC/OHLC 순서의 `stock_role` |
| 2D·3D 표면        | `surfaceChart`, `surface3DChart`                       | `wireframe: boolean`, 최소 2계열 × 2범주의 직사각형 행렬                                    |

HWPX 2D 도넛 미리보기는 명시된 `c:holeSize/@val`을 바깥 반지름에 대한 비율로 사용하고, `<c:holeSize/>`에는 ECMA-376 Part 4의 Transitional `dml-chart.xsd`에 정의된 속성 기본값 10%를 적용한다. 이 기본값은 Canvas 기하 계산에만 사용하며 Native 관측값은 `null`로 유지한다. `c:holeSize` 요소 자체가 생략된 경우에는 스키마가 값을 공급하지 않으므로 미리보기를 계속 보류한다. [ECMA-376 스키마 배포본](https://ecma-international.org/publications-and-standards/standards/ecma-376/)

기준 `898f2428`에서 저장소의 50% 도넛 fixture와 해당 XML 요소의 `val`만 생략한 사본을 같은 Reader Worker·WASM·Canvas 경로로 비교했다. 기준에서는 50% 파일만 그려졌으며, 후보에서는 두 파일 모두 두 고리와 각각 50%·10% 구멍을 그렸다. 원형 차트도 같은 경로에서 채워진 부채꼴을 그렸다. Canvas 호출은 모의 DOM에서 검증했다.

HWPX 방사형 차트 미리보기의 축·눈금·범주명은 [공유 Canvas 방사형 계약](hwp5-chart-current-create.md#방사형-차트)을 따른다.

### 기존 HWPX 조합 차트 미리보기

같은 `plotArea`에서 2D 묶은 세로 막대 뒤에 표준 2D 꺾은선이 나오는 경우를 지원한다. 각 플롯은 하나 이상의 계열을 가질 수 있다. 공유 값 축에서는 두 플롯이 동일한 범주·값 축 노드를 가리키고 축이 서로를 교차 대상으로 참조해야 한다. 현재 허용 범위는 보이는 아래·왼쪽 축, 양쪽의 명시적 `autoZero`, 값 축의 명시적 `crossBetween=between`, 동일한 범주 인덱스와 이름, 유효한 선형 범위와 유한한 계열 값이다. 선과 범주 라벨은 막대 묶음의 중심에 맞추고, 범주 역순에서도 기존 막대 배치 방향을 따른다. 막대는 0과 원본 값 사이의 사각형을 플롯에서 잘라 그린다. 0이 축 범위 밖이면 범주 축과 눈금을 가까운 플롯 경계에 둔다. 꺾은선은 원래 좌표의 선분과 플롯 경계의 교차점을 구해 그리며, 범위 밖 점의 표식은 생략한다. 저장된 값과 축 범위는 그대로 유지된다. 범례와 색은 플롯 및 계열의 원본 등장 순서를 따른다. `midCat`, 사용자 지정 교차점, 결측값, 범주 불일치, 유효하지 않은 축 범위 및 역순 값 축은 보류한다. 색과 직선은 기존 미리보기 정책을 따른다.

값 축이 둘이면 공통 범주 축 하나를 왼쪽 막대 축과 오른쪽 선 축이 함께 참조해야 한다. 범주 축은 왼쪽 값 축에서 0을 교차하고, 오른쪽 값 축은 `crosses=max`(정방향) 또는 `min`(범주 역순)으로 오른쪽 끝에 놓인다. 두 값 축의 범위는 각각 계산한다. 명시 범위는 두 값 축 모두 0을 생략할 수 있으며 각 계열은 연결된 값 축의 플롯 범위에서 잘린다. 오른쪽 라벨과 주요 눈금은 오른쪽 스케일을 사용하고, 가로 격자는 왼쪽 스케일을 따른다. 별도 범주 축, 숨김 값 축, 로그·역순 값 축 등은 보류한다.

Reader는 교차·간격 조건을 원본 XML에서 확인해 선택적 `combo_between_category_axes` 또는 `combo_distinct_value_axes` 관측을 내보낸다. 미리보기는 같은 Canvas 플롯의 범주 중심을 공유하며 값은 연결된 축의 스케일로 투영한다. 조합 차트 생성과 원본 스타일 재현은 이 범위에 포함되지 않는다.

`bb31e0c72` 기준에서 저장소의 추적 막대·꺾은선 HWPX로 만든 결정적 합성 차트를 실제 Reader Worker와 WASM으로 열었다. 기준 Canvas는 조합을 보류했고, 후보에서는 두 계열의 값 비율, 축 참조·선언 순서, 범주 역순, 명시 상한, 색과 그리기 순서를 검증했다. 독립 Canvas 좌표 검사는 모의 DOM을 사용했다. 단일 플롯 16개는 기존 Reader 패킷과 기하를 비교했다. `904a32af7` 기준의 확장 검증에는 혼합 부호, 음수 전용, 막대·선 각 두 계열, 역순 범주, 교차 눈금, 범위 밖 값과 결측값 사본을 추가했다. 실제 Reader WASM은 기준과 후보에 동일하게 사용했다.

`5652bd253` 기준에서 독립 값 축을 참조하는 OOXML 합성 HWPX를 Native Worker가 읽었으나 기존 Canvas는 보류했다. 후보는 같은 범주 축과 두 값 축의 실제 노드 연결 및 좌우 스케일, 오른쪽 눈금과 라벨 좌표를 정방향·역방향에서 검증했다.

`grouping`은 `standard`, `stacked`, `percentStacked`이며 막대형만 `clustered`도 허용한다. `scatter_style`은 `none`, `line`, `lineMarker`, `marker`, `smooth`, `smoothMarker` 중 하나다. 주가형은 low≤open/close≤high 관계를 검사한다. 종류에 불필요한 필드나 자동 생성한 X·버블 크기·주가 역할은 허용하지 않는다.

Core의 `values`·`x_values`·`bubble_sizes`는 number 배열이고 소스 facade wire는 검증된 십진 문자열 배열이다. 명시적 차트 종류를 선택한 UI는 빈 문자열·16진수·공백을 숫자로 바꾸지 않으며 number 변환으로 십진값이 달라지면 거부한다. chart를 생략한 기존 기본 입력 경로는 종전 number 변환을 유지하므로 이 정밀도 검사와 구분한다. 명시 종류의 전체 점 예산은 보조 캐시도 포함하므로 기존 기본 막대형과 허용 최대값이 항상 같지는 않다.

예를 들어 기존 Core 명령의 `options`를 다음으로 바꾸면 명시적 X·Y 분산형을 생성한다.

```ts
const options = {
  width: 20000,
  height: 12000,
  chart: { kind: 'scatterChart', scatter_style: 'marker' },
  categories: [],
  series: [{ name: '측정값', x_values: [1, 3, 8], values: [10, 20, 15] }],
} as const;
```

이 문서의 생성 계약은 HWPX 본문 커서 기준이다. 셀 안 생성, 문서에 있는 조합 차트의 계열 구조 편집, 임의 서식·레이아웃 편집은 각각 열린 범위다. HWP5의 지원 종류와 저장 조건은 [HWP5 차트 생성 계약](hwp5-chart-current-create.md)을 따른다.

다중 계열 합성 HWPX를 Chromium에서 열어 차트 아래 본문에 키 입력한 뒤 저장하고 다시 열었습니다. 저장된 구역 XML에 입력이 남았으며 차트 XML은 원본과 바이트 단위로 같았습니다. 별도 입력·실행 취소 실행에서 Canvas의 파란 막대 내부 픽셀을 48프레임 동안 표본 확인했고, 그 지점에서 색상 변화나 Canvas 교체는 관측되지 않았습니다. 이 검사는 차트 전체 픽셀이나 다른 조판 구성을 검사하지 않습니다.

## 항목이 적은 방사형 차트

방사형 차트는 항목이 하나면 점을, 두 개면 선분 하나를 그립니다. 채움 스타일의 다각형은 항목이 셋 이상이고 결측값이 없을 때 그립니다. 기존 차트 데이터와 저장 형식은 유지합니다.

로컬 공식 데모에서 공개 HWPX 차트 생성 예제 16개가 각각 용지 위에 차트 하나를 표시했습니다. 별도로 생성하고 다시 연 2항목 HWPX도 Vanilla·React·Svelte 데모에서 확인했습니다. 한글의 원본 조판과 픽셀을 대조하는 검증은 별도입니다.
