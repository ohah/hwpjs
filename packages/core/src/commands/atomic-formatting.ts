import {
  validateCharacterFormattingPatch,
  hasCharacterFormattingPatch,
  validateFormattingReset,
} from './character-formatting-patch.ts';
import type { FormattingPatch } from './formatting-patch.ts';
import { validateOriginalParagraphReference } from './original-paragraph-reference.ts';
import { currentParagraphReference } from './current-paragraph-reference.ts';
import { validateBorderPatch, validateBackgroundPatch } from './formatting-resource-intent.ts';
import type { SelectionTarget } from './commands.ts';
import type { EditorState } from '../state/editor-state.ts';
import { validateSelection } from './selection.ts';
// @ts-ignore Existing canonical display/source mapping.
import { sourceTextChange } from '../../../../web/preview/text-offsets.mjs';
// @ts-ignore Existing integer/range validators.
import { paragraphMarginArgs } from '../../../../js/paragraph-margin-args.mjs';
// @ts-ignore Existing spacing validator; Native owns format-specific units.
import { paragraphSpacingArgs } from '../../../../js/paragraph-spacing-args.mjs';
// @ts-ignore Existing shared alignment catalog.
import { paragraphAlignmentValue } from '../../../../web/preview/paragraph-alignments.mjs';
function object(v: unknown, allowed: readonly string[]): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw Error('InvalidFormattingPatch');
  if (Object.keys(v).some((k) => !allowed.includes(k))) throw Error('UnknownFormattingField');
  return v as Record<string, unknown>;
}
export function validateParagraphFormattingPatch(value: unknown): void {
  const root = object(value, ['paragraph']);
  if (!Object.hasOwn(root, 'paragraph')) throw Error('InvalidFormattingPatch');
  const p = object(root.paragraph, [
    'style',
    'bullet',
    'alignment',
    'margins',
    'spacing',
    'grid',
    'borderConnect',
    'tabs',
    'border',
    'background',
  ]);
  if (p.style !== undefined) {
    if (!Number.isSafeInteger(p.style) || (p.style as number) < 0)
      throw Error('InvalidStyleReference');
    // The style brings both of its shapes, so nothing else can change with it.
    if (Object.keys(p).some((key) => key !== 'style' && p[key] !== undefined))
      throw Error('ConflictingParagraphStyle');
  }
  if (p.bullet !== undefined) {
    const bullet = object(p.bullet, ['kind', 'id', 'level']);
    const level = bullet.level ?? 0;
    if (bullet.kind === 'none') {
      if (Object.hasOwn(bullet, 'id') || Object.hasOwn(bullet, 'level'))
        throw Error('InvalidParagraphBullet');
    } else if (
      !['existing', 'number', 'outline'].includes(bullet.kind as string) ||
      (bullet.kind === 'existing' && Object.hasOwn(bullet, 'level')) ||
      !Number.isInteger(level) ||
      (level as number) < 0 ||
      (level as number) > 6 ||
      !Number.isInteger(bullet.id) ||
      (bullet.id as number) < 0 ||
      (bullet.id as number) > 0xffffffff
    ) {
      throw Error('InvalidParagraphBullet');
    }
  }
  if (
    p.tabs !== undefined &&
    (!Number.isInteger(p.tabs) || (p.tabs as number) < 0 || (p.tabs as number) > 0xffffffff)
  )
    throw Error('InvalidTabReference');
  if (p.alignment !== undefined && paragraphAlignmentValue(p.alignment) === undefined)
    throw Error('InvalidParagraphAlignment');
  if (p.margins !== undefined) {
    const m = object(p.margins, ['left', 'right', 'indent', 'before', 'after']);
    if (Object.values(m).some((v) => v === null)) throw Error('InvalidParagraphMargins');
    paragraphMarginArgs(m);
  }
  if (p.spacing !== undefined) {
    const v = object(p.spacing, ['kind', 'value']);
    const kinds = {
      percent: 'PERCENT',
      fixed: 'FIXED',
      between: 'BETWEEN_LINES',
      at_least: 'AT_LEAST',
    };
    paragraphSpacingArgs(kinds[v.kind as keyof typeof kinds], v.value);
  }
  for (const key of ['grid', 'borderConnect'])
    if (p[key] !== undefined && typeof p[key] !== 'boolean') throw Error('InvalidParagraphFlags');
  if (p.border !== undefined) validateBorderPatch(p.border);
  if (p.background !== undefined) validateBackgroundPatch(p.background);
}
/** Existing paragraph-only validator remains unchanged for compatibility. */
export function validateFormattingPatch(value: unknown): void {
  const root = object(value, ['paragraph', 'character', 'reset']);
  if (!['paragraph', 'character', 'reset'].some((key) => Object.hasOwn(root, key)))
    throw Error('InvalidFormattingPatch');
  if (Object.hasOwn(root, 'paragraph'))
    validateParagraphFormattingPatch({ paragraph: root.paragraph });
  if (Object.hasOwn(root, 'character')) validateCharacterFormattingPatch(root.character);
  if (Object.hasOwn(root, 'reset')) {
    validateFormattingReset(root.reset);
    const patch = root as unknown as FormattingPatch;
    if (hasCharacterFormattingPatch(patch.character) || hasParagraphFormattingPatch(patch))
      throw Error('ConflictingFormattingReset');
  }
}
function hasParagraphFormattingPatch(patch: FormattingPatch): boolean {
  if (patch.paragraph?.style !== undefined) return true;
  const p = patch.paragraph;
  if (!p) return false;
  if (
    p.bullet !== undefined ||
    p.alignment !== undefined ||
    p.spacing !== undefined ||
    p.grid !== undefined ||
    p.borderConnect !== undefined ||
    p.tabs !== undefined ||
    p.background !== undefined
  )
    return true;
  if (p.border && validateBorderPatch(p.border)) return true;
  return !!p.margins && Object.values(p.margins).some((value) => value !== undefined);
}
export function formattingPatchNeedsCharacter(patch: FormattingPatch): boolean {
  return (
    !!(patch.reset && patch.reset.scope !== 'paragraph') ||
    hasCharacterFormattingPatch(patch.character)
  );
}

/** The same canonical ownership proof as existing formatting, without requiring
 * unrelated legacy setter capability. Native rechecks the actual owner/ref. */
export function atomicSelector(
  target: SelectionTarget,
  state: EditorState,
  write: boolean,
  character: boolean,
) {
  const row = validateSelection(target, state, write);
  if (character && target.startUnit === target.endUnit) throw Error('EmptyCharacterSelection');
  if (row.createdCell) throw Error('CreatedCellRequiresSurfacePort');
  let reference: unknown;
  if (
    target.format === 'hwp5' &&
    (row.currentReference as { kind?: unknown } | undefined)?.kind === 'generated'
  ) {
    reference = currentParagraphReference(
      row.currentReference,
      target.section,
      'UnsupportedFormattingReference',
    );
  } else {
    validateOriginalParagraphReference(target, row, 'UnsupportedFormattingReference');
  }
  let ranges: readonly { startUnit: number; endUnit: number }[] | undefined;
  if (character && target.startUnit !== target.endUnit) {
    const change = {
      section: target.section,
      paragraph: target.paragraph,
      startUnit: target.startUnit,
      endUnit: target.endUnit,
    };
    const mapped = target.format === 'hwp5' ? sourceTextChange(change, row.sourceOffsets) : change;
    ranges = [{ startUnit: mapped.startUnit, endUnit: mapped.endUnit }];
  }
  return {
    // Legacy Native kind names a current source slot, not the reference's kind.
    kind: 'original-paragraph',
    section: target.section,
    paragraph: target.paragraph,
    ...(reference === undefined ? {} : { reference }),
    ...(ranges ? { ranges } : {}),
  };
}
