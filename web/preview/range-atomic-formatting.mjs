// Native가 반환한 binding/ref만 전달한다. 새 소유권·대상·문서 모델을 만들지 않는다.
import { FONT_LANGUAGES } from '../../js/font-face-identity.mjs';
import { characterFontNameArgs } from '../../js/character-font-name-args.mjs';
import { paragraphAlignmentValue } from './paragraph-alignments.mjs';
const uint = (value) => Number.isInteger(value) && value >= 0 && value <= 0xffffffff;
const check = (condition, reason) => {
  if (!condition) throw Error(reason);
};
const bytes = (value) => new TextEncoder().encode(JSON.stringify(value)).byteLength;
// 창에서 모은 서식 값은 일반 자료만 복사한다. 항목과 값의 옳고 그름은 Native가 판정한다.
const ownedValue = (value, depth = 0) => {
  check(depth < 8, 'InvalidFormattingPatch');
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    check(Number.isFinite(value), 'InvalidFormattingPatch');
    return value;
  }
  check(typeof value === 'object', 'InvalidFormattingPatch');
  if (Array.isArray(value)) return Object.freeze(value.map((item) => ownedValue(item, depth + 1)));
  const prototype = Object.getPrototypeOf(value);
  check(prototype === Object.prototype || prototype === null, 'InvalidFormattingPatch');
  const copy = {};
  for (const [key, item] of Object.entries(value))
    if (item !== undefined) copy[key] = ownedValue(item, depth + 1);
  return Object.freeze(copy);
};
/** 글자 범위가 있어야 적용할 수 있는 변경인가. */
export const atomicPatchNeedsCharacter = (patch) =>
  patch.character !== undefined || ['character', 'all'].includes(patch.reset?.scope);
/** 문단 자체를 바꾸는 변경인가. 글이 없는 문단도 대상이 된다. */
export const atomicPatchNeedsParagraph = (patch) =>
  patch.paragraph !== undefined || ['paragraph', 'all'].includes(patch.reset?.scope);
export function atomicRangePatch(intent) {
  check(intent && typeof intent === 'object' && !Array.isArray(intent), 'InvalidFormattingIntent');
  if (intent.kind === 'alignment') {
    check(
      Object.keys(intent).every((key) => ['kind', 'alignment'].includes(key)),
      'UnknownFormattingIntent',
    );
    check(paragraphAlignmentValue(intent.alignment) !== undefined, 'InvalidParagraphAlignment');
    return Object.freeze({ paragraph: Object.freeze({ alignment: intent.alignment }) });
  }
  if (intent.kind === 'patch') {
    check(
      Object.keys(intent).every((key) => ['kind', 'patch'].includes(key)),
      'UnknownFormattingIntent',
    );
    const patch = ownedValue(intent.patch);
    check(patch && !Array.isArray(patch) && Object.keys(patch).length > 0, 'EmptyFormattingPatch');
    check(
      Object.keys(patch).every((key) => ['character', 'paragraph', 'reset'].includes(key)),
      'UnknownFormattingIntent',
    );
    return patch;
  }
  check(
    intent.kind === 'font-names' &&
      intent.names &&
      typeof intent.names === 'object' &&
      !Array.isArray(intent.names),
    'InvalidFormattingIntent',
  );
  check(
    Object.keys(intent).every((key) => ['kind', 'names'].includes(key)),
    'UnknownFormattingIntent',
  );
  check(
    Object.keys(intent.names).length === FONT_LANGUAGES.length &&
      Object.keys(intent.names).every((key) => FONT_LANGUAGES.includes(key)),
    'InvalidFontLanguages',
  );
  const fonts = {};
  for (const language of FONT_LANGUAGES) {
    check(Object.hasOwn(intent.names, language), 'InvalidFontLanguages');
    const name = intent.names[language];
    characterFontNameArgs(language, name);
    fonts[language] = Object.freeze({ name });
  }
  return Object.freeze({ character: Object.freeze({ fonts: Object.freeze(fonts) }) });
}
// 선언된 항목까지만 내려간다. 선언이 없는 값은 Native 검사로 넘긴다.
function declaredFields(capability, patch) {
  if (patch.reset !== undefined) return ['reset.style'];
  const fields = [];
  const visit = (path, value) => {
    if (capability.fields?.[path]) fields.push(path);
    else if (value && typeof value === 'object' && !Array.isArray(value))
      for (const [key, item] of Object.entries(value)) visit(`${path}.${key}`, item);
  };
  for (const [group, value] of Object.entries(patch)) visit(group, value);
  return fields;
}
export function atomicRangeUnavailable(capability, kind, format, patch) {
  if (
    capability?.schemaVersion !== 1 ||
    capability.atomic !== true ||
    capability.format !== format ||
    capability.coordinateSpace !== 'native-source-utf16' ||
    capability.requiresHistoryProtocol !== 2
  )
    return 'AtomicFormattingUnavailable';
  const fields =
    kind === 'alignment'
      ? ['paragraph.alignment']
      : kind === 'patch'
        ? patch === undefined
          ? []
          : declaredFields(capability, patch)
        : FONT_LANGUAGES.map((language) => `character.fonts.${language}.name`);
  for (const field of fields) {
    if (capability.fields?.[field]?.writable !== true) {
      const reason = capability.fields?.[field]?.writeUnavailableReason;
      return typeof reason === 'string' && reason.length > 0
        ? reason
        : 'AtomicFormattingFieldUnavailable';
    }
  }
  return null;
}
const ownedSelectors = (selectors) => {
  check(Array.isArray(selectors) && selectors.length > 0, 'InvalidFormattingSelectors');
  return Object.freeze(
    selectors.map((selector) => {
      check(
        selector?.kind === 'original-paragraph' &&
          uint(selector.section) &&
          uint(selector.paragraph),
        'InvalidFormattingSelector',
      );
      const ranges = selector.ranges;
      check(
        ranges === undefined || (Array.isArray(ranges) && ranges.length > 0),
        'InvalidFormattingRanges',
      );
      return Object.freeze({
        kind: 'original-paragraph',
        section: selector.section,
        paragraph: selector.paragraph,
        ...(ranges === undefined
          ? {}
          : {
              ranges: Object.freeze(
                ranges.map((range) => {
                  check(
                    range &&
                      uint(range.startUnit) &&
                      uint(range.endUnit) &&
                      range.startUnit < range.endUnit,
                    'InvalidFormattingRanges',
                  );
                  return Object.freeze({ startUnit: range.startUnit, endUnit: range.endUnit });
                }),
              ),
            }),
      });
    }),
  );
};
const LIMITS = ['requestBytes', 'replyBytes', 'targets', 'ranges', 'commands', 'fontNameBytes'];
const checkLimits = (limits) => {
  for (const key of LIMITS)
    check(Number.isSafeInteger(limits?.[key]) && limits[key] > 0, 'InvalidFormattingLimits');
};
const ownToken = (token) =>
  Object.freeze({
    editorId: token.editorId,
    documentId: token.documentId,
    generation: token.generation,
    operationRevision: token.operationRevision,
    viewRevision: token.viewRevision,
  });
function checkedBinding(cap, revision) {
  check(
    cap.binding &&
      typeof cap.binding.session === 'string' &&
      cap.binding.session.length > 0 &&
      uint(cap.binding.revision) &&
      cap.binding.revision < 0xffffffff &&
      cap.binding.revision === revision,
    'InvalidFormattingBinding',
  );
  return Object.freeze({ session: cap.binding.session, revision: cap.binding.revision });
}
const rangeCount = (selectors) => selectors.reduce((n, row) => n + (row.ranges?.length ?? 0), 0);
/** 여러 문단의 현재 서식을 한 번에 읽는다. 결과는 표시 자료이며 쓰기 대상을 발급하지 않는다. */
export async function queryAtomicRange({
  read,
  selectors,
  fields,
  token,
  revision,
  format,
  current,
}) {
  const fresh = () => check(current() === true, 'StaleFormattingSelection');
  fresh();
  const ownedToken = ownToken(token),
    selected = ownedSelectors(selectors),
    wanted = Object.freeze([...fields]);
  check(
    wanted.every((field) => typeof field === 'string'),
    'InvalidFormattingQueryOptions',
  );
  const answer = await read({ kind: 'formatting-capabilities' }, ownedToken);
  fresh();
  const cap = answer.formattingCapabilities;
  const why = atomicRangeUnavailable(cap, 'patch', format);
  if (why) throw Error(why);
  const binding = checkedBinding(cap, revision);
  checkLimits(cap.limits);
  check(selected.length <= cap.limits.targets, 'FormattingTargetLimit');
  check(rangeCount(selected) <= cap.limits.ranges, 'FormattingRangeLimit');
  check(answer.formattingBatchQueryAvailable === true, 'AtomicBatchQueryUnavailable');
  check(
    bytes({ schemaVersion: 1, binding, selectors: selected, fields: wanted }) <=
      cap.limits.requestBytes,
    'FormattingRequestLimit',
  );
  const reply = await read(
    { kind: 'query-formatting', selectors: selected, fields: wanted },
    ownedToken,
  );
  fresh();
  const value = reply.formatting;
  check(
    value?.schemaVersion === 1 &&
      value.binding?.session === binding.session &&
      value.binding.revision === binding.revision,
    'StaleFormattingBinding',
  );
  check(
    Array.isArray(value.targets) &&
      value.targets.length === selected.length &&
      value.observations?.aggregate,
    'InvalidFormattingTargets',
  );
  return value;
}
/** Query 성공은 쓰기 권한이 아니다. 모든 대기 뒤 current와 binding을 다시 검사한다. */
export async function prepareAtomicRangeRequest({
  read,
  selectors,
  intent,
  token,
  revision,
  format,
  current,
}) {
  check(current() === true, 'StaleFormattingSelection');
  const ownedToken = ownToken(token);
  const selected = ownedSelectors(selectors);
  const patch = atomicRangePatch(intent),
    kind = intent.kind;
  check(current() === true, 'StaleFormattingSelection');
  const answer = await read({ kind: 'formatting-capabilities' }, ownedToken);
  check(current() === true, 'StaleFormattingSelection');
  const cap = answer.formattingCapabilities;
  const why = atomicRangeUnavailable(cap, kind, format, patch);
  if (why) throw Error(why);
  const binding = checkedBinding(cap, revision);
  checkLimits(cap.limits);
  const limits = Object.freeze({ ...cap.limits });
  check(selected.length <= limits.targets, 'FormattingTargetLimit');
  check(rangeCount(selected) <= limits.ranges, 'FormattingRangeLimit');
  check(answer.formattingBatchQueryAvailable === true, 'AtomicBatchQueryUnavailable');
  const query = { schemaVersion: 1, binding, selectors: selected, fields: [] };
  check(bytes(query) <= limits.requestBytes, 'FormattingRequestLimit');
  // 창에서 모은 변경의 정확한 명령 수는 Native가 센다. 여기서는 대상마다 하나 이상만 확인한다.
  const commands = selected.length * (kind === 'font-names' ? FONT_LANGUAGES.length : 1);
  check(commands <= limits.commands, 'FormattingCommandLimit');
  const checkFontNames = (limit) => {
    for (const font of Object.values(patch.character?.fonts ?? {}))
      if (typeof font?.name === 'string')
        check(new TextEncoder().encode(font.name).byteLength <= limit, 'FormattingFontNameLimit');
  };
  checkFontNames(limits.fontNameBytes);
  check(current() === true, 'StaleFormattingSelection');
  const reply = await read(
    { kind: 'query-formatting', selectors: selected, fields: [] },
    ownedToken,
  );
  check(current() === true, 'StaleFormattingSelection');
  const value = reply.formatting;
  check(
    value?.schemaVersion === 1 &&
      value.binding?.session === binding.session &&
      value.binding.revision === binding.revision,
    'StaleFormattingBinding',
  );
  check(bytes(value) <= limits.replyBytes, 'FormattingReplyLimit');
  check(
    Array.isArray(value.targets) && value.targets.length === selected.length,
    'InvalidFormattingTargets',
  );
  const targets = [],
    refs = new Set();
  let targetBytes = bytes({ schemaVersion: 1, binding, targets: [], patch });
  for (let index = 0; index < selected.length; index++) {
    const selector = selected[index],
      target = value.targets[index];
    check(
      target && typeof target.ref === 'string' && target.ref.length > 0 && !refs.has(target.ref),
      'InvalidFormattingTarget',
    );
    check(
      Object.keys(target).every((key) => ['ref', 'ranges'].includes(key)),
      'UnknownFormattingTarget',
    );
    const ref = target.ref,
      ranges = target.ranges;
    check(ranges === undefined || Array.isArray(ranges), 'InvalidFormattingRanges');
    const copied = ranges?.map((range) => {
      check(
        range &&
          Object.keys(range).every((key) => ['startUnit', 'endUnit'].includes(key)) &&
          uint(range.startUnit) &&
          uint(range.endUnit) &&
          range.startUnit <= range.endUnit,
        'InvalidFormattingRanges',
      );
      return Object.freeze({ startUnit: range.startUnit, endUnit: range.endUnit });
    });
    if (selector.ranges)
      check(JSON.stringify(copied) === JSON.stringify(selector.ranges), 'FormattingRangeMismatch');
    refs.add(ref);
    const owned = Object.freeze({
      ref,
      ...(copied === undefined ? {} : { ranges: Object.freeze(copied) }),
    });
    targetBytes += bytes(owned) + (index ? 1 : 0);
    check(targetBytes <= limits.requestBytes, 'FormattingRequestLimit');
    targets.push(owned);
  }
  const request = Object.freeze({
    schemaVersion: 1,
    binding,
    targets: Object.freeze(targets),
    patch,
  });
  check(bytes(request) <= limits.requestBytes, 'FormattingRequestLimit');
  check(current() === true, 'StaleFormattingSelection');
  const finalAnswer = await read({ kind: 'formatting-capabilities' }, ownedToken);
  check(current() === true, 'StaleFormattingSelection');
  const finalCap = finalAnswer.formattingCapabilities;
  const finalWhy = atomicRangeUnavailable(finalCap, kind, format, patch);
  if (finalWhy) throw Error(finalWhy);
  check(finalAnswer.formattingBatchQueryAvailable === true, 'AtomicBatchQueryUnavailable');
  check(
    finalCap.binding?.session === binding.session && finalCap.binding.revision === binding.revision,
    'StaleFormattingBinding',
  );
  checkLimits(finalCap.limits);
  check(rangeCount(selected) <= finalCap.limits.ranges, 'FormattingRangeLimit');
  checkFontNames(finalCap.limits.fontNameBytes);
  check(
    bytes(request) <= finalCap.limits.requestBytes &&
      targets.length <= finalCap.limits.targets &&
      commands <= finalCap.limits.commands,
    'FormattingRequestLimit',
  );
  check(current() === true, 'StaleFormattingSelection');
  return request;
}
