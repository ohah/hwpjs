# HWPX 차트 API 책임 경계

`js/hwpx-chart-api.mjs`가 차트 ABI 호출·값 바이트 한도·결과 해독·output_free를 소유한다. 상위 hwpx-editor는 같은 인스턴스의 wasm/memory와 ready/uint/encodedText를 주입한다. 차트 값이나 이력을 별도 cache로 소유하지 않으며 getter/setter를 실행하기 전에는 선택적 차트 ABI를 호출하지 않는다.

기존 공개 메서드는 chartPoints/chartNodes/chartSites/chartSeriesText/setChartSeriesText/setChartNumericPoint/setChartPoint다. 기존7메서드와 chartPointBytes의 본문을 그대로 이동한 분리 단계에서는 공개 인자·결과·오류·호출 순서·UTF-8/native 한도·legacy numeric-only fallback을 바꾸지 않는다. 상위 편집기의 close 이후에도 동일한 ready 검사로 거부한다. detached 메서드 호출도 주입된 수명/메모리를 공유한다.

이 분리는 새 native 차트 API나 Canvas 기능의 배포 완료를 뜻하지 않는다. 후속 typed display/rich 제목/원자적 batch와 Canvas는 각 후보의 별도 검증·게시 범위를 따른다. 작업 트리의 후속 구현과 main의 공개 범위를 혼동하지 않는다.

게시 사본은 main에서 기존7메서드만 분리한 격리 source를 사용한다. primary의 수식·표·그림 등 다른 editor 변경을 포함하지 않는다. 별도 native/API 후보 사본과 이 refactor-only 사본도 구분한다.

격리된 기존 main 차트24파일은 현재 기본 WASM1211e561을 명시해107/107·fail/cancel/skip0·exit0(179633.8ms)으로 통과했다. 로그 `/tmp/hwpjs-chart-publish-scope.XSas2v/facade-tests.log` SHA-256은 `0d3401700fbc2d8056e1bf5badebf9f94da79b001404312f58790aa29f820e6d`다. 기존7메서드/한도 helper의 본문 byte 일치와 상위 editor의 위임 변경만 발생했음도 대조했다. 실제 참조 차트·저장/이력·독립 XML/ZIP/OLE와 Worker/Canvas 대역 범위이며 새 GUI·native API 지원 증거가 아니다. JS 문법/차이 공백 검사도 통과했다. source/runtime/default WASM·데모 서버는 바꾸지 않는다.

## 기존 조합 차트의 플롯별 계열 편집

SDK의 `chartSeriesPlotVersion() === 1`은 기존 계열 편집 ABI와 별도의 발견·캡처 ABI를 요구합니다. `discoverChartSeriesPlots({ section, wrapper })`는 차트 XML의 SHA-256과 물리 플롯 목록을 반환합니다. `captureChartSeriesPlot()`에 같은 대상과 선택한 `plotNode`, `chartSha256`를 넘깁니다. 변경과 해제는 기존 lease API를 사용합니다. 지원되는 세로 막대·꺾은선 조합에서는 두 플롯 모두 선택할 수 있습니다. 계열을 추가하거나 삭제하면 뒤따르는 전역 `c:order` 값이 이어지도록 조정합니다. 다른 플롯의 계열 ID와 순번 숫자 이외의 XML 바이트는 유지합니다. 플롯의 마지막 계열은 삭제할 수 없습니다.

Core의 `createHwpxChartSeriesStructureEditor()`는 `discoverPlots()`로 발급한 관측과 그 안의 플롯 객체만 `capturePlot()`에 받습니다. 문서·뷰·편집 이력이 바뀌면 다시 발견해야 합니다. 데모 기존 차트 데이터 편집에서는 조합의 플롯별 추가·삭제 가능 여부를 표시합니다. 단일 플롯은 기존 방식으로 열리고, 조합 기능을 잃어도 동일한 값 원본을 다시 확인할 수 있으면 입력한 포인트 초안을 유지합니다.

## 기존 차트 개체 삭제의 Native 계약

선택한 기존 차트의 물리 `section`과 `hp:switch` 노드를
`hwpx_edit_chart_delete_capture(section, wrapper)`에 전달합니다. 성공하면
공용 출력에서 `{ "schemaVersion": 1, "leaseKey": "…" }`를 읽을 수 있습니다.
`hwpx_edit_chart_delete_version()`은 1을 반환하며
`hwpx_edit_delete_chart(ptr, len)`은 같은 JSON 형식만 받습니다. 변경 상태는
적용 1, 거부 0, 결과 불확정 3입니다.

캡처는 History v2의 현재 문서·리비전·변경 세대, 섹션과 저장본의 SHA-256을
확인합니다. 다음 캡처나 문서 닫기가 슬롯을 폐기하며, 현재 키를 제출하면
한 번만 소비됩니다. 차트 case와 패키지에 실제로 연결된 OLE default를
검사합니다. 보호된 개체나 필드 범위, 모호한 소유자, 암호화·서명 메타데이터는
거부합니다.

표 셀의 차트를 삭제할 때는 [셀 수식](hwpx-equations.md)과 같은 절차로 표의 격자, 셀 주소, 잠금과 보호, 연결된 목록 여부를 확인합니다. 본문에 글자처럼 배치한 표에서 저장 전후 동일한 셀을 확인할 수 있어야 합니다. 표가 들어 있는 본문 문단의 줄 배치 정보도 확인하고 삭제 시 함께 비웁니다.

검증된 switch와 해당 문단들의 알려진 줄 배치 캐시만 제거해 History에 한 항목으로
게시합니다. 문단·run, OPF, 차트 XML과 OLE, 공유 리소스 및 별칭을 보존합니다.
저장 시 물리 위치가 달라지면 원본 switch 바이트로 유일하게 재식별할 수 있을
때에만 적용합니다. 이 계약에는 리소스 정리와 HWP5 삭제가 포함되지 않습니다.

`HWPJS_TEST_WASM` 및 `HWPJS_TEST_WASM_SHA256`을 고정해
`node --test tests/hwpx/chart-delete-abi.test.mjs`로 Native와 독립 Python ZIP/XML
검사를 실행할 수 있습니다.

## 보호된 차트 데이터

포인트·계열 이름·제목 문자열은 변경값이 있을 때만 공유 리소스를 구성합니다. 엔진은 같은 차트 XML이나 OLE를 통해 연결된 모든 차트를 찾은 뒤, 각각의 차트와 대체 OLE, 상위 표 및 셀의 보호를 검사합니다. 보호된 대상이 하나라도 있으면 `ProtectedChartContentOwner`로 거부합니다. 셀의 `protect`가 누락된 경우에도 편집 권한을 부여하지 않습니다.

이 검사는 읽기와 표시를 유지합니다. 보호된 차트와 리소스를 공유하지 않는 다른 차트의 편집에는 영향을 주지 않습니다. 계열 구조 편집에서도 저장할 문서에 묶인 차트와 OLE의 보호 상태를 확인한 뒤 두 리소스를 교체합니다.
