import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';
import { checkedHyperlinkLabel, checkedHyperlinkUrl } from './hwpx-hyperlink-url.mjs';

const version = 'hwpx_edit_hyperlink_version';
const read = 'hwpx_edit_hyperlink_options';
const locate = 'hwpx_edit_locate_hyperlink';
const write = 'hwpx_edit_apply_hyperlink';
const utf8 = new TextDecoder('utf-8', { fatal: true });
const encoder = new TextEncoder();
const uint = (value) => Number.isSafeInteger(value) && value >= 0 && value <= 0xffffffff;
function invalid() {
  throw Error('InvalidHyperlinkWitness');
}

function checkedSelector(value) {
  const { operation, section, paragraph, range, target } = record(
    value,
    ['operation', 'section', 'paragraph', 'range', 'target'],
    ['operation', 'section', 'paragraph'],
  );
  if (!uint(section) || !uint(paragraph) || paragraph === 0) invalid();
  const basis = { operation, section, paragraph };
  if (operation === 'insert' && target == null) {
    const { start, end } = record(range, ['start', 'end']);
    // An empty range is a caret, where the edit writes the text of the link.
    if (!uint(start) || !uint(end) || end < start) invalid();
    return { ...basis, range: { start, end }, target: null };
  }
  if (operation === 'retarget' && range == null) {
    const { beginElement, endElement, beginId } = record(target, [
      'beginElement',
      'endElement',
      'beginId',
    ]);
    if (![beginElement, endElement, beginId].every(uint) || beginElement >= endElement) invalid();
    return { ...basis, range: null, target: { beginElement, endElement, beginId } };
  }
  invalid();
}

const maxBytes = 64 * 1024;
const decimal = /^(?:0|[1-9][0-9]{0,19})$/;
function checkedWitness(value, scope = '') {
  const witness = record(value, [
    'selector',
    'ownerElement',
    'textElement',
    'expectedText',
    'expectedUrl',
    'historyRevision',
    'binding',
  ]);
  const selector = checkedSelector(witness.selector);
  const { session, serial } = record(witness.binding, ['session', 'serial']);
  if (
    !uint(witness.ownerElement) ||
    !uint(witness.historyRevision) ||
    typeof session !== 'string' ||
    !session.startsWith(scope) ||
    session.length <= scope.length ||
    typeof serial !== 'string' ||
    !decimal.test(serial)
  )
    invalid();
  if (selector.operation === 'insert') {
    if (
      !uint(witness.textElement) ||
      typeof witness.expectedText !== 'string' ||
      (witness.expectedText === '') !== (selector.range.start === selector.range.end) ||
      encoder.encode(witness.expectedText).length > 4096 ||
      witness.expectedUrl !== null
    )
      invalid();
  } else {
    if (
      witness.textElement !== null ||
      witness.expectedText !== null ||
      typeof witness.expectedUrl !== 'string'
    )
      invalid();
    checkedHyperlinkUrl(witness.expectedUrl);
  }
  return {
    ...witness,
    selector,
    binding: { session: session.slice(scope.length), serial },
  };
}

export function createHwpxHyperlinkApi({ wasm, memory, check }) {
  let scope;
  try {
    scope = 'hyperlink:' + globalThis.crypto.randomUUID() + ':';
  } catch {
    // Without per-instance binding, the optional edit interface is unavailable.
  }
  function supportsHyperlinkEdit() {
    check();
    return (
      scope !== undefined &&
      [version, read, write].every((name) => typeof wasm[name] === 'function') &&
      wasm[version]() === 1
    );
  }
  function requireSupported() {
    if (!supportsHyperlinkEdit()) throw Error('HyperlinkAbiUnavailable');
  }
  return {
    supportsHyperlinkEdit,
    supportsHyperlinkDiscovery: () => supportsHyperlinkEdit() && typeof wasm[locate] === 'function',
    locateHyperlink(value) {
      requireSupported();
      if (typeof wasm[locate] !== 'function') throw Error('HyperlinkDiscoveryUnavailable');
      const { section, paragraph, start, end } = record(value, [
        'section',
        'paragraph',
        'start',
        'end',
      ]);
      if (![section, paragraph, start, end].every(uint) || paragraph === 0 || end <= start)
        invalid();
      try {
        const bytes = encoder.encode(JSON.stringify({ section, paragraph, start, end }));
        if (memory.withBytes(bytes, (ptr, len) => wasm[locate](ptr, len)) !== 1)
          throw memory.error();
        const size = wasm.hwpx_edit_output_len();
        if (!uint(size) || size === 0 || size > maxBytes) invalid();
        const result = JSON.parse(utf8.decode(memory.copy(wasm.hwpx_edit_output_ptr(), size)));
        if (result === null) return null;
        const { target, url } = record(result, ['target', 'url']);
        const selector = checkedSelector({ operation: 'retarget', section, paragraph, target });
        return { ...selector.target, url: checkedHyperlinkUrl(url) };
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    hyperlinkOptions(value) {
      requireSupported();
      const selector = checkedSelector(value);
      const json = JSON.stringify(selector);
      let witness;
      try {
        if (memory.withBytes(encoder.encode(json), (ptr, len) => wasm[read](ptr, len)) !== 1)
          throw memory.error();
        const size = wasm.hwpx_edit_output_len();
        if (!uint(size) || size === 0 || size > maxBytes) invalid();
        witness = checkedWitness(
          JSON.parse(utf8.decode(memory.copy(wasm.hwpx_edit_output_ptr(), size))),
        );
      } finally {
        wasm.hwpx_edit_output_free();
      }
      if (JSON.stringify(witness.selector) !== json) invalid();
      return {
        ...witness,
        binding: { ...witness.binding, session: scope + witness.binding.session },
      };
    },
    applyHyperlink(value) {
      requireSupported();
      const { witness, url, label } = record(
        value,
        ['witness', 'url', 'label'],
        ['witness', 'url'],
      );
      if (typeof url !== 'string') throw Error('InvalidHyperlinkUrl');
      checkedHyperlinkUrl(url);
      const checked = checkedWitness(witness, scope);
      const atCaret = checked.expectedText === '';
      if (atCaret !== (label !== undefined)) invalid();
      const bytes = encoder.encode(
        JSON.stringify({
          witness: checked,
          url,
          ...(atCaret && { label: checkedHyperlinkLabel(label) }),
        }),
      );
      if (bytes.length > maxBytes) invalid();
      return applyNativeEdit(
        memory,
        bytes,
        (ptr, len) => wasm[write](ptr, len),
        'InvalidHyperlinkResult',
      );
    },
  };
}
