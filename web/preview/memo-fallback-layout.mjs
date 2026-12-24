import { layoutTableContent } from './table-flow.mjs';
import { selectMemoPane } from './memo-pane-content.mjs';
import { attachMemoPane } from './memo-pane-layout.mjs';
import { TEXT_LEFT } from './row-geometry.mjs';

// A failed annotation projection must retain the original full fallback, not
// return a body-only view with missing memo text.
export function layoutMemoFallback(content, width, measure, maxRows = 20000) {
  const original = (error) => ({
    ...layoutTableContent(content, width, measure, maxRows),
    ...(error ? { memoPaneError: error } : {}),
  });
  const selection = selectMemoPane(content);
  if (selection.state !== 'selected') return original(selection.error);
  if (!selection.groups.length) return original();
  const body = layoutTableContent(selection.content, width, measure, maxRows);
  const annotated = attachMemoPane(body, selection, measure, {
    bodyWidth: width + TEXT_LEFT,
    maxRows,
  });
  return annotated.state === 'unavailable' ? original(annotated.error) : annotated;
}
