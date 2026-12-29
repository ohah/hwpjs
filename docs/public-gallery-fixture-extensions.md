# 공개 갤러리의 고정 파생 예제

HWP5 바깥 여백 예제는 이미 공개된 `picture-resize.hwp`와 `textbox.hwp`의 별도 파생본입니다. 활성 정책 `tools/pages-demo/public-gallery-fixtures.json`은 승인된128개 target 정책과 byte 동일합니다. 원본126개 정책은 `public-gallery-fixtures-126.json`에 byte 그대로 보존합니다. 원본 두 문서와 파생 두 문서의 bytes·ID를 바꾸지 않습니다. 파생본은 여백 편집 전의 SQUARE 작성 예제이며 자체 빈 문서나 최신 조판을 증명한 파일로 표시하지 않습니다.

`hwp5-outer-margins-fixture-receipt.json`과 `hwp5-outer-margins-fixture-policy.json`은 역사적126→128 확장의 고정 자료로 유지합니다. 영수증은 원본·파생본의 크기·SHA와 helper·emitter·실행 산출물·독립 raw 검증을 고정합니다. 작성에서 바뀐 스트림은 `BodyText/Section0`뿐입니다. 작성 중 명시적으로 사용한 stale-layout 허용과 내부 줄 배치 캐시의 한계를 제품 기본 저장 동의로 전파하지 않습니다.

## 현재128개 정책의 반영

기본 producer와 docs·정규 CI의 기존 generic 정책 경로는 현재128개를 검증합니다. 정책, catalog, 두 예제, manifest, 정상 SDK·UI·엔진 핀을 Main이 함께 반영해야 합니다. 정책 소스만 갱신하고 실제 공개 디렉터리가126개인 중간 상태는 기본 검증을 통과하지 않습니다. source-only 준비를 gallery 복사나 배포 완료로 읽지 않습니다.

```sh
node tools/build-public-demo.mjs \
  --source zig-out/verification/EXACT-source \
  --wasm /absolute/pinned/hwpjs.wasm \
  --out zig-out/verification/EXACT-gallery128
```

기본 경로는 현재128개 baseline을 사용하며 확장 영수증이나 파생 입력을 별도로 읽지 않습니다. producer는 선택된 정책으로 공개 inventory·URL allowlist·manifest의 fixture 목록을 생성합니다. 파일만 덧붙이거나 manifest를 수작업으로 고치지 않습니다.

`public-gallery-current-sources.json`은 현재128개 ID의 입력 경로와 활성 정책 SHA를 고정합니다. 기존126개는 공개 baseline 경로, 파생 두 개는 승인된 `tools/pages-demo/fixtures/` 입력 경로입니다. 확인되지 않은 commit을 sourceHEAD로 추측하지 않습니다. 실행할 checkout과 실제 bytes는 정책의 크기·SHA로 다시 인증해야 합니다. 기존 `public-gallery-sources.json`은 과거의 부분 source metadata로 byte 그대로 보존하며 현재128개 복원 명부로 사용하지 않습니다.

```sh
node tools/build-pages-demo.mjs \
  --bundle-dir zig-out/verification/EXACT-gallery128 \
  --fixture-policy tools/pages-demo/public-gallery-fixtures.json \
  --out zig-out/verification/EXACT-pages128
```

## 과거126→128 확장의 재현

이 모드는 원래 영수증의 정확한126개 manifest·catalog·기존 파일 전체가 baseline인 별도 소스에서 사용합니다. `--fixture-extension`을 지정하면 producer의 baseline 정책은 보존한126개 스냅샷으로 선택됩니다. 현재128개 공개 bundle에 같은 영수증을 다시 적용하는128→130 동작은 허용하지 않습니다.

```sh
node tools/build-public-demo.mjs \
  --source zig-out/verification/EXACT-source \
  --wasm /absolute/pinned/hwpjs.wasm \
  --out zig-out/verification/EXACT-historical-replay \
  --fixture-extension "$PWD/tools/pages-demo/hwp5-outer-margins-fixture-receipt.json"
```

기존 영수증 경로와 SHA,126개 baseline 전체, 새 두 파일의 크기·SHA와 공개 부모를 인증하는 검사는 유지합니다. 관련 없는 파일, 기존 ID 덮어쓰기, 경로·symlink·해시 변조를 거부합니다. 기존 확장 시험의126개와 영수증 hash 기대도 보존된 스냅샷을 대상으로 유지합니다. 새로운 활성화 시험은 현재128개와 원래126개의 엄격한 관계 및 CI·producer의 정책 선택을 따로 검사합니다.

## 집중 검사

```sh
node --test --test-concurrency=1 \
  tools/pages-demo/gallery-policy-activation.test.mjs \
  tools/pages-demo/fixture-extension.test.mjs \
  tools/tests/public-demo-fixtures.test.mjs
```

정책·메타데이터·합성 바이트 조립과 실패 원자성 검사입니다. `tests/tools/pages-demo-fixture-policy.test.mjs`는 현재 source-map과 정책 SHA를 확인한 뒤 실제 baseline bytes로 임시 gallery를 조립하는 별도 시험입니다. gallery 복사가 금지된 source-only 준비에서는 이 시험을 실행하지 않습니다. 전체 producer, Native, SDK, browser, 공개 복사·배포 및 한글 수용 검증과 각각 구분합니다.

## Anchored picture examples: source-only 131 to 133 successor

The active policy candidate appends only `anchored-picture.hwp` and
`anchored-picture.hwpx`, two pre-edit derivatives of the existing approved
`picture-resize.hwp` and `picture-resize.hwpx` examples. The former 131-file
policy is preserved byte for byte as `public-gallery-fixtures-131.json`.
The historical 126, 128, 129 and vertical-margin receipts remain unchanged.
Earlier count-specific sections describe their respective historical cohorts.

`anchored-picture-fixture-receipt.json` binds exactly the 131-file base manifest,
the two parents, the two new files, the target policy and the catalog bytes.
`anchored-picture-fixture-provenance.json` records bounded independent parent
and resize-save checks. The edited reference saves are not public assets.
The HWP5 example includes repository-owned synthetic body text and source layout
caches; this does not establish fresh reflow or successful default saving.
When saving requires stale-layout consent, use the existing visible consent flow.
The HWPX derivative changes only the existing picture positioning attributes.
No external image, font, implementation or private example is added.

The Pages picker receives public IDs and labels through the existing
`publicFixtureModules(policy)` build boundary. Do not append files to a generated
gallery, hand-edit its manifest, or weaken the baseline validator. Until the
133-file bundle is adopted, rebuild from the exact 131-file baseline with the
registered extension and a separately qualified anchored-picture SDK source and
WASM. The policy patch alone does not qualify that product source or WASM.

```sh
node tools/build-public-demo.mjs \
  --source zig-out/verification/QUALIFIED-anchored-source \
  --wasm /absolute/pinned/anchored/hwpjs.wasm \
  --out zig-out/verification/NEW-anchored-gallery133 \
  --fixture-extension "$PWD/tools/pages-demo/anchored-picture-fixture-receipt.json"
node tools/build-pages-demo.mjs \
  --bundle-dir zig-out/verification/NEW-anchored-gallery133 \
  --fixture-policy tools/pages-demo/anchored-picture-fixture-policy.json \
  --out zig-out/verification/NEW-anchored-pages133
```

These commands are a handoff recipe, not evidence of a build or publication.
Activate policy, source metadata and the exact official 133-file output together.
An ordinary producer still rejects a 131-file public baseline against the new
133-file policy; that strict mismatch remains intentional.

## HWP5 가로 묶은 막대 차트

`hwp5-horizontal-chart-fixture-receipt.json`은 보존한 133개 정책에
`hwp5-chart-create-horizontal-bar.hwp` 하나를 추가합니다. 기준 파일은
`image-insert-blank.hwp`입니다. 제품 브라우저에서 가·나·다 범주와
3, -2, 7을 입력해 만들고 저장한 파일을 사용합니다. 재열기 후 그리기 요소를
비교했고, 저장본의 OOXML 차트 방향·그룹화·계열 값과 내장 PNG를 독립 검사했습니다.

공식 생성기에는 이 영수증을 `--fixture-extension`으로 전달하고
`hwp5-horizontal-chart-fixture-policy.json`에 대조해 134개를 검사합니다.
목록, 원본 경로 메타데이터, 갤러리를 함께 갱신합니다.

## HWP5 기본 원형 차트

`hwp5-pie-chart-fixture-receipt.json`은 보존한 134개 정책에
`hwp5-chart-create-pie.hwp` 하나를 추가합니다. 기준 파일은
`image-insert-blank.hwp`입니다. 실제 브라우저에서 가·나·다와 1, 2, 3을
입력해 생성하고 저장한 파일입니다. 독립 CFB/XML 검사는 축 없는 단일 2D
원형 차트, 범주·값, 내장 이미지와 Worker PNG의 바이트 일치를 확인합니다.

공식 생성기에는 이 영수증을 `--fixture-extension`으로 전달하고,
`hwp5-pie-chart-fixture-policy.json`에 대조해 135개를 검사합니다.

## 139개 정책의 표 셀 연속 병합 예제

HWP5·HWPX 표 병합 예제는 공개 빈 문서 생성기에서 만든 2행 3열 표입니다. 두 행에서 왼쪽 두 셀을 차례로 합칠 수 있으며 오른쪽 셀은 비교용입니다. HWP5의 덮이는 셀은 비워 두었고 HWPX에는 병합 뒤에도 보존되는 문단을 넣었습니다.

기존 137개 정책은 `public-gallery-fixtures-137.json`에 유지합니다. `table-merge-fixture-receipt.json`은 기존 manifest, 두 빈 문서, 두 예제의 해시와 확인 결과를 연결합니다. 활성 정책과 정적 자산은 기존 137개를 그대로 유지하고 두 파일만 추가합니다.

## 떠 있는 HWP5 차트 위치 편집 예제

140개 정책은 139개 예제에 `hwp5-floating-chart-offset.hwp` 하나를 추가합니다. 공개 원형 차트 예제의 공통 컨트롤 헤더에 떠 있는 상태와 시작 위치를 기록해 만들었습니다. 예제에서 가로 1500·세로 750 HWPUNIT를 조회하고, 별도의 수정 저장본에서 요청한 두 위치 필드를 제외한 본문과 차트 리소스가 원본과 같은지 확인했습니다.

## HWP5 기본 도넛 차트

141개 정책은 보존한 140개 예제에 `hwp5-chart-create-doughnut.hwp`를 추가합니다. 공개 빈 HWP5 문서의 본문에서 Chromium 편집기로 분류 1·2·3과 값 1, 2, 3을 입력한 뒤 다운로드하고 다시 열었습니다. 저장 파일의 OOXML과 내장 PNG를 각각 확인했습니다.

`hwp5-doughnut-chart-fixture-receipt.json`은 기준 manifest와 기존 정책, 새 파일의 출처·크기·해시, 대상 목록을 연결합니다.

## HWP5 기본 영역 차트

142개 정책은 보존한 141개 예제에 `hwp5-chart-create-area.hwp`를 추가합니다. Chromium 편집기에서 분류 1·2·3과 두 계열의 값 4·−3·6 및 1·2·3을 입력해 생성하고, 저장 파일을 다시 열었습니다. OOXML의 범주·값 축과 내장 PNG를 별도로 확인했습니다. `hwp5-area-chart-fixture-receipt.json`은 기준 목록과 추가된 파일의 해시를 연결합니다.

## HWP5 기본 분산형 차트

143개 정책은 142개 기존 예제를 보존하고 `hwp5-chart-create-scatter.hwp`를 추가합니다. Chromium 편집기의 분산형 차트 입력에서 두 계열의 X·Y 좌표를 입력하고 저장·재열기했습니다. 독립 검사에서 저장된 좌표와 연결된 두 값 축, 내장 PNG의 표시 점을 확인했습니다.

## HWP5 기본 거품형 차트

144개 정책은 기존 예제 143개를 보존하고 `hwp5-chart-create-bubble.hwp`를 추가합니다. Chromium 편집기에서 두 계열의 X·Y·크기를 입력해 생성하고 저장한 파일입니다. 재열기 후 숫자 축과 점을 확인했고, 독립 검사로 OOXML의 좌표·크기·면적 설정과 내장 PNG를 확인했습니다.

## HWPX 같은 축 세로 막대·꺾은선 차트

163→164 확장은 **[기능 예제] HWPX 같은 축 세로 막대·꺾은선 차트**를
추가합니다. 한 범주 축과 한 값 축을 공유하는 세로 막대(1.5, 20, 0)와
꺾은선(10, 40, 5)이 들어 있습니다. 저장소의 막대·꺾은선 예제를 입력으로
`python3 tests/canvas/hwpx-combo-fixture.py same`에서 생성한 파일입니다.

공식 producer에 `--fixture-extension "$PWD/tools/pages-demo/hwpx-same-axis-combo-fixture-receipt.json"`을
전달하고, 다음 Pages 조립에서 `--fixture-policy tools/pages-demo/hwpx-same-axis-combo-fixture-policy.json`을
사용합니다. 확장은 `5652bd253`에 체크인된 163개 갤러리를 사용합니다.
검증 산출물 `combo-signed-gallery`와 체크인된 기준의 manifest SHA-256은
`fccdc40866e6cd3f15f04e6fca43adad41bc0b8d0d79481223403f9701a53b9e`입니다.
공개 가이드에서 예제를 내려받을 수 있습니다.

독립 ZIP/XML 검사는 두 계열의 값과 공통 축을 확인했습니다. 기준 갤러리의
WASM으로 실제 HWPX를 열어 구역 하나를 확인했습니다.

## HWPX 좌우 값 축 세로 막대·꺾은선 차트

164→165 확장은 **[기능 예제] HWPX 좌우 값 축 세로 막대·꺾은선 차트**를
추가합니다. 세로 막대는 왼쪽 자동 범위(이 예제에서는 0–20), 꺾은선은
오른쪽 명시 범위(900–1700)를 사용하며 두 계열은 같은 세 범주를 공유합니다.
저장소의 막대·꺾은선 예제에서
`python3 tests/canvas/hwpx-combo-fixture.py dual`로 생성합니다.

공식 producer의 `--fixture-extension`에
`tools/pages-demo/hwpx-dual-axis-combo-fixture-receipt.json`을 전달하고,
Pages 조립에 `tools/pages-demo/hwpx-dual-axis-combo-fixture-policy.json`을
사용합니다. 기준은 `620bdc6d0`의 `combo-dual-gallery`입니다.
공개 가이드에서 예제를 내려받을 수 있습니다.

## HWPX 좌우 값 축 차트 데이터 편집

165→166 확장은 **[기능 예제] HWPX 좌우 값 축 차트 데이터 편집**을
추가합니다. 세로 막대와 꺾은선의 기존 숫자 값을 편집할 수 있도록
Chart XML과 OLE의 `OOXMLChartContents`를 같은 바이트로 구성했습니다.

`b17be8ef2`의 `combo-data-gallery`를 기준으로 공식 producer에
`--fixture-extension tools/pages-demo/hwpx-editable-dual-axis-combo-fixture-receipt.json`을
전달합니다. Pages 조립에는
`tools/pages-demo/hwpx-editable-dual-axis-combo-fixture-policy.json`을 사용합니다.
활성 정책과 공개 다운로드 목록은 166개 산출물 채택 시 함께 갱신합니다.

이 HWPX 확장으로 정책과 source map이 166개가 됐습니다. 공개 가이드에서 해당 편집 예제를 내려받을 수 있습니다.

## HWP5 조합 차트 데이터 편집

`df39ab5d1`의 166개 공개 갤러리를 기준으로 공유 값 축과 오른쪽 값 축 HWP5 예제를 한 개씩 추가합니다. 기존 파일은 `public-gallery-fixtures-166.json`의 순서와 해시를 유지합니다.

두 예제는 공개 WASM과 `tests/own-chart-create/public-combo-create.test.mjs`로 생성한 자체 문서입니다. 생성기의 빈 HWP5는 기존 `image-insert-blank.hwp`와 바이트가 같으며 재현한 두 조합 파일은 최초 생성본과 일치했습니다. 오른쪽 축 범위는 900~1700입니다.

공식 producer의 `--fixture-extension`에 `tools/pages-demo/hwp5-editable-combo-fixture-receipt.json`을 전달합니다. 168개 정책과 source map이 두 예제를 활성화합니다. 가이드의 편집 절차는 HWP5 조합 데이터 편집 지원이 연결된 통합 번들을 대상으로 합니다.

## HWP5·HWPX 차트 제목 편집

168→170 확장은 제목이 있는 조합 차트 두 개를 추가합니다. 기존 파일 목록과 해시는 `public-gallery-fixtures-168.json`에 그대로 보존합니다. 두 예제 모두 공개 빈 문서와 같은 바이트에서 시작해 Chromium 편집기로 생성하고 저장한 합성 문서입니다.

HWP5 예제는 오른쪽 값 축을 쓰며, 실제 제목 편집 시험의 입력과 바이트가 같습니다. HWPX 예제는 값 축을 공유하며, 저장한 Chart XML과 OLE의 제목 일치 및 브라우저 표시를 확인했습니다. 각 출처 JSON에 생성 조건과 검증 자료 해시를 기록했습니다.

공식 producer에는 `--fixture-extension tools/pages-demo/chart-title-fixture-receipt.json`을 전달합니다. 이 영수증은 `367bf48e9`의 168개 공개 목록과 manifest에 결속됩니다. `tools/pages-demo/chart-title-fixture-policy.json`으로 170개 출력을 대조합니다.

## 2026-12-30 기존 HWP 예제 36개 교체

공개 170개 중 [한컴 뷰어가 손상 경고를 표시한 HWP 36개](hwp5-new-section-children.md)를 고쳤습니다. 파일명, 순서, 이름표와 내려받는 주소는 유지했습니다. 나머지 134개는 바이트가 같습니다. 36개 교체 직후 정책의 SHA-256은 `139b133a1dae40bb4201cd11ffd54680c205f09d34b1f7ba775e7862c749aa39`입니다.

- 이전 170개 정책은 `chart-title-fixture-policy.json`입니다. 이전 HWP 31개는 기존 확장 입력에, 원래 공개 디렉터리에만 있던 5개는 `tools/pages-demo/fixtures/legacy-170/`에 보존했습니다. 과거 레코드 번호나 저장 바이트를 검증하는 시험은 이 파일을 사용합니다. PAGE의 부모 증명도 당시의 빈 문서를 사용합니다.
- 활성 경로의 그림 삽입과 삭제, 표 셀의 수식 삽입 검사는 새 파일로 실행합니다. 쪽 테두리 레코드가 두 개 늘어난 만큼 첫 셀 목록의 위치는 11에서 13이 됐습니다. 빈 문서에 같은 PNG와 JPEG를 각각 넣고 이전 결과와 대조했을 때 본문의 다른 레코드는 일치했습니다.
- 로컬 공개 묶음에서 Chrome의 예제 메뉴로 36개를 하나씩 열었습니다. 각 요청 파일과 크기를 확인하고 PDF 36개, 총 37쪽을 저장했습니다. 같은 빌드에서 수정 사본을 직접 연 경우와 PDF 해시가 모두 같았습니다. 별도로 한컴 뷰어 12.31.10에서 36개 모두 열리고 [차트가 든 28개](hwp5-chart-creation-foundation.md)에 데이터가 나타났습니다. 이 단계에서 방사형 차트의 축 이름이 겹쳤습니다.
- 이어서 [방사형 차트의 크기와 웹 눈금 간격](hancom-chart-layout.md)을 바꿨습니다. 예제의 파일 크기는 13,824바이트 그대로이며 다른 169개 파일은 유지했습니다. 크기 변경 후 웹 눈금 간격을 적용하기 전과 후의 PDF를 비교하면 이 차트 한 개만 달라집니다. 활성 정책과 배포 묶음 내부 정책의 SHA-256은 `dd52b602ebcbaeec8099172a98ac9beb75f8b1db420bd5d187a9fe76d8d592a4`입니다.
