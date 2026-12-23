# 큰 문서의 읽기와 입력 비용

문단이 수천 개인 문서에서 문단 하나를 처리할 때마다 문서 전체를 다시 훑으면 비용이 문단 수의 제곱으로 늘어납니다. 작은 표본에서는 드러나지 않으므로, 문단·셀·필드마다 부르는 함수는 다음 규칙을 지킵니다.

- 문단마다 구역 XML을 다시 해석하지 않습니다.
- 배열 전체를 `filter`나 `find`로 훑는 일을 문단 반복 안에 두지 않습니다.
- 요청 하나 안에서 바뀌지 않는 결과는 그 요청이 끝날 때까지만 공유합니다.

## 필드 조회

`src/hwpx/field_label_targets.zig`는 문단의 필드(누름틀, 하이퍼링크 등)를 고를 때 그 문단에 걸친 필드만 검증합니다. 검증은 필드 하나를 다른 모든 필드와 비교하므로 비쌉니다. 필드 소유 확인에 쓰는 분기 프레임(`xml_tree_selection`)은 구역 XML 전체를 다시 해석해야 만들 수 있습니다. `field_frame_lease.zig`는 [읽기 범위](hwpx-read-observation-scope.md)가 붙어 있으면 이것을 한 번만 만들어 빌려주고, 범위가 없으면 호출마다 만들어 해제합니다. 읽기 범위 중에는 편집이 거부되므로 트리가 바뀌지 않습니다.

## HWPX 서식 편집

문단 모양이나 글자 모양을 바꾸면 헤더에 새 모양을 더합니다. 다음 규칙으로 헤더 전체의 재해석을 막습니다.

- 요소 하나만 고치는 작성기는 `header_fragment_tree.zig`의 작은 문서에서 고칩니다. 그 요소와 조상의 여는 태그만 담아 이름공간과 부모 관계를 유지합니다.
- `header_batch_resource_save.zig`는 쌓인 새 모양을 모두 만든 뒤 헤더에 한 번에 넣습니다. 전에는 정렬과 기본 글자 속성만 받고 나머지는 모양 하나마다 헤더를 다시 해석했습니다. 결과 바이트는 순차 작성기와 같아야 하며 `header_resource_save_tests.zig`가 비교합니다.
- 한 문단의 항목은 `paragraph_shape` 명령 하나로 묶습니다(`paragraph_shape_change.zig`). 쓰지 않는 중간 모양도 남지 않습니다.
- 묶음 편집은 바뀌지 않는 원본 문서와 헤더 목록을 `formatting_batch_context.zig`에서 함께 씁니다.

## 쪽 배치

- `paragraph-row-index.mjs`의 `rowsOfParagraph`는 문단·문단 흐름 배열을 배열마다 한 번만 색인합니다. 셀의 단 정보(`table-cell-column-context.mjs`)가 사용합니다. 배열이 제자리에서 바뀌면 다시 색인합니다.
- `nested-table-ownership.mjs`는 통과한 문단·표 배열의 검사 결과를 기억합니다. 실패는 기억하지 않습니다.

## 측정

2026-12-23~24에 다른 빌드가 함께 도는 컴퓨터에서 한 번씩 쟀습니다. 절대값보다 전후 차이를 봅니다.

| 문서 | 항목 | 전 | 후 |
| --- | --- | ---: | ---: |
| 문단 4,164개, 필드 297개 | Node에서 읽기 | 132.2초 | 3.3초 |
| 같은 문서 | Node에서 글자 하나 편집 | 132.0초 | 3.1초 |
| 문단 11,591개, 표 100개 | 브라우저에서 글자 하나 입력 | 120초 넘음 | 1.7초 |
| `parashape.hwpx` | Node에서 문단 5개에 모양 항목 34개 적용 | 3.2초 | 0.3초 |
| `noori.hwpx` | Node에서 서로 다른 왼쪽 여백을 90번 적용 | 120초 안에 못 끝남 | 한 번에 0.2~0.3초 |

아직 편집할 때마다 문서 전체의 표시 값을 다시 만듭니다. 그래서 큰 문서는 편집 한 번에 초 단위가 걸립니다. 계산식이 든 문서는 `formula_section_prepare`가 문단마다 구역을 다시 준비해 더 느립니다.

```sh
node --test tests/hwpx/paragraph-row-index.test.mjs
zig test src/hwpx_paragraph_read_scope_probe.zig --test-filter "paragraph read scope"
```
