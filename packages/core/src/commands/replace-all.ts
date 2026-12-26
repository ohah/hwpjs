import { utf8ByteLength } from '../internal/utf8-byte-length.ts';
import type { EditorState, StateToken } from '../state/editor-state.ts';
import type { SelectionTarget } from './commands.ts';
import { copyOwned, freezeDTO, ownObservation } from '../state/owned.ts';
import { textRows } from '../state/text-tools.ts';
import { createLiteralMatcher, validateLiteralQuery } from '../state/literal-matches.ts';
import { isWellFormedText } from '../state/text-scalar.ts';
import type { DocumentTextRange, TextMatchOptions } from '../state/text-matcher.ts';
import type { TextStretchEdit } from './text-stretches.ts';
import { validateToken, validateSelection, selectionMessage } from './selection.ts';
import { currentParagraphReference } from './current-paragraph-reference.ts';
// @ts-ignore Canonical display ownership, not a new owner issuer.
import { paragraphSelectionOwner } from '../../../../web/preview/paragraph-selection.mjs';
// @ts-ignore Shared monotone display/source mapper; no Native wire is produced.
import { sourceTextChanges } from '../../../../web/preview/text-offsets.mjs';

export const REPLACE_ALL_PLAN_LIMITS = Object.freeze({
  paragraphs: 100000,
  snapshotUnits: 2000000,
  queryUnits: 200000,
  replacementUnits: 4 * 1024 * 1024,
  matches: 4096,
  insertedUnits: 4 * 1024 * 1024,
  insertedBytes: 4 * 1024 * 1024,
  outputUnits: 4 * 1024 * 1024,
});
type Limits = { readonly [Key in keyof typeof REPLACE_ALL_PLAN_LIMITS]: number };
export interface ReplaceAllCapabilities {
  readonly available: boolean;
  readonly documentScope?: boolean;
  readonly reason?: string;
  readonly supportsNewlines: boolean;
}
export interface ReplaceAllPlanRequest {
  readonly schemaVersion: 1;
  readonly query: string;
  readonly replacement: string;
  /** Existing StateToken, including viewRevision; this is not a Native layout grant. */
  readonly layoutToken: StateToken;
  readonly stateVersion: number;
  /** For documents whose engine replaces in the whole text at once. */
  readonly match?: TextMatchOptions;
  /** Only this part changes, for the same documents. */
  readonly within?: DocumentTextRange;
  readonly limits?: Partial<Limits>;
}
export interface ReplaceAllPlannedEdit {
  readonly target: SelectionTarget;
  readonly source: Readonly<{
    section: number;
    paragraph: number;
    startUnit: number;
    endUnit: number;
    reference?: Readonly<Record<string, unknown>>;
  }>;
  /** Display slice; Native must independently verify the corresponding raw slice. */
  readonly expectedOriginal: string;
  readonly replacement: string;
}
export interface ReplaceAllPlan {
  readonly schemaVersion: 1;
  readonly executionAuthority: false;
  readonly status: 'known-no-op' | 'requires-native-preflight';
  readonly scope: 'complete-current-paragraph-snapshot';
  readonly layoutToken: StateToken;
  readonly stateVersion: number;
  readonly nativeHistoryRevision: number | null;
  readonly format: 'hwp5' | 'hwpx';
  readonly query: string;
  readonly replacement: string;
  readonly newlinePolicy: 'literal-preserved-native-adapter-policy-required';
  readonly matchCount: number;
  readonly edits: readonly ReplaceAllPlannedEdit[];
  readonly coverage: Readonly<{
    observedParagraphs: number;
    declaredParagraphs: number;
    sections: readonly Readonly<{ section: number; observedParagraphs: number }>[];
    owners: readonly Readonly<{ section: number; paragraph: number }>[];
    nativeVerified: false;
    requirements: readonly string[];
  }>;
  readonly totals: Readonly<{
    snapshotUnits: number;
    matchedUnits: number;
    insertedUnits: number;
    insertedBytes: number;
    outputUnits: number;
  }>;
}
function record(value: unknown, keys: readonly string[], error: string) {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(value))
  )
    throw Error(error);
  if (Reflect.ownKeys(value).some((key) => typeof key !== 'string' || !keys.includes(key)))
    throw Error(error);
  return value as Record<string, unknown>;
}
function add(total: number, amount: number, limit: number) {
  if (!Number.isSafeInteger(amount) || amount < 0 || amount > limit - total)
    throw Error('ReplaceAllPlanLimitExceeded');
  return total + amount;
}
interface TextChange {
  readonly startUnit: number;
  readonly endUnit: number;
  readonly text: string;
}
type PlanBase = Pick<
  ReplaceAllPlanRequest,
  'query' | 'replacement' | 'layoutToken' | 'stateVersion'
>;
function admit(state: EditorState, request: Pick<PlanBase, 'layoutToken' | 'stateVersion'>) {
  const tokenKeys = Object.keys(state.token);
  const token = record(request.layoutToken, tokenKeys, 'InvalidReplaceAllLayoutToken');
  if (Reflect.ownKeys(token).length !== tokenKeys.length)
    throw Error('InvalidReplaceAllLayoutToken');
  validateToken(request.layoutToken, state, true);
  if (!Number.isSafeInteger(request.stateVersion) || request.stateVersion !== state.stateVersion)
    throw Error('StaleSearchSelection');
  if (state.status !== 'ready') throw Error('EditorNotReady');
  if (
    state.nativeHistoryRevision !== undefined &&
    (!Number.isSafeInteger(state.nativeHistoryRevision) ||
      state.nativeHistoryRevision < 0 ||
      state.nativeHistoryRevision > 0xffffffff)
  )
    throw Error('InvalidDocumentTextSnapshot');
}
/** Current rows with their changes. The caller admits the request first. */
function planRows(
  state: EditorState,
  request: PlanBase,
  limits: Record<string, number>,
  changesOf: (row: ReturnType<typeof textRows>[number]) => Iterable<TextChange>,
): ReplaceAllPlan {
  const content = state.content as Record<string, any>;
  if (!content || !['hwp5', 'hwpx'].includes(content.format))
    throw Error('InvalidDocumentTextSnapshot');
  if (
    (content.window !== undefined && content.window !== null) ||
    (content.limited !== undefined && content.limited !== false) ||
    !Number.isSafeInteger(content.totalParagraphs) ||
    content.totalParagraphs < 0 ||
    !Array.isArray(content.paragraphs) ||
    content.totalParagraphs !== content.paragraphs.length
  )
    throw Error('IncompleteReplaceAllSnapshot');
  add(0, content.paragraphs.length, limits.paragraphs);
  if (content.readOnly !== undefined && typeof content.readOnly !== 'boolean')
    throw Error('InvalidDocumentTextSnapshot');
  // Reuse canonical immutable observations (including their existing row lookup).
  // External mutable data is copied once, never cached as a current document.
  const observed = ownObservation(content)();
  const validationState = {
    ...state.token,
    token: state.token,
    content: observed,
  } as EditorState;
  const rows = textRows({ ...validationState, status: 'ready' } as EditorState);
  if (rows.length !== content.totalParagraphs) throw Error('IncompleteReplaceAllSnapshot');
  const sections = new Map<number, number>();
  let snapshotUnits = 0;
  for (const row of rows) {
    if (
      row.section > 0xffffffff ||
      row.paragraph > 0xffffffff ||
      (row.clipped !== undefined && row.clipped !== false)
    )
      throw Error('IncompleteReplaceAllSnapshot');
    if (!isWellFormedText(row.text)) throw Error('InvalidDocumentTextSnapshot');
    snapshotUnits = add(snapshotUnits, row.text.length, limits.snapshotUnits);
    sections.set(row.section, (sections.get(row.section) ?? 0) + 1);
  }
  const edits: ReplaceAllPlannedEdit[] = [];
  let matchCount = 0,
    matchedUnits = 0,
    insertedUnits = 0,
    insertedBytes = 0;
  for (const row of rows) {
    const ranges: { section: number; paragraph: number; startUnit: number; endUnit: number }[] = [];
    const texts: string[] = [];
    for (const { startUnit, endUnit, text } of changesOf(row)) {
      matchCount = add(matchCount, 1, limits.matches);
      matchedUnits = add(matchedUnits, endUnit - startUnit, limits.snapshotUnits);
      insertedUnits = add(insertedUnits, text.length, limits.insertedUnits);
      insertedBytes = add(insertedBytes, utf8ByteLength(text), limits.insertedBytes);
      ranges.push({ section: row.section, paragraph: row.paragraph, startUnit, endUnit });
      texts.push(text);
    }
    if (!ranges.length) continue;
    if (content.readOnly === true || (state.capabilities as any)?.readOnly === true)
      throw Error('ReadOnlyDocument');
    if (
      row.fieldReadOnlyReason ||
      row.textSourcePolicyError ||
      (row.fieldLabels !== undefined &&
        (!Array.isArray(row.fieldLabels) || row.fieldLabels.length)) ||
      (row.manualFormulaResults !== undefined &&
        (!Array.isArray(row.manualFormulaResults) || row.manualFormulaResults.length))
    )
      throw Error('UnsupportedReplaceAllFieldOwner');
    if (row.editable !== true) throw Error('SelectionNotEditable');
    const owner = paragraphSelectionOwner(row) ?? '';
    const target = (range: (typeof ranges)[number]): SelectionTarget => ({
      ...request.layoutToken,
      coordinateSpace: 'display',
      format: content.format,
      owner,
      ...range,
      affinity: 'forward',
    });
    // Once per matching row: canonical owner, editable/scalar and created-cell
    // admission plus the existing single mapping/reference contract.
    const first = selectionMessage(target(ranges[0]), validationState);
    const mapped = sourceTextChanges(
      ranges,
      content.format === 'hwp5' ? row.sourceOffsets : undefined,
    );
    if (first.startUnit !== mapped[0].startUnit || first.endUnit !== mapped[0].endUnit)
      throw Error('InvalidReplaceAllSourceMapping');
    const reference =
      content.format === 'hwp5'
        ? currentParagraphReference(
            row.currentReference,
            row.section,
            'UnsupportedReplaceAllReference',
          )
        : undefined;
    for (let i = 0; i < ranges.length; i++) {
      const selected = target(ranges[i]);
      if (i) validateSelection(selected, validationState, true);
      edits.push({
        target: selected,
        source: { ...mapped[i], ...(reference === undefined ? {} : { reference }) },
        expectedOriginal: row.text.slice(selected.startUnit, selected.endUnit),
        replacement: texts[i],
      });
    }
  }
  const outputUnits = add(snapshotUnits - matchedUnits, insertedUnits, limits.outputUnits);
  const noOp =
    matchCount === 0 || edits.every((edit) => edit.expectedOriginal === edit.replacement);
  return freezeDTO(
    copyOwned({
      schemaVersion: 1,
      executionAuthority: false,
      status: noOp ? 'known-no-op' : 'requires-native-preflight',
      scope: 'complete-current-paragraph-snapshot',
      layoutToken: request.layoutToken,
      stateVersion: request.stateVersion,
      nativeHistoryRevision: state.nativeHistoryRevision ?? null,
      format: content.format,
      query: request.query,
      replacement: request.replacement,
      newlinePolicy: 'literal-preserved-native-adapter-policy-required',
      matchCount,
      edits: noOp ? [] : edits,
      coverage: {
        observedParagraphs: rows.length,
        declaredParagraphs: content.totalParagraphs,
        sections: [...sections].map(([section, observedParagraphs]) => ({
          section,
          observedParagraphs,
        })),
        owners: rows.map(({ section, paragraph }) => ({ section, paragraph })),
        nativeVerified: false,
        requirements: [
          'same-native-session-revision-and-layout',
          'source-paragraph-and-text-store-coverage',
          'current-reference-and-canonical-owner',
          'expected-raw-slice-and-protected-ranges',
          'newline-and-format-policy',
          'single-native-history-transaction-with-rollback',
        ],
      },
      totals: { snapshotUnits, matchedUnits, insertedUnits, insertedBytes, outputUnits },
    } as ReplaceAllPlan),
  );
}

/** Pure owned planning only. Even complete display counts do not establish Native
 * coverage, writable owners, source text, newline semantics or transaction authority.
 * No match is silently omitted because its owner is protected/unsupported. */
export function planReplaceAll(state: EditorState, input: ReplaceAllPlanRequest): ReplaceAllPlan {
  const request = copyOwned(input);
  record(
    request,
    ['schemaVersion', 'query', 'replacement', 'layoutToken', 'stateVersion', 'limits'],
    'InvalidReplaceAllPlanRequest',
  );
  if (request.schemaVersion !== 1) throw Error('InvalidReplaceAllPlanRequest');
  validateLiteralQuery(request.query);
  if (typeof request.replacement !== 'string' || !isWellFormedText(request.replacement))
    throw Error('InvalidReplacementText');
  admit(state, request);
  const limits: Record<string, number> = { ...REPLACE_ALL_PLAN_LIMITS };
  if (request.limits !== undefined) {
    const lower = record(request.limits, Object.keys(limits), 'InvalidReplaceAllPlanLimits');
    for (const [key, value] of Object.entries(lower)) {
      if (!Number.isSafeInteger(value) || (value as number) < 0 || (value as number) > limits[key])
        throw Error('InvalidReplaceAllPlanLimits');
      limits[key] = value as number;
    }
  }
  add(0, request.query.length, limits.queryUnits);
  add(0, request.replacement.length, limits.replacementUnits);
  const matches = createLiteralMatcher(request.query);
  return planRows(state, request, limits, function* (row) {
    for (const at of matches(row.text))
      yield { startUnit: at, endUnit: at + request.query.length, text: request.replacement };
  });
}
export interface ReplaceTextRangesRequest {
  readonly schemaVersion: 1;
  /** In document order within each paragraph, without overlaps. */
  readonly edits: readonly Readonly<{
    section: number;
    paragraph: number;
    startUnit: number;
    endUnit: number;
    text: string;
  }>[];
  /**
   * Neighbouring paragraphs that become one, such as those of a cell. All edits must then remove
   * the text, and every joined paragraph must be left empty.
   */
  readonly joined?: readonly Readonly<{ section: number; first: number; last: number }>[];
  /** Text that can go over the ends of paragraphs. `edits` is empty with it. */
  readonly across?: readonly TextStretchEdit[];
  readonly layoutToken: StateToken;
  readonly stateVersion: number;
}
type SourceRange = Readonly<{
  section: number;
  paragraph: number;
  startUnit: number;
  endUnit: number;
}>;
/** The ranges of each change in document order: a joined stretch, or one piece of text. */
export function joinedParagraphGroups(
  state: EditorState,
  plan: ReplaceAllPlan,
  joined: NonNullable<ReplaceTextRangesRequest['joined']>,
): readonly (readonly SourceRange[])[] {
  const invalid = () => Error('InvalidReplaceTextRangesRequest');
  if (plan.edits.some((edit) => edit.replacement !== '')) throw invalid();
  const texts = new Map<string, string>();
  for (const row of (state.content as Record<string, any>).paragraphs)
    texts.set(`${row.section}:${row.paragraph}`, row.text);
  const pieces = new Map<string, SourceRange[]>();
  for (const { source, target } of plan.edits) {
    const { section, paragraph, startUnit, endUnit } = source;
    const key = `${target.section}:${target.paragraph}`;
    pieces.set(key, [
      ...(pieces.get(key) ?? []),
      Object.freeze({ section, paragraph, startUnit, endUnit }),
    ]);
  }
  const groups: SourceRange[][] = [];
  for (const { section, first, last } of joined) {
    if (![section, first, last].every((n) => Number.isSafeInteger(n) && n >= 0) || last <= first)
      throw invalid();
    const group: SourceRange[] = [];
    for (let paragraph = first; paragraph <= last; paragraph++) {
      const key = `${section}:${paragraph}`,
        text = texts.get(key),
        own = pieces.get(key) ?? [];
      const whole = plan.edits.find(
        ({ target }) => target.section === section && target.paragraph === paragraph,
      )?.expectedOriginal;
      if (text === undefined || own.length > 1 || (text !== '' && whole !== text)) throw invalid();
      group.push(own[0] ?? Object.freeze({ section, paragraph, startUnit: 0, endUnit: 0 }));
      pieces.delete(key);
    }
    groups.push(group);
  }
  for (const own of pieces.values()) for (const range of own) groups.push([range]);
  return groups.sort(
    ([a], [b]) => a.section - b.section || a.paragraph - b.paragraph || a.startUnit - b.startUnit,
  );
}
/** Text of several paragraphs, such as the cells of a block, as one change with one undo step. */
export function planReplaceTextRanges(
  state: EditorState,
  input: ReplaceTextRangesRequest,
): ReplaceAllPlan {
  const request = copyOwned(input);
  record(
    request,
    ['schemaVersion', 'edits', 'joined', 'layoutToken', 'stateVersion'],
    'InvalidReplaceTextRangesRequest',
  );
  if (
    request.schemaVersion !== 1 ||
    !Array.isArray(request.edits) ||
    (request.joined !== undefined && !Array.isArray(request.joined))
  )
    throw Error('InvalidReplaceTextRangesRequest');
  const changes = new Map<string, TextChange[]>();
  for (const edit of request.edits) {
    record(
      edit,
      ['section', 'paragraph', 'startUnit', 'endUnit', 'text'],
      'InvalidReplaceTextRangesRequest',
    );
    const { section, paragraph, startUnit, endUnit, text } = edit;
    const key = `${section}:${paragraph}`;
    const rows = changes.get(key) ?? [];
    if (
      ![section, paragraph, startUnit, endUnit].every(
        (value) => Number.isSafeInteger(value) && value >= 0,
      ) ||
      endUnit < startUnit ||
      startUnit < (rows.at(-1)?.endUnit ?? 0)
    )
      throw Error('InvalidReplaceTextRangesRequest');
    if (typeof text !== 'string' || !isWellFormedText(text)) throw Error('InvalidReplacementText');
    rows.push({ startUnit, endUnit, text });
    changes.set(key, rows);
  }
  admit(state, request);
  const plan = planRows(
    state,
    { ...request, query: '', replacement: '' },
    { ...REPLACE_ALL_PLAN_LIMITS },
    (row) => {
      const key = `${row.section}:${row.paragraph}`,
        rows = changes.get(key) ?? [];
      changes.delete(key);
      if (rows.some(({ endUnit }) => endUnit > row.text.length)) throw Error('InvalidTextPosition');
      return rows;
    },
  );
  if (changes.size) throw Error('InvalidParagraph');
  return plan;
}
