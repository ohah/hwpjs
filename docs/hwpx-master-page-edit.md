# HWPX 바탕쪽 만들기와 고치기

구역의 바탕쪽을 `INSERT_CONTROL_COMMAND`의 `master-page`로 바꿉니다. 값은 `{ kind: 'master-page', masterPage }`이고 `masterPage`는 세 가지 가운데 하나입니다.

- `{ pages, lines, alignment, position }`: 그 쪽의 바탕쪽을 이 글로 만듭니다. 이미 있으면 통째로 바꿉니다. `pages`는 `both`, `odd`, `even`이고, 글 속의 U+FFFC는 쪽 번호입니다.
- `{ pages, texts: [{ index, text }] }`: 있는 바탕쪽에서 그 문단의 글만 바꿉니다. 도형, 표, 그림은 그대로 둡니다.
- `{ pages, remove: true }`: 없앱니다.

지금 있는 것은 `document-properties` 읽기의 `masterPages`가 구역마다 알려 줍니다. `lines`가 `null`이면 글 말고 다른 것이 든 바탕쪽입니다. HWP 문서에서는 `masterPages`가 `null`입니다.

## 저장하는 모양

엔진은 `src/hwpx/master_page_edit.zig`, 값의 검사는 `src/model/master_page.zig`와 `js/master-page-edit.mjs`에 있습니다.

- 바탕쪽은 `Contents/masterpageN.xml` 파일 하나이고, 목록(`content.hpf`)의 항목과 구역 설정의 `hp:masterPage`가 가리킵니다. 만들 때 셋을 함께 더하고 `masterPageCnt`를 맞춥니다. 지울 때는 가리키는 구역이 더 없을 때만 파일을 뺍니다.
- 구역을 나누면 두 구역이 같은 파일을 가리킵니다. 한쪽을 바꾸면 그 구역에만 새 파일을 만듭니다.
- 글은 선과 채우기가 없는 글상자에 넣어 종이의 위 여백, 가운데, 아래 여백에 놓습니다. 바탕쪽의 본문 자리에 그냥 쓰면 쪽의 첫 줄과 겹칩니다. 표본의 바탕쪽 60개는 모두 목록의 세로 정렬이 `TOP`이라, 목록을 아래로 정렬해도 한글이 따르는지 확인하지 못했습니다.
- 글자와 문단 모양은 바탕글 스타일을 따르고, 가로 정렬이 다르면 문단 모양을 하나 복사해 씁니다.
- 글을 바꾼 문단의 줄 배치 기록은 지웁니다.

화면은 `content.masterPageStamp`가 바뀌면 바탕쪽을 다시 읽습니다. 이 값은 바탕쪽 파일의 이름과 검사값(CRC)으로 만들며 바탕쪽이 없으면 0입니다.

검사는 `tests/master-page-edit.test.mjs`에 있습니다. 이 편집기에서 다시 열어 확인했고, 한글에서 열어 보지는 못했습니다.
