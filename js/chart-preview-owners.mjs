import { hasOleSourceFrame } from './ole-source-frame.mjs';
const key = (section, wrapper) => `${section}:${wrapper}`;
export function chartPreviewOwners(content) {
  const result = new Map(),
    targets = new Map(),
    paragraphs = new Map();
  for (const target of content?.chartTargets ?? []) {
    if (!target || target.error_name) continue;
    const id = key(target.section, target.wrapper);
    targets.set(id, targets.has(id) ? null : target);
  }
  for (const paragraph of content?.paragraphs ?? []) {
    if (!paragraph) continue;
    const id = key(paragraph.section, paragraph.paragraph);
    paragraphs.set(id, paragraphs.has(id) ? null : paragraph);
  }
  for (const ole of content?.oles ?? []) {
    if (
      ole?.state !== 'located' ||
      ole.error ||
      ole.sourceError ||
      ole.representation !== 'chart-alternative' ||
      !hasOleSourceFrame(ole.source) ||
      !Number.isSafeInteger(ole.chartWrapper)
    )
      continue;
    const id = key(ole.section, ole.chartWrapper),
      target = targets.get(id),
      paragraph = paragraphs.get(key(ole.section, ole.paragraph));
    const joined =
      target &&
      paragraph &&
      !paragraph.clipped &&
      target.paragraph === ole.paragraph &&
      target.anchorUnit === ole.anchorUnit &&
      Number.isSafeInteger(ole.anchorUnit) &&
      ole.anchorUnit >= 0 &&
      paragraph.text?.[ole.anchorUnit] === '\ufffc';
    result.set(id, result.has(id) ? null : joined ? ole : null);
  }
  return result;
}
