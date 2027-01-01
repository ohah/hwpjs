import { isHwp5IndexMark } from '../../js/hwp5-text-wire.mjs';

// Derived display offsets only; never parse raw control payload or save it.
export function retainedTextView(paragraph) {
  // Extended anchors get a visible protected position, not a fake rendered
  // object. Native linkage validation remains the authority for eligibility.
  const retained = (code) => [2, 3, 4, 8, 9, 11, 16, 17, 18, 21, 22, 23].includes(code);
  if (
    !paragraph.tokens.some(
      (t) =>
        t.type === 'control' &&
        (retained(t.code) || t.code === 10 || t.code === 24 || t.code === 30 || t.code === 31),
    )
  )
    return null;
  const chunks = [],
    titleMarks = [],
    hyphenControls = [],
    indexMarks = [],
    offsets = [{ at: 0, source: 0 }];
  let source = 0,
    display = 0,
    ended = false;
  for (const t of paragraph.tokens) {
    if (ended || t.startUnit !== source) return null;
    if (t.type === 'text') {
      if (t.raw.length !== t.text.length * 2) return null;
      chunks.push(t.text);
      display += t.text.length;
    } else if (t.code === 10 && t.raw.length === 2) {
      chunks.push('\n');
      display++;
    } else if (t.code === 24 && t.raw.length === 2) {
      // Keep a distinct soft-hyphen editing unit; never replace source with '-'.
      hyphenControls.push({ unit: display });
      chunks.push('\u00ad');
      display++;
    } else if ((t.code === 30 || t.code === 31) && t.raw.length === 2) {
      // 30 keeps words together and 31 is the space of a fixed width. The source control remains one
      // unit and native deletion policy is unchanged.
      chunks.push(t.code === 30 ? '\u00a0' : '\u2007');
      display++;
    } else if (retained(t.code) && t.raw.length === 16) {
      chunks.push(t.code === 9 ? '\t' : t.code === 3 ? '«' : t.code === 4 ? '»' : '\ufffc');
      // Code 8 occupies eight source units but has no printed glyph.
      if (t.code === 8) titleMarks.push({ unit: display });
      if (isHwp5IndexMark(t)) indexMarks.push({ unit: display });
      display++;
      offsets.push({ at: display, source: source + t.raw.length / 2 });
    } else if (t.code === 13 && t.raw.length === 2) ended = true;
    else return null;
    source += t.raw.length / 2;
  }
  if (!ended || source !== paragraph.declaredUnits) return null;
  return {
    text: chunks.join(''),
    offsets,
    ...(titleMarks.length ? { titleMarks } : {}),
    ...(hyphenControls.length ? { hyphenControls } : {}),
    ...(indexMarks.length ? { indexMarks } : {}),
  };
}

function sourceBoundary(unit, row) {
  if (!row) throw new RangeError('InvalidDisplayPosition');
  return row.source + unit - row.at;
}

export function sourceTextChange(change, offsets) {
  if (!offsets) return change;
  const map = (unit) => {
    const row = offsets.findLast((r) => r.at <= unit);
    return sourceBoundary(unit, row);
  };
  return { ...change, startUnit: map(change.startUnit), endUnit: map(change.endUnit) };
}

/** The display unit of a place that the engine counts in source units. */
export function displayUnit(source, offsets) {
  const row = offsets?.findLast((r) => r.source <= source);
  return row ? row.at + source - row.source : source;
}

/** Whether a mapped range holds an anchor other than a tab, which is typed text.
 * A tab takes one display unit and eight source units, like every extended control. */
export function holdsProtectedAnchor(text, display, source) {
  const hidden = source.endUnit - source.startUnit - (display.endUnit - display.startUnit);
  if (!hidden) return false;
  const tabs = text.slice(display.startUnit, display.endUnit).split('\t').length - 1;
  return hidden !== tabs * 7;
}

/** Sorted, nonoverlapping display changes; strict validation is confined to
 * this new bulk path. Single-change compatibility retains its prior behavior.
 * Each offset is validated once and advanced past at most once per call. */
export function sourceTextChanges(changes, offsets, visit) {
  if (!Array.isArray(changes)) throw new RangeError('InvalidDisplayPosition');
  if (offsets !== undefined && offsets !== null && !Array.isArray(offsets))
    throw new RangeError('InvalidDisplayPosition');
  if (offsets) {
    let previous;
    for (const row of offsets) {
      visit?.('offset');
      if (
        !row ||
        !Number.isSafeInteger(row.at) ||
        !Number.isSafeInteger(row.source) ||
        row.at < 0 ||
        row.source < row.at ||
        row.source > 0xffffffff ||
        (previous && (row.at <= previous.at || row.source - row.at < previous.source - previous.at))
      )
        throw new RangeError('InvalidDisplayPosition');
      previous = row;
    }
    if (!offsets.length || offsets[0].at !== 0 || offsets[0].source !== 0)
      throw new RangeError('InvalidDisplayPosition');
  }
  let index = 0,
    end = 0;
  const boundary = (unit) => {
    if (!offsets) return unit;
    while (index + 1 < offsets.length && offsets[index + 1].at <= unit) {
      index++;
      visit?.('advance');
    }
    const mapped = sourceBoundary(unit, offsets[index]);
    if (!Number.isSafeInteger(mapped) || mapped > 0xffffffff)
      throw new RangeError('InvalidDisplayPosition');
    return mapped;
  };
  return changes.map((change) => {
    visit?.('change');
    if (
      !change ||
      !Number.isSafeInteger(change.startUnit) ||
      !Number.isSafeInteger(change.endUnit) ||
      change.startUnit < end ||
      change.endUnit < change.startUnit ||
      change.endUnit > 0xffffffff
    )
      throw new RangeError('InvalidDisplayPosition');
    end = change.endUnit;
    const startUnit = boundary(change.startUnit),
      endUnit = boundary(change.endUnit);
    if (endUnit - startUnit !== change.endUnit - change.startUnit)
      throw new RangeError('ProtectedAnchorRange');
    return { ...change, startUnit, endUnit };
  });
}

/** Exact raw boundary -> visible boundary; never maps inside protected anchors. */
export function sourceDisplayPosition(unit, offsets, displayLength) {
  return sourceDisplayPositions([unit], offsets, displayLength)[0];
}

/** Sorted raw boundaries share one validated, monotonically advancing cursor.
 * O(offsets + units); no per-object rescans of a paragraph's control anchors. */
export function sourceDisplayPositions(units, offsets, displayLength) {
  const invalid = () => {
    throw new RangeError('InvalidSourceDisplayPosition');
  };
  if (
    !Array.isArray(units) ||
    !Number.isInteger(displayLength) ||
    displayLength < 0 ||
    !Array.isArray(offsets) ||
    offsets.length === 0
  )
    invalid();
  let previous;
  for (const row of offsets) {
    if (
      !row ||
      !Number.isInteger(row.at) ||
      !Number.isInteger(row.source) ||
      row.at < 0 ||
      row.source < 0 ||
      (previous && (row.at <= previous.at || row.source <= previous.source))
    )
      invalid();
    previous = row;
  }
  if (offsets[0].at !== 0 || offsets[0].source !== 0) invalid();
  let index = 0,
    last = -1;
  return units.map((unit) => {
    if (!Number.isInteger(unit) || unit < 0 || unit < last) invalid();
    last = unit;
    while (index + 1 < offsets.length && offsets[index + 1].source <= unit) index++;
    const row = offsets[index],
      next = offsets[index + 1];
    const result = row.at + unit - row.source;
    if (result > displayLength || (next && result >= next.at && unit < next.source)) invalid();
    return result;
  });
}
