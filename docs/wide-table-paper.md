# 종이보다 넓은 표

칸을 추가하거나 셀을 넓히면 표가 종이보다 넓어질 수 있습니다. 이때 표는 원래 쪽과 자리를 그대로 지키고, 종이 밖으로 나간 부분만 가려집니다. 저장되는 셀 너비와 문단은 바뀌지 않으며, 보이는 셀은 다른 표와 똑같이 편집할 수 있습니다.

## 켜는 방법

`layoutPageContent`와 `layoutHwp5PageContent`는 `wideTables: true`를 받으면 이 배치를 씁니다. Canvas renderer는 항상 켭니다. 옵션이 없으면 이전처럼 `InlineTablePaperOverflow`나 `TablePageWidthOverflow` 같은 오류를 반환합니다.

## 동작 방식

[`wide-table-paper.mjs`](../web/preview/wide-table-paper.mjs)가 두 가지를 맡습니다.

- `allowWideTables`는 쪽 설정에 표시를 남기고, `pageReferenceBoxes`가 이를 종이 상자의 `wideTables`로 옮깁니다. 표의 가로 넘침 검사는 모두 이 값을 봅니다. 글자처럼 취급하는 표, 떠 있는 표, 글과 섞인 표, 나뉜 표, 중첩 표와 표 캡션이 대상입니다. 세로 넘침 검사는 바뀌지 않습니다.
- `hideBeyondPaper`는 배치가 끝난 뒤 종이의 좌우 경계를 넘는 셀 상자, 행, 그림에만 `pageClip`을 붙입니다. 이미 더 좁은 `pageClip`이 있으면 두 영역의 교집합을 씁니다. 종이 안에 있는 항목은 그대로 둡니다. 변환 행렬이 있는 항목에는 붙이지 않습니다.

여러 단에서는 표가 들어가는 다른 단이 있으면 그 단으로 넘깁니다. 어느 단에도 들어가지 않을 때만 지금 단에 둡니다. 판정은 `inlineTableRowFitsPaper`가 합니다.

## 남은 범위

- 글자처럼 취급하는 그림과 도형이 종이보다 넓은 경우는 대상이 아니며, 기존 오류를 그대로 반환합니다.
- 완전히 가려진 셀에도 키보드로 들어갈 수 있지만, 그 안의 글자와 커서는 보이지 않습니다.
- 한컴오피스 화면과 직접 대조하지는 않았습니다.
