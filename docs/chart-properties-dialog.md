# 차트 개체 속성

`createChartPropertiesTool`은 기존 HWPX 차트의 **개체 속성**을 표시합니다. 차트 더블클릭의 기본 진입점으로 연결하며, 차트 데이터 편집은 별도 버튼으로 기존 편집기에 넘깁니다. 이 모듈은 개체 선택/event bridge를 소유하지 않습니다.

```ts
const properties = createChartPropertiesTool({
  root,
  editor,
  onStatus,
  onClose,
  onEditData: (target) => existingChartDataEditor.open(target),
  getDataEditAvailability: () => existingChartDataEditor.presentation(),
});
properties.open({ section, wrapper });
properties.dispose();
```

공개 반환값은 `open(target): void`, `dispose(): void`입니다. `getDataEditAvailability`는 선택 사항이며, 생략·예외·enabled 미확인 시 데이터 편집 버튼은 비활성화됩니다. 기존 chart-data port의 presentation 결과만 사용하고 이 모듈에서 write capability를 추정하지 않습니다. 읽기 전용 문서에서도 현재 차트 기본 속성 조회는 가능합니다.

## 현재 값과 표시

Port는 ready HWPX 상태에서 유일한 chart target·현재 OLE owner·U+FFFC 문단 주소를 확인하고, 복사한 현재 토큰으로 `editor.readResource({kind:'chart-display',section,wrapper}, token)`을 한 번 호출합니다. Native 응답의 pair/host와 현재 OLE frame을 검사하고 독립 복사한 source를 깊게 동결합니다. preview cache, bitmap, 화면상 크기, 선택 사각형을 사용하지 않습니다.

너비는 Native `width_relative === 4`, 높이는 `height_relative === 2`인 경우에만 기존 `pictureMillimeters`로 표시합니다. 상대 크기·누락 값은 명확히 표시하며 절대 mm를 추정하지 않습니다. 위치 간격은 확인된 원본 offset만 같은 단위 변환으로 표시합니다. 제목은 기존 ownership-complete Native title 투영 helper가 입증하는 텍스트만 표시하고, 축약 시 ‘제목 (일부)’로 구분합니다. UI에는 section/node ID, 원시 enum 정수, 내부 단위 값이 노출되지 않습니다.

제목 입력은 원본의 단일 텍스트 런을 확인한 HWPX 차트에서 활성화됩니다. 적용 전 현재 차트와 제목을 다시 확인하고, 제목 텍스트와 내장 OLE의 같은 값을 한 이력 단계로 업데이트합니다. 제목의 런 서식과 축·계열 데이터는 유지합니다.

공개 예제 `chart-data-edit.hwpx`와 `hwpx-table-insert-default-border.hwpx`처럼 한국어 한 줄 제목과 자동 제목 설정이 붙어 있는 2D 막대 차트에서는 **제목 지우기**와 **제목 추가**도 사용할 수 있습니다. 원본 차트와 내장 OLE의 차트 XML이 일치하고 계열·축·제목 구성이 확인된 경우에만 두 명령을 제공합니다. 제목을 지울 때는 제목 요소를 제거하고 `autoTitleDeleted`를 1로, 추가할 때는 한국어 런을 복원하고 값을 0으로 바꿉니다. 중복 설정이나 다른 서식이 있으면 해당 명령을 제공하지 않습니다. 기존 제목의 텍스트 교체는 별도로 확인합니다.

두 예제 모두 데모에서 제목을 지운 뒤 새 제목을 입력했습니다. 실행 취소와 다시 실행으로 각 저장본이 복원됐고, 다시 열었을 때 새 제목을 확인했습니다. XML과 OLE의 차트 내용은 일치했고 다른 모든 ZIP 항목의 내용은 그대로였습니다.

## 수명과 데이터 편집 전환

상태 객체, 문서, generation, operation/view token이 바뀌면 창을 닫습니다. 읽기 중 중복 open은 같은 창에 포커스하고, 다른 대상의 중첩 읽기는 접수하지 않습니다. 닫힘/상태 변경/dispose 후 늦은 응답과 오래된 버튼 callback은 무시합니다. Native 오류는 재시도하지 않고 창을 닫아 상태를 알립니다.

‘데이터 편집’은 현재 capture와 최신 `getDataEditAvailability().enabled`를 확인하고 속성 모달을 먼저 파괴합니다. 파괴 중 host 재진입 가능성을 고려해 현재성·availability·중복 창을 다시 검사한 뒤 불변의 정확한 `{section,wrapper}`를 `onEditData`에 전달합니다. 기존 chart-data 도구가 최종 편집 admission을 계속 소유합니다. 자동 대상 대체·다른 차트 선택은 하지 않습니다.

`onClose`는 현재 문서의 수동 닫힘 때만 호출하는 포커스 복귀 callback입니다. 데이터 편집 전환, 상태 무효화, dispose에서는 호출하지 않습니다. pending read 중 수동 닫힘도 가능하지만 해당 read가 끝나기 전 새 read를 병렬 실행하지 않습니다.

## 검증 범위

집중 Node 테스트는 Native 질의 계약, 불변 source, 잘못된 소유권/응답 거부, 중복/late read, state/token 변경, destroy 재진입, readonly 표시, unit/title SSOT, 동적 availability, 닫힘 후 정확한 target 전달을 검사합니다. 실제 Native/WASM, 브라우저 dialog/focus, Main 연결, 저장 또는 배포를 검증한 결과는 아닙니다.

선택한 차트는 같은 개체 위의 우클릭이나 키보드 문맥 메뉴에서 개체 속성과 기존 차트 데이터 편집을 열 수 있다. 선택한 도형에도 개체 속성이 표시된다. 메뉴가 포커스를 받는 동안 현재 개체를 유지하며, 실행 직전에 기존 문서 토큰과 대상을 다시 확인한다.

HWP5 차트 선택은 실제로 그려진 차트의 구역과 컨트롤 노드를 대조한다. 문맥 메뉴는 HWP5 데이터 편집에 구역과 컨트롤 노드만 전달한다. 공식 로컬 데모에서 면적 차트 예제를 선택하고 우클릭하여 기존 HWP5 차트 데이터 편집 창이 열리는 것을 확인했다.

같은 로컬 데모에서 면적 차트의 분기 A 첫 값을 4에서 9로 바꾸고 일괄 적용했다. 일반 저장은 `LayoutReflowRequired`로 중단됐다. 테스트 문서에서 줄 배치 변경을 허용하는 옵션을 명시적으로 선택한 뒤 생성된 HWP 다운로드 바이트를 새 브라우저 세션에 다시 열어 9를 확인했다. 별도의 입력 실행에서 실행 취소와 다시 실행의 가용 상태가 한 번씩 전환되는 것도 확인했다.

저장 차단은 차트의 크기 변화 감지 결과가 아니다. HWP5 일반 저장은 차트 리소스와 구역 재기준화도 문서 변경으로 세며, 변경이 있으면 엄격한 조판 결과나 줄 배치 변경 허용을 요구한다. 리터럴 편집은 기존 공유 리소스를 보존하고 새 BinData를 추가한 뒤, 선택한 OLE의 리소스 번호를 새 값으로 바꾼다.

면적 차트의 브라우저 저장본을 별도 CFB·XML 코드로 비교했다. 원래 FileHeader와 BIN0001은 그대로였고, BodyText Section0의 레코드 12개 중 536번 바이트의 BinData 번호만 1에서 2로 바뀌었다. 추가된 BIN0002의 OOXML은 지정한 값 하나만 4에서 9로 바뀌었으며 표시 이미지의 크기는 267×160으로 같았다. 차트만 편집한 이 저장본의 결과다. 차트 편집과 본문 편집이 섞인 경우의 저장 보호를 해제할 근거로 사용하지 않는다.

후속 엔진은 기존 차트 데이터만 편집했고 다른 저장 자원 변경이 없으며, 직렬화한 본문의 차이가 검증된 차트 OLE 리소스 번호에 한정되는 경우 일반 저장을 허용한다. 새 차트 생성이나 다른 본문 변경은 기존 재조판 조건을 따른다. 공식 로컬 데모에서 옵션을 끈 상태로 같은 면적 차트를 4에서 9로 수정해 저장했고, 새 브라우저 세션에서 9를 다시 읽었다. 독립 CFB·XML 대조와 이전 허용 옵션 저장본과의 전체 바이트 일치도 확인했다.

Native 회귀에서는 기존 차트 데이터 편집 직후 일반 저장에 성공한 같은 세션에서 본문에 ‘차트 설명’을 삽입했다. 이후 일반 저장은 `LayoutReflowRequired`를 반환했다.
