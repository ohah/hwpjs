# 기본 붙여넣기와 찾기 선택의 포커스

## 계약

Canvas의 확정 anchor/focus를 textarea에 투영한다. 브라우저나 모달 창이 focus 시 이전 DOM range를 복원하더라도, 확정 상태에서는 Canvas 선택 범위를 다시 적용한다. 조합 중인 텍스트, 대기 편집, 비동기 응답과 다른 문단을 가로지르는 선택은 이 단일 문단 복원 경로로 덮어쓰지 않는다. `focusInput()`과 DOM focus 이벤트가 같은 책임을 소유한다.

기본 플랫폼 modifier+V는 사용 가능한 문서 입력창으로 포커스를 옮긴 뒤 브라우저의 실제 paste 이벤트를 허용한다. 일반 텍스트 편집은 기존 beforeinput/input/lease 경로가 소유하며 별도 clipboard 읽기 명령을 중복 실행하지 않는다. 비활성 기본 binding은 브라우저 기본 동작도 차단한다. 사용자 지정 paste 키와 toolbar는 기존 공개 명령 경로를 사용한다. 이 기능은 clipboard 읽기 권한을 부여하지 않는다.

## 그림 한 장 붙여넣기

편집 중인 본문이나 지원하는 표 셀에 커서를 놓고 PNG 또는 JPEG 그림 한 장을 붙여넣으면 **그림 삽입** 창에 원본 픽셀 크기와 제안 치수가 표시된다. 크기를 바꾸거나 다른 파일을 선택할 수 있다. **삽입**을 누르면 기존 [그림 삽입 명령](live-picture-insertion.md)을 한 번 실행한다. 취소하면 문서는 바뀌지 않는다.

- 포커스가 있는 문서 입력창에서 브라우저가 전달한 파일만 받는다. 파일 크기는 최대 8 MiB이며 서명과 디코딩 결과를 확인한다. 시스템 클립보드를 따로 읽지 않는다.
- 일반 텍스트가 함께 있으면 공백도 포함해 기존 텍스트 붙여넣기를 유지한다. 편집 메뉴와 사용자 지정 단축키의 명시적 클립보드 읽기도 기존 텍스트 경로를 사용한다.
- 파일만 있는 경우 범위를 선택했거나 여러 파일이 들어오면 선택 내용을 지우지 않고 안내한다. 조합과 편집이 끝나야 삽입 위치를 확정한다. 대상 확인이나 파일 읽기가 끝나기 전에 문서가 바뀌면 이전 위치에는 삽입할 수 없다.

세 데모는 그림을 넣을 때 편집기에서 현재 커서 위치를 가져온다. HWPX 한 줄 맞춤 셀에서는 남은 폭도 확인한다. React와 Svelte에서 이 연결이 빠졌을 때에는 글자 조합이 끝나도 삽입이 거부됐다. 데모 호스트의 필수 메서드로 지정해 누락을 타입 검사에서 확인한다. 그림은 `captureInlineObjectInsertCaret('image')`를 호출하고 수식·차트·각주·미주는 용도를 지정하지 않는다.

### 문서 엔진과 저장 검증

모의 입력창과 실제 Core·WASM을 연결했다. HWP5와 HWPX에서 각각 빈 본문 끝과 첫 셀의 ‘첫 행’ 뒤에 64×32 PNG와 JPEG를 넣었다. 여덟 조합 모두 실행 취소로 원본 파일을 복원하고 다시 실행과 재열기 뒤 같은 저장 바이트를 얻었다. 독립 CFB와 ZIP/XML 검사로 그림 원본과 삽입 위치를 대조했다. 본문은 너비를 25.4 mm로 변경해 7200×3600 HWPUNIT, 셀은 제안 크기 4800×2400 HWPUNIT를 확인했다. 삽입 확인 전에 별도 저장으로 편집기 상태를 바꾼 여덟 조합에서는 이전 대상에 명령이 적용되지 않았다.

### Chrome의 표 셀 검증

Vanilla·React·Svelte 데모에서 `hwp5-table-merge.hwp`와 `hwpx-table-merge.hwpx`의 첫 셀 끝에 커서를 놓았다. 브라우저의 문서 입력창에 PNG와 JPEG를 한 장씩 담은 합성 `ClipboardEvent`를 전달했다. 선택한 그림의 원본 크기를 확인하고 삽입, 실행 취소, 다시 실행, 저장, 다시 열기를 브라우저에서 조작했다.

세 데모에서 두 문서 형식과 두 그림 형식을 조합해 12건을 검사했다. 다운로드한 파일은 모두 앞서 확인한 엔진 저장본과 바이트 단위로 같았다. 각 그림에서 내부 32점을 골라 삽입 직후, 다시 실행 후, 다시 열기 후에 원본 색상과 일치하는지 확인했다. HWP5에서는 저장 전 레이아웃 갱신 안내도 확인했다. 운영체제 클립보드를 통한 실제 단축키 입력은 이 검사에 포함되지 않는다.

## 텍스트 붙여넣기 재현과 검증

Canonical focus 수정은 `291515ba`로 별도 게시했다. `web/preview/canvas-editor.mjs`와 `tests/hwp5/canvas-focus.test.mjs` 두 파일만 포함하며, 기존 HEAD의 의존 모듈에서 8/8 검사를 통과했다. 같은 검사를 실제 WIP controller에서도 8/8 통과했다. 이 작은 게시 변경과 아래 전체 WIP 데모의 실제 브라우저 검증을 구분한다. UI·호스트 전체 source closure의 게시 완료를 뜻하지 않는다.

수정 전 실제 `charshape.hwpx`의 찾기 결과 `진하게`를 선택하고 창을 닫으면 입력창은 focused지만 범위가 기대 3–6 대신 0–0이었다. 실제 paste 이벤트는 발생했지만 Worker splice 요청은 없었다. 근거는 `zig-out/verification/clipboard-public-ui/native-paste-vanilla-hwpx-2026-10-25T09-07-32-440Z/`다. focus 시 DOM 범위를 되돌리는 조건을 별도 단위 검사로 재현했다.

수정 후 `tools/editor-native-paste-matrix.mjs`로 Vanilla/React/Svelte와 HWP/HWPX의 6조합을 직렬 실행했다. clipboard가 공유되므로 병렬 실행하지 않는다. 로컬과 테일스케일 공개 주소 각각 6/6, 총 12개 시나리오가 통과했다.

- 찾기로 `기울임` 복사, `진하게` 선택, 창 닫기 후 범위 3–6과 포커스 확인
- 실제 modifier+V와 trusted paste 이벤트, 정확히 한 번의 splice, readText 권한 오류 부재
- 붙여넣기 후 caret 6, `x` 입력 후 caret 7
- 키보드 undo 두 번·redo 두 번의 내용·선택 범위·포커스
- 실제 Chromium 다운로드와 Worker 저장 bytes 일치, redo 저장 bytes 일치와 재열기
- HWP5 독립 CFB/record 전체 stream 검사, HWPX 독립 ZIP/XML 검사(normal/-O), 잘못된 기대 문자열 거부

실행 근거는 `zig-out/verification/clipboard-public-ui/matrix-2026-10-25T09-12-36-855Z/`와 `matrix-2026-10-25T09-13-09-191Z/`다. 각 하위 실행의 cleanup.json은 소유 브라우저 비활성을 확인한다. 공개 WASM SHA256은 `fc7fb2ab7eeff2bb07ae1463f7e5b12dcc7ebbd49f4c6de9487a85da6900dda4`이며 빌드 파일과 동일하다.

실행 명령은 `node tools/editor-native-paste-matrix.mjs <origin>`이다. 개별 실행은 `node tools/editor-native-paste-browser-audit.mjs <origin> <vanilla|react|svelte> <hwp|hwpx>`다. 도구는 실제 CLI 소유 페이지의 URL·nonce를 확인한 다음 CDP의 고정 native paste key 명령을 사용한다. clipboard 내용이나 권한을 주입하지 않는다. 관측기는 입력 이벤트 종류·길이·범위만 기록한다.

이 결과는 해당 두 fixture의 macOS Chromium 기본 단축키 경로를 증명한다. 모든 fixture, Windows/Linux 브라우저, IME·다중 문단·created-cell paste, 전체 조판 동치 및 전체 목표 완료의 근거는 아니다.
