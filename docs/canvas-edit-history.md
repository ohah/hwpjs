# Canvas 편집 이력 입력

현재 이력 요청과 화면 준비 계약은 [첫 실행 취소와 화면 투영](undo-onset-projection.md), 외부 명령 뒤 Native revision 동기화는 [별도 계약](visible-history-external-revision.md)이 소유합니다. 아래 초기 연결 기록의 당시 미지원 항목을 현재 지원 범위로 읽지 않습니다.

## 이력 이동 중 내용이 없는 입력

실행 취소와 다시 실행이 끝나기 전에 도착한 입력은 복원된 선택이 화면에 표시된 뒤 순서대로 처리합니다. 이때 텍스트가 없는 입력·교체·붙여넣기나 빈 조합 완료는 선택 영역과 문서 내용을 유지합니다. 대기 중인 다음 입력은 그대로 이어지고 삭제는 명시적인 삭제 명령에서 처리합니다.

`tests/hwp5/canvas-editor.test.mjs`는 실제 엔진과 모사한 Canvas에서 이력 복원 뒤 빈 입력만 있을 때 원본 저장 바이트를 대조합니다. 뒤에 문자열 입력 또는 삭제가 있으면 해당 명령만 복원 범위를 한 번 변경하는지 확인합니다. 모사한 화면도 현재 문단의 원문 범위를 표시 범위로 변환하고, 마지막으로 표시한 선택과 복원 요청이 같아야 입력을 재개합니다.

Chromium 데모에서 `charshape.hwp`와 `charshape.hwpx`의 ‘기울임진하게’를 ‘본😀’로 바꾸고 키보드로 실행 취소했습니다. 이력 요청 직후 내용이 없는 `beforeinput`을 주입했을 때 이전 번들은 원문을 복원한 뒤 선택 내용을 지웠습니다. 수정한 번들은 여섯 글자와 전체 선택을 유지했고 다시 실행하면 ‘본😀’가 돌아왔습니다. 이벤트 시점을 통제한 재현이며 실제 운영체제 입력기에서의 발생 빈도는 측정하지 않았습니다.

## 초기 연결과 검증 이력

[HWPX Worker](hwpx-worker-history.md)와 [HWP5 Worker](hwp5-edit-history.md)의 native 실행 취소·재실행을 Canvas 단축키와 버튼에 연결합니다. 문단 분할·병합은 아직 미구현입니다. HWP5 software 제목의 실제 브라우저·다운로드 검증 기록은 HWP5 주제 문서가 소유합니다.

편집 세션 enable 응답의 historyAvailable=true를 확인한 경우 Ctrl/Meta+Z는 undo, Ctrl/Meta+Shift+Z 및 Ctrl/Meta+Y는 redo를 요청합니다. beforeinput의 historyUndo/historyRedo도 같은 명령 경로를 사용하며 textarea의 브라우저 자체 이력은 적용하지 않습니다.

조합·미반영 초안·splice 대기·다른 명령 처리 중에는 이력 이동을 거부합니다. 이력 요청 중 textarea는 readOnly이며 같은 문단 클릭과 입력도 차단합니다. 응답 후 renderer의 현재 native projection을 입력값에 적용하고 기존 선택을 새 길이·서로게이트 경계 안으로 제한합니다. 과거 caret 복원은 지원하지 않습니다.

native 변경 후 표시 오류는 기존 fail-closed 경로를 사용합니다. 변경 전 오류는 입력값을 보존하고 다시 입력할 수 있습니다. 파일 변경은 capability를 초기화하고 같은 세션의 고급 폼 편집은 capability를 유지합니다.

`history-controls.mjs`는 두 버튼의 활성 상태를 Canvas canHistory에서 도출하고 같은 history 명령을 호출합니다. Canvas 선택이 없는 고급 폼 편집 후에도 문서 이력을 이동할 수 있습니다. 미활성 세션·입력 대기에서는 버튼을 비활성화하며 빈 이력은 native changed=false와 안내로 처리합니다. 스택 개수나 editable 값을 JS에 복제하지 않습니다.

버튼·Canvas 집중 검사는 22/22로 통과했습니다. 클릭 직전 재검사·연속 명령 차단·close 이벤트 해제·선택 없는 이력 응답·잘못된 명령 거부를 포함합니다. 외부 실제 Chromium에서 shapeline의 `버튼😀` 입력 후 undo/redo 버튼을 클릭해 원본과 편집값 전환을 확인하고 `/private/tmp/hwpjs-history-buttons-e2e.png`를 캡처·확인했습니다. HWP5 파일로 교체하면 두 버튼이 비활성화됩니다. agent-browser의 자동 브라우저 검사이며 OS IME 검증은 아닙니다.

모사 DOM Canvas·실제 제품 Worker·기존 controls 회귀는 27/27을 통과했습니다. 키/이벤트 라우팅·조합·대기·오류·native projection 동기화를 검사합니다. Canvas 이력 응답 자체는 모사 projection이며 실제 native 이력은 별도 Worker 테스트가 검사합니다. 후속 Canvas 21/21은 외부 고급 폼 편집 뒤 capability 유지·잘못된 이력 명령 거부까지 포함합니다.

2026-10-02 외부 preview 주소의 실제 Chromium에서 shapeline에 `이력😀`를 입력하고 Meta+Z·Meta+Shift+Z·Control+Z·Control+Y를 실행했습니다. 입력값·접근성 표시의 원본 복원/재적용을 확인했습니다. 실제 다운로드한 undo ZIP은 원본 fixture와 바이트 단위로 동일하며 redo ZIP은 native editor에서 재열어 앵커 문자열과 재저장 바이트가 일치합니다. `/private/tmp/hwpjs-history-e2e.png`를 캡처하고 화면을 확인했습니다. 화면 안내의 오래된 실행 취소 미지원 문구도 수정했습니다. 자동 Chromium 키 입력이며 실제 OS 한글 IME·한컴 조판 검증은 아닙니다.

## V2 이력 예산과 단계 배포

V2를 제공하는 Native 엔진은 기본 이력 예산을 직접 결정하며 SDK는 options/stats 응답을 소비합니다. 현재 후보의 Native 기본값은 256 entries, checkpoint payload 64MiB, retained allocation request bytes 128MiB이고 checkpoint별 owned 한도 기본값은 별도 지정되지 않습니다. 이 수치는 JS heap·WASM 전체 메모리 상한이 아닙니다. 구 엔진은 협상된 V1을 유지하고 지원하지 않는 명시 V2 예산 요청은 거부합니다.

현재 후보는 Noori HWP/HWPX에서 trusted 100입력·100undo·100redo, caret·실제 다운로드·독립 CFB/XML 저장 검증과 재열기를 확인했습니다. HWP 저장은 파일 메뉴의 명시적 줄 배치 저장 동의를 사용했습니다. OS IME·한컴 조판 검증이나 성능 A/B는 아닙니다. 양형식 fast-settled와 실제 pending 중 키보드 Undo의 추가 4사례도 저장 oracle까지 확인했습니다. 실제 관측은 100개 1문자 Native 요청이었으며 다른 입력 묶음 규칙이나 인위적 stale ACK 주입 검증으로 일반화하지 않습니다. 2026-10-27 전체 Native gate는 4,900개 통과·1개 skip·실패 0개로 종료했습니다(root 4,891 pass/1 skip, text splice 9 pass). 검사 전후 소스 4,227개·픽스쳐 559개·실행 바이너리의 지문 변경은 없었습니다. 과거 실행의 부분 통과 개수를 합산하지 않았습니다. 이 결과가 운영 엔진 교체나 delta/atomic/RN 전체 완료를 뜻하지는 않습니다.

이 후보는 16회 이력 제한 해소를 위한 단계이며 전체 입력 O(n) 완료가 아닙니다. standalone V2의 `history_budget_stack.plan`은 undo entry 전체를 순회하고, commit·travel의 debug recount와 oldest revision 조회에도 스택 순회가 남습니다. 여기서 R은 보존한 이력 수이며, 단일 편집의 O(R) 비용과 N회 누적 비용을 구분해야 합니다. 매 편집의 문서 projection·복제 비용까지 포함한 전체 파이프라인의 O(n) 상한도 보장하지 않습니다.

r10 running ledger/Ring 후속은 이 순회를 줄이는 별도 후보입니다. 서로 다른 budget stack 구현의 회계·퇴출·복원 SSOT를 최종 통합해 검증해야 하며, 이 V2 단독 소스나 현재 fullgate에 새 최적화를 혼합하지 않았습니다. 사용자의 전체 O(n) 목표와 delta/atomic/RN 후속 목표는 계속 남아 있습니다.

2026-10-27 `ac196c07`의 V2 SDK·Worker·WASM을 같은 세대로 묶어 React·Svelte·바닐라 × Noori HWP5·HWPX 6조합을 실제 Chromium에서 검사했습니다. 각 조합의 trusted 100입력·100undo·100redo, caret, 다운로드, 원본 undo 바이트 일치, redo·재열기 바이트 일치와 독립 CFB/전체 XML 검증을 확인했습니다. 공개 API 화면의 실제 컨트롤에서도 load·splice·undo·redo·save·reopen·read를 실행했습니다. 사용한 브라우저는 모두 종료했습니다. 이는 OS IME·한컴 조판 동치나 전체 API 지원 검증은 아닙니다.

같은 검사에서 Noori HWPX의 100undo는 약 29초로, 대기 시간이 남았습니다. 다른 Native 검사와 브라우저가 병행된 관측이며 단독 성능 A/B로 일반화하지 않습니다. 이력 보존 제한 해소와 입력·이력 성능 개선은 별도 완료 기준으로 유지합니다. 정적 묶음의 검증·운영 전환·되돌리기 계약은 [데모 서버 모드](demo-server-modes.md)를 따릅니다.

## 실행 취소 대기 중 커서와 다음 입력

Noori HWP5·HWPX에서 공백 527개를 입력하고 문단 위치 249를 클릭한 뒤 실행 취소와 즉시 R 입력을 이어 가는 경우를 검사했습니다. 기존 화면은 커서 249를 표시했지만, 실행 취소가 복원하는 선택과 다음 입력 위치는 528이었습니다. 입력은 보존되었으나 화면이 다음 입력의 권위를 잘못 나타냈습니다.

실행 취소·다시 실행 접수 직후에는 현재 커서가 새 입력 위치가 아니라는 대기 안내를 표시하고 기존 커서 강조를 억제합니다. Native 성공 ACK 뒤 이력 선택과 현재 본문을 검증하고 DOM 선택·미리보기·실제 paint가 일치한 뒤에만 다음 대기 입력을 소비합니다. 단일 rAF나 기하 알림만으로 paint 완료를 가정하지 않습니다. Native 명령과 ACK 순서, 이력의 복원 위치는 바꾸지 않습니다.

실패·변경 없음 응답은 기존 선택을 유지하며, 요청 거부에서도 안내 상태가 남지 않도록 setter-only 상태 port를 검사합니다. IME와 반복 입력은 같은 대기 경계를 따릅니다. 문서 교체·dispose는 이전 대기 작업을 무효화합니다. 변경된 이력에서 복원 위치를 확인할 수 없으면 입력을 보존한 비권위 대기 상태로 남기며 다른 위치에 조용히 적용하지 않습니다.

정규 회귀 22개는 모델 기반 검사입니다. 별도 실제 Chromium의 HWP5·HWPX 두 사례에서 복원 위치 528의 paint 표식 뒤 R 소비, 최종 위치 529와 독립 CFB·XML 저장 위치를 확인했고 소유 브라우저와 서버를 종료했습니다. 기존 재현은 별도 운영 세대이며 동일 SDK A/B나 모든 compositor 프레임의 전수 검증은 아닙니다. 긴 입력의 backlog와 성능 개선은 별도 과제로 남습니다. 이 소스 변경만으로 운영 번들이 갱신되지는 않습니다.

## 본문 이력의 헤더 표시 재사용

HWPX의 새 이력 시작이 성공하고 단일 이력 revision과 현재 revision이 일치한 경우, 이후 일반 본문 splice와 undo/redo만 지난 구간에서 헤더 표시 값을 재사용합니다. 동일 editor와 기존 고정 getter 이름만 키로 사용하며 revision별 캐시를 만들지 않습니다. Native 권한·이력·원본·DTO·전송 의미는 바꾸지 않습니다. 입력과 반환 값은 기존 소유 복사로 분리합니다.

서식·구조·비본문 splice·알 수 없는 요청·refresh·오류·owner 교체·reset은 재사용 자격을 해제합니다. 확인에 필요한 이력 메타데이터가 없거나 새 editor의 소유를 확인하지 못하면 기존 재조회 경로를 유지합니다. 실제 문서·Native가 변경된 헤더를 오래된 값으로 덮는 일반 캐시는 아닙니다.

Noori HWPX의 동일 WASM을 사용한 Node 진단에서 64undo의 전체 content 해시·이력 메타데이터·저장 바이트가 기존 경로와 같았습니다. 해당 구간의 헤더 getter 호출은 1,024회에서 0회로 줄고 반환용 복사는 유지됐습니다. 서식으로 헤더를 늘린 뒤 undo/redo, 알 수 없는 요청·잘못된 범위·refresh·재열기·dispose의 별도 실제 19응답도 대조했습니다. 소형 정규 13회귀에는 무효화·alias와 OOM 오류 객체 전파를 포함하지만 Native OOM fail-at 검증은 아닙니다.

공식 SDK·tar와 동일한 현재 UI의 Chromium 비교는 AB→BA 순서, 각 경로 2표본입니다. 각 사례에서 64개 개별 입력과 Native 이력 변경, 64undo·64redo·원본 복구, 저장·재열기·caret·포커스를 확인했습니다. 짧은 취소선·새 branch 검사와 독립 XML 검사는 시간 표본과 분리했습니다. 독립 검증의 5개 통제는 정상 1개와 거부 4개입니다. 대상 문단 내부 비텍스트·헤더 전 필드·ZIP 메타 전체 동치를 뜻하지 않습니다.

| 64회 묶음의 의도부터 관측 정착까지 | 기존 경로          | 후보 경로        |
| ---------------------------------- | ------------------ | ---------------- |
| undo, 각 2표본                     | 20.414초, 20.564초 | 7.510초, 7.504초 |
| redo, 각 2표본                     | 20.329초, 20.513초 | 7.519초, 7.514초 |

각 표본은 새 페이지·Worker에서 시작했지만 Chromium 프로세스 캐시를 비웠다는 뜻은 아닙니다. undo/redo는 64입력 뒤 이미 초기화된 문서 조건입니다. 제품과 Worker·Canvas·Map primitive는 바꾸지 않았으며 읽기 전용 Native listener를 추가했습니다. 시간에는 순차 CDP 전송, 40ms 폴링, 두 rAF와 listener 비용이 포함되므로 완전 비계측 pristine 결과나 순수 Native 시간이 아닙니다. 외부 Zig·시스템 프로세스의 높은 CPU 부하도 관측됐습니다. 각 2표본·이 문서·이 조건에서의 관측이며 전체 입력 O(n), 모든 문서의 속도 우위나 절대 실사용 지연으로 확대하지 않습니다.

초기 재열기 gate와 중첩 문단 비교가 잘못된 검사 시도는 보존하고 최종 표본에서 제외했습니다. 소유 브라우저와 후보 서버는 종료했습니다. 공식 SDK의 Native 엔진은 그대로이며 이 소스 변경만으로 운영·Pages·npm이 갱신되지는 않습니다.

## 이력 선택 확정 전 새 선택 의도

운영 HWP5에서 실행 취소 ACK 직후 전체 선택을 하면, 복원 중인 선택과 새 화면 선택이 달라져 입력이 계속 대기하는 경로를 재현했습니다. 입력 대상은 쓰기 가능하고 포커스도 있었지만 R과 S는 Native에 전달되지 않았습니다. 원래 복원 위치를 정확히 다시 클릭했을 때만 보류 입력이 진행됐으며, 임의 위치 클릭으로 복구된 사례는 아닙니다.

복원 선택의 paint를 확인하기 전에는 늦은 DOM select·keyup과 텍스트 pointer·drag가 그 선택을 덮지 않습니다. pointer 좌표를 나중에 재생하지 않고 다시 선택할 수 있는 시점을 안내합니다. 전체 선택은 문자 입력과 같은 기존 의도 큐에 보존하며 복원 paint 뒤에 실행합니다. 따라서 전체 선택 다음 R은 해당 문단 전체 대체이고, 원래 커서에 R을 단순 삽입하는 동작이 아닙니다. 방향키와 Home/End도 기존 큐의 순서를 유지합니다.

해제 시 확인된 선택을 기존 setSelection으로 DOM에도 재확정한 뒤 다음 의도를 처리합니다. 공개 재선택은 대기 중 거부 결과를 유지하고 paint 확인 뒤에는 새 선택을 허용합니다. Native 명령·권한·이력·Worker 전송은 바꾸지 않으며 입력 폐기나 시간 초과 강제 해제를 사용하지 않습니다. 복원 위치 자체를 모르는 일반 unresolved 상태의 복구는 이 변경의 완료 범위가 아닙니다.

정규 모형 회귀 36개는 성공·실패·변경 없음, 전체 선택과 문자 대체, 방향 이동, drag, DOM 선택 지연, 문서 reset·dispose 중 callback과 기존 IME 경계를 검사합니다. 실제 OS IME나 모든 프레임 검증으로 확대하지 않습니다. 같은 공식 SDK·tar의 실제 Chromium에서 HWP5·HWPX 모두 ACK 대기 구간의 전체 선택 뒤 R, 이어서 RS, 원래 복원 위치가 아닌 0에 재클릭한 뒤 TRS가 적용됐습니다. 각 Native 요청과 독립 CFB/XML 저장 위치를 확인했습니다. HWP5의 공백 527개·249 재선택·undo 사례도 paint 528 뒤 R 소비·최종 529와 redo 폐기를 확인했습니다. HWPX의 긴 527개 사례를 새로 실행한 결과는 아닙니다. 소유 브라우저는 모두 종료했습니다. 이 소스 변경만으로 운영·Pages·npm이 갱신되지는 않습니다.

## 이력 ACK 뒤 초안 제거와 투영 계산

이력 응답의 새 모델을 `show()`가 이미 투영한 뒤에는, 초안 제거만을 위한 `clearDraft()`가 같은 레이아웃을 다시 계산하지 않습니다. 남은 초안이나 deferred 투영이 있으면 기존처럼 계산합니다. 외부 mutable 모델을 다시 읽는 `preview(null)`은 항상 재계산하는 기존 의미를 유지합니다. 일반 splice와 IME 처리, Native 명령, 이력 순서와 선택 복원의 paint 완료 장벽은 바꾸지 않습니다.

실제 renderer에 합성 이력 모델 64개를 순차 게시한 검사에서 투영 계산은 기존 128회에서 64회로 줄고 각 레이아웃 값은 같았습니다. 초안·deferred ACK·외부 mutable 모델·선택 paint·문서 교체의 6개 검사와 별도 controller 모형 회귀 39개를 통과했습니다. 후자는 실제 큐와 pump를 사용하지만 DOM과 Native ACK는 모형입니다. 실제 Native undo, 브라우저의 입력 지연 개선, 전체 렌더링 비용 절반 또는 전체 입력 O(n)을 입증한 결과는 아닙니다. 이 변경만으로 운영·Pages·npm이 갱신되지는 않습니다.

같은 원본 소스·WASM·Worker의 별도 Chromium 비교는 AB→BA 순서로 각 경로 2표본입니다. 네 사례 모두 80입력·80undo 뒤 즉시 R을 입력했고 최종 텍스트·caret·포커스와 저장 바이트, 최종 화면 PNG가 같았습니다. 독립 CFB 검사에서는 대상 문단의 의도한 위치만 바뀌었습니다. R 의도부터 ACK까지는 기존 6.183초·6.136초, 후보 5.232초·5.568초로 관측됐습니다. 외부 CPU 부하와 읽기 전용 listener·DOM·rAF 관측 비용이 있는 각 2표본이므로 전체 입력 속도 우위를 확정하지 않습니다. 약 5초의 잔여 대기는 별도 해결 대상입니다. 이 실행은 HWP5이며 HWPX·재열기·모든 비텍스트 payload 동치 검증은 포함하지 않습니다. 기존 첫 표본의 ACK 뒤 paintPending 해제 프레임 표본은 없지만 최종 DOM·화면은 별도로 확인했습니다. 소유 브라우저와 임시 HTTP 서버는 종료했습니다. 후보 두 번째 표본의 종료 직후 남았던 Chrome Updater는 신호를 보내지 않고 자연 종료한 별도 확인 자료를 보존했습니다.

## 연속 이력의 모델 준비와 최종 화면 준비

연속 실행 취소·다시 실행은 모델 준비와 화면 준비를 구분합니다. 각 Native 요청과 ACK, core 알림은 기존 순서로 유지합니다. 모델이 준비된 다음 이력만 중간 화면 계산을 기다리지 않고 진행할 수 있습니다. 문자 입력·IME·저장은 마지막 선택과 화면이 정산된 뒤 처리합니다.

실제 core의 undo ACK에는 선택이 비어 있을 수 있습니다. 복원할 위치는 기존 Canvas 이력 선택 기록에서만 가져옵니다. 현재 core 상태의 문서·token·Native revision과 원본 소유자를 확인하고 공개 선택 생성 함수로 범위를 검증한 뒤, 기존 입력 표면 lease를 통해 선택을 게시합니다. 게시 후 반환된 상태가 실제 최신 상태이며 본문·문서 세대·revision·선택과 renderer 관측이 일치할 때만 모델 준비로 인정합니다. 임의로 선택이 들어 있는 상태 객체를 만들거나 복원 offset을 추측하지 않습니다.

최종 입력은 현재 선택의 paint, 양 끝 caret geometry, viewport와 선택 stamp를 다시 확인합니다. 선택 게시 중에는 paint 권위를 해제하지 않으며, 게시 거부·문서 교체·dispose 뒤 늦은 완료도 다음 입력을 시작하지 않습니다. 마지막 undo의 본문이 복원됐다는 사실만으로 저장 준비가 끝난 것은 아닙니다. 현재 paint와 DOM 선택을 확인하고 공개 composition 정산이 완료된 뒤 저장합니다. `CompositionBlocked`를 무시하거나 시간 초과로 barrier를 강제 해제하지 않습니다.

정규 모형 회귀 97건은 기존 이력·입력 순서, 선택 없는 ACK의 게시, 게시 실패와 늦은 완료, 최종 geometry와 paint 경계를 검사했습니다. 별도 Node 검사에서는 실제 Native·core·surface를 연결해 Noori HWP5의 표 셀 문단 0:15, 문자 위치 2에서 `a` 80개 입력·undo 80회·`r` 재입력을 확인했습니다. 다른 실제 셀의 공개 선택·입력·undo, 독립 CFB의 전체 대상 Section·비대상 stream·metadata 비교와 잘못된 기대 3건의 거부, 전체 undo 뒤 원본 바이트 복원과 저장본 재열기도 확인했습니다.

후속 Node 검사에서는 입력 80개의 ACK를 기다리지 않고 undo 80회와 `r`을 접수했습니다. 접수 당시 operation revision 1·Native history revision 0, 원문 모델과 모형 textarea의 80자 초안 차이, `aria-busy=true`를 확인했습니다. 개별 Native 이력 `1..80`→`79..0`→새 분기 `81` 순서와 같은 저장 oracle·원본 바이트 복원·재열기를 통과했습니다.

이 Node 검사의 DOM·rAF·2D 측정과 그리기는 모형입니다. 실제 Canvas 픽셀이나 마우스 클릭, HWPX, OS IME·키 반복, 브라우저 입력 지연 개선의 증거가 아닙니다. 기존 브라우저 비교의 `a1b2c3d4` 반복과 Node의 `a` 80개도 구분합니다. 검증 시간은 속도 우위로 비교하지 않으며, 문단 membership 순회와 전체 입력 성능의 남은 비용은 별도 과제입니다. 이 소스 변경만으로 운영·Pages·npm이 갱신되지는 않습니다.

별도 Chromium의 Vanilla·Noori HWP5 검사에서는 혼합 ASCII `a1b2c3d4` 10회 입력 뒤 Meta+Z 80회(최초 1회·repeat 79회)와 즉시 `r`을 접수했습니다. 첫 undo 이벤트 때 수신 splice ACK는 0개이고 textarea에는 80자가 있었으며, 이후 고유 mutation ACK 161개와 Native revision `1..80`→`79..0`→`81`, 최종 문구 `국민r이 정한 그 이름은 ｢누리｣`·caret 3·포커스를 확인했습니다. keyup 뒤 새 undo keydown은 0개였고 이미 접수된 undo ACK 80개가 뒤늦게 도착했습니다. r7 입력·저장은 통과했지만 재열기 선택자가 다른 파일 input까지 포함해 전체 종료는 1이었고, 같은 저장본만 fresh 브라우저에 올린 별도 r8 재열기는 새 loading→ready·텍스트·caret·포커스를 확인하고 종료 0이었습니다. 독립 CFB 검사는 전체 대상 Section의 정확한 `r` 삽입과 비대상 stream 바이트를 확인했으며 metadata는 비교하지 않았습니다. 전체 PNG를 보존했고 live·재열기 대상 글자의 검정 픽셀 차이는 0, RGB 차이 15개는 caret에서 관측됐지만 전체 화면 동등이나 renderer의 row/glyph 직접 관측은 아닙니다. 소유 브라우저는 모두 inactive·pid null·잔류 0으로 정리했습니다. 이는 한 HWP5·Meta 사례이며 별도 엄격 pending 사례, Ctrl·HWPX·물리 OS hold·IME·성능 개선·전체 조판·운영 배포 완료로 확대하지 않습니다.

## 기본 Worker 경로의 입력·저장 회귀

2026-10-30 배포 후보의 기본 Worker 경로에서도 Noori HWP5에 trusted 혼합 ASCII 80개를 입력하고 Meta+Z 80회(반복 79회), keyup 직후 `r`을 입력했습니다. 최종 문구는 `국민r이 정한 그 이름은 ｢누리｣`, caret와 paintedCaret은 0:15:3, 선택은 current, paintPending과 aria-busy는 false였습니다. 이 검사에서는 Native ACK를 관측하지 않았으므로 이전 별도 계측의 ACK 개수를 가져오지 않습니다.

첫 저장은 줄 배치 저장 동의를 선택하지 않아 `LayoutReflowRequired`였습니다. 이전 custom Worker 검사는 동의를 선택했으므로 같은 정책 조건의 비교가 아니었습니다. 후속 기본 Worker 검사에서 정상 UI 체크박스의 disabled=false와 checked=false→true를 확인한 뒤 저장한 245,248바이트 HWP의 SHA256은 `963f5a4edfb957a19a2fd2b53c34609766bfbde82e8a8b92c3ed973eb7ffa8d5`였습니다. 독립 MIT CFB oracle은 전체 대상 Section의 문단 15·위치 2에 정확히 `r`만 삽입되고 비대상 stream은 보존됐음을 확인했습니다. 컨테이너 metadata·재열기·HWPX·성능 우위는 이 검사 범위가 아닙니다. 증거는 `zig-out/verification/paragraph-default-worker-typing-save-consent-r1/`에 보존하며 소유 브라우저는 종료했습니다. 저장 정책을 우회하거나 기본 동의를 변경하지 않았습니다.

## 서식 이력의 완료 안내

서식 undo/redo 뒤 대기 문구가 남은 사례에서 실제 선택은 current이고 입력의 aria-busy는 false였습니다. 정상 Canvas 클릭 후 다른 문단에 입력한 `x`가 저장 XML에도 반영됐으므로 이 문구만으로 기능 차단을 판정하지 않습니다. 실제 선택 paint가 확인된 release에서 본인이 게시한 대기 문구의 보고 세대만 완료로 바꿉니다. 재진입한 다른 안내나 실패·noop·reset·close는 보존하며 Native·선택·geometry·paint의 완료 조건을 완화하지 않습니다.

정규 기존 97건과 새 서식·문구 10건, 총 107건을 확인했습니다. 같은 새 검사에서 수정 전 소스는 104건 통과·문구 종결 3건 실패였습니다. 별도 실제 Chrome의 Noori HWPX 서식 편집에서는 undo·redo 각각 완료 안내, selectionAuthority=current, aria-busy=false, paintPending=false와 caret/paintedCaret 일치를 확인했습니다. 이전 서식 검사의 25초 timeout은 원기록으로 남기고 완료된 실행으로 소급하지 않습니다. 적용·undo·redo 저장본은 별도 독립 ZIP/XML 읽기에서 변경·원본·변경 상태와 연결됐으며, 수정 후 문구 확인에서는 저장과 추가 입력을 반복하지 않았습니다. 이 사례와 107건은 모든 포맷·OS IME·입력 성능·원본 조판 동치의 완료를 뜻하지 않습니다.

## 텍스트 선택 없는 크기 편집 뒤의 이력

그림·셀 크기 편집 뒤 텍스트 복원 위치가 없는 상태를 가짜 textarea 선택이나 caret으로 채우지 않는다. `canvas-editor.mjs`의 `historyRoute`는 텍스트 대상·초안·입력/이력 의도·조합 캡처가 남은 `text`, 안정된 비텍스트 `none`, 처리 중이거나 일관된 소유 상태를 확인할 수 없는 `blocked`를 구분한다. Core selection이 null이라는 이유만으로 텍스트 큐를 우회하지 않는다.

`surface.ts`는 `text`를 기존 Canvas 입력·이력 경로로 전달하고 `blocked`를 거부한다. `none`에서는 활성 lease·ready·현재 문서/generation·표시 key/stateVersion·현재 Core 이력 capability를 확인한 뒤 기존 `editor.undo/redo(state.token)` FIFO에 단일 요청을 보낸다. 별도 이력 스택·Native token·권위·텍스트 ACK를 만들지 않는다. 대기 중 중복 접수와 충돌 제어를 막고, 응답 후에는 보관한 reply를 새 권위로 쓰지 않고 최신 Core 상태를 다시 관측한다. 현재 텍스트 선택이 실제로 있으면 그 선택만 투영하고, 없으면 없음을 유지한다. 문서 교체·닫힘 뒤의 늦은 결과는 새 화면/선택/안내를 덮지 않는다.

포커스도 두 경로를 구분한다. 텍스트는 기존 `focusInput`의 pending 입력·splice·IME 초점 계약을 유지한다. 비텍스트 fallback에서만 현재성·lease·ready·modal 부재·settled를 검사하고 Canvas에 `preventScroll`로 초점을 돌린 뒤 같은 Document/ShadowRoot의 실제 활성 요소와 상태를 재확인한다. disabled textarea를 켜거나 가짜 caret을 만들지 않는다. 비텍스트에 textarea 초점을 요구했던 초기 브라우저 검사 실패는 보존하며 Canvas 초점 계약으로 고친 사례와 구분한다.

[정규 시험 명령과 소유 helper](development-commands.md#non-text-history-surface-tests)는47개 통제 사례다. 같은 기대의 draft/splice/IME/ShadowRoot 초점4개가 이전 후보에서 실패했고, 수정 후보의47개에 포함돼 통과했다. 47+4로 합산하지 않는다. 소유 실행은 thin7362 경로 sidecar를 사용한 통제 환경이며 설치 Core 단독 CLI·Native undo값·실제 키보드·지연 성공을 이 수에서 추론하지 않는다. 독립 소스 검토의 P1/P2 발견0도 별도 실행 증거가 아니다.

별도 실제 R6 HWP5/HWPX 그림 UI에서는 첫 단일 재선택, 메뉴 및 Canvas 초점의 키보드 undo/redo, 저장과 새 Reader 재열기를 확인했다. Native issue/ACK·내부 이력 단계·지연은 계측하지 않았다. 저장 원값 검증은 [그림 선택 주제](canvas-picture-selection.md#그림-크기-저장본의-독립-검증)가 소유하며 이 문서에서 중복 판정을 만들지 않는다. 이전 R3 셀 저장·R4 모달 시각 기록과 반복 합산하지 않는다.

### 명시적 미적용 거부 뒤의 현재 그림 선택

비텍스트 `none` 경로의 명시적 `rejected-unapplied` 결과에서만, 결과의 state와 접수 시 캡처한 불변 관측 및 현재 ready 관측이 같은 객체이고 현재 lease·표시 key·noneViewState의 마지막 fence가 유효하면 현재 그림 선택을 그대로 보존한다. 옛 그림 ref·target·caret을 저장하거나 다시 발행하는 복원이 아니다. 문서/관측 교체나 일반 텍스트 경로에 이 예외를 확장하지 않는다.

미적용 판정은 `result.changed`, `reply.changed`, `reply.meta.changed` 각각이 부재/undefined·null·false인 경우만 허용한다. true나 다른 자료형은 허용하지 않는다. optional boolean인 `reply.applied`는 부재/undefined 또는 false만 허용하고 null·true·비boolean은 허용하지 않는다. `reply.meta.application`은 부재/undefined 또는 `unapplied`만 허용한다. `unknown`·`applied`·null 등은 이 보존 예외를 사용하지 않고 기존 정상 결과 처리 경로에 남긴다. nullable changed와 optional applied를 같은 규칙으로 합치지 않는다.

실제 Surface/pointer 선택 경로와 통제 Core 결과를 사용하는 원 반례1개는 실패했고, 수정 뒤 집중11개 및 기존47개는 별도 실행에서 각각 통과했다(겹침0·skip0). Oracle 최종 독립 검토117d9f38c3829359454915252634e7dbdfa1958ee092a3e5319413cab4105f41은 source gate7f5ed1c/Surface2c5f6dd7과 해당 품질·실행 근거를 정적으로 대조한 비차단 판정이며 추가 실행이 아니다. Core 변경·Native 거부 응답의 실제 UI E2E·Canvas 픽셀 증거나 Native 호출0은 이 결과로 주장하지 않는다. 별도 최종 브라우저 영수증93266548에서는 HWP5 그림 적용·undo/redo 및 trusted8입력·undo8·r의 표준 양성 회귀를 통과했다. 실제 Native 거부 응답의 UI E2E를 관측한 것은 아니다.
