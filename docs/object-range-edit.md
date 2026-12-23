# 개체가 든 선택 영역 지우기와 바꾸기

표, 그림, 수식, 차트, 각주·미주, 하이퍼링크가 든 선택 영역을 한 번에 지우거나 다른 글로 바꾼다. 개체 바로 뒤의 Backspace, 바로 앞의 Delete, 표가 든 문단과 합치는 Backspace도 같은 경로를 쓴다. HWP와 HWPX의 규칙은 같다.

## 처리 순서

1. Canvas가 선택한 문단의 범위를 만든다. 본문을 선택하면 본문 문단만 범위에 넣는다. 표의 셀 문단은 범위에 넣지 않는다. 표는 표가 든 문단과 함께 지워진다.
2. Worker가 보통의 글자 편집을 먼저 시도한다. 엔진이 거부했고 범위가 비어 있지 않으면 `replaceObjectRanges`로 다시 시도한다. 합치기가 거부되면 앞 문단의 끝부터 다음 문단의 처음까지를 바꾼다.
3. 엔진이 구역 하나를 한 번에 다시 쓴다. 실패하면 문서와 실행 취소 기록은 그대로다. 성공하면 실행 취소 한 단계가 된다.

공개 Core의 `SPLICE_TEXT_COMMAND`도 같은 순서를 따른다. 한 문단 범위에 개체가 있으면 개체까지 바꾼다.

## 지우는 것과 남기는 것

| 범위 안의 내용 | 결과 |
| --- | --- |
| 글자, 탭, 줄바꿈 | 지운다 |
| 표, 그림, 도형, 수식, 차트 | 개체와 그 안의 글을 지운다. 그림 파일 같은 공유 자원은 문서에 남긴다 |
| 각주, 미주 | 주석과 그 안의 글을 지우고 뒤의 번호를 당긴다 |
| 양 끝이 모두 든 누름틀, 하이퍼링크 | 필드와 표시 글을 지운다 |
| 구역·단 설정, 머리말, 쪽 번호, 찾아보기 표식 | 남긴다. 화면에 글자로 보이지 않는다 |

새 글은 남은 제어 뒤에 넣는다. 첫 문단의 문단 모양과 선택이 시작된 자리의 글자 모양을 따른다.

번호는 저장된 값이 앞 번호에 이어지는 동안만 당긴다. 쪽마다 새로 시작하는 번호처럼 이어지지 않는 값을 만나면 멈춘다. 규칙은 `src/model/number_chain.zig`에 있다.

## 거부하는 경우

| 이유 | 뜻 |
| --- | --- |
| `RangeCrossesField` | 누름틀이나 하이퍼링크의 한쪽 끝만 걸친 범위 |
| `RangeHoldsLockedObject` | 보호된 개체 |
| `ProtectedAnchorRange` | 각주 번호처럼 남는 제어만 든 범위를 지우기 |
| `ReferencedDrawingDeleteOwner` | 연결선이 가리키는 도형 |
| `UnsupportedColumnAnchorRelocation`, `UnsupportedSectionAnchorRelocation` | 단이나 구역이 시작되는 문단을 앞 문단과 합치는 편집 |
| `UnsupportedObjectRangePendingTable` | 저장하지 않은 새 표가 있는 HWPX 구역 |

화면은 이 이유를 `web/preview/object-range-edit.mjs`의 문장으로 보여 준다.

## 클립보드

개체가 든 범위는 글만 복사할 수 있다. 오려두기는 개체를 되살릴 수 없으므로 실행하지 않고 이유를 알린다. 붙이기는 선택한 개체까지 바꾼다. `getSelectionClipboard`의 `replaceReason`은 붙이기를, `editReason`은 오려두기를 막는 이유다.

## 코드

- `src/hwp5/edit/object_range_delete.zig`, `src/hwpx/object_range_delete.zig`: 형식별 다시 쓰기
- `src/wasm/object_range_request.zig`: 보통 편집과 개체 편집의 선택, 글자 모양과 여러 줄 처리
- `web/preview/paragraph-selection.mjs`의 `ownerSelectionRanges`: 선택에서 문단 범위 만들기
- `web/preview/reader-runtime.mjs`의 `editOrReplace`, `joinParagraphs`: Worker 연결

## 검증

- `tests/hwp5/object-range-edit.test.mjs`: 공개 예제의 두 형식에서 각주 교체, 본문 전체 교체, 표 뒤 Backspace, 개체 위 붙이기, 거부 뒤 원본 보존, 실행 취소와 다시 실행의 저장 바이트
- `src/hwp5/edit/object_range_delete_tests.zig`, `src/hwpx/object_range_delete_tests.zig`: 번호, 남는 제어, 할당 실패
- 공개 예제 170개에서 문단·개체·본문 단위로 지우고 되돌렸다. HWP는 1,245건, HWPX는 861건을 바꿨고 실행 취소 뒤 저장 바이트가 처음과 같았다. HWP의 81건과 HWPX의 2건은 위 이유로 거부했다.

한컴오피스와의 화면 대조는 하지 않았다.
