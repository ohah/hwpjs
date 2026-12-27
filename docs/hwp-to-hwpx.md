# HWP 문서를 HWPX로 바꾸기

`src/convert/`는 HWP 5.0 파일의 바이트를 받아 HWPX 꾸러미를 만듭니다. 편집 세션은 건드리지 않고, 편집 중인 문서는 먼저 HWP로 저장한 바이트를 넘깁니다. 반대 방향은 [HWPX → HWP](hwpx-to-hwp.md)를 따릅니다.

## 쓰는 곳

| 자리   | 부르는 방법                                                                       |
| ------ | --------------------------------------------------------------------------------- |
| 엔진   | `hwpx_convert(ptr, len)`, 결과는 `hwpx_convert_ptr/len`과 `hwpx_convert_losses_*` |
| JS     | `js/hwpx-convert.mjs`의 `convertHwp5ToHwpx(source, bytes)`                        |
| 런타임 | `{ kind: 'save', format: 'hwpx' }`                                                |
| SDK    | `editor.save({ format: 'hwpx' })`, `toHwpx(bytes, { wasm })`                      |
| CLI    | `hwpjs convert INPUT --to hwpx --output OUTPUT [--loss-policy reject\|report]`    |
| 데모   | **파일 → 다른 이름으로 저장**                                                     |

## 나눈 파일

| 파일                           | 맡은 일                                                                             |
| ------------------------------ | ----------------------------------------------------------------------------------- |
| `root.zig`                     | 열기, 구역마다 변환, 그림과 OLE, 문서 정보, 꾸러미 묶기                             |
| `doc_info.zig`, `header.zig`   | 글꼴, 테두리/배경, 글자·문단 모양, 탭, 번호, 글머리표, 스타일, 메모 모양, 금칙 문자 |
| `section.zig`                  | 쪽 모양, 각주·미주 모양, 쪽 테두리, 바탕쪽, 단                                      |
| `body.zig`                     | 문단, 글자 모양이 바뀌는 자리, 형광펜, 제어 문자, 줄 배치 기록                      |
| `fields.zig`                   | 필드 명령을 매개변수로 풀기                                                         |
| `objects.zig`, `shapes.zig` 등 | 개체 공통 속성, 캡션, 표, 수식, 도형, 묶음, 그림, OLE, 차트, 양식 개체, 그림 효과   |
| `losses.zig`                   | 옮기지 못한 것                                                                      |

## 따른 모습

한글이 같은 문서를 HWPX로 저장한 모습을 기준으로 삼았습니다. 짝이 되는 표본 44쌍과 요소·속성을 하나씩 견주어 정했습니다.

- 문단 여백, 줄 간격, 탭 자리는 `hp:switch`의 두 갈래에 적습니다. `HwpUnitChar` 갈래에는 실제 거리, `hp:default`에는 HWP가 저장한 두 배 값을 둡니다.
- 색은 언제나 `#RRGGBB`이고, 색 없음은 `none`입니다. 투명 값이 있으면 앞에 두 자리를 더합니다.
- 선 종류는 [한글의 이름](hwpx-line-style-names.md)을 따라 긴 점선이 `DOT`, 점선이 `DASH`입니다.
- HWP의 가운데 밑줄은 취소선으로 적습니다.
- 테두리 번호 0을 쓰는 옛 문서에는 빈 테두리 하나를 끝에 더하고 그 번호를 가리키게 합니다.
- 크기가 처음과 같은 개체의 `curSz`는 0입니다. 크기를 적지 않은 그림(`0 × 0`)에는 `imgDim`을 쓰지 않습니다.
- 줄 배치 기록은 HWP의 것을 그대로 옮깁니다. 고친 문단처럼 기록이 없으면 비워 두어 여는 프로그램이 다시 계산합니다.
- 차트는 OLE 안의 `OOXMLChartContents`를 `Chart/chartN.xml`로 꺼내고, 옛 한글을 위해 OLE도 함께 둡니다.
- 문서 정보 태그 32가 있을 때만 `trackchageConfig`를 쓴다. 없을 때 56으로 채우면 Mac 한컴 뷰어에서 `tabdef`의 글자 위치가 달라졌다. 설정 플래그와 실제 변경 이력은 구분한다. [양방향 검증 기록](hwpx-to-hwp.md)을 참고한다.
- 그림 번호는 DocInfo의 순번 그대로 `image3`, OLE는 `ole3`입니다.
- XML은 압축하고, 이미 압축된 그림은 그대로 둡니다.

금칙 문자 목록은 DocInfo의 94번 레코드에서 네 묶음을 읽고 원래 순서대로 HWPX에 기록합니다. 읽을 수 없는 값이나 중복 레코드, 해석하지 못한 후속 바이트가 있으면 `formatting`으로 알립니다. 필드 명령에서 링크 주소·도움말, 누름틀 안내문, 계산 결과와 상호 참조 옵션 등을 얻는 규칙은 [HWPX에서 HWP로 변환할 때](hwpx-to-hwp.md) 매개변수를 대조하는 데에도 사용합니다.

## 옮기지 못한 것

조용히 버리지 않고 종류, 개수, 처음 나온 자리를 돌려줍니다. 읽지 못한 개체나 조판 부호는 그것만 빼고 나머지를 바꿉니다.

| 종류                                                  | 뜻                                                   |
| ----------------------------------------------------- | ---------------------------------------------------- |
| `picture_effect`                                      | 해석하지 못한 추가 그림 효과                         |
| `linked_picture`                                      | 파일 밖에 연결한 그림                                |
| `missing_binary`                                      | 번호는 있으나 파일에 없는 그림이나 OLE               |
| `video`                                               | 동영상 개체                                          |
| `unknown_object`, `unknown_form`                      | 종류를 모르는 개체와 양식 개체                       |
| `unknown_control`, `unknown_field`                    | 종류를 모르는 조판 부호와 필드                       |
| `damaged_object`, `damaged_control`                   | 읽지 못한 개체와 조판 부호                           |
| `word_layout`                                         | MS 워드 호환 문서의 배치 설정                        |
| `gradient_position`                                   | 세 색이 넘는 그러데이션에서 색이 놓인 자리           |
| `tracked_change`, `history`, `script`, `xml_template` | 변경 추적, 문서 이력, 읽지 못한 스크립트, XML 템플릿 |

배포용 문서는 `DistributionDocument`, 암호 문서는 `UnsupportedEncryption`으로 거절합니다. 암호를 풀어 연 문서는 암호가 풀린 사본으로 저장하는 데 동의한 뒤에 바꿀 수 있습니다.

## 확인

- r83의 Mac 한컴 뷰어 12.31.10에서 공개 HWP 원본과 변환한 HWPX 44쌍을 열었습니다. 처음 열린 화면의 공통 문서 영역이 44쌍 모두 픽셀까지 일치했습니다. [양방향 비교 방법과 범위](hwpx-to-hwp.md)를 참고하세요.

- `tests/hwpx-convert.test.mjs`에서 저장소의 HWP 48개 중 45개를 바꾸어 다시 열었습니다. 배포용 2개와 암호 문서 1개는 예상한 오류로 거부됩니다. 변환 결과 45개의 ZIP CRC와 XML 구문을 별도로 확인했습니다.
- 글자 폭을 고정하고 형식마다 다른 개체 표식을 제거한 뒤 글과 쪽 번호, 반올림한 줄 좌표를 비교합니다. 44개는 모든 줄이 일치했습니다. `table-bug.hwp`는 비어 있는 바탕쪽 문단이 원본에서만 13쪽에 한 번씩 반복됩니다. 이 13줄을 구분하면 나머지 566줄 모두 변환본 및 기존 `table-bug.hwpx`와 일치합니다.
- `src/convert/root.zig`, `src/zip/deflate_writer.zig`의 검사.
- Chrome 데모에서 `noori.hwp`를 다른 이름으로 저장한 뒤 결과 HWPX를 다시 열었습니다. ZIP의 CRC와 XML 구문을 별도로 검사했습니다. 변환 후 원래 문서에서 일반 저장한 HWP는 입력과 바이트 단위로 일치했습니다.
- 우리 화면끼리 견준 결과입니다. 바꾼 파일을 한글에서 열어 본 확인은 아직 없습니다.
