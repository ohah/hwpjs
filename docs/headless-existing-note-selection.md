# 각주·미주·머리말·꼬리말 문단의 선택 소유자

`createParagraphSelection(state, 좌표)`와 Canvas 선택은 문단의 `selectionOwner`로 같은 목록에 속한 문단인지 판단합니다. 각주·미주·머리말·꼬리말의 문단은 두 형식이 같은 규칙으로 이름을 받습니다.

```text
section:<구역>:<footnote|endnote|header|footer>:<컨트롤 노드>:list:<목록 노드>
```

이름은 편집 횟수(epoch)나 문단 번호를 담지 않습니다. 그래서 서식을 적용하거나 문단을 나눈 뒤에도 같은 목록이면 이름이 같고, 선택이 유지됩니다. Enter로 새로 생긴 문단도 같은 이름을 받습니다.

## 권한과 책임

`web/preview/list-selection-owner.mjs`가 이름을 만드는 유일한 곳입니다. HWP5는 `paragraphFlow`의 host·parent·list 노드를, HWPX는 `note_context`와 `page_area`를 읽습니다. 한 문단에 흐름이 둘 이상이거나, 목록 노드가 컨트롤보다 앞서거나, 잘린(clipped) 문단이거나, 표 셀·글상자에 속한 문단이면 이름을 주지 않습니다. 이름이 없는 문단은 선택 소유권이 필요한 명령에서 거부됩니다.

이름은 화면에 게시하는 값일 뿐이며 쓰기 권한이 아닙니다. `createParagraphSelection`과 선택 validator, Native `spliceCurrent`가 기존 문서·generation·revision·scope·epoch·범위 권한을 계속 검사합니다. 이전 문서·편집·undo의 참조를 현재 token으로 전달해도 Native가 거부합니다. 표 삽입 권한도 따로 판단합니다.

HWP5 메모 본문은 `hwp5-memo-content.mjs`가 `section:<구역>:memo:<메모>:list:<목록>`으로, 표 셀·표 캡션·글상자·도형 캡션은 `paragraph-selection.mjs`의 `paragraphSelectionOwner`가 계산합니다.

## 검증 범위와 입력

- `tools/tests/existing-note-selection.test.ts`: 실제 WASM으로 ReaderRuntime/Editor를 검사합니다. 공개 선택과 한 글자 입력, 독립 CFB 대조, undo 원본 바이트 복원, redo와 재열기 뒤 선택, 위조한 소유자·다른 세션·오래된 참조 거부를 확인합니다.
- `tests/list-selection-owner.test.mjs`: 고정된 응답으로 HWP5 이름 규칙과 이름을 주지 않는 조건을 검사합니다.
- `tests/hwpx/note-selection-owner.test.mjs`: HWPX 이름 규칙을 검사합니다.

원본 입력은 `legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwp`(SHA256 `360c6dc2c679e03e48396b11d7f31823a577d64e96a9ec75e074390385b865a9`) 하나이며, 입력이 없거나 SHA가 다르면 실패합니다. 명령은 [개발·검증 명령](development-commands.md#existing-note-headless-selection)을 따릅니다. `HWPJS_TEST_WASM`은 절대경로로 지정합니다. 별도 사본에서는 `HWPJS_TEST_NOTE_FIXTURE`로 같은 원본의 절대경로를 지정할 수 있고, `HWPJS_TEST_NOTE_OUTPUT`을 지정한 경우에만 그 디렉터리에 증거를 씁니다.
