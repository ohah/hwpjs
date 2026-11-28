import type { CanvasPageGeometry } from './page-geometry.ts';

type Paper = CanvasPageGeometry['paper'];
type Page = { readonly paper?: Paper } | undefined;

export type PageVisibilityIndex = Readonly<{
  papers: readonly Paper[];
  verticallyOrdered: boolean;
}>;

/** Validate paper bounds once per layout. The renderer replaces the pages when it lays out again. */
export function indexPageVisibility(pages: readonly Page[]): PageVisibilityIndex | null {
  const papers: Paper[] = [];
  let previousTop = -Infinity;
  let previousBottom = -Infinity;
  let verticallyOrdered = true;
  for (const page of pages) {
    const paper = page?.paper;
    if (!paper) return null;
    const bottom = paper.y + paper.height;
    if (
      ![paper.x, paper.y, paper.width, paper.height, paper.x + paper.width, bottom].every(
        Number.isFinite,
      ) ||
      paper.width <= 0 ||
      paper.height <= 0
    )
      return null;
    if (paper.y < previousTop || bottom < previousBottom) verticallyOrdered = false;
    previousTop = paper.y;
    previousBottom = bottom;
    papers.push(paper);
  }
  return { papers, verticallyOrdered };
}

/** First paper with positive intersection on both viewport axes, in original layout order. */
export function firstVisiblePage(
  index: PageVisibilityIndex,
  left: number,
  top: number,
  right: number,
  bottom: number,
): number | null {
  const { papers, verticallyOrdered } = index;
  let first = 0;
  if (verticallyOrdered) {
    let end = papers.length;
    while (first < end) {
      const mid = first + Math.floor((end - first) / 2);
      const paper = papers[mid]!;
      if (paper.y + paper.height <= top) first = mid + 1;
      else end = mid;
    }
  }
  for (let i = first; i < papers.length; i++) {
    const paper = papers[i]!;
    if (verticallyOrdered && paper.y >= bottom) break;
    if (
      paper.y < bottom &&
      paper.y + paper.height > top &&
      paper.x < right &&
      paper.x + paper.width > left
    )
      return i + 1;
  }
  return null;
}
