# 열린 문서의 그림 신규 삽입 후보

이 문서는 exact `809476415bf9b7ed3cc826a1c02923f211514ba4`에서 준비한 소스 후보의 계약이다. 실제 Native 컴파일·파일 저장 시험·WASM·정상 SDK·브라우저 검증 결과로 읽지 않는다. 데모 파일 선택기 UI는 별도 담당이 이 계약을 사용해 준비한다.

## 기존 기능과 경계

`replace-image`는 기존 그림 리소스를 교체한다. 기존 `insert-image` CLI/MCP는 독립 파일 변환이며 열린 편집기의 이력은 소유하지 않는다. 이 후보의 `INSERT_IMAGE_COMMAND`는 열린 Session에 그림과 리소스를 하나의 History 거래로 추가한다. CLI 구현과 문서 재열기로 이력을 초기화하는 대체 경로는 사용하지 않는다.

## 공개 입력과 결과

Core의 입력은 `{target, selectionVersion, options:{imageBytes, width, height}}`다. 폭·높이는 1~2147483647 정수 HWPUNIT이며 자동 크기 추정·회전·픽셀 변환은 하지 않는다. PNG/JPEG는 기존 구조 검사기를 사용하고 최대8MiB다. 완전한 픽셀 디코딩을 증명하는 검사는 아니다. Core 큐 진입 전에 바이트와 대상 DTO를 복사하며 getter·공유 버퍼를 거부한다.

HWP5 대상은 현재 `SelectionTarget`이다. 기존 display→source 변환과 scoped current reference를 그대로 쓰며 Native가 현재 UTF16LE 원문을 복사한다. JS가 원문이나 섹션 접두부를 재구성하지 않는다. HWPX 대상은 `getInlineObjectInsertTarget`에서 얻은 `InlineObjectCreateTarget`이며 `owner.kind=body`만 허용한다. `expected_text`와 `unit`은 Native anchor 좌표 그대로다. 빈 본문의 구역·단 접두부도 임의로 제거하지 않는다.

Native 응답은1 적용,0 미적용과 진단,3 적용 여부 불명이다. JS는 `application`, `changed`, `nativeCode`, `error`를 전달한다. 입력 버퍼 정리 실패 뒤에도 이미 관측한 적용 결과를 유지하고 `cleanupError`와 `refreshRequired`를 붙인다. 불명·정리 실패는 재시도 근거가 아니다. Core의 표준 commit/refresh 상태와 undo/redo/save 명령을 사용한다.

새 선택 ABI는 각 형식의 `*_image_insert_version()`1과 H5 `hwp5_edit_insert_image_current(refPtr,refLen,jsonPtr,jsonLen,imagePtr,imageLen)`, HX `hwpx_edit_insert_image(jsonPtr,jsonLen,imagePtr,imageLen)`다. H5 JSON은 `{start,width,height}`, HX JSON은 `{target,width,height}`다. 이미지 바이트는 JSON 밖의 별도 버퍼다. 기존 산출물에 이 export가 없으면 기능을 활성화하지 않는다. ABI SSOT는 `js/abi-schema.mjs`, 생성기는 `tools/generate-abi.mjs`다.

## 형식별 소유권과 저장

HWP5는 공식 표17·18의 EMBEDDING BinData와 표69·70·82~85·107·108에 근거한 기존 own 그림 writer를 사용한다. DocInfo ordinal과 물리 ID를 별도로 예약하고, 기존·보류 리소스 및 고아 이름을 함께 검사한다. 그림은 실제 PNG/JPEG 바이트를 새 스트림에 저장한다. 차트의 STORAGE/OLE 경로와 그림 EMBEDDING을 혼합하지 않는다. 공통 ledger는 기존 차트 리소스 checkpoint·clone·CFB 저장을 재사용한다. 일반화한 source/remap helper에서도 차트 author와 기존 차트 verifier를 유지한다.

HWP5 신규 삽입은 5.0.3.0, 5.0.3.4, 5.0.5.0, 5.1.0.1 문서의 필드 없는 구역에서 최상위 본문 문단을 대상으로 한다. 삽입 문단은 원문 CR, 선행 secd/cold, 문단에 직접 속한 그림·선·사각형·타원·호·다각형·곡선을 허용한다. 호는 HWP5 표 101의 4바이트 헤더와 좌표 세 쌍으로 구성된 레코드만 지원한다. 다각형과 곡선은 명세의 16비트 점 개수·축별 좌표 배열과 실제 표본의 32비트 점 개수·좌표 쌍·4바이트 꼬리 형식을 지원한다. 다각형은 세 점 이상, 곡선은 두 점 이상과 점 사이의 구간 배열이 필요하다. 기존 꼬리 바이트는 그대로 저장한다. 사각형은 별도 일반 텍스트 본문이 있는 유형도 포함한다. 그림은 같은 문단의 새 앵커에 삽입하고 기존 도형 레코드를 그대로 복사한다. 문단에 직접 속한 24바이트 OLE 내용 개체도 허용한다. 외부 참조 표식(moniker)이 없고 리소스 번호와 두 크기 값이 양수여야 한다. 검증된 그림·선·사각형·타원·호·다각형·곡선·OLE 개체의 비어 있지 않은 그룹도 허용한다. 그룹마다 선언된 자식 수와 종류가 실제 소속과 일치해야 하며, 하위 그룹에도 같은 조건을 적용한다. 그 밖의 도형·OLE 형식 및 범위 의미는 현재 지원 범위 밖이다. 원래 문서 버전을 올리지 않는다. 원본 스트림·비대상 리소스·이력은 보존하며 후보 생성·검증 뒤에만 live 값을 교환한다.

HWPX는 기존 own XML 그림 serializer, ZIP/OPF 저장과 parked-document History를 재사용한다. Native 소유권과 저장 전후 target remap 영수증을 검증한다. 패키지 전체 ID와 리소스 이름을 예약하며 최상위 본문 소속을 재검사한다. 필드·보호·중첩 셀·캡션 대상은 허용하지 않는다. 원본 ZIP 부품은 기존 저장 경로로 보존한다. 이미 존재하는 알려진 인라인 앵커의 보존 범위는 공통 writer 계약을 따른다.

## 지원 판정과 남은 검증

read-only, 부분 문서, HistoryV2 부재, 문서 교체·선택 변경·잘못된 UTF16 경계, 보호 문서, 지원 밖 버전은 거부한다. UI의 settled/IME/caret 증거는 기존 Surface lease를 재사용한다. HWP5 Surface의 기존 차트 허용식에 그림 capability만 추가한다.

삽입은 조판 변경이다. 기존 기본 저장의 `LayoutReflowRequired` 가드를 유지한다. Native 내부 후보 검증과 집중 시험의 명시적인 stale 직렬화는 일반 저장의 자동 허용이 아니다. 혼합 그림 본문의 엄격 재조판·기본 저장 성공은 아직 해결하지 않았다. 사용자의 명시적인 보존 저장 선택은 기존 정책을 따른다.

새 focused8은 H5 PNG 저장·재열기·undo/redo와 기본 가드, 거부 후 redo, 원문·접두부 거부, 양방향 차트/그림 리소스 격리, HX 빈 본문 anchor 저장·재열기·undo/redo, HX 실패 후 redo, metadata wire 거부, PNG CRC 거부다. 같은 root에 기존 H5 차트 integrated5를 변경 없이 등록한다. `zig build test-live-image-insert` 또는 인계 계약의 직접 focused 명령으로 선택할 수 있다. 현재는 소스 등록만 확인했다.

추가 실제 검증은 JPEG 원본 fixture와 디코딩, Unicode·다중 문단, 보호/버전/셀 거부, allocation 실패 원자성, Native ABI, 새 공식 WASM/SDK, 제품 파일 선택기→삽입→undo/redo→명시적 저장→직접 재열기다. 기본 저장 차단을 성공으로 바꾸거나 구형 WASM에 기능이 있는 것으로 등록하지 않는다. 공식 한글 수용·배포는 별도다. 레퍼런스 구현과 비공개 expected JSON은 사용하지 않는다.

공개 `strikethrough.hwp` 예제의 첫 본문 문단에 PNG를 넣고 파일 메뉴에서 저장한 뒤 새 브라우저 세션에서 다시 열었다. 독립 CFB 비교에서 원본 버전 5.1.0.1이 유지됐고, 새 91바이트 그림 레코드의 원본 크기와 자르기 범위는 모두 4800 × 4800이었다. 새 BinData 스트림은 입력 PNG와 바이트가 일치했고 기존 스트림 중 변경은 DocInfo와 편집한 구역에 한정됐다. `charstyle.hwp` Native 검증에서는 실행 취소가 원본 전체 바이트를 복원했고 다시 실행한 저장본은 첫 저장본과 일치했다.

같은 문단에 그림을 연속 삽입하는 회귀를 브라우저에서 확인했다. 공개 `strikethrough.hwp`의 첫 문단에 PNG 두 개를 삽입하고 저장·재열기했다. 독립 CFB 검사에서 새 그림 두 개가 같은 물리 문단에 속하고 두 리소스가 입력 PNG와 일치했다. 공개 SDK로 `shapepict-scaled.hwp`의 기존 그림 옆에 새 그림을 삽입한 결과는 원래 그림 레코드와 미디어를 보존했으며, 실행 취소·다시 실행과 새 세션 재열기를 통과했다.

공개 SDK로 `shapeline.hwp`, `shaperect.hwp`의 첫 문단에 PNG를 삽입하고 각각 저장·실행 취소·다시 실행·새 세션 재열기를 확인했다. 독립 CFB 검사에서 기존 선과 사각형의 레코드 전부가 바이트 단위로 같았으며, 텍스트가 있는 사각형의 목록·문단·본문 레코드도 포함된다.

공개 선 예제의 소속 구조에 타원 두 개를 넣어 HWP5 검증 문서를 만들었다. 공개 SDK에서 같은 문단에 PNG를 삽입한 뒤 저장·실행 취소·다시 실행·새 세션 재열기를 확인했다. 독립 CFB 검사에서 두 타원의 전체 하위 레코드와 새 PNG 리소스를 바이트 단위로 확인했다. 같은 방식으로 표 101 형식의 호 두 개가 있는 문서를 검증했다. 독립 CFB 검사에서 기존 호 하위 트리와 새 PNG를 확인했고, 1바이트 헤더 형식의 호가 있는 문단은 삽입을 거부하는 테스트를 추가했다.

동일한 소속 구조에 명세 형식의 다각형 두 개 또는 곡선 두 개를 넣은 문서에서도 공개 SDK의 삽입·저장·실행 취소·다시 실행·재열기와 하위 레코드 보존을 확인했다. 구간 배열이 잘린 곡선은 삽입 단계에서 거부한다. 실제 다각형·곡선 표본에서 추출한 32비트 형식의 레코드를 동일한 검증 문서 구조에 넣어 검사하고, 꼬리가 잘린 곡선은 삽입 단계에서 거부한다. 원본 `shape-001.hwp`의 다각형 문단에서도 삽입·저장·실행 취소·다시 실행·재열기와 두 기존 도형 하위 트리의 보존을 확인했다. 원본 행정업무 편람의 곡선 문단은 SDK 전체 문서 로드 조건에 걸려 삽입이 거부됐다.
두 저장본을 브라우저에서도 다시 열어 새 그림이 페이지에 표시되는 것을 확인했다. 줄 배치에 자리를 예약하지 않는 선의 앵커를 기존 선 레이어로 연결해 선 두 개와 새 그림을 같은 페이지에 조판한다.

공개 SDK의 `hwp5-chart-create-pie.hwp`와 `hwp5-floating-chart-offset.hwp`에서 차트와 같은 문단에 PNG를 삽입했다. 독립 CFB 비교로 기존 차트 하위 레코드와 리소스 스트림, 새 PNG 바이트를 확인했다. 각 저장본의 버전이 유지됐고 실행 취소·다시 실행·새 세션 재열기를 확인했다.
두 저장본을 브라우저로 다시 열어 차트와 새 그림이 한 페이지에 표시되는 것을 확인했다.

공개 `shapecontainer-2.hwp`의 중첩 그룹 옆에 PNG를 삽입했다. 새 SDK 세션에서 저장본을 재열기했고 이전 그룹을 구성하는 레코드 전체와 기존 스트림이 원본과 같은 것을 독립 CFB 비교로 확인했다. 실행 취소와 다시 실행 결과는 각각 원본과 첫 저장본의 전체 바이트와 일치했다.
브라우저 재열기에서 새 PNG 비트맵이 본문에 그려졌다. 이 예제에서는 원래 그룹의 글 앞으로 배치가 그 위치를 덮으므로 최종 화면에서 PNG가 가려진다.
