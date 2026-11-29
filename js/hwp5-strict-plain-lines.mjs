// Pure geometry/coverage preparation. No measurement authority or save token.
import { hwp5LineSpacing } from '../web/preview/hwp5-line-spacing.mjs';

function measuredText(p, from, to, measure) {
  let text = '';
  for (let i = from; i < to; i += 4096)
    text += String.fromCharCode(...p.raw.slice(i, Math.min(to, i + 4096)));
  const m = measure(text, p);
  if (
    !m ||
    ![m.width, m.ascent, m.descent].every(Number.isFinite) ||
    m.width < 0 ||
    m.ascent <= 0 ||
    m.descent < 0
  )
    throw Error('MissingActualFontMetrics');
  return m;
}

function fitRuns(p, runs, from, to, measure) {
  let width = 0,
    ascent = 0,
    descent = 0,
    pictureHeight = 0;
  for (const run of runs) {
    if (run.picture) {
      width += run.picture.width;
      pictureHeight = Math.max(pictureHeight, run.picture.height);
    } else {
      const m = measuredText(p, Math.max(from, run.start), Math.min(to, run.end), measure);
      width += m.width * 75;
      ascent = Math.max(ascent, m.ascent);
      descent = Math.max(descent, m.descent);
    }
  }
  if (ascent === 0) ({ ascent, descent } = measuredText(p, from, from, measure));
  return { width, ascent, descent, pictureHeight };
}

function wordScript(p, code) {
  if (code >= 0xac00 && code <= 0xd7a3) return p.hangul_word_wrap ? 2 : 0;
  return p.latin_word_wrap && code > 32 && code <= 126 ? 1 : 0;
}

function* wrappedRuns(p, runs, start, end, width, measure) {
  const whole = fitRuns(p, runs, start, end, measure);
  if (Math.ceil(whole.width) <= width) {
    yield { start, end, ...whole };
    return;
  }
  let left = start,
    leftRun = 0,
    advance = 0,
    boundary,
    previousScript = 0;
  function takeLine(unit, index, stop, consumed) {
    const line = {
      start: left,
      end: unit,
      ...fitRuns(p, runs.slice(leftRun, stop), left, unit, measure),
    };
    left = unit;
    leftRun = index;
    advance -= consumed;
    boundary = undefined;
    return line;
  }
  const wordWrap = p.latin_word_wrap || p.hangul_word_wrap;
  const widths = new Map();
  for (const [index, run] of runs.entries()) {
    for (let unit = run.start; unit < run.end; unit += run.picture ? 8 : 1) {
      const code = p.raw[unit];
      let ink = run.picture?.width;
      if (ink === undefined) {
        if (!widths.has(code))
          widths.set(code, measuredText(p, unit, unit + 1, measure).width * 75);
        ink = widths.get(code);
      }
      if (Math.ceil(ink) > width) throw Error('StrictLayoutNeedsWrapOrLargerLineBox');
      const stop = unit === run.start ? index : index + 1;
      if (wordWrap) {
        const script = run.picture ? 0 : wordScript(p, code);
        if (code !== 32 && (script !== previousScript || script === 0))
          boundary = { unit, index, stop, advance };
        previousScript = script;
      }
      if (unit > left && Math.ceil(advance + ink) > width) {
        if (boundary && boundary.unit > left)
          yield takeLine(boundary.unit, boundary.index, boundary.stop, boundary.advance);
        if (unit > left && Math.ceil(advance + ink) > width)
          yield takeLine(unit, index, stop, advance);
      }
      advance += ink;
    }
  }
  yield { start: left, end, ...fitRuns(p, runs.slice(leftRun), left, end, measure) };
}

export function prepareStrictPlainLines(snapshot, measure) {
  const version = snapshot?.version;
  if (
    snapshot?.schema !== 1 ||
    !Number.isSafeInteger(version) ||
    version < 0x05000107 ||
    (version >= 0x05010000 && version !== 0x05010001 && version !== 0x05010100)
  )
    throw Error('UnsupportedLayoutWriteVersion');
  if (
    ![snapshot.width, snapshot.height].every(
      (n) => Number.isSafeInteger(n) && n > 0 && n <= 0x7fffffff,
    )
  )
    throw Error('UnsupportedStrictPage');
  if (
    !Array.isArray(snapshot.paragraphs) ||
    !snapshot.paragraphs.length ||
    snapshot.paragraphs.length > 65535
  )
    throw Error('UnsupportedStrictBody');
  const lines = [];
  let y = 0,
    pageStart = true,
    units = 0;
  for (const [paragraph, p] of snapshot.paragraphs.entries()) {
    if (p.page_break_before === true) {
      y = 0;
      pageStart = true;
    }
    if (
      !Array.isArray(p.raw) ||
      !p.raw.length ||
      p.raw.at(-1) !== 13 ||
      !p.raw.every((u) => Number.isInteger(u) && u >= 0 && u <= 65535)
    )
      throw Error('InvalidStrictText');
    units += p.raw.length;
    if (units > 4 * 1024 * 1024) throw Error('LayoutLimitExceeded');
    if (
      !Number.isInteger(p.size) ||
      p.size <= 0 ||
      p.size > 72000 ||
      !Number.isInteger(p.spacing_percent) ||
      p.spacing_percent < 0 ||
      p.spacing_percent > 1000 ||
      typeof p.font !== 'string' ||
      !p.font ||
      typeof p.bold !== 'boolean' ||
      typeof p.italic !== 'boolean'
    )
      throw Error('UnsupportedStrictCharacterStyle');
    const spacing = p.spacing_absolute;
    if (
      spacing != null &&
      (!Number.isInteger(spacing.kind) ||
        spacing.kind < 1 ||
        spacing.kind > 3 ||
        !Number.isInteger(spacing.value) ||
        spacing.value < 0 ||
        spacing.value > 0x7fffffff ||
        spacing.value % 2 !== 0)
    )
      throw Error('UnsupportedStrictParagraphStyle');
    let visible = 0;
    if (p.raw[0] === 2) {
      if (
        paragraph !== 0 ||
        p.raw.length < 17 ||
        p.raw[7] !== 2 ||
        p.raw[8] !== 2 ||
        p.raw[15] !== 2 ||
        p.raw[1] !== 0x6364 ||
        p.raw[2] !== 0x7365 ||
        p.raw[9] !== 0x6c64 ||
        p.raw[10] !== 0x636f
      )
        throw Error('UnsupportedStrictBody');
      visible = 16;
    }
    // Native supplies sorted raw owners. The browser measures text around each
    // anchor while preserving source coordinates for the emitted line cache.
    const pictures = p.inline_pictures ?? [];
    if (!Array.isArray(pictures) || pictures.length > Math.floor(p.raw.length / 8))
      throw Error('InvalidStrictPictureGeometry');
    let pictureIndex = 0;
    let start = 0;
    for (;;) {
      let end = visible;
      let textStart = visible;
      const runs = [];
      while (end < p.raw.length - 1 && p.raw[end] !== 10) {
        const u = p.raw[end];
        if (u === 11) {
          const picture = pictures[pictureIndex++];
          if (
            !picture ||
            picture.unit !== end ||
            ![picture.width, picture.height].every(
              (value) => Number.isSafeInteger(value) && value > 0 && value <= 0x7fffffff,
            ) ||
            end + 8 >= p.raw.length ||
            p.raw[end + 1] !== 0x6f20 ||
            p.raw[end + 2] !== 0x6773 ||
            p.raw[end + 7] !== 11 ||
            p.raw.slice(end + 3, end + 7).some((part) => part !== 0)
          )
            throw Error('InvalidStrictPictureGeometry');
          if (textStart < end) runs.push({ start: textStart, end });
          runs.push({ start: end, end: end + 8, picture });
          end += 8;
          textStart = end;
        } else {
          if (!((u >= 32 && u <= 126) || (u >= 0xac00 && u <= 0xd7a3)))
            throw Error('UnsupportedStrictScript');
          end++;
        }
      }
      if (textStart < end) runs.push({ start: textStart, end });
      for (const {
        start: pieceStart,
        end: pieceEnd,
        width,
        ascent,
        descent,
        pictureHeight,
      } of wrappedRuns(p, runs, visible, end, snapshot.width, measure)) {
        const height = Math.max(p.size, Math.ceil((ascent + descent) * 75), pictureHeight);
        const baseline = Math.round(ascent * 75);
        const plainAdvance = Math.floor((p.size * p.spacing_percent + 50) / 100);
        const advance = spacing
          ? hwp5LineSpacing(spacing.kind, spacing.value, height)?.advance
          : pictureHeight
            ? hwp5LineSpacing(0, p.spacing_percent, height, { basisHeight: p.size })?.advance
            : plainAdvance;
        const shortTextLine =
          pictures.length === 0 && (spacing?.kind === 1 || p.spacing_percent < 100);
        if (
          advance == null ||
          (advance === 0 && (spacing != null || p.spacing_percent !== 0)) ||
          Math.ceil(width) > snapshot.width ||
          (!spacing &&
            pictureHeight > 0 &&
            (p.spacing_percent < 100 || height > Math.max(pictureHeight, plainAdvance))) ||
          (height > advance && !shortTextLine) ||
          baseline > height
        )
          throw Error('StrictLayoutNeedsWrapOrLargerLineBox');
        const pageExtent = Math.max(height, advance);
        if (pageExtent > snapshot.height) throw Error('StrictLayoutPageOverflow');
        if (y + pageExtent > snapshot.height) {
          y = 0;
          pageStart = true;
        }
        if (lines.length >= 262144) throw Error('LayoutLimitExceeded');
        lines.push({
          paragraph,
          segment: {
            start: pieceStart === visible ? start : pieceStart,
            y,
            height,
            text_height: p.size,
            baseline,
            spacing: advance - height,
            x: 0,
            width: snapshot.width,
            flags:
              (1 << 17) | (1 << 18) | (pageStart ? 3 : 0) | (pieceEnd === pieceStart ? 1 << 16 : 0),
          },
        });
        y += advance;
        pageStart = false;
      }
      if (end === p.raw.length - 1) break;
      visible = end + 1;
      start = visible;
    }
    if (pictureIndex !== pictures.length) throw Error('InvalidStrictPictureGeometry');
  }
  return lines;
}
