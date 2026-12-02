import {
  checkedOperationSelector,
  resolveOperationSelector,
  type InlineObjectOperationSelector,
  type CreatedOperationTable,
} from './created-operation-selector.ts';
import {
  checkedChartCreatePayload,
  checkedEquationInsertOptions,
  inlineInsertRecord,
  type ChartCreatePayload,
} from '../../../../js/hwpx-inline-object-insert.mjs';
import { matchInlineObjectObservation } from '../../../../js/hwpx-inline-object-placement.mjs';
import type { EquationInsertOptions } from '../../../core/src/commands/inline-object-insert.ts';
import {
  checkedHwp5ChartCreateOptions,
  type Hwp5ChartCreateOptions,
} from '../../../../js/hwp5-chart-create.mjs';
import {
  HWP5_COMBO_CHART_CREATE_PROFILE,
  supportsHwp5ChartCreateProfile,
} from '../../../../js/hwp5-chart-create-profiles.mjs';
import {
  checkedNoteInsertOptions,
  type NoteInsertOptions,
} from '../../../../js/hwpx-note-create.mjs';
import { checkedHwp5NoteInsertOptions } from '../../../../js/hwp5-note-insert.mjs';
import type { NativeEditOutcome } from '../../../../js/native-edit-outcome.mjs';
import type { Hwp5ChartCanvasProvider, OperationDocument } from '../types/native-document.ts';

interface InlineObjectOperationBase {
  readonly selector: InlineObjectOperationSelector;
  readonly unit: number;
  readonly expectedText: string;
  readonly affinity?: 'forward' | 'backward';
}
type Hwp5ChartOperation = {
  readonly kind: 'chart-create';
  readonly selector: {
    readonly section: number;
    readonly paragraph: number;
    readonly created_cell?: never;
  };
  readonly unit: number;
  readonly expectedText: string;
  readonly payload: Hwp5ChartCreateOptions;
};
type Hwp5NoteOperation = Omit<Hwp5ChartOperation, 'kind' | 'payload'> &
  (
    | {
        readonly kind: 'footnote-insert' | 'endnote-insert';
        readonly payload: ReturnType<typeof checkedHwp5NoteInsertOptions>;
      }
    | { readonly kind: 'note-delete' }
  );
const hwp5NoteControl = 17;
export function isHwp5NoteOperation(
  operation: InlineObjectOperation,
): operation is Hwp5NoteOperation {
  if (operation.kind === 'note-delete')
    return operation.expectedText.charCodeAt(operation.unit) === hwp5NoteControl;
  return (
    (operation.kind === 'footnote-insert' || operation.kind === 'endnote-insert') &&
    !Object.hasOwn(operation.payload, 'format')
  );
}
type HwpxInlineObjectOperation = InlineObjectOperationBase &
  (
    | { readonly kind: 'note-delete' }
    | { readonly kind: 'chart-create'; readonly payload: ChartCreatePayload }
    | { readonly kind: 'footnote-insert' | 'endnote-insert'; readonly payload: NoteInsertOptions }
    | { readonly kind: 'equation-insert'; readonly payload: EquationInsertOptions }
  );
export type InlineObjectOperation =
  | Hwp5ChartOperation
  | Hwp5NoteOperation
  | HwpxInlineObjectOperation;
export function isHwp5ChartOperation(
  operation: InlineObjectOperation,
): operation is Hwp5ChartOperation {
  return operation.kind === 'chart-create' && Object.hasOwn(operation.payload, 'profile');
}
function isNoteInsertKind(kind: string): kind is 'footnote-insert' | 'endnote-insert' {
  return kind === 'footnote-insert' || kind === 'endnote-insert';
}
export function isInlineObjectOperation(value: {
  readonly kind: string;
}): value is InlineObjectOperation & { readonly kind: string } {
  return (
    value.kind === 'chart-create' ||
    value.kind === 'equation-insert' ||
    value.kind === 'note-delete' ||
    isNoteInsertKind(value.kind)
  );
}
const uint = (v: unknown): v is number =>
  typeof v === 'number' &&
  Number.isSafeInteger(v) &&
  v >= 0 &&
  v <= 0xffffffff &&
  !Object.is(v, -0);
/** Called only after the shared operation capture owns every nested data field. */
export function validateInlineObjectOperation(input: unknown): InlineObjectOperation {
  const keys = [
    'kind',
    'coordinates',
    'selector',
    'unit',
    'expectedText',
    ...(input &&
    typeof input === 'object' &&
    Object.getOwnPropertyDescriptor(input, 'kind')?.value === 'note-delete'
      ? []
      : ['payload']),
    ...(!!input && typeof input === 'object' && Object.hasOwn(input, 'affinity')
      ? ['affinity']
      : []),
  ];
  const value = inlineInsertRecord(input, keys);
  if (
    !uint(value.unit) ||
    typeof value.expectedText !== 'string' ||
    !value.expectedText.isWellFormed() ||
    value.unit > value.expectedText.length
  )
    throw Error('InvalidInlineObjectOperationCaret');
  if (
    value.unit > 0 &&
    value.unit < value.expectedText.length &&
    /[\uD800-\uDBFF]/.test(value.expectedText[value.unit - 1]) &&
    /[\uDC00-\uDFFF]/.test(value.expectedText[value.unit])
  )
    throw Error('InvalidScalarBoundary');
  if (
    Object.hasOwn(value, 'affinity') &&
    value.affinity !== 'forward' &&
    value.affinity !== 'backward'
  )
    throw Error('InvalidInlineObjectOperationAffinity');
  if (
    value.kind === 'chart-create' &&
    value.payload &&
    typeof value.payload === 'object' &&
    Object.hasOwn(value.payload, 'profile')
  ) {
    const { section, paragraph } = inlineInsertRecord(value.selector, ['section', 'paragraph']);
    if (!uint(section) || !uint(paragraph)) throw Error('InvalidHwp5ChartOperationSelector');
    if (Object.hasOwn(value, 'affinity')) throw Error('InvalidHwp5ChartOperationAffinity');
    return {
      kind: value.kind,
      selector: { section, paragraph },
      unit: value.unit,
      expectedText: value.expectedText,
      payload: checkedHwp5ChartCreateOptions(value.payload),
    };
  }
  if (
    typeof value.kind === 'string' &&
    isNoteInsertKind(value.kind) &&
    value.payload &&
    typeof value.payload === 'object' &&
    !Object.hasOwn(value.payload, 'format')
  ) {
    const { section, paragraph } = inlineInsertRecord(value.selector, ['section', 'paragraph']);
    if (!uint(section) || !uint(paragraph)) throw Error('InvalidHwp5NoteOperationSelector');
    if (Object.hasOwn(value, 'affinity')) throw Error('InvalidHwp5NoteOperationAffinity');
    return {
      kind: value.kind,
      selector: { section, paragraph },
      unit: value.unit,
      expectedText: value.expectedText,
      payload: checkedHwp5NoteInsertOptions(value.payload),
    };
  }
  if (
    value.kind === 'note-delete' &&
    value.expectedText.charCodeAt(value.unit) === hwp5NoteControl
  ) {
    const { section, paragraph } = inlineInsertRecord(value.selector, ['section', 'paragraph']);
    if (!uint(section) || !uint(paragraph)) throw Error('InvalidHwp5NoteOperationSelector');
    return {
      kind: value.kind,
      selector: { section, paragraph },
      unit: value.unit,
      expectedText: value.expectedText,
    };
  }
  const common = {
    selector: checkedOperationSelector(value.selector),
    unit: value.unit,
    expectedText: value.expectedText,
    ...(Object.hasOwn(value, 'affinity')
      ? { affinity: value.affinity as 'forward' | 'backward' }
      : {}),
  };
  if (value.kind === 'chart-create')
    return { kind: value.kind, ...common, payload: checkedChartCreatePayload(value.payload) };
  if (value.kind === 'equation-insert')
    return { kind: value.kind, ...common, payload: checkedEquationInsertOptions(value.payload) };
  if (typeof value.kind === 'string' && isNoteInsertKind(value.kind))
    return { kind: value.kind, ...common, payload: checkedNoteInsertOptions(value.payload) };
  if (value.kind === 'note-delete') {
    if ('created_cell' in common.selector || value.expectedText[value.unit] !== '\ufffc')
      throw Error('InvalidNoteDeleteAnchor');
    return { kind: value.kind, ...common };
  }
  throw Error('InvalidInlineObjectOperationKind');
}
export function requireInlineObjectOperation(
  document: OperationDocument,
  operation: InlineObjectOperation,
  provider?: Hwp5ChartCanvasProvider,
): void {
  if (document.format === 'hwp5') {
    if (isHwp5NoteOperation(operation)) {
      const sdk = document.sdk;
      if (
        (operation.kind === 'note-delete'
          ? sdk.supportsNoteDeletionAbi?.() !== true || typeof sdk.deleteNote !== 'function'
          : sdk.supportsNoteCreationAbi?.() !== true || typeof sdk.insertNote !== 'function') ||
        sdk.supportsCurrentSourceReferences?.() !== true ||
        typeof sdk.currentSourceReferences !== 'function' ||
        typeof sdk.currentText !== 'function' ||
        typeof sdk.paragraphFlow !== 'function' ||
        typeof sdk.historyStats !== 'function'
      )
        throw Error(
          operation.kind === 'note-delete' ? 'NoteDeletionUnavailable' : 'NoteCreationUnavailable',
        );
      return;
    }
    if (!isHwp5ChartOperation(operation)) throw Error('Hwp5InlineObjectCreationUnavailable');
    if (typeof provider?.createCanvas !== 'function')
      throw Error('Hwp5ChartCanvasProviderUnavailable');
    const sdk = document.sdk;
    if (
      sdk.supportsChartCreationAbi?.() !== true ||
      typeof sdk.chartCreateProfileVersion !== 'function' ||
      typeof sdk.createChart !== 'function' ||
      sdk.supportsCurrentSourceReferences?.() !== true ||
      typeof sdk.currentSourceReferences !== 'function' ||
      typeof sdk.currentText !== 'function' ||
      typeof sdk.paragraphFlow !== 'function' ||
      typeof sdk.historyStats !== 'function'
    )
      throw Error('Hwp5ChartCreationUnavailable');
    const { profile } = operation.payload;
    const supported =
      profile === HWP5_COMBO_CHART_CREATE_PROFILE
        ? sdk.chartCreateComboVersion?.() === 1
        : supportsHwp5ChartCreateProfile(sdk.chartCreateProfileVersion(), profile);
    if (!supported) throw Error('ChartCreateProfileUnavailable');
    return;
  }
  if (isHwp5NoteOperation(operation)) throw Error('NotePayloadFormatMismatch');
  if (isHwp5ChartOperation(operation)) throw Error('ChartCreatePayloadFormatMismatch');
  const sdk = document.sdk;
  if (
    typeof sdk.inlineObjectPlacementVersion !== 'function' ||
    sdk.inlineObjectPlacementVersion() !== 1 ||
    typeof sdk.inlineObjectOwner !== 'function'
  )
    throw Error('InlineObjectPlacementUnavailable');
  if (operation.kind === 'chart-create') {
    if (
      typeof sdk.supportsChartCreationAbi !== 'function' ||
      !sdk.supportsChartCreationAbi() ||
      typeof sdk.createChart !== 'function'
    )
      throw Error('ChartCreationUnavailable');
    if (operation.payload.data.combo && sdk.chartCreateComboVersion?.() !== 1)
      throw Error('ChartCreateComboUnavailable');
    if (
      operation.payload.chart &&
      (typeof sdk.chartCreateProfileVersion !== 'function' || sdk.chartCreateProfileVersion() !== 1)
    )
      throw Error('ChartCreateProfileUnavailable');
  } else if (operation.kind === 'note-delete') {
    if (sdk.supportsNoteDeletionAbi?.() !== true || typeof sdk.deleteNote !== 'function')
      throw Error('NoteDeletionUnavailable');
  } else if (isNoteInsertKind(operation.kind)) {
    if (sdk.supportsNoteCreationAbi?.() !== true || typeof sdk.insertNote !== 'function')
      throw Error('NoteCreationUnavailable');
  } else if (
    typeof sdk.supportsEquationInsertionAbi !== 'function' ||
    !sdk.supportsEquationInsertionAbi() ||
    typeof sdk.insertEquation !== 'function'
  )
    throw Error('EquationInsertionUnavailable');
}
/** Query and dispatch are synchronous: never yield with a borrowed owner proof. */
export function applyInlineObjectOperation(
  document: OperationDocument,
  operation: InlineObjectOperation,
  tables: ReadonlyMap<number, CreatedOperationTable>,
): void {
  if (isHwp5NoteOperation(operation)) throw Error('NotePayloadFormatMismatch');
  if (document.format !== 'hwpx' || isHwp5ChartOperation(operation))
    throw Error('ChartCreatePayloadFormatMismatch');
  requireInlineObjectOperation(document, operation);
  const selector = resolveOperationSelector(operation.selector, tables);
  const observed = matchInlineObjectObservation(selector, document.sdk.inlineObjectOwner(selector));
  if (observed.expected_text !== operation.expectedText)
    throw Error('OperationTextPreconditionFailed');
  const affinity = Object.hasOwn(operation, 'affinity') ? { affinity: operation.affinity } : {};
  // Native owns current-source digest, physical transfer, binding recheck and the
  // single document Edge. No serialized/source/UI target is synthesized here.
  const owner = {
    section: observed.section,
    ...(Object.hasOwn(observed, 'paragraph') ? { paragraph: observed.paragraph } : {}),
    owner: observed.owner,
  };
  const target = { ...owner, unit: operation.unit, expected_text: observed.expected_text };
  let result: NativeEditOutcome;
  switch (operation.kind) {
    case 'chart-create':
      result = document.sdk.createChart({
        target: { ...target, ...affinity },
        ...operation.payload,
      });
      break;
    case 'equation-insert':
      result = document.sdk.insertEquation({
        ...owner,
        start: operation.unit,
        expectedText: observed.expected_text,
        ...affinity,
        ...operation.payload,
      });
      break;
    case 'note-delete':
      result = document.sdk.deleteNote({ target });
      break;
    case 'footnote-insert':
    case 'endnote-insert':
      result = document.sdk.insertNote({
        ...operation.payload,
        kind: operation.kind === 'footnote-insert' ? 'foot' : 'end',
        target,
      });
      break;
  }
  requireCommitted(result);
}

export async function applyHwp5ChartOperation(
  document: OperationDocument,
  operation: Hwp5ChartOperation,
  provider?: Hwp5ChartCanvasProvider,
): Promise<void> {
  if (document.format !== 'hwp5' || !provider) throw Error('Hwp5ChartCanvasProviderUnavailable');
  requireInlineObjectOperation(document, operation, provider);
  const { sdk } = document;
  const reference = requireHwp5BodyCaret(sdk, operation, {
    owner: 'UnsupportedChartInsertOwner',
    reference: 'InvalidCurrentChartReference',
    caret: 'InvalidChartCreateCaret',
  });
  const result = await sdk.createChart(
    { reference, start: operation.unit, ...operation.payload },
    {
      createCanvas: (width, height) => provider.createCanvas(width, height),
      current: () => document.sdk === sdk && sdk.historyStats().protocolVersion === 2,
    },
  );
  requireCommitted(result);
}

export function applyHwp5NoteOperation(
  document: OperationDocument,
  operation: Hwp5NoteOperation,
): void {
  if (document.format !== 'hwp5') throw Error('NotePayloadFormatMismatch');
  requireInlineObjectOperation(document, operation);
  const { sdk } = document;
  const reference = requireHwp5BodyCaret(sdk, operation, {
    owner:
      operation.kind === 'note-delete'
        ? 'UnsupportedNoteDeleteOwner'
        : 'UnsupportedNoteInsertOwner',
    reference: 'InvalidCurrentNoteReference',
    caret: 'InvalidNoteCreateCaret',
  });
  if (operation.kind === 'note-delete') {
    requireCommitted(sdk.deleteNote({ reference, start: operation.unit }));
    return;
  }
  requireCommitted(
    sdk.insertNote({
      reference,
      start: operation.unit,
      kind: operation.kind === 'footnote-insert' ? 'footnote' : 'endnote',
      ...operation.payload,
    }),
  );
}

function requireHwp5BodyCaret(
  sdk: Extract<OperationDocument, { format: 'hwp5' }>['sdk'],
  operation: Hwp5ChartOperation | Hwp5NoteOperation,
  errors: { owner: string; reference: string; caret: string },
) {
  const history = sdk.historyStats();
  if (history.protocolVersion !== 2) throw Error('HistoryV2Required');
  const { section, paragraph } = operation.selector;
  const flow = sdk.paragraphFlow(section);
  const host = flow[paragraph];
  if (host?.paragraph !== paragraph || host.host !== 'body' || host.top_level !== true)
    throw Error(errors.owner);
  const window = sdk.currentSourceReferences(section, { first: paragraph, count: 1 });
  const reference = window.references[0];
  if (
    window.first !== paragraph ||
    window.total !== flow.length ||
    window.references.length !== 1 ||
    reference.section !== section ||
    (reference.kind !== 'original' && reference.kind !== 'generated')
  )
    throw Error(errors.reference);
  const text = sdk.currentText(reference);
  if (text !== operation.expectedText) throw Error('OperationTextPreconditionFailed');
  if (operation.unit >= text.length) throw Error(errors.caret);
  return reference;
}

function requireCommitted(result: NativeEditOutcome): void {
  if (
    result.application !== 'applied' ||
    result.changed !== true ||
    result.error ||
    result.cleanupError ||
    result.refreshRequired
  )
    throw Error(result.error || result.cleanupError || 'InlineObjectCreationNotCommitted');
}
