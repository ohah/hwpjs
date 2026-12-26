import type { HeadlessEditor } from '@hwpjs/core';
import { standsApart } from '../../../packages/core/src/commands/text-owner.ts';
import type { BodyPlace } from '../../../packages/vanilla/src/new-drawing.ts';
import type { ActionAvailability, DemoCommand } from './shell-contract.ts';
// @ts-ignore Shared canonical display ownership; no new reference authority.
import { paragraphSelectionOwner } from '../../../web/preview/paragraph-selection.mjs';

/**
 * 커서 자리에 개체를 넣는 명령입니다. 글을 블록으로 고른 채 부르면 블록을 풀고 그 끝에 넣습니다.
 * 고른 글은 지우지 않습니다.
 */
export const blockInsertionCommands: ReadonlySet<DemoCommand> = new Set<DemoCommand>([
  'insert-image',
  'insert-table',
  'insert-chart',
  'insert-equation',
  'insert-shape',
  'insert-footnote',
  'insert-endnote',
  'insert-document',
]);

export interface BlockInsertionHost {
  getTextSelection?(): { anchor: BodyPlace; focus: BodyPlace } | null;
  /** Closes the selected text at its later end. */
  closeTextSelection?(atStart?: boolean): boolean;
}
interface Row {
  readonly section: number;
  readonly paragraph: number;
  readonly editable?: boolean;
  readonly clipped?: boolean;
}

/** The paragraph where a selected block ends. Null when only a caret is there. */
export function blockEndRow(
  state: Pick<ReturnType<HeadlessEditor['getEditorState']>, 'status' | 'content'>,
  points: ReturnType<NonNullable<BlockInsertionHost['getTextSelection']>> | undefined,
): Row | null {
  if (state.status !== 'ready' || !points) return null;
  const { anchor, focus } = points;
  if (anchor.section !== focus.section) return null;
  if (anchor.paragraph === focus.paragraph && anchor.unit === focus.unit) return null;
  const paragraph = Math.max(anchor.paragraph, focus.paragraph);
  const content = state.content as { readOnly?: boolean; paragraphs?: readonly Row[] } | undefined;
  if (content?.readOnly) return null;
  const row = content?.paragraphs?.find(
    (item) => item.section === focus.section && item.paragraph === paragraph,
  );
  return row?.editable && !row.clipped ? row : null;
}

/** A block does not turn these commands off. The place itself is checked once the block is closed. */
export function blockInsertionPresentation(
  command: DemoCommand,
  base: ActionAvailability | undefined,
  row: Row | null,
): ActionAvailability | undefined {
  if (!row || !base || base.enabled || !blockInsertionCommands.has(command)) return base;
  const owner: string = paragraphSelectionOwner(row) ?? '';
  if (!owner) return base;
  const place = { section: row.section, owner };
  if ((command === 'insert-footnote' || command === 'insert-endnote') && standsApart(place))
    return base;
  if (command === 'insert-document' && /:(?:footnote|endnote|caption):/.test(owner)) return base;
  return { enabled: true, surfaceSelection: true };
}
