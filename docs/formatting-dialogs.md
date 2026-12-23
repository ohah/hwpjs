# 글자 모양·문단 모양 대화상자

<a id="paragraph-background-explicit-replacement-request"></a>

## 원값 편집과 명시 배경 교체 요청

원값 편집은 capability와 관측 writable를 모두 요구하며 unknown 배경의 일반 편집을 계속 차단합니다. 별도 “원값을 사용하지 않고 새 배경으로 교체 요청” 체크는 쓰기 권한을 발급하는 표시가 아니라, 완전한 입력으로 기존 원자 명령을 요청하겠다는 명시 동의입니다. ready·capability의 readable/writable·단일 원본 target·같은 session/revision을 요구하고, unknown은 기존 Native의 `UnknownBorderFillValue`/`UnknownSourceValue` 쌍만 요청 후보로 분류합니다. 다른 미지원·누락·불명확 관측을 임의 쓰기 가능 상태로 바꾸지 않습니다. 최종 선택·binding·원본 writer 허용 여부는 기존 core·Native가 실행 시 다시 검사합니다.

교체 요청은 종류별 의미값을 모두 명시합니다. 단색은 면 색뿐 아니라 보조색도 명시합니다. `hatchColor` 생략은 기존 값 상속일 수 있으므로 색 하나를 전체 교체라고 부르지 않습니다. 무늬는 면/선 색과 종류, 선형은 두 색·각도·중심·단계 값을 모두 요구합니다. 빈 입력을 원본 기본값으로 만들지 않으며 RGB0을 보존합니다. 취소·새 capture·stale·pending·IME·dispose와 거부 시 오류/초안 유지의 기존 수명 경계를 따릅니다. private draft marker는 Native wire에 넣지 않고 기존 한 paragraph patch만 보냅니다.

명시 d849와 현재 공식 core/dist만 사용하는 후보 API/port 실행에서 HWP/HWPX 각각 단색(보조색 명시)·선형 네 사례의 실제 수용, 첫 이력 단계1, undo 원관측 복원·redo·저장 후 fresh reopen의 값 일치를 확인했습니다. source alias 없이 같은 core의 메서드·command·catalog와 EditorState를 사용했습니다. 양 형식 readonly는 `ReadOnlyDocument`, 큐 앞 선택 변경은 `StaleFormattingSelection`으로 변경 없이 거부됐습니다. HWP의 기본 저장은 `LayoutReflowRequired`를 받은 뒤 이 controlled fixture 검증에서만 `allowStaleLayout:true`를 명시했습니다. 이 옵션이 일반 사용자 기본 동의라는 뜻은 아닙니다.

후속 소스6 적용 후 정규 root111개(기존93+후속18), 제품5 엄격 타입과 lint5/format6이 통과했습니다. 공식 core dist의 실행 파일은 이 추가 소스 통합 전후 동일해서 e05b234d의 실제 Native 네 양성과 네 음성 결과를 재실행 없이 그 범위로 연결합니다. 이 네 저장물의 전체 독립 CFB/XML 의미 oracle, 실제 checkbox·DOM·Canvas E2E와 운영 배포는 미완료입니다. undo는 원관측 복원이며 원본 바이트 복원 증거와 구분합니다. 이전 테두리의 부분 저장 비교나 다른 엔진 세대의 결과를 새 교체 요청의 독립 저장 완료로 승계하지 않습니다. 이 원자 요청 경로에 새 Native 기능이나 geometry 권한을 추가하지 않습니다.

<a id="paragraph-resource-ui-source-integration"></a>

## 문단 테두리·배경 상세 UI의 소스 통합 범위

상세 자원 UI는 방향별 희소 선 종류·굵기·RGB와 없음·단색·무늬·선형 배경의 명시 입력을 기존 `APPLY_FORMATTING_PATCH` 한 요청으로 연결합니다. 빈 입력은 원본을 유지하며 RGB0을 기본값이나 부재로 바꾸지 않습니다. 입력 가능한 값과 선택의 실제 쓰기 권한은 기존 core·Native가 소유합니다. 새 `paragraph.resourceLayout` 관측이나 renderer geometry 권한은 이 UI 통합의 의존성이 아닙니다.

API 부재·atomic capability 거부는 기존 fallback으로 남습니다. 구 SDK에 새 catalog export가 없더라도 모듈 연결 실패로 창 전체를 막지 않습니다. 공식 목록은 namespace의 own export 존재를 확인한 뒤 Reflect.get으로 읽어 번들러의 합성 getter도 처리합니다. descriptor.value만 읽던 방식의 실제 번들 실패를 보존하고, 수정본의 공식 core 번들과 정규 browser ESM 회귀를 확인했습니다. export 부재 시에는 값을 복제하지 않은 빈 목록을 사용해 상세 자원 입력만 비활성화합니다. 안내는 “현재 버전에서는 상세 테두리·배경을 편집할 수 없습니다.”이며 기존 정렬과 도구 fallback을 유지합니다. 이 호환성은 실제 이전 dist로 원본 연결 실패와 수정본 로드를 대조했고, 모형 view·도구 두 사례로 확인했습니다. 실제 구 SDK의 모든 기능·브라우저 동치를 뜻하지 않습니다. 필드 편집은 capability와 관측의 writable를 모두 요구하고, unknown 배경은 writable로 덮어쓰지 않고 비활성을 유지합니다. readonly·stale·pending·IME 조합 중 입력과 불완전 intent도 차단합니다. 기존 readonly 또는 불명확한 target을 UI가 우회하지 않습니다.

현재 공개 d849의 Noori 양 형식에서 본문 p0·p1의 테두리/배경은 unknown·writable:false였고, 관측한 앞쪽 표 셀 문단의 테두리만 known·writable:true였습니다. 이 대표 문단의 명시 테두리 적용·한 undo/redo·저장·fresh reopen은 직접 Node/Native로 확인했습니다. HWP 저장은 기본 `LayoutReflowRequired`를 받은 뒤 controlled fixture 검증에서만 명시 stale 허용을 사용했습니다. 부분 CFB/XML 비교를 모든 필드·조판의 독립 저장 보장으로 확대하지 않습니다.

같은 원본의 unknown 배경에 단색 RGB0·선형 intent를 직접 요청한 별도 네 사례는 Native에서 성공했습니다. 따라서 unknown 조회를 Native 기능 전체 미지원으로 해석하지 않습니다. 그러나 이 성공은 비활성 UI에서 실제로 교체한 증거가 아니며 모든 unknown resource의 교체 권한도 아닙니다. 부분 편집과 별도 전체 교체 요청은 위의 명시 교체 계약으로 구분합니다. 특히 solid의 hatchColor 생략은 기존 값을 보존할 수 있어 색 하나를 전체 교체라고 부르지 않습니다.

[정규 집중 검사](development-commands.md#paragraph-resource-ui-regression)는 실제 root에서 core dist를 사용한 신규35·기존58의 고유93개와 타입·품질 검사로 확인했습니다. 이는 구 SDK의 전체 기능이나 실제 모달·Canvas 성공을 뜻하지 않습니다. 모달의 실제 선택·적용·취소·재열기·Tab/포커스와 Canvas 표시, 공식 SDK 소비·운영 배포 완료는 이 소스 통합만으로 주장하지 않습니다. 아래 초기 부분창·과거 엔진 기록은 각 당시 범위이며 이번 상세 UI의 전체 사용자 E2E 성공으로 승계하지 않습니다.

초기 공용 글자 모양 창은 크기·굵게·기울임, 문단 모양 창은 여섯 정렬 값을 지원합니다. 단위 검사와 Noori HWP5/HWPX 대표 운영 경로의 적용·undo·저장·재열기 검증 범위를 구분합니다. 기존 API 지원, 이 부분 대화상자 구현, 전체 글자·문단 모양 완성은 서로 다른 상태입니다.

이 문서는 대화상자의 표시·초안·적용 경계를 설명합니다. 공개 API 목록은 [Headless API 범위](headless-api-coverage.md), 형식별 원본 보호와 전체 완료 기준은 [편집기 완료 조건](fixture-editor-completion.md)을 따릅니다.

## 현재 제공되는 기능

다음은 기존 API와 현재 창의 범위를 구분한 목록입니다. 크기·굵게·기울임과 정렬만 현재 창에서 적용하며, 나머지 API의 존재가 창 연결을 뜻하지는 않습니다. 원본 선택, capability, 문서 형식에 따라 거부될 수 있습니다.

| 항목 | 기존 API와 도구 | 대화상자와 구분할 점 |
| --- | --- | --- |
| 글자 크기·굵게·기울임 | `SET_CHARACTER_PROPERTIES_COMMAND` | 같은 선택의 세 속성을 한 명령으로 적용할 수 있습니다. 크기는 1/100pt 단위입니다. |
| 밑줄 | `SET_CHARACTER_UNDERLINE_COMMAND` | 별도 명령입니다. Boolean 조회값만으로 정확한 위치나 선 모양을 추정하지 않습니다. |
| 취소선 사용 | `SET_CHARACTER_STRIKE_COMMAND` | Boolean on/off입니다. 선 모양과 색 전체를 편집하는 명령은 아닙니다. |
| 문단 정렬 | `SET_PARAGRAPH_ALIGNMENT_COMMAND` | 기존 typed 정렬 명령입니다. 전체 문단 속성을 한 번에 바꾸는 API는 아닙니다. |
| 글자색 | `SET_CHARACTER_TEXT_COLOR_COMMAND` | 독립 글자색 창이 typed 조회·명령에 연결되어 있습니다. 공용 글자 모양 창의 크기·굵게·기울임 통합 적용과는 별개입니다. `#RRGGBB`와 원본 바인딩·권한 검증 및 Native 색 정책을 따릅니다. |
| 문단 여백·줄 간격 | 개별 Native/facade 기반 | 원본 단위와 대상 제약이 있습니다. 대화상자의 통합 적용 완료를 뜻하지 않습니다. |

문자 서식은 검증된 비어 있지 않은 원본 선택을 대상으로 합니다. 캐럿에서 다음 입력의 서식을 바꾸는 기능으로 해석하지 않습니다. 문단 정렬의 캐럿 대상은 기존 문단 선택 검사를 따릅니다. readonly, 오래된 선택, 불명확한 원본 소속을 UI에서 우회하지 않습니다.

저장소 소스, 격리 후보와 실제 게시 상태를 구분합니다. 독립 글자색 창은 조회·적용·취소·이력을 지원하지만 공용 글자 모양 창의 전체 원자 적용은 미완료입니다. [원본 색상 정책](source-color-policy.md)을 함께 확인합니다.

독립 글자색 창의 기존 strikethrough 양형식 증거와 신규 Noori HWP5/HWPX 운영 증거는 별개입니다. 공개 fd5·비공개 44709 시도는 API 진입점 회귀로 복구했으며, 수정 후보는 공개 076da·비공개 5bade입니다. 비공개 운영에서는 Noori 두 문서의 API 12단계, 색 적용·undo·redo·저장·재열기, 8자 입력 뒤 trusted CDP 반복 undo/redo와 독립 CFB/XML 검사를 확인했습니다. 공개 게시 검증은 별도이며 물리 OS 키 반복·IME·외부 한컴 신규 저장·전체 문서와 조판의 완료를 뜻하지 않습니다.

## 현재 첫 대화상자

첫 글자 모양 창은 크기·굵게·기울임의 변경분만 기존 명령 한 번으로 적용하는 범위입니다. 첫 문단 모양 창은 정렬을 기존 명령 한 번으로 적용하는 범위입니다. 기본·확장 탭과 나머지 항목의 지원 이유를 표시하더라도, 미연결 항목을 적용됐다고 안내하지 않습니다.

글꼴·음영·일부 효과의 개별 Native/facade 경로는 현재 공용 창과 별개입니다. 이 첫 범위로 전체 글자·문단 모양의 목표를 대체하지 않습니다. 글꼴, 언어별 설정, 정확한 밑줄 위치·모양·색, 음영·효과, 여백·간격, 테두리·배경 등은 각각 조회·쓰기·원자 적용 계약이 필요합니다.

창을 열 때 선택과 상태를 함께 캡처합니다. 초안을 자동으로 다른 선택에 옮기지 않습니다. 기본 정책은 확인 시 고정한 대상에 적용하는 captured-target입니다. 새 복합 적용안의 `selectionVersion`은 선택 사항입니다. 값을 제공한 경우에만 해당 capability를 확인하고 실행 직전 선택 검사를 요구하는 방향입니다. 값을 생략한 기존 경로까지 strict 검사로 바꾸거나, 모든 대기열 경합이 차단됐다고 설명하지 않습니다.

## 값, 혼합값, 초안

공식 [CharShape](https://developer.hancom.com/en-us/webhwp/devguide/hwpctrl/properties/charshape)와 [ParaShape](https://developer.hancom.com/webhwp/devguide/hwpctrl/properties/parashape)는 선택 범위의 속성을 조회하며, 부분적으로만 다른 속성은 반환 항목에서 제외하고 설정 대상에 있는 항목만 반영하는 방식을 설명합니다. [GetDefault](https://developer.hancom.com/webhwp/devguide/action/methods/getdefault)는 현재 상태에 맞는 액션 인수를 얻는 API입니다.

우리 UI는 알려진 값, 혼합값, 알 수 없는 값, 사용할 수 없는 값을 구분해야 합니다. 사용자가 바꾸지 않은 초안은 별도 상태입니다. 빈칸이나 unknown을 false·0·기본 글꼴로 바꾸어 보내지 않습니다. 미수정 속성은 요청에서 제외하고, 명시적 해제나 0은 해당 필드의 검증을 거쳐 실제 변경으로 처리합니다.

빈 참고 문서에서 관측한 글자 크기나 줄 간격은 모든 문서의 기본값이 아닙니다. 읽을 수 없는 원본 필드에 임의 기본값을 채워 쓰지 않습니다. 단위 변환도 글자 크기와 문단 여백을 같은 규칙으로 묶지 않고 기존 Native 계약을 확인합니다.

## 남은 계약

| 구분 | 필요한 작업 | 완료로 보면 안 되는 근거 |
| --- | --- | --- |
| 원자 적용 | 여러 글자·문단 속성의 검증과 변경을 한 Native 계획, 한 commit, 한 undo로 연결 | 여러 setter의 순차 호출, `editor.update()` 수집, 실패 후 자동 undo |
| 조회 | 필드별 값·혼합·unknown·지원 이유, 단위·enum, 원본 존재와 writable을 같은 대상에서 관측 | Boolean에서 밑줄 위치 추정, UI 초안이나 캐시를 문서의 정답으로 사용 |
| 선택 검사 | `selectionVersion`을 제공한 요청에서 capability에 따라 문서·선택·소속을 실행 직전에 확인하는 fence | 기본 captured-target이나 기존 명령도 strict 검사한다고 주장 |
| 쓰기 | 언어별 metrics, 모든 선 모양, 글자·문단 테두리/배경, 줄 격자 등의 대상별 writer와 보존 검증 | parser, 기존 shape ID, Canvas 보기 옵션, 일부 outline/shade setter의 존재 |

복합 적용을 지원하지 않는 엔진에서는 이를 명시적으로 거부해야 합니다. 기존 단일 명령으로 몰래 분해해 전체 성공처럼 보이면 안 됩니다. 포맷 적용 capability와 이력 정책 버전은 서로 독립입니다.

`editor.update()`는 명령을 모아 순서대로 실행합니다. 뒤 명령이 실패해도 앞에서 반영된 변경은 남을 수 있습니다. 같은 옛 target은 첫 변경 뒤 오래된 대상이 될 수도 있습니다. 따라서 전체 대화상자의 원자 적용을 대신하지 않습니다.

<!-- dialog-box-model-20261026-f711ad56 -->
## 공통 창의 box-sizing과 찾기 입력 경계

2026-10-26, 소스 수정 `f711ad56`의 독립 검증입니다. 찾기 창이 `.hwp-demo` 밖의 sibling으로 생성되면 shell의 후손 전용 `border-box` 규칙이 적용되지 않았습니다. 실제 Chromium에서 input의 computed `box-sizing: content-box`와 `width:100%` 바깥으로 더해진 패딩·테두리를 확인했고, 520px 폭에서는 다음 찾기 버튼을 2px 침범했습니다. 공통 `.hwp-dialog-layer` 자체·후손·후손 가상 요소에만 `border-box`를 적용하며 전역 reset은 추가하지 않습니다.

찾기 input의 border와 `outline-offset:2px`는 떨어진 윤곽으로 보였습니다. CSS 선언이 outline 두 개를 그린다는 뜻은 아닙니다. 입력 포커스의 테두리를 표시하고 `:focus-visible`의 2px outline을 offset0으로 유지합니다. 실제 Chromium에서 마우스로 누른 text input도 `:focus-visible`이므로 이를 일괄 숨기지 않습니다. 버튼·다른 서식 컨트롤의 기존 키보드 포커스 표시는 유지합니다.

실제 TypeScript view를 타입 제거만 거쳐 독립 sibling DOM으로 실행했습니다. 320/520/522px × CSS zoom100/125/150% × 찾기/바꾸기 18조건에서 표시된 input/action button 겹침은 원본12조건에서 후보0조건으로 줄었고, 후보의 필드 경계와 dialog 수평 overflow 검사도 통과했습니다. 동일 판정식은 원본1통과·3실패, 후보4통과·0실패입니다. 근거는 `zig-out/verification/find-input-overlap-independent/`의 `GEOMETRY-final.json`, `originalfails.log`, `fixedpasses.log`, `FINAL-RECEIPT.json`입니다.

이 독립 18조건은 CSS view scale 검증이며 브라우저 자체 페이지 줌이나 Native 검증을 대신하지 않습니다. 후속 실제 앱 G3에서는 320/520px의 찾기·바꾸기와 예제·글자·문단·통계 창 12조건에서 겹침·수평 overflow·대상 하단 버튼·닫기 포커스 경계를 확인했습니다(`file-open-modal-css-integration/20261026T160928/RESULTS.json`). G4에서는 찾기·바꾸기 4조건과 320px의 나머지 창 4조건만 다시 확인했습니다(`find-pending-g4-harness/20261026T161925/RESULTS.json`). 공통 border-box의 외곽폭·스크롤 변화에 대한 이 대상 범위의 회귀 증거이며, 완전한 조판·모든 형식·모든 프레임워크 검증은 아닙니다.

공개 G4는 CI `40285971134`의 exact `9e208626` build/deploy 성공과 HTTPS28파일 SHA·bytes 일치, 찾기→Escape/닫기→재열기 2흐름을 확인했습니다(`format-dialog-production-candidate/generation4/live-9e208626/FINAL-RECEIPT.json`). 변경 요청0·HTTP/브라우저 오류0·private origin 유출0·브라우저 inactive도 이 범위에서 확인했습니다. 공개에서 18조건·12조건·8조건 전부를 다시 실행했다는 뜻은 아니며, 특정 reload timeout의 페이지 비활성 원인 분리와 검색 수명은 [헤드리스 텍스트 도구](headless-text-tools.md)를 따릅니다.

## 취소, 오류, 포커스

접수 전 취소·닫기·Escape는 서식 명령을 보내지 않는 계약입니다. 확인을 접수한 뒤 창을 닫는 것은 Native 변경 취소가 아닙니다. pending 중 중복 적용을 막고 결과를 받을 수명은 유지해야 합니다.

실패하면 원래 오류와 초안을 보존합니다. 이미 반영됐지만 재관측이 필요한 결과는 편집을 다시 보내지 않습니다. 닫은 뒤에는 같은 문서의 최신 유효한 선택일 때만 호스트 포커스를 돌려줍니다. 이전 선택을 강제로 복원하거나 새 문서의 포커스를 빼앗지 않습니다.

Tab, 조합 입력, Enter/Escape, 창 크기 변경, readonly·혼합 선택, 적용 후 undo/redo, 독립 CFB/XML 저장과 재열기는 각각 확인할 게이트입니다. 기존 dialog 관측이나 다른 기능의 테스트 통과를 새 대화상자의 완료 근거로 합산하지 않습니다.

## 언어별 글꼴 이름 창 후보

공용 글자 모양 창과 별도로 일곱 언어 중 하나와 이름 하나를 선택하여 `SET_CHARACTER_FONT_NAME_COMMAND` 한 번으로 적용하는 후보입니다. 문서의 언어별 이름 목록과 single·mixed·unknown·원본 이름 미확인을 구분합니다. 이름을 trim하거나 Unicode 정규화하지 않으며, 정확히 같은 single 값과 미수정 초안만 no-op입니다. readonly·빈 캐럿·오래된 선택은 기존 공개 API의 거부 이유를 표시합니다. 여러 언어 또는 모든 글자 속성의 원자 통합 적용과 다음 입력 서식 지정은 완료 범위가 아닙니다.

격리된 새 글꼴 SDK와 cb48 Native를 사용해 Noori HWP5/HWPX의 Vanilla·React·Svelte 6경로에서 적용·undo 원본 바이트 일치·redo·저장·재열기와 독립 CFB/XML 기대값 및 잘못된 기대값 거부를 확인했습니다. 이는 저장된 이름 검증이며 실제 OS 글꼴 face 사용, 외부 한컴 렌더링 동치, 기본 타이핑 지연 해결이나 운영 배포 완료의 근거가 아닙니다. committed-refresh-required는 error가 있어도 적용 완료로 취급하여 같은 초안을 재접수하지 않습니다. 단위 검증은 [개발·검증 명령](development-commands.md#font-name-ui-tests)을 따릅니다.

## 문단 원자 서식 창 후보

새 문단 모양 창은 열 때만 공개 capability와 명시 field query를 각각 한 번 호출하고, 같은 문서·선택 상태에서 변경분을 `APPLY_FORMATTING_PATCH_COMMAND` 한 번으로 전달합니다. 보통 입력과 presentation 갱신에는 이 조회를 추가하지 않습니다. 공식 문단 선택 생성 경로를 사용하며 선택이 바뀌거나 문서가 교체되면 이전 초안을 적용하지 않습니다. 취소·변경 없음은 명령을 보내지 않고, 적용 뒤 관측 복구가 필요하면 재접수를 막습니다.

조회 범위는 정렬, 다섯 여백, 줄 간격 종류·값, 줄 격자, 테두리 연결, 테두리, 배경의 12개 필드입니다. 편집 가능 여부는 필드별 capability와 관측 단위에 따릅니다. 거리는 [문단 여백과 줄 간격의 단위](paragraph-measure-units.md)에 따라 두 형식 모두 pt로 보여 주고 받으며, 알 수 없는 값·혼합값·미지원값에 기본값을 채우지 않습니다. 초기 구현에서 줄 간격 종류 전환과 테두리·배경 상세 편집을 후속 범위로 남겼습니다. 종류 전환 후속의 실제 확인 범위와 HWP5 단위 제한은 아래 기록을 따릅니다. 전체 문단 모양 완성을 뜻하지 않습니다.

현재 SDK export가 없으면 기존 정렬 창을 유지합니다. 원자 서식 ABI가 없는 cb48에서도 기존 창으로 돌아가며 새 query·patch 성공으로 세지 않습니다. 읽기 전용은 조회와 쓰기 권한을 구분해 표시합니다. 모의 검사 35개는 선택 변경·늦은 응답·dispose·IME·단일 명령·commit 후 관측 오류를 검사하며 실제 Native 이력·저장 증거를 대신하지 않습니다. 정규 명령은 [개발·검증 명령](development-commands.md#문단-원자-서식-창-단위-검증)을 따릅니다. 현재 후보 검증과 운영 배포는 별개입니다.


<!-- paragraph-spacing-kind-ui-e500-r2 -->
### 줄 간격 종류 변경과 형식별 원본 단위

2026-10-28 격리 r2는 HWPX의 글자에 따라·고정 값·여백만 지정·최소 종류를 명시 값과 한 원자 patch로 연결한다. 같은 관측의 종류·단위 및 두 필드 쓰기 권한을 검사하고, 종류를 바꾸면 이전 숫자를 지워 새 값을 직접 입력하게 한다. 다른 종류에서 원시 정수가 원본과 같더라도 명시 값을 보존한다. 알 수 없는 단위·혼합 종류·지원 밖 enum·읽기 전용·낡은 선택을 쓰기 가능으로 추정하지 않는다.

(2026-12-24에 단위 근거를 확인해 HWP5도 네 종류를 모두 바꿀 수 있다. 현재 규칙은 [문단 여백과 줄 간격의 단위](paragraph-measure-units.md)를 따른다. 아래는 당시 기록이다.) HWP5는 비례 간격 이외 Native 질의가 `hwp5-source-unit`을 반환한다. `HWPUNIT`으로 기대한 최초 실제검사의 세 실패를 보존한다. 짝수 원값은 거리의 두 배이며 홀수에는 상대 기준이 필요하므로, 원값을 HWPUNIT 또는 pt로 단순 환산하지 않는다. 이 후보에서는 HWP5 종류 전환을 이유와 함께 비활성화하고 기존 백분율 값 편집만 유지한다. 안전한 내부 변환기는 별도 후속이며 이 결과에 합치지 않는다.

신규 모형16+기존 문단26=42검사와 타입·선택4파일 lint/format이 통과했다. 실제 동일 공식 SDK/Worker a273d450…·정규 d849a4b2…에서는 HWPX 네 종류의 Reader 검사4건, 별도 새 브라우저 프로필의 UI 네 종류와 HWP5 제한·백분율 한 건을 확인했다. 실제 찾기 선택→초안 취소/재열기/Tab→명시 쌍 한 원자 명령→undo 원본 바이트 일치/redo 편집 바이트 일치→저장·새 문서 재열기·새 찾기 선택→질의값 및 읽기 전용 모달/API 거부가 통과했다. 소유 브라우저·서버는 종료했고 입력 핀 변동은 없었다.

이는 격리 후보의 형식별 범위이며 운영 배포·HWP5 전체 종류·독립 CFB/XML 저장 오라클·전체 조판·성능·OS IME 동치 완료가 아니다. 종류 선택은 실제 DOM select의 값/변경 이벤트, 숫자·확인·취소는 브라우저 입력으로 실행했다. 최초 모형41 통과를 실제 Native 성공으로 승계하지 않았으며 새 Native·SDK 생산이나 실제 제품 변경은 하지 않았다.


### c4b78 문단 재연결 후보의 엔진 경계

공개 API 함수 존재는 Native 원자 쓰기 지원을 의미하지 않는다. 창을 열 때 실제 capability를 조회하며, 현재 cb48이 atomic=false이면 기존 정렬6 창으로 돌아간다. 여백·줄 간격·격자·테두리 연결을 cb48에서 지원한다고 표시하지 않는다. 기존6860에서 확인한 확장 문단창은 별도 진단 근거이며 현재 엔진 승격이나 모든 필드 write 성공으로 상속하지 않는다.

문단 전용 tool은 다른 모달이 열려 있으면 cap/query를 시작하지 않고, 취소 뒤에도 다른 모달이 있으면 본문 focus를 복원하지 않는다. 공통 글자창과의 접속은 별도 최소 hunk로 합성한다. 본 후보는 HEAD 기반이며 원 작업트리 WIP와 인덱스를 읽거나 수정하지 않았다.


### 현행 cb48 정렬 창 연결 검증

현행 엔진에서는 원자 문단 서식 ABI가 없어 정렬 전용 창으로 전환합니다. 이 경로에는 미지원 여백·간격·격자·테두리·배경 입력을 활성화하지 않습니다. 정렬창은 공통 controller/view와 기존 단일 정렬 명령을 그대로 쓰며, 전용 표현 보강만 담당합니다.

격리 공유 후보의 문단 42개와 글자·공유 93개는 별도 명시 entry 검사입니다. 실제 Chrome에서는 동일 공식 g5 SDK/Worker를 유지하고 실행 모듈만 cb48로 명시하여 Noori H5/HX 각각 정렬 fallback, 375×320 본문 스크롤과 하단 버튼 접근, 모달 상호배타·Tab 내부 포커스·Escape 본문 복원, 정렬 적용·undo 원본 바이트 복원·redo·저장 재열기를 확인했습니다. 기본 load/save에는 formatting 요청0, 창을 열 때 capability 조회만 있으며 미지원 query/atomic patch는0입니다. 정렬값 입력은 표준 select setter와 change 이벤트, 열기·확인은 실제 CDP 포인터로 검증했습니다. 물리 키보드의 native select 선택·OS IME·전체 Canvas 동치·성능 개선 증명은 아닙니다.

SDK에 포함된 진단6860과 실제 사용 cb48은 다른 입력입니다. 새 Native 배포·전체 문단 필드 쓰기 지원·실제 제품 반영을 이 결과로 주장하지 않습니다. 두 세션은 editor.dispose 뒤 Worker 잔류0이며 브라우저 close 명령의 exit1은 별도로 보존했습니다. 시작 identity가 같은 소유 프로세스 정리 후 inactive/pid null·잔류0을 확인했고 운영 서버에는 신호를 보내지 않았습니다.


## 여러 문단에서 모양 창 쓰기

여러 문단을 고른 상태에서도 글자 모양·문단 모양 창과 모양 복사를 쓸 수 있습니다. 한 번에 적용하고 실행 취소 한 번으로 되돌립니다.

여러 문단 선택은 Core가 아니라 화면(Surface)이 소유합니다. 그래서 창은 문단 하나를 가리키는 `SelectionTarget` 대신 `apps/demo/src/range-shape-target.ts`의 `RangeShapeTarget`을 대상으로 씁니다. 이 대상은 화면의 범위 캡처를 감싼 것이며 다음 규칙을 따릅니다.

- 창을 띄우기 전에 만들고, 창을 띄운 직후 `bindDialog`로 그 창을 선택의 주인으로 등록합니다. 등록하지 않으면 창이 열린 동안 선택이 무효가 됩니다.
- 읽기는 `queryFormatting(fields, character)`입니다. 글자 항목은 글이 있는 문단에서만, 문단 항목은 모든 문단에서 읽습니다. 문단마다 다른 값은 "여러 값"으로 보이고, 새로 적은 항목만 적용합니다.
- 줄 간격 종류가 문단마다 다르면 종류를 고른 뒤에 값을 적습니다.
- 쓰기는 `{ kind: 'patch', patch }` 의도 하나입니다. 대상마다 나누어 보내지 않습니다.
- 글자와 문단 서식을 함께 바꾸면 글이 없는 문단은 문단 서식만 받습니다. 글이 있는 문단이 하나도 없으면 `EmptyCharacterSelection`으로 거부합니다. 규칙은 `src/model/formatting_patch.zig`의 `requireCharacterRanges`가 소유합니다.

메뉴와 단추는 `surfaceSelection` 표시로 이 선택을 알립니다. 표시가 없으면 "선택 없음"으로 꺼집니다.

## 여러 문단 서식과 언어 대표 선택 후보

이 절은 앞선 단일 선택·개별 속성 창의 범위를 확장하는 소스 후보를 다룹니다. 기존 검증을 새 경로의 검증으로 승계하지 않습니다.

### 언어 선택과 적용 계약

첫 번째 `대표` 메뉴는 문단 스타일이 아닌 글꼴 언어 선택입니다. 후보는 한글·영문·한자·일어·외국어·기호·사용자의 일곱 슬롯을 구분합니다. 대표 글꼴 적용은 일곱 슬롯의 이름을 하나의 원자 요청에 담고, 개별 언어는 해당 슬롯만 대상으로 합니다. 이름과 언어별 적용 불가 사유는 [글꼴 이름 명령](headless-font-name.md)을 따릅니다. 관측하지 않은 스타일 이름을 언어 라벨로 대신하지 않습니다.

여러 문단의 굵게·기울임·글자 색·글자 크기·문단 정렬 연결은 Surface 범위 캡처를 사용합니다. bridge와 글꼴·색 도구는 같은 캡처를 공유하며, 실행이나 창 열기에는 새 캡처를 사용합니다. 준비는 의도와 가용성을 확인하고 대상을 바꾸거나 쓰기를 수행하지 않습니다. 정착 확인은 실제 Core 결과와 현재 배치의 확인이며 화면 합성 완료나 입력 큐 소진을 뜻하지 않습니다. 오래된 선택과 적용 불가 사유를 우회하거나 별도 저장 모델을 만들지 않습니다.

여러 문단을 고르면 선택의 양 끝이 속한 본문·셀·글상자·각주의 문단에만 서식을 적용합니다. 본문을 고른 범위 안에 표나 글상자가 있어도 그 안의 문단은 바꾸지 않습니다. 표 안의 글은 셀 블록이나 셀 안에서 따로 고릅니다. 한글에서 같은 조작의 결과를 확인한 근거는 아직 없으므로, 확인되면 다시 맞춥니다. 범위를 계산하는 곳은 `web/preview/paragraph-selection.mjs`의 `paragraphSelectionRanges`(`nested: false`)입니다.

### 검증 구분

| 근거 | 확인 범위 | 남은 경계 |
| --- | --- | --- |
| 공개 기안기 reference | 두 문단 굵게·기울임·20pt·가운데/왼쪽 전환. r4의 대표 메뉴는 언어 선택이며, r5 대표 글꼴 적용 뒤 한글·영문·기호 필드를 확인 | 나머지 네 언어와 저장 내부 값은 미확인. r4 색 팔레트 열기는 색 적용 증거가 아님 |
| Surface g8 소스 게이트 | 집중 72건과 기존 65건은 별도 검사. 명시 시험 8개와 공유 fixture 1개를 구분 | 고정 SDK05·runtime 대역 검증을 전체 실제 Native 통과로 확대하지 않음 |
| 앱 r6 소스 게이트 | 최종 Core 선언 기반 strict 141파일, 순수 91건, 실제 Core와 runtime/renderer 대역 8건, 품질 21파일은 각각 별도 근거 | 최종 Worker·Native·브라우저의 전체 경로 및 배포와 구분. 독립 최종 읽기 검토는 별도 |
| SDK05 Native 원자 적용 기준선 | HWP5/HWPX 각각 두 문단 정렬을 한 patch로 적용, undo 한 번으로 양쪽 복원·redo 한 번으로 재적용. 대상별 일곱 글꼴 슬롯을 한 patch로 적용하고 undo 한 번으로 원래 이름·ID 복원 | 저장 파일 전체 oracle·Canvas·브라우저 및 최종 선형 질의 후보의 검증이 아님 |

앱 r4는 focus 조건의 public selection 존재 여부가 fresh state 검사를 우회해 최종 채택이 보류됐습니다. 같은 focus 음성 4건이 r4에서 실패하고 r5에서 통과했으며, 이 4건은 순수 80건 안에 포함됩니다. 이전 실패 영수증은 보존합니다. 최종 Native 후보의 집중 검증과 전체 Native 시험·Worker·브라우저 검증은 아래처럼 구분합니다. 완료나 배포를 선언하지 않습니다.

### 완료 후 현재성 재검증

읽기 전용 `settledCurrent()`는 같은 Core state에서 Canvas 선택만 바뀌어도 현재성을 다시 검사합니다. 완료 전·원결과 없음·예외·dispose는 false입니다. 성공 결과와 `settle.current` 확인 뒤 fresh UI state를 캡처하고 외부 callback·view.dispose·onPresentation 뒤 focus 직전에 정확한 fresh state와 `settledCurrent()`를 모두 확인하며 이후 state 일치도 확인합니다. 다른 public selection의 존재 여부로 우회하지 않습니다. 이 관측 포트는 Native 쓰기 권한이 아닙니다.

### Native 원자 배치와 저장 경계

검증된 formatting plan의 기존 논리 명령 수·순서와 capability·range·reference·binding 검증을 유지합니다. 논리 명령 14개의 처리를 내부 요청 context로 묶더라도 History 호출 수를 늘리지 않습니다. 원자 patch는 기존 History checkpoint를 얻은 뒤 실행하고, 실패·OOM·최종 저장 또는 checkpoint 예산 초과는 같은 History에서 전체 rollback합니다. 최종 바이트·checkpoint 예산과 최종 형식 검증을 완화하지 않습니다.

HWPX 원자 context는 기존 `character_properties`의 지연 저장 모드를 재사용해 중간 raw setter마다 저장하지 않고 최종 정상 변경 시 한 번 저장합니다. 따라서 앞 명령의 중간 출력 한도 초과와 뒤 명령의 잘못된 range가 함께 있으면 원자 context는 뒤 입력 오류를 먼저 반환할 수 있습니다. 중간 raw setter와 context 없는 경로의 기존 저장 검증·오류 순서는 그대로입니다. 비대상 원본과 생성 리소스의 순서·ID 및 중간 생성 항목도 보존합니다.

소유 section buffer 재사용은 준비 영수증과 현재 소유 버퍼의 동기 사용에 한정합니다. 예외 시 폐기하고 context 종료 시 강참조·사전을 해제합니다. formula 문단 준비는 기존 clone 경로를 유지합니다. 포인터 동일성만으로 rollback 세대 안전성을 주장하지 않습니다.

### 후속 검증 범위

Native 최종 소스 37파일의 gate와 별도 producer 결과를 구분합니다. 정규 합성 시험 13건은 4+4+4+1로 통과했으며 전체 Native 시험과 별도입니다. 실제 Noori HWP5/HWPX의 query·정렬·일곱 글꼴 단일 history 적용, undo 원본 전체 바이트 복원, redo 저장, late-error rollback이 보고됐습니다. 요청 16/32/64의 indexed 경로·HWPX 저장 한 번·소스별 shape 증가 계수 검증은 해당 경로의 근거입니다. 일반 run의 제곱 비용과 raw fallback이 남으므로 전체 API O(n) 완료를 뜻하지 않습니다.

실제 Core canonical의 저장 없는 두 splice·두 undo·두 redo와 등록 geometry 검사는 별도 긍정 근거입니다. 저장 뒤 redo 전제 실패는 기존 엔진에서도 재현되어 원로그와 정정 근거를 보존합니다. 이를 저장 왕복 통과로 바꾸지 않습니다. 첫 HWP5 브라우저 시도의 잘못된 도구 참조와 이후 r2의 원본 mixed를 false로 기대한 하네스 오류는 원실패로 보존합니다. r3는 별도 기대값 정정 근거를 사용한 새 실행입니다. cf72 후보의 실제 Worker target·네트워크와 bd095 WASM job 핀 아래 50% 배율 Noori HWP5의 18문단 UTF-16 2에서 19문단 26까지 선택해 굵게 mixed→true→Cmd+Z mixed→redo true→undo mixed, 기울임 false→true→undo false를 확인했습니다. 적용 뒤 재드래그 없이 현재 선택·포커스와 PNG 변화를 관측했습니다. 직접 Native 서식 getter·저장·typing·크기·색·글꼴·정렬·모달 취소·HWPX는 이 실행 범위가 아닙니다. 소유 Chrome은 최종 inactive·pid null·잔류 없음으로 확인했으며 최초 cleanup 추적 잔류 기록도 보존합니다.

독립 HTTP QA 41건은 source context cf72의 테스트 서버 준비 검사이며 제품 Chrome 증거가 아닙니다. 전체 Native 최신 8GiB 조건 실행은 컴파일을 마치고 132초 시점에 실제 core 시험 binary가 존재했으나 180초 wall guard로 종료됐습니다. 이는 전체 pass 증거가 아닙니다. Chrome 종료 뒤 warm cache 전체 검증이 예정되어 있으며 전체 pass 수는 아직 확정되지 않았습니다. 전체 시험·나머지 브라우저 cohort·배포는 아직 후속 확인 대상입니다. 명령은 개발·검증 명령 문서의 선택 Native manifest 항목에서 관리하고 여기서 실행 정책을 복제하지 않습니다.

### 크기 적용과 색 모달의 후속 브라우저 확인

앱 r6의 HWP5 50% 한 문서에서는 다중 선택의 혼합 크기→20pt 적용 뒤 textarea 포커스, undo 혼합 복원·redo 20pt를 확인했습니다. 재선택 없이 R을 입력한 뒤 한 번의 텍스트 undo로 두 문단을 복원하고, 별도 서식 undo로 원래 혼합 크기를 복원했습니다. 가운데 정렬과 undo 양쪽 정렬 복원도 확인했습니다. 마지막 원문 확인은 문단별 커서 이동으로 수행했으며, 직접 Native getter나 저장 바이트 oracle은 이 실행에 추가하지 않았습니다.

별도 HWPX 색 모달 cohort에서는 취소 후 다시 열기 활성, 빨강 초안 적용, 실제 본문 빨강 PNG, 닫힌 뒤 문서 포커스, 재선택 없는 Cmd+Z와 모달의 원래 검정 UI 값을 확인했습니다. Canvas 범위는 유지됐으나 textarea 값 길이가 달라 프록시 본문 전체 동일을 주장하지 않습니다. 직접 Native 필드·저장·글꼴은 관측하지 않았습니다. 이 결과는 b570 QA와 Surface/Canvas 수정 입력에 한정하며 앞선 HWP5 cohort와 동일 입력으로 합산하지 않습니다. 각 소유 Chrome은 종료·잔류 없음으로 확인했습니다.

대표 적용과 영문 단독 적용·다른 여섯 슬롯 보존은 아래 별도 cohort에서 각각 확인했습니다. 전체 Native 5075건 완료는 확인되지 않았습니다. 기존 case106과 case279·281은 모두 HEAD와 후보 양쪽에서 같은 `NondeterministicMemoryUsage` 실패가 재현됐습니다. 279·281 비교의 기준선은 익명 17건 통과·명시 시험 2건 실패, 후보는 익명 18건 통과·같은 명시 시험 2건 실패이며 익명 수집 차이를 따로 기록합니다. 양쪽 skip 0·guard null·누수 marker 관측 0·최종 소유 PS 빈 목록입니다. 누수 marker 미관측을 전체 경로 누수 부재 증명으로 확대하지 않습니다. 원래 `FileNotFound`는 fixture 준비 오류로 별도 보존합니다. 같은 실패 재현은 원인 해결·전체 5059건 통과·case285 완료를 뜻하지 않습니다. reference 7건과 text 9건 집중 통과는 전체 Native 통과로 합산하거나 실패를 제외하는 근거가 아닙니다.

### HWPX 대표 글꼴의 기능 관측

실제 b570 후보의 AE5 Worker·bd WASM 경로에서 대표 글꼴을 굴림으로 적용한 뒤 일곱 언어의 GUI 값을 모두 확인했습니다. 완료 조건에서 textarea 포커스를 확인했고, 이후 GUI 조회를 위한 모달 열기·취소를 거쳐 재선택 없이 Cmd+Z 한 번으로 원래 일곱 값을 모두 복원했습니다. 선택은 2:28, caret은 0:19:28로 유지됐습니다. 직접 Native 필드·내부 ACK 시각·저장·추가 typing·redo는 이 관측 범위가 아닙니다.

클릭부터 일곱 완료 조건의 첫 참까지 12194.6ms였으므로 원래 12초 판정 실패는 유지합니다. 별도 20초 기능 관측 통과를 속도 개선이나 앞선 실패 실행의 성공으로 재분류하지 않습니다. 다른 SDK·Reader를 사용한 계측 시간도 이 후보에 승계하지 않습니다. 최초 cleanup 실패와 updater 두 개 잔류 기록을 보존하고, 이후 신호 없이 자연 종료를 추적해 최종 Chrome inactive·pid null·소유 PS 빈 목록을 확인했습니다.

### HWPX 영문 단독 글꼴의 기능 관측

같은 b570 후보의 별도 20초 기능 cohort에서 latin만 HCI Poppy에서 굴림으로 바뀌고 다른 여섯 언어의 GUI 값이 그대로임을 확인했습니다. 재선택 없이 Cmd+Z 한 번으로 원래 일곱 값을 모두 복원했으며 selection 2:28·caret 0:19:28을 유지했습니다. 직접 Native 필드·저장·redo·typing은 미검증입니다. 이 개별 언어 작업을 대표 일곱 언어 적용과 같은 workload로 취급하거나 대표의 기존 12초 실패 판정을 바꾸지 않습니다. 최초 cleanup 실패 기록을 보존했고 추적 updater 자연 종료 뒤 최종 Chrome inactive·pid null·소유 PS 빈 목록을 확인했습니다.

### HWP5 대표 글꼴과 글자 색의 기능 관측

별도 HWP5 Noori(b18)·b570 후보·AE5 Worker·bd WASM·50% 배율의 기능 cohort에서 대표 일곱 언어의 GUI 값이 모두 굴림으로 적용되고, 재선택 없이 Cmd+Z 한 번으로 원래 일곱 값이 복원됐습니다. 색은 원래 #000000에서 #ff0000 초안·실제 본문 PNG·모달 값을 확인한 뒤, 재선택 없이 Cmd+Z 한 번으로 #000000 GUI 값이 복원됐습니다. caret 0:19:26·selection 2:26을 유지했습니다.

이 결과는 GUI 적용·복원 근거이며 직접 Native 필드·저장·독립 저장 oracle·redo·추가 typing의 증거가 아닙니다. 20초 기능 cohort를 기존 12초 성능 실패의 대체나 속도 개선으로 해석하지 않습니다. 최초 cleanup 실패와 updater 두 개 잔류 기록은 보존하며, 신호 없이 자연 종료를 추적해 최종 Chrome inactive·pid null·소유 PS 빈 목록을 확인했습니다.


## 헤더 합성 후속 검증의 경계

[표시 조회용 헤더 합성](hwpx-header-resources.md#표시-조회용-헤더-합성)은 기존 fragment planner 재사용과 비정규 개수 어휘의 raw fallback 계약을 소유합니다. 같은 SDK의 단일 순차 BD/EDE 비교에서 글꼴 요청 대기는 약7096→1637ms, undo는 약296→351ms였으며 13헤더·10 snapshot과 redo 저장본2의 raw 바이트 동치를 확인했습니다. 직접 SDK 진단이며 아래 실제 Canvas 관측과 합산하지 않습니다.

별도 bd9d 후보·EDE WASM·AE5 Worker의 HWPX 50% 배율에서 기존 BD cohort와 같은 6ee 입력·대표 굴림·caret 0:19:28·selection 2:28로 검증했습니다. trusted Apply부터 같은 일곱 ready 조건이 처음 참이 된 시점은 rAF 관측 893.8ms였습니다. 일곱 GUI 값이 모두 굴림임을 확인하고 모달 취소 후 textarea 포커스에서 재선택 없이 Cmd+Z 한 번으로 원래 일곱 값을 모두 복원했습니다.

기존 별도 BD 단일 샘플 12194.6ms와는 실행 시점이 다른 각 1회 관측입니다. 평균·ABBA 비교·모든 UI 개선으로 일반화하지 않으며 원래 BD 12초 실패 판정도 유지합니다. 직접 Native 필드·저장·영문 단독·R입력·redo는 이 EDE cohort에서 실행하지 않았습니다. 최초 cleanup 실패와 updater 두 개 잔류 기록을 보존하고, 신호 없이 자연 종료를 추적해 최종 Chrome inactive·pid null·소유 PS 빈 목록을 확인했습니다. 명시 Native 회귀는 같은 39종을 두 엔진에서 각각 통과한 별도 근거입니다. 전체 Zig5059·case285·전체 선형성·공개 배포 완료는 주장하지 않습니다.

접힌 커서의 읽기 관측·다음 입력 의도와 생성 readonly 후보의 검증 경계는 [커서 입력 서식](collapsed-caret-formatting.md)을 따릅니다. 일반 범위 writer의 거부 계약을 커서 UI 표시로 우회하지 않습니다.

## 글자 크기를 지우고 다시 입력할 때

크기 입력의 미수정 상태와 사용자가 지운 빈 초안을 구분합니다. 기존 구현은 빈 초안에서 size intent가 없다는 이유로 관측값 11pt를 즉시 복원했고, 이어서 19를 입력하면 1119가 될 수 있었습니다. 실제 키 입력으로 생성·원본 HWP5 본문 모두에서 빈칸의 잘못된 복원을 확인했습니다.

크기 raw 초안은 view 수명 안에서만 유지하며, 다른 필드나 조회 갱신이 이를 덮어쓰지 않습니다. 명시적 서식 초기화는 raw 초안을 폐기하고 창을 취소·재열면 새 관측값을 표시합니다. Native 값과 명령 권한·검증·단일 이력은 기존 경로가 소유합니다. 빈칸→19는 크기 1900만 전달하며, 소수·잘못된 값·IME·대기·읽기 전용·취소/재열기 회귀와 기존 서식 검사 43개가 통과했습니다. 브라우저·공개 배포 검증은 별도 근거로 구분합니다.
