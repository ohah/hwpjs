import type { SelectionTarget } from './commands.ts';
import type { EditorState, StateToken } from '../state/editor-state.ts';
import type { RuntimeMessage } from '../contracts.ts';
import { validateCurrentCaret } from './current-caret.ts';
import { selectionMessage } from './selection.ts';
import { holdsTable } from './text-owner.ts';

export interface InsertDocumentPayload {
  readonly target: SelectionTarget;
  /** The current EditorState.stateVersion captured with the caret. */
  readonly selectionVersion: number;
  /** Owned on admission. Only the view's bytes are read. */
  readonly bytes: Uint8Array;
  /** Takes only this object, by the numbers of a `copy-object` read, into the paragraph of the caret. */
  readonly object?: CopiedObjectPlace;
  /** More objects of the same document, which go in behind the first. Undo takes them together. */
  readonly others?: readonly CopiedObjectPlace[];
  /** Undo and redo take this edit and the one before it together. */
  readonly undoWithPrevious?: true;
}

export interface CopiedObjectPlace {
  readonly section: number;
  readonly paragraph: number;
  readonly unit: number;
}

export interface DocumentInsertionCapabilityOptions {
  readonly token?: StateToken;
}

export type DocumentInsertionCapabilities =
  | Readonly<{
      available: true;
      atomic: true;
      /** The donor has the format of the open document. */
      sourceFormat: 'hwp5' | 'hwpx';
      sourceProfile:
        | 'hwp5-body'
        | 'hwpx-body'
        | 'single-section-ordinary-body'
        | 'single-section-body-with-inline-static-tables';
      maxSourceBytes: number;
    }>
  | Readonly<{
      available: false;
      reason: string;
    }>;

interface InsertionBinding {
  readonly session: string;
  readonly revision: number;
  readonly serial: string;
}

// Enforced before cloning a caller's donor, independently
// of the (also validated) live Native capability response.
const maxSourceBytes = 8 * 1024 * 1024;
const maxObjectSourceBytes = 64 * 1024 * 1024;
const maxOtherObjects = 255;
const typedArray = Object.getPrototypeOf(Uint8Array.prototype);
const getByteLength = Object.getOwnPropertyDescriptor(typedArray, 'byteLength')!.get!;
const getBuffer = Object.getOwnPropertyDescriptor(typedArray, 'buffer')!.get!;
const targetKeys = [
  'editorId',
  'documentId',
  'generation',
  'operationRevision',
  'viewRevision',
  'coordinateSpace',
  'format',
  'owner',
  'section',
  'paragraph',
  'startUnit',
  'endUnit',
  'affinity',
] as const;

function fields(input: unknown, keys: readonly string[], error: string) {
  if (
    !input ||
    typeof input !== 'object' ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(input))
  )
    throw Error(error);
  const descriptors = Object.getOwnPropertyDescriptors(input);
  if (Reflect.ownKeys(descriptors).length !== keys.length) throw Error(error);
  const own: Record<string, unknown> = Object.create(null);
  for (const key of keys) {
    const field = descriptors[key];
    if (!field || !Object.hasOwn(field, 'value')) throw Error(error);
    own[key] = field.value;
  }
  return own;
}

export function captureDocumentInsertPayload(input: unknown): InsertDocumentPayload {
  const single = !!input && typeof input === 'object' && Object.hasOwn(input, 'object');
  const joined = !!input && typeof input === 'object' && Object.hasOwn(input, 'undoWithPrevious');
  const several = single && Object.hasOwn(input, 'others');
  const { target, selectionVersion, bytes, object, others, undoWithPrevious } = fields(
    input,
    [
      'target',
      'selectionVersion',
      'bytes',
      ...(single ? ['object'] : []),
      ...(several ? ['others'] : []),
      ...(joined ? ['undoWithPrevious'] : []),
    ],
    'InvalidDocumentInsertPayload',
  );
  if (joined && undoWithPrevious !== true) throw Error('InvalidDocumentInsertPayload');
  const placeOf = (value: unknown): CopiedObjectPlace => {
    const place = fields(value, ['section', 'paragraph', 'unit'], 'InvalidDocumentInsertObject');
    if (!Object.values(place).every((number) => Number.isInteger(number)))
      throw Error('InvalidDocumentInsertObject');
    return place as unknown as CopiedObjectPlace;
  };
  const place = single ? placeOf(object) : undefined;
  if (several && (!Array.isArray(others) || others.length > maxOtherObjects || joined))
    throw Error('InvalidDocumentInsertObject');
  if (!Number.isSafeInteger(selectionVersion) || (selectionVersion as number) < 0)
    throw Error('InvalidDocumentInsertSelectionVersion');
  if (
    !(bytes instanceof Uint8Array) ||
    !ArrayBuffer.isView(bytes) ||
    (typeof SharedArrayBuffer !== 'undefined' && getBuffer.call(bytes) instanceof SharedArrayBuffer)
  )
    throw Error('InvalidDocumentInsertSource');
  const length = getByteLength.call(bytes);
  if (length === 0 || length > (single ? maxObjectSourceBytes : maxSourceBytes))
    throw Error('DocumentInsertSourceLimitExceeded');
  const ownedTarget = fields(target, targetKeys, 'InvalidDocumentInsertTarget');
  if (
    Object.values(ownedTarget).some(
      (value) => value !== null && typeof value !== 'string' && !Number.isSafeInteger(value),
    )
  )
    throw Error('InvalidDocumentInsertTarget');
  return {
    target: ownedTarget as unknown as SelectionTarget,
    selectionVersion: selectionVersion as number,
    bytes: new Uint8Array(bytes),
    ...(place && { object: place }),
    ...(several && { others: (others as readonly unknown[]).map(placeOf) }),
    ...(joined && { undoWithPrevious: true as const }),
  };
}

export function currentDocumentInsertCaret(
  state: EditorState,
  target: SelectionTarget,
  selectionVersion: number,
): SelectionTarget {
  const row = validateCurrentCaret(state, target, selectionVersion);
  if (target.format === 'hwp5') {
    const { currentReference, createdCell } = row as {
      currentReference?: { kind?: string };
      createdCell?: unknown;
    };
    if (
      !holdsTable(target) ||
      createdCell ||
      !['original', 'generated'].includes(currentReference?.kind ?? '')
    )
      throw Error('UnsupportedDocumentInsertOwner');
    return target;
  }
  // Cells, boxes, headers and footers of HWPX hold the same paragraphs as the body.
  if (target.format !== 'hwpx' || !holdsTable(target) || row.createdCell)
    throw Error('UnsupportedDocumentInsertOwner');
  return target;
}

export function checkedDocumentInsertCapability(
  input: unknown,
  revision: number | undefined,
): {
  capabilities: Extract<DocumentInsertionCapabilities, { available: true }>;
  binding: InsertionBinding;
} {
  const invalid = 'MalformedDocumentInsertionCapabilities';
  const version =
    input && typeof input === 'object'
      ? Object.getOwnPropertyDescriptor(input, 'schemaVersion')?.value
      : undefined;
  const keys = ['schemaVersion', 'maxSourceBytes', 'binding'];
  const {
    schemaVersion,
    maxSourceBytes: limit,
    binding,
    sourceProfile,
  } = fields(input, version === 1 ? keys : [...keys, 'sourceProfile'], invalid);
  const native = fields(binding, ['session', 'revision', 'serial'], invalid);
  const decimal = (value: unknown) =>
    typeof value === 'string' &&
    /^(?:0|[1-9]\d{0,19})$/.test(value) &&
    BigInt(value) <= 0xffff_ffff_ffff_ffffn;
  if (
    schemaVersion !== version ||
    (schemaVersion !== 1 &&
      (schemaVersion !== 2 || sourceProfile !== 'single-section-body-with-inline-static-tables') &&
      (schemaVersion !== 3 || !['hwp5-body', 'hwpx-body'].includes(sourceProfile as string))) ||
    !Number.isSafeInteger(limit) ||
    (limit as number) <= 0 ||
    (limit as number) > maxSourceBytes ||
    typeof native.session !== 'string' ||
    !/^[a-z0-9-]{1,64}:s[1-9]\d{0,19}$/.test(native.session) ||
    !decimal(native.session.slice(native.session.lastIndexOf(':') + 2)) ||
    !decimal(native.serial) ||
    !Number.isInteger(native.revision) ||
    (native.revision as number) < 0 ||
    (native.revision as number) >= 0xffff_ffff ||
    native.revision !== revision
  )
    throw Error(invalid);
  return {
    capabilities: Object.freeze({
      available: true,
      atomic: true,
      sourceFormat: sourceProfile === 'hwp5-body' ? 'hwp5' : 'hwpx',
      sourceProfile:
        sourceProfile === 'single-section-body-with-inline-static-tables' ||
        sourceProfile === 'hwp5-body' ||
        sourceProfile === 'hwpx-body'
          ? sourceProfile
          : 'single-section-ordinary-body',
      maxSourceBytes: limit as number,
    }),
    binding: {
      session: native.session,
      revision: native.revision as number,
      serial: native.serial as string,
    },
  };
}

export function documentInsertMessage(
  payload: InsertDocumentPayload,
  admission: ReturnType<typeof checkedDocumentInsertCapability>,
  state: EditorState,
): RuntimeMessage {
  if (!payload.object && payload.bytes.byteLength > admission.capabilities.maxSourceBytes)
    throw Error('DocumentInsertSourceLimitExceeded');
  if (admission.capabilities.sourceFormat !== payload.target.format)
    throw Error('MalformedDocumentInsertionCapabilities');
  // HWP shows some marks in fewer units than the document has.
  const place =
    payload.target.format === 'hwp5'
      ? selectionMessage(payload.target, state)
      : { startUnit: payload.target.startUnit };
  return {
    kind: 'insert-document',
    section: payload.target.section,
    paragraph: payload.target.paragraph,
    unit: place.startUnit,
    ...('reference' in place && { reference: place.reference }),
    binding: admission.binding,
    bytes: payload.bytes,
    ...(payload.object && { object: payload.object }),
    ...(payload.others && { others: payload.others }),
    ...(payload.undoWithPrevious && { undoWithPrevious: true }),
  };
}
