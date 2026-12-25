# 문단 스타일과 문단 번호 적용

문서에 있는 문단 스타일을 고른 문단에 적용합니다. HWPX와 HWP5가 같은 명령을 씁니다.

## 요청

- `getFormattingCapabilities()`의 `styles`가 적용할 수 있는 스타일의 번호와 이름을 문서 순서대로 줍니다. 글자 스타일은 들어 있지 않습니다.
- `queryFormatting`의 `paragraph.style`이 문단의 현재 스타일 번호입니다. 여러 문단이 다르면 `mixed`입니다.
- `APPLY_FORMATTING_PATCH_COMMAND`에 `{ paragraph: { style } }`를 보냅니다. 다른 필드와 함께 보내면 거절합니다(`ConflictingParagraphStyle`).

## 바뀌는 것

스타일 번호, 문단 모양, 문단 전체의 글자 모양이 한 번에 바뀌고 실행 취소도 한 번입니다. 굵게처럼 따로 준 글자 모양도 스타일의 모양으로 돌아갑니다. 빈 문단은 다음에 칠 글자의 모양이 바뀝니다. 선택은 문단을 고르는 데만 쓰므로 글자를 일부만 선택해도 문단 전체에 적용합니다.

## 구현

계획은 두 형식이 함께 쓰는 `src/model/formatting_patch.zig`가 문단마다 `paragraph_style` 하나로 만듭니다.

- **HWPX**: 고친 문단은 `paragraph_structure_values.zig`의 `style_id`에 원본과 다른 스타일 번호를 둡니다. 문단을 나누거나 합칠 때 `paragraph_shape_id`와 함께 옮기고, 저장할 때 `paragraph_format_write.zig`의 `writeReferences`가 `paraPrIDRef`와 `styleIDRef`를 함께 씁니다.
- **HWP5**: 문단 머리의 스타일·문단 모양 번호와 글자 모양 구간을 바꿉니다. 글자 모양은 문단 끝까지 한 구간으로 만듭니다(`character_format.zig`의 `applyWhole`).

데모의 스타일 창은 `apps/demo/src/paragraph-style-tool.ts`이고 웹한글처럼 F6으로 엽니다. 스타일을 새로 만들거나 고치는 기능은 없습니다.

## 문단 번호

문단 앞의 번호는 `paragraph.bullet`에 `{ kind: 'number', id, level }`로 붙이고 `{ kind: 'none' }`으로 뗍니다. `id`는 문서에 있는 번호 정의이며 `getFormattingCapabilities()`의 `numberings`에서 읽습니다. 수준은 0에서 6까지입니다. 개요 번호(`outline`)는 읽기만 하고, 번호나 글머리표로 바꿀 수는 있습니다. 개요 번호를 붙이려면 개요 스타일을 적용합니다.

HWPX는 `heading`의 `type`·`idRef`·`level`, HWP5는 문단 모양 속성의 머리 종류·수준 비트와 번호 정의 번호를 바꿉니다(`paragraph_bullet_patch.zig`, `paragraph_bullet_payload.zig`). 데모는 문서의 첫 번호 정의를 씁니다. 번호 정의를 새로 만들거나 고치는 기능과 번호를 새로 시작하는 기능은 없습니다.
