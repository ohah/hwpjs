import type {
  Bookmark,
  CrossReferenceInsertValues,
  HeadlessEditor,
  ReferenceSources,
} from '@hwpjs/core';

import { findContents, outlineLevel } from './contents-tool.ts';

export type ReferencePlace = Omit<Bookmark, 'name'>;
export type ReferenceContent = NonNullable<CrossReferenceInsertValues['content']>;
interface Row {
  readonly section: number;
  readonly paragraph: number;
  readonly text: string;
  readonly numberingLabel?: { readonly text?: string } | null;
  readonly paragraphShape?: Parameters<typeof outlineLevel>[0]['paragraphShape'];
  readonly automaticNumbers?: readonly { readonly source?: { values?: { num?: number } } }[];
}
export interface ReferenceTarget extends ReferencePlace {
  readonly kind: CrossReferenceInsertValues['object'];
  readonly id?: number;
  readonly name?: string;
}
type From = Omit<ReferencePlace, 'unit'>;
export const visibleText = (text: string) =>
  text
    .replace(/[\ufffc\ufffb]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/** What cross references can be about, and the text that they show. */
export function createReferenceTargets(options: {
  editor: HeadlessEditor;
  placePage(place: ReferencePlace): number | null | undefined;
}) {
  const { editor } = options;
  const rows = () =>
    (editor.getEditorState().content as { paragraphs?: readonly Row[] } | undefined)?.paragraphs ??
    [];
  const rowOf = ({ section, paragraph }: From) =>
    rows().find((row) => row.section === section && row.paragraph === paragraph);
  const numberOf = (target: ReferenceTarget) =>
    target.kind === 'footnote' || target.kind === 'endnote'
      ? target.id
      : rowOf(target)?.automaticNumbers?.[0]?.source?.values?.num;

  /** The headings of the document, without the lines of its table of contents. */
  function outline() {
    const listed = new Set(findContents(rows()));
    return rows().filter((row) => !listed.has(row) && outlineLevel(row) && visibleText(row.text));
  }

  return {
    rowOf,
    numberOf,
    outline,
    /** The first paragraph of a section. */
    first(section: number): ReferencePlace | null {
      const row = rows().find((one) => one.section === section);
      return row ? { section, paragraph: row.paragraph, unit: 0 } : null;
    },
    async read() {
      const sources = (await editor.readResource(
        { kind: 'reference-sources' },
        { token: editor.getEditorState().token },
      )) as unknown as ReferenceSources;
      const bookmarks = await editor.listBookmarks();
      const ids = new Map(
        sources.styles.map((row) => [`${row.section}:${row.paragraph}`, row.id] as const),
      );
      const targets: ReferenceTarget[] = [
        ...sources.targets.map((row) => ({ ...row, unit: 0 })),
        ...outline().map(({ section, paragraph }) => ({
          section,
          paragraph,
          unit: 0,
          kind: 'outline' as const,
          id: ids.get(`${section}:${paragraph}`),
        })),
        ...bookmarks.map((row) => ({ ...row, kind: 'bookmark' as const })),
      ];
      return { targets, references: sources.references, formulas: sources.formulas };
    },
    /** What a reference at that place shows, or null when the target cannot say it. */
    shown(target: ReferenceTarget, what: ReferenceContent, from: From): string | null {
      if (what === 'page') {
        const page = options.placePage(target);
        return page ? String(page) : null;
      }
      if (what === 'number' && target.kind === 'outline')
        return rowOf(target)?.numberingLabel?.text?.replace(/\.$/, '') || null;
      if (what === 'number') {
        const number = numberOf(target);
        return target.kind === 'bookmark' ? target.name! : number ? String(number) : null;
      }
      if (what === 'position') {
        const above =
          target.section < from.section ||
          (target.section === from.section && target.paragraph <= from.paragraph);
        return above ? '위' : '아래';
      }
      return visibleText(rowOf(target)?.text.slice(target.unit) ?? '').slice(0, 200) || null;
    },
  };
}
export type ReferenceTargets = ReturnType<typeof createReferenceTargets>;

const objects = ['table', 'picture', 'equation', 'footnote', 'endnote', 'outline', 'bookmark'];
const contents = ['page', 'number', 'text', 'position'] as const;
/** The target that a saved command names: `?#12;0;1;0;` or `?name;6;0;0;`. */
export function commandTarget(
  command: string,
  targets: readonly ReferenceTarget[],
): { readonly target: ReferenceTarget; readonly content: ReferenceContent } | null {
  const parts = /^\?([^;]+);(\d);(\d);/.exec(command);
  const kind = parts && objects[Number(parts[2])];
  const content = parts && contents[Number(parts[3])];
  if (!kind || !content) return null;
  const named = kind === 'bookmark' ? parts[1] : null;
  const id = parts[1].startsWith('#') ? Number(parts[1].slice(1)) : NaN;
  const target = targets.find(
    (one) => one.kind === kind && (named === null ? one.id === id : one.name === named),
  );
  return target ? { target, content } : null;
}
