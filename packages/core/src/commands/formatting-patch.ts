import type { CharacterFormattingPatch, FormattingReset } from './character-formatting-patch.ts';
import type { SelectionTarget } from './commands.ts';
import type { BorderPatch, BackgroundPatch } from './formatting-resource-intent.ts';
/** What stands before a paragraph. */
export type ParagraphBullet =
  | { readonly kind: 'none' }
  | { readonly kind: 'existing'; readonly id: number }
  /** A number of a definition from `numberings` of the capabilities. The level is 0 to 6. */
  | { readonly kind: 'number'; readonly id: number; readonly level?: number }
  /** A level of the outline. The section names the definition, and `id` is what a query gave. */
  | { readonly kind: 'outline'; readonly id: number; readonly level?: number };
export interface ParagraphFormattingPatch {
  /** A paragraph style of the document, from `styles` of the capabilities. It replaces the shape of
   * the paragraph and of all its letters, so no other field can come with it. */
  readonly style?: number;
  readonly bullet?: ParagraphBullet;
  readonly alignment?: 'LEFT' | 'RIGHT' | 'CENTER' | 'JUSTIFY' | 'DISTRIBUTE' | 'DISTRIBUTE_SPACE';
  readonly margins?: {
    readonly left?: number;
    readonly right?: number;
    readonly indent?: number;
    readonly before?: number;
    readonly after?: number;
  };
  readonly spacing?: {
    readonly kind: 'percent' | 'fixed' | 'between' | 'at_least';
    readonly value: number;
  };
  readonly grid?: boolean;
  readonly borderConnect?: boolean;
  /** A tab definition of the document, as a query names it. */
  readonly tabs?: number;
  readonly border?: BorderPatch;
  readonly background?: BackgroundPatch;
}
/** Sparse Native atomic intents. Omitted fields retain source values. */
export interface FormattingPatch {
  readonly paragraph?: ParagraphFormattingPatch;
  readonly character?: CharacterFormattingPatch;
  readonly reset?: FormattingReset;
}
export interface ApplyFormattingPatchPayload {
  readonly target: SelectionTarget;
  readonly selectionVersion?: number;
  readonly patch: FormattingPatch;
}
export interface SelectionAdmissionFence {
  readonly version: 1;
  readonly commands: readonly ['APPLY_FORMATTING_PATCH'];
  readonly epoch: 'stateVersion';
}
export function assertFormattingAdmission(
  payload: ApplyFormattingPatchPayload,
  stateVersion: number,
  capability: SelectionAdmissionFence | undefined,
): void {
  if (payload.selectionVersion === undefined) return;
  if (!Number.isSafeInteger(payload.selectionVersion) || payload.selectionVersion < 0)
    throw Error('InvalidSelectionVersion');
  if (
    capability?.version !== 1 ||
    capability.epoch !== 'stateVersion' ||
    !capability.commands.includes('APPLY_FORMATTING_PATCH')
  )
    throw Error('SelectionFenceUnavailable');
  if (payload.selectionVersion !== stateVersion) throw Error('StaleFormattingSelection');
}
export type FormattingObservation<T> = (
  | { readonly state: 'known'; readonly value: T }
  | { readonly state: 'mixed' }
  | { readonly state: 'unknown' | 'unavailable'; readonly reason: string }
) &
  (
    | { readonly writable: true; readonly writeUnavailableReason?: never }
    | { readonly writable: false; readonly writeUnavailableReason: string }
  ) & { readonly unit?: string };
export interface FormattingBinding {
  readonly session: string;
  readonly revision: number | null;
}
export interface FormattingNativeTarget {
  readonly ref: string;
  readonly ranges?: readonly { readonly startUnit: number; readonly endUnit: number }[];
}
export interface FormattingQueryResult {
  readonly schemaVersion: 1;
  readonly binding: FormattingBinding;
  readonly targets: readonly FormattingNativeTarget[];
  readonly observations: {
    readonly perTarget: readonly {
      readonly ref: string;
      readonly fields: Readonly<Record<string, FormattingObservation<unknown>>>;
    }[];
    readonly aggregate: Readonly<Record<string, FormattingObservation<unknown>>>;
  };
}
export interface QueryFormattingOptions {
  readonly fields?: readonly string[];
}
export interface FormattingCapabilityOptions {
  readonly token?: import('../state/editor-state.ts').StateToken;
}
export type FormattingCapabilities =
  | { readonly atomic: false; readonly reason: string }
  | {
      readonly schemaVersion: 1;
      readonly atomic: true;
      readonly format: 'hwp5' | 'hwpx';
      readonly requiresHistoryProtocol: 2;
      readonly coordinateSpace: 'native-source-utf16';
      readonly binding: FormattingBinding;
      /** The styles that a paragraph can take, in the order of the document. */
      readonly styles?: readonly { readonly id: number; readonly name: string }[];
      /** The numbering definitions of the document. */
      readonly numberings?: readonly number[];
      readonly fields: Readonly<
        Record<
          string,
          {
            readonly readable: boolean;
            readonly writable: boolean;
            readonly writeUnavailableReason?: string;
            readonly reason?: string;
            readonly unit?: string;
            readonly enumValues?: readonly string[];
          }
        >
      >;
      readonly limits: Readonly<
        Record<
          | 'requestBytes'
          | 'replyBytes'
          | 'targets'
          | 'ranges'
          | 'commands'
          | 'fontNameBytes'
          | 'projectionBytes',
          number
        >
      >;
      readonly selectionAdmissionFence?: SelectionAdmissionFence;
    };
