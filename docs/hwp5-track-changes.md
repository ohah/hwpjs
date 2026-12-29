# HWP5 변경 추적 내용·정보

[DocInfo 계약](hwp5-docinfo-contracts.md) · [작성자](hwp5-track-authors.md)

## 명세와 범위

명세 근거는 `legacy/rust/.claude/skills/hwp-spec/`의 다음 세 문서입니다.

- `3-2-2-문서-정보.md` 표 4: 변경 추적 정보는 1,032바이트·레벨 1, 변경 추적 내용 및 모양은 가변 길이·레벨 1입니다.
- `4-2-문서-정보의-데이터-레코드.md` 표 13: 정보 `HWPTAG_BEGIN+16`은 태그 32, 내용 `HWPTAG_BEGIN+80`은 태그 96입니다. 두 이름을 혼동하지 않습니다.
- `4-2-2-아이디-매핑-헤더.md` 표 16: 슬롯 16은 변경 추적 개수입니다(5.0.3.2 이상).

이번 구현은 레코드 경계와 개수 검증입니다. payload의 필드 의미를 해석한 것은 아닙니다. 두 레코드는 계속 `Value.unknown`이며 참조 보고서의 `unknown_records`에도 남습니다.

아래 초기 테스트·전체 감사 수치는 당시 기록입니다. 현재 코드로 다시 확인한 범위는 마지막 절에 분리하며, 과거 임시 로그를 새 검증 증거로 소급하지 않습니다.

## 책임 분리와 보존

`docinfo/track_change_info.zig`의 `View.parse()`는 표 4의 1,032바이트 코어와 후속 extra를 나눠 빌립니다. 짧으면 `UnexpectedEnd`이고, 긴 입력은 잘라 버리지 않습니다. extra 허용은 향후 확장의 원문 보존 정책이며 추가 필드가 명세에 정의되었다는 주장이 아닙니다. 코어의 첫 DWORD를 56으로 보정하거나 나머지 바이트를 0으로 만들지 않습니다.

`docinfo/reader.zig`는 태그와 레벨의 단일 출처입니다. 정보 레코드의 경계 검사를 호출하고, 내용·정보·작성자는 공통 unknown 분기의 레벨 1 검사로 연결합니다. 실패 시 iterator 위치는 유지됩니다. 레벨과 길이가 동시에 틀린 정보 레코드는 먼저 수행하는 payload 검사에서 실패할 수 있습니다.

`docinfo/resources.zig`는 태그 96의 실제 개수 `track_change_count`를 집계합니다. 슬롯 16이 실제로 존재하는 경우만 기존 `validateOptionalCount()`로 비교합니다. 부재(null)와 0을 구분하고 음수는 `NegativeMappingCount`, 불일치는 `ResourceCountMismatch`입니다. 버전상 기대 슬롯 수로 실제 슬롯을 보충하지 않으며 선언 개수로 할당하지 않습니다. 태그 32는 내용 개수에 포함하지 않습니다.

개수 검사는 기존 참조·decoded 문서·CFB 문서 경로의 `validateKnownCounts()`를 통해 전파됩니다. BinData/글꼴 전용 `validate()`는 범위를 유지합니다. 이 뷰는 입력 수명을 따르며 문서 모델·편집·저장 API를 제공하지 않습니다.

## 레거시·rhwp 비교

레거시 `legacy/rust/crates/hwp-core/src/document/docinfo/track_change.rs`는 길이 1,032 미만을 거부하지만 앞 1,032바이트만 복사하므로 뒤의 바이트는 반환하지 않습니다. `track_change_content.rs`는 미해석 payload 전체를 복사합니다. 신규 코어는 할당 없이 코어·extra를 모두 빌리고 기존 framing도 전체를 보존합니다.

rhwp `reference/rhwp/src/serializer/hwpx/header.rs`의 `track_change_flags()`는 태그 32의 첫 DWORD를 HWPX `trackchageConfig`의 flags로 출력하고 레코드 부재/4바이트 미만이면 56을 사용합니다. `parser/hwpx/header.rs`는 첫 DWORD 56인 1,032바이트 레코드를 생성합니다. 이는 참조 구현의 변환 정책이며, 우리 HWP 입력 검증에서 잘림을 기본값으로 바꾸거나 미확정 비트 의미를 추측할 근거로 사용하지 않습니다.

추가 읽기 전용 대조에서 `pr-1674.hwp` ↔ `hwpx/pr-1674.hwpx`, `task1749/saved_bounds_cumulative_page_break.hwp/.hwpx`, `task1749/saved_bounds_cumulative_vpos.hwp/.hwpx` 세 쌍은 첫 DWORD와 XML flags가 모두 56으로 일치했습니다. 이 세 쌍은 값 60이나 각 비트 의미의 대응까지 증명하지 않습니다. 제품 HWPX 파서나 flags 변환 API는 아직 추가하지 않았습니다.

## 실제 표본과 적대적 검증

`reference/rhwp/samples`의 `.hwp` 경로 536개 중 조사 가능한 DocInfo 430개에서 다음을 관측했습니다. CFB/스트림 접근 실패와 암호화·배포용 제외 106개는 조사 범위 밖입니다. Node 압축 해제와 JS 레코드 순회로 측정한 결과이며 전체 문서 기능 검증과 구분합니다.

| 항목              | 결과                                             |
| ----------------- | ------------------------------------------------ |
| 정보 태그 32      | 282개, 모두 레벨 1·1,032바이트                   |
| 첫 DWORD 원값     | 56이 279개, 60이 3개(의미를 확정하지 않음)       |
| 내용 태그 96      | 230개, 모두 레벨 1                               |
| 내용 payload 길이 | 26바이트 168개, 30바이트 62개                    |
| 슬롯 16           | 부재 147개, 존재하는 283개에서는 개수 불일치 0건 |

내용 레코드는 `issue5169_viewtext_changetracking.hwp` 229개와 `task2070/1130000-201900011_D0150004-1-002_2017년기준 시장구조조사.hwp` 1개입니다. 이 두 원본을 JS 회귀 테스트에서도 읽습니다.

`src/hwp5/docinfo/track_change_tests.zig`는 모든 짧은 코어 길이 0~1,031, borrowed 포인터와 홀수 extra, 앞 레코드를 소비한 뒤 오류 재호출의 원자성, 슬롯 유무와 음수·최댓값을 검사합니다.

`tests/hwp5/track-change.mjs`는 네 버전·일반/확장 헤더에 대해 원문 전체 반환, 잘못된 레벨, 모든 짧은 정보 payload를 검사합니다. 내용 payload는 배치 미확정 상태이므로 0/1/26/30바이트를 미해석으로 전달합니다. 이를 내용 필드의 유효성 검증으로 해석하지 않습니다.

실제 문서에서는 슬롯 개수 변조, 내용 레코드 삭제·중복, 두 태그의 잘못된 레벨, 정보 payload 잘림을 참조·decoded 문서·재압축 CFB 문서의 세 경로에서 거부하는지 확인합니다. 첫 DWORD 0/56/60/UINT32_MAX와 홀수 extra는 보정 없이 허용하며 오류/변형 뒤 원본 재처리도 비교합니다. 디스크 표본은 변경하지 않습니다.

별도 Debug WASM 인스턴스에서 변경 추적 전용 테스트를 실행해 합성 정상 64건·거부 8,440건, 실제 문서 변조 정상 4건·세 경로 합계 거부 51건을 확인했습니다. 정상 원본 재처리와 원문 바이트 비교도 포함합니다. 전체 감사는 [개발·검증 명령](development-commands.md#세-빌드-모드-회귀-검증)의 순차 실행을 따릅니다.

당시 Debug → ReleaseSafe → ReleaseFast 전체 감사가 모두 성공했습니다. 각 모드에서 네이티브 258/258, Node 47/47, HWP5 WASM 검사 1,381,068회를 통과했습니다. CFB 변형 12,000건의 trap은 0이었습니다. 당시 실행 로그 경로 `/tmp/hwpjs-track-change-{debug,safe,fast}.log`는 현재 없어 이번 재검증으로 세지 않습니다. 이 횟수는 변경 추적 필드 의미나 전체 문서 구현의 완성도를 뜻하지 않습니다.

## 남은 범위

[payload·ViewText 계약·조사](hwp5-track-change-viewtext.md)에 공개 답변, 실제 스트림 차이, 과거 미검사 재현과 현재 경계 검증·남은 의미 검증을 기록했습니다.

내용/작성자 payload 필드, 작성자 ID와 내용 참조, 변경 이력의 적용·취소, 편집·저장·HWPX 변환은 미완료입니다. 정보 코어 경계와 매핑 개수를 검증했다고 변경 추적 전체 지원으로 표시하지 않습니다.

## 현재 코드 재검증 (2026-09-27)

로컬 명세 표 4·13·16과 현재 `track_change_info.zig`·`reader.zig`·`resources.zig`, 레거시 및 고정 rhwp 참조를 대조했습니다. `src/root.zig` 진입점의 `track_change_tests` 필터는 Debug·ReleaseSafe·ReleaseFast 각각 4/4(root 포함) 통과했습니다. 테스트 파일을 단독 `zig test` 진입점으로 사용하면 상대 import가 모듈 밖으로 나가 컴파일되지 않으므로 그 실패를 제품 테스트 실패로 세지 않습니다. 앞선 같은 제품 코드의 ReleaseSafe `hwp5-audit`는 10/10 단계·8,905,855 checks로 통과했으며 이번에 전체 audit는 다시 실행하지 않았습니다.

이번에 로컬 `reference/rhwp/samples`의 `.hwp` 536경로를 strict CFB·FileHeader 지원 플래그·Node raw DEFLATE·독립 JS 레코드 순회로 다시 조사했습니다. 430개 DocInfo가 조사 가능했고 106개는 CFB/스트림 거부 또는 암호화·배포 플래그로 제외됐습니다. 위 표의 태그 32 282건(전부 1,032바이트·레벨 1; 첫 DWORD 56은 279건, 60은 3건), 태그 96 230건(26바이트 168·30바이트 62; 전부 레벨 1), 슬롯 16 부재 147·존재 283·불일치 0이 모두 재현됐습니다. 이 조사는 제품 CFB reader와 테스트용 JS 레코드 순회를 사용하므로 독립 CFB 구현 전체와의 일치 주장은 아닙니다.

같은 ReleaseSafe probe/CFB WASM의 `trackChangeEdges`·`trackChangeDocument`를 다시 실행해 합성 정상 64·거부 8,440, 실파일 변조 정상 4·세 경로 거부 51 및 오류 후 원본 복구를 확인했습니다. HWP↔HWPX 세 쌍의 태그 32 첫 DWORD와 XML `trackchageConfig/@flags`도 각각 56/56으로 재확인했습니다. 값 60의 의미·비트별 의미, 레코드 payload 해석, HWPX 변환 및 저장은 이번 결과로 입증되지 않습니다.

## 2026-12-29 변환 왕복 검사

HWP 원본 74건을 HWPX로 바꾸고 손실 보고를 허용해 다시 HWP로 저장했다. 양쪽의 `DocInfo`를 풀어서 레코드 경계와 본문을 따로 비교했다. 태그 32가 없는 23건은 왕복 후에도 없었다. 있는 51건은 모두 길이 1,032바이트였다. 첫 DWORD는 56이 50건, 60이 1건으로 모두 유지됐다.

[HWPX 변환](hwp-to-hwpx.md)은 첫 DWORD만 `trackchageConfig/@flags`로 내보낸다. [HWP로 다시 변환](hwpx-to-hwp.md)하면 나머지 1,028바이트는 0으로 채워진다. 원본에서 이 부분이 모두 0이던 6건은 바이트가 같았다. 나머지 45건은 바이트가 달라졌다. 31건과 13건에서 각각 동일한 배열이 반복됐고 한 건은 별도 배열이었다. 공개 명세로는 이 영역의 의미를 판단할 수 없다. 기본 설정으로 저장된 44건에서도 차이가 있으므로 기본 저장 건수를 전체 설정의 보존 건수로 사용하지 않는다.

61번에는 태그 96 한 건(26바이트)과 태그 97 한 건(24바이트)이 있었다. 왕복하면 둘 다 사라지며 `tracked_change` 경고로 기본 저장이 보류된다. 원본과 변환본의 315쪽 인쇄 결과가 같아도 이 경고를 해제하지 않는다. 작성자만 있는 입력과 설정 레코드의 추가 바이트는 별도 확인이 필요하다.

같은 폴더에 제공된 HWP와 HWPX 44쌍도 별도로 확인했다. 원래 HWPX 44건의 머리 정보에는 모두 자식이 없는 `trackchageConfig`와 표시값 56이 있었다. 대응하는 HWP는 32건에 표시값 56과 0이 아닌 나머지 바이트가 있었고 12건은 태그 32가 없었다. 파일 이름이 같아도 두 원본의 저장 이력이 같다는 근거는 없으므로 이 수치를 왕복 결과와 합치지 않는다.
