# HWP5 페이지 코퍼스 현재 검증

## 2026-12-19 상단 캡션과 셀 계산 결과

공개 `chart.hwp`(SHA-256 `7a4f1f312538cc1450427ae64bc351d6ea8e1bc88a4c7cb5b4ecf1986d14caaa`)는 차트 개체 없이 통계표 4개를 담고 있습니다.

- HWP5 5.1.0.1의 TABLE 속성 `0x02000006`, 개체 속성 `0x282a2311`에 대해 LIST로 행·열 크기를 복원하고 인라인 앵커, 상단 캡션 한 문단, 모든 셀의 소유 관계와 실제 쪽 경계를 확인합니다. 비트 25의 의미는 미확정이며 엄격한 원본 진단을 유지합니다.
- Chromium 데모에서 내려받은 두 쪽의 PDF를 원본 레코드와 대조했습니다. 5행 6열 표 4개와 캡션 4개, 빈 셀 4개를 포함한 120칸, 저장된 결과 13개가 원본 순서와 일치했습니다. 쉼표와 `266.00`의 끝자리까지 유지했습니다. 공백을 제외한 518개 글자 영역에서 PNG·JPEG·Poppler 모두 잉크를 확인했고 양쪽 PDF의 쪽별 내장 JPEG는 인코더 출력과 일치했습니다.
- 네 표의 비트 25만 지운 대조본과 원본의 PDF는 SHA-256 `91db78bd33c1b730d625b279414afb0234e247b09b291ffb3b3fab7489cdeac0`으로 같았습니다. 마지막 표에 다른 미확인 비트까지 설정한 `0x12000006` 대조본은 인코딩과 다운로드 전에 중단됐습니다.

## 2026-12-19 인라인 표와 용지 기준 체크 표시

`software.hwp` 원본(SHA256 `3aedc79f2b529c34f2a6f12b54454005d76a4eb39ba136cb9dc9c8023d778ac6`)의 첫 표에 대해 Canvas 인쇄 가능 범위를 추가했습니다. 아래의 이전 코퍼스 집계와 엄격한 원본 판독 결과는 그대로 둡니다.

- HWP5 5.1.1.0의 TABLE 속성 `0x06000006`, 개체 속성 `0x182a2311`인 인라인 표 하나가 미확인 상태이면 출력 시 LIST의 열 폭과 행 높이로 격자를 독립적으로 재구성합니다. 병합 범위가 모든 칸을 한 번씩 덮고, 단일 열·행 셀로 모든 열 폭과 행 높이를 결정할 수 있어야 합니다. 표 크기, 본문 앵커, 첫 쪽의 분할 없는 모든 셀 경계가 일치해야 합니다. 캡션·영역 스타일·추가 바이트·반복 머리 셀은 제외합니다. 비트 25의 일반 의미는 미확정입니다. 엄격한 판독에서는 `UnsupportedHwp5TableExtension` 진단을 유지하며 저장이나 편집 권한을 바꾸지 않습니다.
- 인라인 표와 같은 본문 문단의 선은 원본의 8단위 제어와 표시 위치를 확인한 뒤 본문 폭을 차지하지 않게 배치합니다. 개체 속성 `0x146a4000`, 구성 요소 속성 `0x000b0000`인 단독 대각선은 이동·배율·회전 행렬이 각각 항등이고 원본 끝점이 현재 크기와 일치할 때 표시합니다. 출력 시 용지 경계와 앞쪽 선의 개수·소유자도 대조합니다.
- 원본 내장 미리보기(724×1024)에서 ‘전공동아리’, ‘팀’, ‘개인’ 앞 네모 중심의 간격은 약 100px, 53px입니다. 단일 서식의 맑은 고딕 11pt 보통체, 중립 글자 속성, 네모가 둘 이상인 한글·공백 선택지 셀에서 한글·네모 1em, 공백 0.5em으로 측정과 그리기를 통일합니다. 해당 선택지의 간격은 7.5em, 4em입니다. 글꼴 윤곽과 본문 줄바꿈에는 브라우저의 글꼴 환경이 영향을 줍니다.

공개 데모 후보의 Worker와 Chrome에서 원본을 열어 인쇄 미리보기로 두 쪽 PDF를 내려받았습니다. 첫 표의 7행 5열, 실제 셀 24개의 경계를 대조했고 두 선의 접점이 ‘팀’ 네모 내부에 있었습니다. 둘째 쪽의 1024×704 PNG는 원본 스트림과 일치했습니다. PNG·JPEG·PDF 래스터에서 체크 표시 12지점과 그림의 단색 내부 1,950지점을 각각 검사했습니다. 두 쪽의 내장 JPEG는 각각 브라우저 인코더 결과와 바이트가 같았습니다. 첫 표의 비트 25만 지운 대조 문서와 원본의 출력 PDF도 같았습니다. 추가 미확인 비트를 켜 `0x16000006`으로 만든 문서는 인쇄 미리보기에서 래스터 생성 전에 거부됐습니다.

## 2026-10-18 누름틀 보존 후보와 동결 baseline 대조

후보6ddc76ab71dc09a77acf0b57b7ec78b2cc137850189e136fb361edd5d71d0437과 baseline703fc80b76b96c4644733b27e27f908437d9e70f8b9e2549d245246cf181ca8b을 동일한 분리 JS/Worker/페이지 코드·추적101경로·--distribution으로 각각 실행했습니다. 두 실행 모두 exit0이며 CFB55·조회55·명시적 배포허용2·배치43/부분0/미지원12·조회실패0·입력불변55입니다. 산출물 identity인 첫 inventory 행을 제외한 모든 파일별 결과와 summary를 deepEqual로 대조해 같았습니다. 근거는 /tmp/hwpjs-click-retention.Vm3dFy/protection-page-corpus.jsonl·protection-page-baseline.jsonl이고 두 stderr는 비어 있습니다.

같은 코드 경로의 미지원은 IncompleteTableSources10·UnsupportedHwp5SectionExtension1·UnsupportedHwp5SectionNumbering1입니다. 과거 다른 Worker/페이지 snapshot의 UnsupportedMixedInlineTable 같은 첫 거부 이름과 직접 비교해 parser 회귀로 단정하지 않습니다. noori 중복 경로를 독립 표본으로 확대하지 않으며 TABLE의 미확정 비트를 지우거나 다른 레코드의 의미로 바꾸지 않았습니다. 고정8px/grapheme 측정이므로 페이지 수/원본 글꼴/한글 조판 동치나 임의 편집의 증거는 아닙니다. 참조 원본 issue1921의 별도 브라우저 미리보기 제한은 이 추적55개 집계에 포함되지 않습니다.

## 2026-10-16 차트 후보의 페이지 조회와 거부 원인

차트 통합 후보 WASM SHA256 `f6decd1df1fbf38a2926e2b25d69633c323ec7761753a78826dab6cc73cafc78`와 현재 작업 트리의 Worker/페이지 모듈을 조합해 `--distribution` 감사를 재실행했습니다. 추적101경로 중 CFB55조회·배포 허용2·43배치/부분0/12미지원·실패0·입력 불변55·exit0입니다. 로그는 `/tmp/hwpjs-chart-main-merged.IfTq0V/current-worktree-page-audit.jsonl`이며 stderr는0바이트입니다. 미지원 분포는 기존10/1/1과 같지만 이 조합을 공개 main만의 검증이나 기본 제품 반영으로 해석하지 않습니다.

`table-bug.hwp`의 첫 오류 `UnsupportedMixedInlineTable`은 표453의 `MissingTableGeometry`·`MissingTablePagination`입니다. `attachHwp5TableGeometry`는 원본 표 속성 검증 실패 시 두 값을 설치하지 않으며, 같은 감사의 tableGeometryErrors에는 unknown TABLE bit25가 기록됩니다. 따라서 혼합 인라인 배치 알고리즘의 독립 결함으로 확정하지 않고 원본 표 속성 거부의 후속 진단으로 분류합니다. `software.hwp`도 구역의 비영17바이트 확장 외에 같은 bit25 표 오류가 있어 구역 제한만 풀어 페이지 지원 완료로 셀 수 없습니다.

로컬 명세 표76은 TABLE bit0-2만 정의합니다. RHWP `src/parser/control.rs`의 `parse_table_record`는 하위 비트를 page_break/repeat_header로 해석하고 전체 attr은 raw_table_record_attr로 보존하지만, 이것만으로 bit25 의미나 무시해도 되는 조판 동치를 증명하지 않습니다. 미지 비트·확장을 삭제하거나 배치 제한을 완화하지 않았습니다. 고정8px 측정·조회 성공과 실제 한글 조판/전수 편집 완료는 구분합니다.

## 2026-10-15 실측

`tools/hwp5-page-layout-corpus-audit.mjs`를 최신 검증 산출물 `zig-out/verification/current-fixture-editor-20261015/bin/hwpjs.wasm`로 실행했습니다. SHA-256은072def35c7e1ea5bc93682c996e9d9d69c4b12a63284b59272c10a5148925fe5입니다. Git 추적 문서101경로에서 실제 CFB 시그니처55경로를 선택했으며 ZIP/HWP3는 이 검사 범위가 아닙니다.

| 정책 | 조회 | 완전 배치 | 부분 배치 | 미지원 | 조회 실패 | 입력 불변 |
|---|---:|---:|---:|---:|---:|---:|
| 기본 읽기 | 55 | 42 | 0 | 13 | 0 | 55 |
| 명시적 배포문서 편집 허용 | 55 | 43 | 0 | 12 | 0 | 55 |

두 실행 모두 exit0이지만 이 도구의 exit0은 조회 실패가 없다는 의미이며 페이지 미지원이 없다는 뜻이 아닙니다. 측정값은 고정8px/grapheme이고 원본 한글 조판·실제 글꼴·모든 편집 명령 지원 증거가 아닙니다. Git에 없는 참조 픽스쳐도 이55경로의 범위에 포함하지 않습니다.

## 중복과 남은 원인

파일 SHA-256으로 분류하면55경로는48고유 바이트입니다. noori의8경로(legacy 루트·core fixture·docs demo·node·React Native Android/iOS/공통·web)는 모두 동일합니다. 중복으로 미지원 개수를 부풀리지 않으면 기본 정책은48고유 문서 중42배치/6미지원, 배포 허용은43배치/5미지원입니다. 어느 경로도 삭제하지 않았습니다.

기본 미지원 오류는 IncompleteTableSources9경로, MissingHwp5PageSources2경로, UnsupportedHwp5SectionExtension1경로, UnsupportedMixedInlineTable1경로입니다. noori의 표20/81은 unknown TABLE flags가 각각168102720/168296208이고 chart의4표는33554432(bit25)가 남습니다. software는 구역 확장 nonzero17바이트, table-bug는 미지원 표453을 포함하는 혼합 경로입니다. 미지 비트를 지우거나 기본값으로 해석하지 않았습니다.

배포 허용 실행은2개 파일에 실제 정책을 적용했고 IncompleteTableSources10/SectionExtension1/MixedInlineTable1경로가 남았습니다. 기본 정책의 배포 파일에 페이지 소스가 없다는 결과를 원본 파일에 용지 정보가 없다는 의미로 해석하지 않습니다. 다음 단계는 소스 필드·버전·원본 레코드와 독립 파서의 대조입니다.

## noori 원본 플래그의 독립 대조

같은072def35 WASM의 공개 tableLayoutSources와 독립 CFB.js/Node framing·inflate 결과를 비교했습니다. FileHeader 버전은0x05000300(5.0.3.0)입니다. 다섯 TABLE의 flags/rows/columns가 모두 원본 payload의 offset0/4/6과 일치했고 조회 후 저장 바이트도 원본과 같았습니다.

문제의 첫 TABLE(record20/control19)의 원본 앞20바이트는 `4c0b050e03000400000000000000000000000200`, flags=0x0e050b4c,3행4열입니다. 두 번째 TABLE(record81/control80)은 `1cff070e0100010000008c008c008c008c000100`, flags=0x0e07ff1c,1행1열입니다. 이후 세 TABLE은0x04000006이며 각각1×2/1×3/8×3입니다. Worker의 tableNode20/81은 TABLE 레코드 identity이고 공개 원본 source의 table_node19/80은 control identity이므로 혼동하지 않습니다.

이 필드의 미지원 값은 독립 추출과도 일치하므로 이번 증거에서 Zig의 버전별 flags 오프셋 오독으로 분류하지 않습니다. 파일 전체의 올바름이나 미지 비트 의미까지 증명한 것은 아닙니다. 의미가 확인되지 않은 비트를 삭제해 레이아웃을 통과시키지 않았습니다.

해당 대조를 `tests/hwp5/table-unknown-flags-source.test.mjs`로 고정했습니다. 원본 다섯 TABLE 값·독립 부모 control 소유 관계·tag/id·rows/columns·bit25를 바꾼 기대값의 거부·조회 후 원본 바이트 저장을 확인했고 최신 후보1/1이 통과했습니다. editor API gate에 등록했으며 이는 편집 명령 전수나 페이지 미지원 해소 검사가 아닙니다.

## RHWP 코드 비교 경계

현재 로컬 참조 `reference/rhwp/src/parser/control.rs`의 parse_table_record는 raw_table_record_attr에32비트 전체를 보존하고 page_break는하위2비트, repeat_header는bit2에서 분리합니다. `model/table.rs`는 원본 속성과 extra 바이트를 별도 필드로 보관합니다. `serializer/control.rs`의 serialize_table_record는 원본 attr가0이 아니면 그 값을 우선 쓰고0이면 페이지 나눔·제목 반복에서 재구성합니다. 이는 모든 미지 비트의 조판 의미를 해석했다는 증거가 아닙니다.

HWPX 변환의 `document_core/converters/hwpx_to_hwp.rs` materialize_table_record_attr는 page_break/repeat_header/noAdjust와 관측bit26으로 별도 값을 재구성합니다. 따라서 원본 HWP5 보존 경로와 HWPX→HWP5 변환 경로의 보존 수준을 동일하게 가정하지 않습니다. 소스 코드 비교이며 이번 턴에서 RHWP 실행 결과·원본 한글 화면·변환 무손실을 검증한 것은 아닙니다. 코드를 복사하거나 우리 미지 비트 거부 정책을 완화하지 않았습니다.
