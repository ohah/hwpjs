# 검증된 Native 모듈 프로필

`packages/core/src/internal/native-module-profiles.ts`가 알려진 WASM 콘텐츠 SHA와 owner-window 투영 선호를 함께 관리합니다. 이전 두 목록의 공통 SHA를 하나로 모으고 과거의 known-only 두 프로필과 owner-window 프로필 구분을 유지합니다. Map 조회이며 요청마다 목록 전체를 다시 순회하지 않습니다.

모듈 등록 권위는 `wasm-module-loader.ts`의 private WeakMap입니다. 로더가 소유 사본의 실제 SHA를 계산해 명시 목록과 일치하는 모듈을 컴파일했을 때만 등록합니다. 사용자 환경변수, ABI 함수 존재, URL, 메타데이터 객체 조회나 호출자가 직접 컴파일한 모듈은 등록 권위가 아닙니다. `native-runtime-origin.ts`는 이 프로필의 투영 선호만 재사용하며 별도로 모듈을 등록하지 않습니다. 알려지지 않은 모듈은 기존 일반 경로를 유지합니다.

새 공개 엔진 `fee47642df3a3626d3b37662e13d4130b02f44e1b86843b207ab6d64b99f3ab6`을 갱신하면서 CI의 원본 표 검사에서 로더의 known 지문 부재를 발견했습니다. 선언된 테스트 SHA와 실제 바이트는 일치했지만 private WeakMap에는 등록되지 않아 검사 시작 전에 차단된 것입니다. 기대 SHA를 바꾸는 것만으로 등록을 허용하지 않았습니다.

새 지문을 통제 후보에 등록한 뒤 실제 Native의 원본 셀 테두리·채움·대각선, 증분 텍스트의 fresh full 대조, Worker COW·이력과 공개 Worker의 unknown/registered 분기를 검사했습니다. 프로필·입력 사본 소유권 검사도 포함했습니다. 테스트 준비 중 CFB 독립 오라클 부재/허용 fixture 경로 차이로 실패한 실행과 최종 실제 경로 검사를 구분합니다. 근거는 `zig-out/verification/created-table-ui-r1/registered-native-regression-r2.log`, `registered-cell-runtime-final.log`, `registered-public-worker-final.log`입니다. 새 엔진의 전체 문서·조판 동치를 인증한 것은 아닙니다.

빌드한 공개 정적 후보에서 실제 표 편집과 이력을 다시 검사합니다. 프로필 등록과 별개인 CLI fixture 기대 SHA는 [개발 명령](development-commands.md)의 공개 manifest 계약을 사용하며, CI 환경값은 검증된 모듈 지문 목록에 대한 쓰기 통로가 아닙니다.

원본 표 파일 ABI를 추가한 `e2e0333e3e703328a970126aab88e9d2a302a7fb1897e6822cc15b727f4684cc`도 같은 검증 프로필에 추가했습니다. 기존 Native 텍스트·Worker 이력과 원본 셀 표시 검사를 다시 실행했습니다. 첫 묶음의 55개 중 하나는 독립 Python 오라클의 30초 시작/응답 대기에서 시간 초과했고, 해당 입력 단독 재검사는 1개 통과했습니다. 이를 제품 결함 수정이나 최초 묶음 전체 성공으로 표시하지 않습니다. 실패 로그와 단독 재검사 로그는 `source-grid-known-regression-final.log`·`source-grid-independent-oracle-recheck.log`로 보존합니다. 실제 Runtime 대각선·원시 XML 검사와 공개 정적 후보 브라우저 검증도 별도로 구분합니다.

열린 세션 격자 편집의 `28d2f91917e81d0522ffe04d6ddff150aee2ad815a9ed1ed6d470af905aaacca`를 추가했습니다. Node 24.20.0의 실제 SDK 18개, Reader/Worker 4개, COW·이력·모듈 소유권 49개와 셀 표시 33개를 통과했습니다. 신규 capability가 COW schema에서 빠져 발생한 최초 실패는 `source-table-live-r1/runtime-regressions-r1.log`, boolean 검사와 허용 목록 보완 후 결과는 `runtime-regressions-final.log`로 구분합니다. 기대 SHA·export 존재만으로 private 등록을 허용하지 않습니다.

여러 문단이 있는 원본 표 셀의 격자 편집 엔진 `202fc55283b670ea7c695ef3a326a0e6b8c86af3def7232c8e5bfab003699389`를 추가했습니다. 기존 `28d2` 프로필을 유지하며 실제 SDK 33개, Reader/Worker 6개, 모듈 소유권·COW·이력 회귀 49개를 통과했습니다. primitive·독립 파일 오라클·실제 브라우저·공개 배포의 근거는 [셀 문단 계약](source-table-grid-cell-paragraphs.md)에서 구분합니다. 새 지문 등록은 전체 문서의 조판 동치를 보증하지 않습니다.

새 이력 포인터 예약 엔진 `438044e0060fb0f40ab8a4a76eee2027e387f68579d547487fcd74ca88129088`도 등록했습니다. 202fc를 포함한 기존 프로필을 유지하며 실제 SDK 33개, Reader/Worker 6개, 소유권·COW·모듈 등록 회귀 26개가 통과했습니다. 예약 하한과 플랫폼별 실측은 [HWPX 이력](hwpx-edit-history.md), 표의 정밀 실패는 [인라인 표 판정](inline-table-fit-rejection.md)이 소유합니다. 현재 Native 전체 통과를 뜻하지 않습니다.

## 차트 확장 엔진의 기존 편집 계약

공개 Small 엔진 `a3a363615683bffcace0212df625c8351f8546bab9aa23a824c91863db95a6e3`은 기존 owner-window 프로필에 추가합니다. HWP5·공통 owner-window 소스와 기존 함수 서명을 유지하며 차트 capability만 확장한 빌드입니다. 공식 로더가 실제 바이트로 컴파일한 모듈의 등록과 기존 원본 폼의 편집·저장·재열기·undo/redo를 확인했고, 등록 후 HWP5 글상자에서도 현재 본문과 조회 값의 일치 및 undo 복귀를 확인했습니다. 이 결과는 모든 문서에서 부분 투영이 선택된다는 뜻이 아닙니다. HWP5 폼 저장의 기본 `LayoutReflowRequired` 거부는 유지하며, 위 저장·재열기 관측은 `allowStaleLayout: true`를 명시한 경우입니다.

이 엔진의 지문 등록 누락은 배포 전 CI에서 재현했습니다. 로더를 거치지 않고 직접 컴파일한 같은 바이트와 미지의 지문은 계속 등록되지 않으며, 별도의 Safe 빌드는 이 추가 등록 대상이 아닙니다. `tools/tests/forms-known-profile.test.mjs`는 실제 로더의 등록과 이 음성을 함께 검사합니다. 프로필 추가 전의 SDK·브라우저 결과를 새 프로필의 실행 검증으로 대신하지 않습니다.

문서 배포의 reusable quality도 공식 Core 빌드 후 커밋된 WASM·패키지 바이트와 메타데이터를 대조하고 이 두 제품 검사를 통과해야 합니다. `tools/known-native-profile-inputs.mjs`는 검사 입력만 검증하며 모듈 프로필을 발급하지 않습니다. 허용 여부와 투영 선호의 단일 출처는 위 Core Map과 private WeakMap으로 유지합니다.

## 꼬리말 번호를 구분하는 HWPX 엔진

2026-12-30 Small WASM `89bcb174c90d4ed22fccb8d53032f688de64d72a4082534134d7ac066541ca35`는 8,655,711바이트입니다. 이전 엔진과 가져오기 목록이 비어 있고 내보내기 이름과 종류 968개가 같습니다. 이 변경의 Zig 차이는 HWPX의 쪽 번호 원본 조회입니다.

등록 전 실제 SDK 검사에서 누리 등 표 3개의 그림·수식 삭제 6건과 셀 병합 직후 차트 값 편집 1건이 거부됐습니다. 등록 후 같은 7건을 포함한 원본 표 개체, 여백, 그림 삽입과 고정점 크기 변경 80개가 통과했습니다. 등록 경로는 공식 로더가 입력을 복사해 확인하며 직접 컴파일한 모듈과 미지 지문의 비허용 검사도 유지합니다. `wasm-module-loader-owned-input.test.ts`는 여백 엔진이 모듈 로드 시점에 컴파일 함수를 보관하므로 검사 래퍼를 먼저 설치합니다. 원래 함수로 실제 컴파일을 실행하고 외부 버퍼 변경, 컴파일 횟수, 입력 해시 및 복원을 확인합니다. Node의 등록·소유권·여백 41개와 기본 입력 2개, Bun의 명령 36개를 확인했습니다.

## 한 문단 안의 단 설정을 순서대로 읽는 엔진

Small WASM `d3b769b015258d00b50172dcf8dc45d33807c25280f8fe386534f0a1ac6a0a9a`는 8,655,844바이트입니다. 직전 등록판과 외부 가져오기가 없고 내보내기 이름과 종류 968개가 모두 같습니다. 변경한 Zig 경로는 [단 제어와 물리 레코드의 대응](hwp5-owned-column-starts.md)입니다. 공식 로더를 사용하는 표 개체, 세로 여백, 이미지 삽입과 고정점 크기 변경 검사 80개가 통과했습니다.

## 사각형 채우기의 그림을 읽는 엔진

Small WASM `62ad6d0020d6918695f7f74ead0368fc083a09ca9226b125020e866abd070cac`는 8,656,724바이트다. 직전 등록판과 같이 외부 가져오기가 없으며 내보내기 968개의 이름과 종류가 일치한다. [사각형 그림](hwp5-drawings-contracts.md)의 구역별 내장 그림 조회에 기존 표 배경 ABI를 사용한다. 이전 지문은 유지했다. 모듈 식별과 입력 소유권 7개, 공개 패키지의 그림과 표 개체 80개를 통과했다.

## 연결선 꺾임을 읽는 엔진

Small WASM `10560e3ee7de974ae8d0b71b84caa77cb75729c33c69eea8232d754d2e432137`은 8,661,713바이트다. 외부 가져오기는 없고 이전 968개 내보내기를 유지하며 선택 함수 `hwp5_edit_drawing_connector_paths` 하나를 추가했다. 이 함수가 없는 모듈에서는 [연결선 경로](hwp5-drawings-contracts.md)를 요청할 때만 지원 여부를 알린다.

## HWPX 보호 앵커의 연결선 표시

Small WASM `b23cd17f6610da4673009fff691c8eea817859e6e369b9fef517dcf48eb57a0b`은 8,666,738바이트다. 외부 가져오기가 없고 직전 등록판의 내보내기 969개와 순서, 이름, 종류가 같다. [한 축으로 접힌 연결선](hwpx-unknown-object-anchors.md)은 기존 연결선 조회 함수에서 표시 조건을 따로 검사한다.

## HWPX 다각형 양 끝의 NONE

Small WASM `8d789d201db7fc6df76b085f2e1a0bbb1bae487e6271bc59db465c5973718a7e`은 8,666,806바이트다. 가져오기가 없고 직전 등록판과 내보내기 969개의 이름과 종류, 순서가 같다. 다각형의 끝 장식 값 해석만 달라졌다. [종이 기준 양식](page-layout-fallbacks.md)의 선분을 읽을 때 쓰며 저장 및 편집 권한은 그대로다.

## 구형 양식의 대각선 속성

Small WASM `68508ca1f311783d425cc31b2b767dc393f5c9df06493c0b0bbd5b6f71832389`은 8,667,453바이트입니다. 가져오기가 없고 직전 등록판과 내보내기 969개의 이름과 종류, 순서가 같습니다. [테두리 원값](border-fill-source.md)의 비활성 속성 판정을 수정했습니다.

## 변경 추적 설정의 알고리즘 이름 보존

Small WASM `2346bfdb98b530c56607a0e9fb41fb35e3b863e640e024e99b2c24543c529401`은 8,668,327바이트입니다. 가져오기가 없고 직전 등록판과 내보내기 969개의 이름과 종류, 순서가 같습니다. [변경 추적 설정](hwp5-track-changes.md)에서 알고리즘 이름만 있는 구성을 HWPJS 왕복 변환 시 보존합니다.

## HWPX 문단 배치 거리 조회

Small WASM `ec68172d831dadc2180b4ac81cb1ced86d1150d5e971c378109649c013cde3c0`은 8,674,638바이트입니다. 가져오기가 없고 직전 등록판의 내보내기 969개의 순서, 이름, 종류, 함수 인자 수를 유지합니다. `hwpx_edit_paragraph_layout_shapes`를 추가했습니다.

2c7d5218의 GitHub 검사에서 등록되지 않은 모듈로 판정해 문서 배포가 중단됐습니다. 새 후보도 등록 전 같은 실패를 재현했습니다. 위 지문만 추가한 뒤 실제 누리 본문의 증분 편집과 전체 조회 대조, 실행 취소와 다시 실행, 공개 Worker의 전체 응답 및 직접 컴파일한 모듈의 미등록 등 84개 검사와 이력 타입 검사를 통과했습니다.

이력 확인과 별도로 그림과 글상자 위아래 여백은 같은 지문과 크기를 독립적으로 확인합니다. 98b6a668에서 누락됐던 [실제 편집과 저장본 대조](object-geometry-editing.md#문단-배치-조회를-포함한-모듈의-세로-여백-재검증)를 거쳐 세로 여백 목록에도 등록했습니다.

## 표 안에 별도 구역 설정이 있는 HWPX의 쪽 번호

Small WASM `4a6fa605874d99151ad662feb3cc74961b77951ead9864ddf83aaf50f1ae4259`은 8,674,896바이트입니다. 가져오기가 없고 직전 모듈의 내보내기 970개와 이름, 종류, 순서, 함수 인자 수가 같습니다. [표 안의 구역 설정](hwpx-page-geometry.md#표-안의-구역-설정과-본문-쪽-번호)과 본문 쪽 번호를 구분합니다.

그림과 글상자 세로 여백 편집 후 두 저장본의 SHA-256, 실행 취소와 다시 실행, 재열기, 이전 관측의 재사용 거절을 독립적으로 확인하고 일반 모듈과 세로 여백 두 목록에 같은 모듈을 등록했습니다. 편집 이력 84개, 공개 SDK 그림·여백 64개와 가로 차트 49개, 이력 타입 검사를 통과했습니다. CLI의 528개 원본은 직전 검증 결과와 변환 상태, 경고 및 출력 지문이 같습니다.
