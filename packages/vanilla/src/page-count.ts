export interface NumberedPage {
  readonly ordinal: number;
  readonly number?: number;
  readonly section?: number;
}

/** The number of a page that prints none, counted from the starts of the sections before it. */
export function countedPage(
  content: unknown,
  pages: readonly NumberedPage[],
  page: NumberedPage,
): number {
  const { sectionSources, hwpxPageNumberSource } = content as {
    sectionSources?: { section: number; page_start?: number }[];
    hwpxPageNumberSource?: { sections?: { section: number; startPage?: number }[] } | null;
  };
  const starts = new Map([
    ...(sectionSources ?? []).map((row) => [row.section, row.page_start] as const),
    ...(hwpxPageNumberSource?.sections ?? []).map((row) => [row.section, row.startPage] as const),
  ]);
  let number = 0,
    before: number | null = null;
  for (const one of pages) {
    const section = one.section ?? 0;
    const start = section === before ? 0 : starts.get(section);
    number = start || number + 1;
    before = section;
    if (one === page) break;
  }
  return number;
}
