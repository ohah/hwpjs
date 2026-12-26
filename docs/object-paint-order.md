# 개체의 앞뒤 순서와 첫 쪽 그림 비교

## 순서

글 뒤(`BEHIND_TEXT`)에 놓인 개체끼리, 글 앞(`IN_FRONT_OF_TEXT`)에 놓인 개체끼리는 종류와 상관없이 `zOrder` 하나로 겹칩니다. [object-paint-queue.mjs](../web/preview/object-paint-queue.mjs)가 그림, 도형, 선, 차트, OLE 개체를 모으고, [overlay-table-scene.mjs](../web/preview/overlay-table-scene.mjs)가 표를 셀의 배경, 테두리, 글까지 한 덩어리로 넣습니다. 화면과 인쇄가 같은 순서를 씁니다.

- 글 뒤 개체를 모두 그린 다음 각주 구분선, 단 구분선, 본문 도형의 채우기, 차트와 글을 그립니다.
- 글 앞의 표는 아래에 있는 그림을 가리므로 그 자리를 누르면 표의 글이 선택됩니다.
- 글 뒤의 표를 더 위의 불투명한 그림이 가리면 그 자리의 글은 선택되지 않습니다. 그림의 해당 픽셀이 투명하면 글이 선택됩니다.
- **앞으로**와 **뒤로**는 표와 OLE 개체도 세어 바로 다음 개체를 넘어갑니다.

글 뒤에 놓인 표의 셀 안에 글자처럼 든 도형, 선, 묶음은 그 표 바로 다음에 그립니다([cell-object-layer.mjs](../web/preview/cell-object-layer.mjs)). 그래서 더 위의 표나 그림이 그 표를 가리면 함께 가려집니다.

## 셀 안의 그림

쪽 영역 안으로 제한한(`flowWithText`) 셀 그림이 셀보다 크면 셀 경계에서 자릅니다. 제한하지 않은 그림은 자르지 않습니다. `ta-pic-001-r` 표본 세 개의 한글 그림과 같습니다.

## OLE 미리 보기

OLE 개체의 `OlePres000`~`OlePres999` 스트림에 든 WMF를 그립니다. [ole-presentation.mjs](../web/preview/ole-presentation.mjs)가 복합 파일에서 꺼내고, 문서가 내용과 아이콘 가운데 무엇을 보여 주는지에 맞는 것을 먼저 고릅니다. 창 크기가 없는 WMF에는 개체 크기를 붙입니다. EMF와 DIB 미리 보기는 그리지 않습니다.
