# 글자 겹침 표시

글자를 겹쳐 쓰거나 원·사각형 안에 넣은 글자(HWPX `hp:compose`, HWP5 `tcps`)를 글자 한 칸에 그립니다. 내용은 읽기만 하며 저장할 때 원본을 그대로 둡니다.

## 흐름

1. 엔진이 현재 글에서의 자리와 내용을 알려 줍니다. HWPX는 `src/hwpx/character_composition_sites.zig`와 `hwpx_edit_character_compositions`, HWP5는 `src/hwp5/edit/character_overlap_sources.zig`와 `hwp5_edit_character_overlaps`입니다. 5.0.3.0보다 오래된 HWP5에는 글자만 있고 테두리 값이 없습니다.
2. 두 편집기의 `characterCompositions(section)`이 같은 모양의 목록을 돌려줍니다. 검사는 `js/character-composition-wire.mjs`에 있습니다. 내보내기가 없는 이전 엔진은 빈 목록입니다.
3. `character-composition-content.mjs`가 문단의 `compositions`에 붙입니다. 그 자리의 글자가 컨트롤 표식(U+FFFC)이 아니면 붙이지 않고, 전처럼 `◇`로 보입니다.
4. `character-composition-paint.mjs`가 그립니다. 폭은 언제나 글자 크기와 같습니다. 표가 든 줄에서도 보통 글자로 셉니다.

## 그리는 규칙

- **한컴 글꼴의 조각 글자**: U+F0280부터는 원, U+F02B1부터는 네모입니다. 각각 1~9 아홉 개, 두 자리 수의 앞자리 1~9 아홉 개, 뒷자리 0~9 열 개가 이어집니다. 표본 두 문서가 네모 1~9 다음 항목을 `U+F02BA U+F02C3`(10), `U+F02BA U+F02C4`(11), `U+F02BA U+F02C5`(12)로 적고, 다른 문서는 ⑨와 ⑪ 사이에 `U+F0289 U+F0292`(⑩)를 씁니다. 조각을 모아 테두리 하나와 숫자로 그립니다.
- **테두리 종류**: 원, 사각형, 둥근 사각형, 삼각형, 마름모, 해 모양과 각각의 반전 모양입니다. 반전 모양은 글자색으로 채우고 글자를 흰색으로 씁니다. 순환 삼각형 셋은 선 굵기만 다른 삼각형으로 그립니다.
- **크기**: `charSz`는 10% 단위입니다. 테두리가 있을 때만 적용합니다. 테두리가 없는 글자는 원래 크기로 겹칩니다.
- **겹치기 종류**: `OVERLAP`은 글자를 한자리에 겹치고, `SPREAD`는 나란히 씁니다. 칸보다 넓으면 가로로 줄입니다.

테두리의 굵기와 글자 위치는 한컴 화면과 대조하지 못했습니다. 표본에서 글자 겹침이 있는 쪽이 첫 쪽이 아니어서 저장된 그림이 없습니다. 글자마다 다른 글자 모양(`charPr` 둘째부터)은 적용하지 않습니다. 내용 편집은 지원하지 않습니다.

## 옛한글과 한컴 전용 기호

`old-hangul-glyph.mjs`는 첫가끝 자모로 적힌 음절 가운데 지금의 한 글자로 쓸 수 없는 것을 한 칸에 모아 그립니다. 글꼴이 스스로 모아 그리면(폭이 한 글자쯤이면) 글꼴에 맡기고, 아니면 홀로 쓰는 자모의 잉크를 초성·중성·종성 자리에 맞춥니다. 폭은 전각 한 글자입니다. 옛 전용 문자는 문서에서 널리 쓰는 `U+F537`(ᄒᆞ)와 `U+F53A`(ᄒᆞᆫ)만 바꿉니다. 나머지 옛한글 전용 문자는 변환표가 없어 글꼴에 있는 모양 그대로입니다.

`hancom-line-symbol.mjs`는 한컴오피스 글꼴에만 있는 기호를 같은 모양의 글자로 그립니다. `U+F02FC`(►), `U+F00C1`(네모 안의 끝), `U+F03A0`([Enter] 글쇠), `U+F03EF`~`U+F03F4`(한글과컴퓨터)는 한글이 저장한 첫 쪽 그림에서 확인했고, `U+F0852`~`U+F0855`(“ ” 『 』)는 앞뒤 글로 정했습니다.

## 확인

```sh
node --test tests/hwpx/character-compositions.test.mjs
zig test src/root.zig --test-filter "character composition" --test-filter "overlapping characters"
```

HWPX 표본 303개 중 8개 문서의 15곳을 읽었습니다. HWP5 표본에는 쓰는 문서가 없어, 쪽 번호 컨트롤의 레코드를 같은 길이의 글자 겹침으로 바꾼 문서를 열어 표시를 확인했습니다.
