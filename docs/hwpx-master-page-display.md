# HWP와 HWPX 바탕쪽 표시

편집 세션은 `Contents/masterpage*.xml`을 열지 않습니다. 화면은 바탕쪽 하나를 작은 문서 하나로 만들어 그린 그림을 쪽마다 본문 뒤에 놓습니다.

- `web/preview/master-page-documents.mjs`: 지금 문서의 패키지에서 구역마다 쓸 바탕쪽을 읽습니다. 구역이 정하지 않은 홀수 쪽·짝수 쪽은 앞 구역의 것을 잇습니다. 바탕쪽 문단을 그 구역의 용지 설정과 함께 구역 하나짜리 패키지로 옮기며, 다른 구역만 쓰는 그림은 뺍니다. 쪽 번호는 같은 길이의 표시 글자로 바꿔 두어 한 문서를 여러 쪽이 함께 씁니다.
- `web/preview/master-page-runtime.mjs`: 만든 문서를 별도 Runtime으로 엽니다. 최근 네 개만 열어 둡니다. 워커 요청은 `master-pages`(구역과 바탕쪽 목록), `master-page-content`(쪽 번호를 넣은 화면 내용), `master-page-bytes`(그림)입니다. 원본에 바탕쪽 파일이 없으면 패키지를 만들지 않습니다.
- `web/preview/master-page-selection-hwpx.mjs`: 쪽마다 그릴 바탕쪽을 고릅니다. 마지막 쪽과 임의 쪽(구역 안의 순서)은 겹침 설정이 없으면 기본 바탕쪽을 대신합니다. 구역의 첫 쪽 감추기와 쪽 감추기(`hideMasterPage`)를 따릅니다.
- `web/preview/master-page-underlay.mjs`: 렌더러 안에서 보이는 쪽의 그림만 만들고 최근 여섯 장을 기억합니다. 확대 배율이 바뀌면 새로 그릴 때까지 앞의 그림을 늘려 보입니다. `pageFront`가 있으면 본문 앞에 그립니다.

바탕쪽이 있는 문서는 개체별 인쇄 검사 대신 화면과 같은 그림으로 인쇄합니다(`UnsupportedPrintMasterPage`). 용지나 구역 설정, 바탕쪽이 바뀌면 바탕쪽을 다시 읽습니다. 만들고 고치는 방법은 [바탕쪽 만들기](hwpx-master-page-edit.md)에 있습니다.

## HWP

HWP의 바탕쪽은 구역 정의 아래 목록이라 엔진이 문서를 만듭니다. `src/hwp5/edit/master_page_document.zig`의 `read`는 구역 속성의 29~31번 비트(양쪽, 짝수 쪽, 홀수 쪽)를 목록 순서와 짝짓고 쪽 번호의 모양을 알려 주며, `build`는 목록 하나를 구역 하나짜리 파일의 본문으로 옮기고 쪽 번호 자리에 표시 글자를 넣습니다. WASM 함수는 `hwp5_edit_master_pages`와 `hwp5_edit_master_page_document`입니다. 비트보다 많은 목록(확장 바탕쪽)은 어느 쪽에 쓰는지 알 수 없어 그리지 않습니다.

글만 든 바탕쪽은 전처럼 쪽과 함께 배치해 그 자리에서 고칠 수 있습니다. 개체가 있거나 그 밖의 형태면 `web/preview/hwp5-master-page-apart.mjs`가 바탕쪽 문단과 개체를 배치에서 빼고, 위와 같은 길로 본문 뒤에 그립니다.

검사: `tests/master-pages.test.mjs`, `tests/hwp5-master-page-apart.test.mjs`. 표 자체의 배경색이 바탕쪽의 선을 가리는 경우는 `tests/table-own-fill.test.mjs`에서 봅니다.
