/** The word that holds this unit or ends at it, or null between words. */
export function wordSelectionRange(text: string, unit: number): [start: number, end: number] | null;
/** The same word in a paragraph of the display content, whatever field marks stand beside it. */
export function wordAround(
  paragraph: { readonly text: string; readonly sourceOffsets?: unknown },
  unit: number,
): [start: number, end: number] | null;
