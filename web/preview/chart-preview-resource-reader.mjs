import { chartPreviewOwners } from '../../js/chart-preview-owners.mjs';
import { chartDisplayMatchesOle, sameChartSourceFrame } from './chart-source-frame.mjs';
export { chartPreviewOwners };
const key = (section, wrapper) => `${section}:${wrapper}`;

/** A temporary preview lease, not a document/data/geometry authority. */
export function compatibleChartPreviewKeys(before, after) {
  const old = chartPreviewOwners(before),
    next = chartPreviewOwners(after),
    result = new Set();
  for (const [id, current] of next) {
    const previous = old.get(id);
    if (
      previous &&
      current &&
      previous.oleNode === current.oleNode &&
      typeof current.source.binary_item_id === 'string' &&
      current.source.binary_item_id.length > 0 &&
      previous.source.binary_item_id === current.source.binary_item_id &&
      sameChartSourceFrame(previous.source, current.source)
    )
      result.add(id);
  }
  return result;
}

/** Only paint/layout consumes provisional values; get()/editing still sees null. */
export function createChartPreviewResourceReader(
  content,
  resources,
  { allowProvisional = true } = {},
) {
  const current = chartPreviewOwners(content),
    projected = new WeakMap();
  return (section, wrapper) => {
    const entry = resources.status(section, wrapper);
    if (!allowProvisional || !entry || entry.value || entry.error || !entry.previewValue)
      return entry;
    const ole = current.get(key(section, wrapper));
    if (!ole || !chartDisplayMatchesOle(entry.previewValue, ole)) return entry;
    let preview = projected.get(entry);
    if (!preview) {
      preview = { ...entry, value: entry.previewValue, provisional: true };
      projected.set(entry, preview);
    }
    return preview;
  };
}
