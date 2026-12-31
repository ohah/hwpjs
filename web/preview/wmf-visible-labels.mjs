// Text that precedes another drawing operation may be covered. Leave the
// bitmap alone and check each earlier label against its final pixels.
const LETTER_LIMIT = 4096;

function shadow(first, next) {
  if (
    !first ||
    first.color === next.color ||
    first.font !== next.font ||
    first.stretch !== next.stretch
  )
    return false;
  const a = first.run,
    b = next.run;
  const dx = a.matrix[4] - b.matrix[4],
    dy = a.matrix[5] - b.matrix[5];
  return (
    dx > 0 &&
    dy > 0 &&
    Math.max(dx, dy) < b.height * 0.15 &&
    a.width === b.width &&
    a.height === b.height &&
    a.letters.length === b.letters.length &&
    a.letters.every(
      ({ text, width }, i) => text === b.letters[i].text && width === b.letters[i].width,
    )
  );
}

function visible({ run, color, font, stretch }, mask, pixels, stride, rect) {
  const { x, y, w, h } = rect;
  const left = run.matrix[4] - x,
    baseline = run.matrix[5] - y + run.height * 0.86;
  mask.clearRect(0, 0, w, h);
  mask.textBaseline = 'alphabetic';
  mask.font = font;
  for (const item of run.letters) {
    mask.save();
    mask.translate(left + item.x, baseline);
    if (stretch !== 1) mask.scale(stretch, 1);
    mask.fillText(item.text, 0, 0);
    mask.restore();
  }
  const ink = mask.getImageData(0, 0, w, h).data;
  let strokes = 0,
    changed = 0;
  for (const item of run.letters) {
    if (!item.text.trim()) continue;
    const start = Math.max(0, Math.round(left + item.x)),
      end = Math.min(w, Math.round(left + item.x + item.width));
    let foreground = false,
      background = false;
    for (let j = 0; j < h; j++) {
      for (let i = start; i < end; i++) {
        const alpha = ink[(j * w + i) * 4 + 3];
        const at = ((j + y) * stride + x + i) * 4;
        const delta = Math.max(
          Math.abs(pixels[at] - (color & 255)),
          Math.abs(pixels[at + 1] - ((color >>> 8) & 255)),
          Math.abs(pixels[at + 2] - (color >>> 16)),
          255 - pixels[at + 3],
        );
        if (alpha < 5 && delta > 30) background = true;
        if (alpha < 128) continue;
        // The uncovered part of an antialiased pixel can have any colour.
        // Allow eight levels for differences between Canvas rasterizers.
        strokes++;
        if (delta > 255 - alpha + 8) changed++;
        else foreground = true;
      }
    }
    if (!foreground || !background) return false;
  }
  // Isolated edge pixels may round differently. A missing letter fails above.
  return strokes > 0 && changed <= strokes * 0.02;
}

function survivingLabels(bitmap, createSurface, candidates, latest, room) {
  const { width, height } = bitmap;
  const pending = [];
  let budget = 4 * width * height,
    maxW = 0,
    maxH = 0;
  for (const [key, entry] of candidates) {
    if (latest.has(key)) continue;
    const { run } = entry;
    const left = run.matrix[4],
      top = run.matrix[5],
      x = Math.floor(left),
      y = Math.floor(top);
    const w = Math.ceil(left + run.width) - x,
      h = Math.ceil(top + run.height) - y;
    if (w * h > budget) continue;
    budget -= w * h;
    maxW = Math.max(maxW, w);
    maxH = Math.max(maxH, h);
    pending.push({ entry, rect: { x, y, w, h } });
  }
  if (!pending.length) return [];
  const source = createSurface(width, height).getContext('2d', { willReadFrequently: true });
  source.drawImage(bitmap, 0, 0);
  const pixels = source.getImageData(0, 0, width, height).data;
  const mask = createSurface(maxW, maxH).getContext('2d', { willReadFrequently: true });
  const result = [];
  for (const { entry, rect } of pending) {
    if (entry.run.letters.length > room || !visible(entry, mask, pixels, width, rect)) continue;
    room -= entry.run.letters.length;
    result.push(entry.run);
  }
  return result;
}

export function createMetafileLabels() {
  const latest = new Map(),
    candidates = new Map();
  let count = 0,
    reserved = 0,
    last;
  function barrier() {
    last = undefined;
    for (const [key, entry] of latest) {
      const total =
        reserved + entry.run.letters.length - (candidates.get(key)?.run.letters.length ?? 0);
      if (total > LETTER_LIMIT) continue;
      candidates.set(key, entry);
      reserved = total;
    }
    latest.clear();
    count = 0;
  }
  return {
    barrier,
    accepts(length) {
      return length <= LETTER_LIMIT;
    },
    clear() {
      last = undefined;
      latest.clear();
      candidates.clear();
      count = reserved = 0;
    },
    add(run, color, font, stretch) {
      const key = run.matrix[4] + ',' + run.matrix[5];
      const entry = { key, run, color, font, stretch };
      const prior = shadow(last, entry) ? last : null;
      const total =
        count +
        run.letters.length -
        (prior?.run.letters.length ?? 0) -
        (latest.get(key)?.run.letters.length ?? 0);
      if (total > LETTER_LIMIT) return;
      if (prior) latest.delete(prior.key);
      latest.set(key, entry);
      last = entry;
      count = total;
    },
    finish(bitmap, createSurface) {
      const tail = [...latest.values()].map(({ run }) => run);
      if (!candidates.size || count >= LETTER_LIMIT) return tail;
      try {
        return [
          ...survivingLabels(bitmap, createSurface, candidates, latest, LETTER_LIMIT - count),
          ...tail,
        ];
      } catch {
        // A surface without pixel readback can still display the original image.
        return tail;
      }
    },
  };
}
