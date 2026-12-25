# 문단 자리 바꾸기

커서가 있는 문단이나 선택한 문단들을 바로 위나 아래 문단과 바꿉니다. 웹한글의 Alt+Shift+↑/↓와 같습니다. 명령은 `MOVE_PARAGRAPHS_COMMAND`이고 `direction`, 첫 문단의 자리 `target`, 함께 옮길 마지막 문단 `lastParagraph`를 받습니다. 저수준 편집기에서는 `moveParagraphs({ direction, count, … })`입니다.

## 범위

- 바꾸는 상대는 같은 글 목록(본문, 같은 셀, 같은 글상자)의 이웃 문단 하나입니다. 이웃이 없으면 `NoParagraphBeside`입니다.
- 문단에 든 표·그림·글상자는 문단과 함께 갑니다. 첫 문단의 새 번호를 `movedParagraph`로 돌려주고 커서는 옮긴 글을 따라갑니다.
- 문단 모양, 스타일, 쪽 나눔은 문단을 따라갑니다.

## 거부

| 오류 | 이유 |
| --- | --- |
| `ParagraphHoldsSection` | 구역 정의는 구역의 첫 문단에 있어야 합니다 |
| `ParagraphHoldsColumns` | 단 정의의 위치가 바뀌면 다른 글의 단이 바뀝니다 |
| `ParagraphHoldsMemos` | HWP5는 메모 내용을 구역의 마지막 문단 아래에 둡니다 |
| `ParagraphCutsField` | 여러 문단에 걸친 필드나 변경 추적 표시의 한쪽 끝이 있습니다 |
| `ParagraphMoveReordersNumbers` | 두 쪽에 모두 각주·미주·자동 번호가 있어 번호 순서가 바뀝니다 |

## 저장

- HWPX(`src/hwpx/paragraph_move.zig`): 미뤄 둔 편집을 모두 쓴 문서에서 형제 `hp:p`의 원문을 맞바꾸고, 자리를 바꾼 문단의 `linesegarray`만 지웁니다. 그 안의 셀과 글상자의 줄 정보는 그대로입니다.
- HWP5(`src/hwp5/edit/paragraph_move_session.zig`): 문단 레코드 묶음의 순서를 바꿉니다. 목록의 마지막 문단 표시(문단 머리의 최상위 비트)는 마지막 자리에 남기고, 자리를 바꾼 문단의 줄 배치 레코드를 지웁니다. 아직 저장하지 않은 표와 셀 배경은 새 위치로 옮깁니다.

실행 취소 한 번으로 원래 바이트로 돌아옵니다. 검사는 `tests/paragraph-move.test.mjs`입니다.
