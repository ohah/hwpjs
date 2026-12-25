# 메모, 링크, 머리말·꼬리말 지우기

메모나 링크만 지우고 달려 있던 글은 남깁니다. 메모, 머리말, 꼬리말은 자기 글도 함께 지웁니다. HWPX와 HWP5가 같은 요청을 받습니다.

## 요청

Core의 `REMOVE_FIELD_COMMAND`는 `kind`와 선택을 받습니다. `memo`는 메모 안의 문단에 있는 커서, `hyperlink`는 링크 글 안의 자리, `page-area`는 머리말이나 꼬리말 안의 커서여야 합니다. 그 자리에 있는 필드는 엔진이 찾습니다. 없으면 `FieldNotFound`로 거절하고 문서와 이력은 그대로입니다.

결과의 `fieldPlace`는 필드가 시작하던 자리나 머리말이 붙어 있던 본문 자리입니다. Core는 커서를 거기로 옮깁니다. HWP5는 표식 하나를 8자리로 세므로 화면 자리로 바꿉니다(`text-offsets.mjs`의 `displayUnit`).

## 지우는 것

- **HWPX**(`src/hwpx/field_remove.zig`): `fieldBegin`과 `fieldEnd`가 든 `ctrl`을 뺍니다. 메모의 문단은 `fieldBegin` 안에 있어 함께 없어집니다. 저장하지 않은 편집을 먼저 모두 쓴 문서에서 필드 id로 같은 표식을 찾아 지웁니다(`field_edit_confirmed.zig`).
- **HWP5**(`src/hwp5/edit/field_remove_section.zig`): 글의 시작·끝 표식과 필드 컨트롤 레코드를 뺍니다. 메모는 구역 끝 메모 목록에서 그 번호의 항목과 문단도 뺍니다. 다른 메모의 번호는 바꾸지 않습니다.
- **머리말과 꼬리말**: 컨트롤 하나에 글이 모두 들어 있으므로 그 컨트롤만 뺍니다. HWPX는 `header`·`footer`가 든 `ctrl`을, HWP5는 문단의 표식 하나와 컨트롤 레코드를 뺍니다. HWPX의 머리말에는 문서에서 하나뿐인 번호가 없으므로 저장한 문서에서도 커서가 있던 문단 번호로 찾습니다. 같은 자리에 붙은 다른 머리말·꼬리말은 그대로 둡니다.

메모가 달린 글을 통째로 골라 지우면 두 형식 모두 메모도 함께 지웁니다. HWP5는 지운 끝 표식에 적힌 번호로 메모 목록의 항목을 찾습니다(`object_range_delete.zig`의 `removedMemos`). 글의 일부만 지우면 메모는 남은 글에 그대로 달려 있습니다.

두 형식 모두 표식이 있던 문단의 저장된 줄 정보를 버립니다. 줄 정보의 글자 자리가 표식을 세기 때문입니다. 링크 글의 글자 모양은 그대로 둡니다.

```sh
zig build test-control-insert
node --test tests/field-remove-wasm.test.mjs
```
