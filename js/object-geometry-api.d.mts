import type {
  ObjectGeometryObservation,
  ObjectGeometrySelector,
  objectGeometryMessage,
} from './object-geometry-edit.mjs';
import type { SectionRewrite } from './section-rewrite.mjs';
import type { ObjectOrderPlace } from '../packages/core/src/commands/object-geometry-dto.ts';
import type { NativeEditOutcome, NativeEditMemory } from './native-edit-outcome.mjs';
export interface ObjectGeometryApi {
  supportsObjectGeometry(): boolean;
  objectGeometry(selector: ObjectGeometrySelector): ObjectGeometryObservation;
  setObjectGeometry(
    request: ReturnType<typeof objectGeometryMessage>['request'],
  ): NativeEditOutcome;
  /** The place of an object among those of its section. An edit of HWPX can change its node. */
  objectOrdinal?(section: number, node: number): number;
  objectNode?(section: number, place: number): number;
  /** Moves a floating object in the order in which objects cover each other. */
  setObjectOrder(request: {
    section: number;
    node: number;
    place: ObjectOrderPlace;
    /** The object that a single step goes past. */
    past?: number | null;
    historyRevision: number;
  }): NativeEditOutcome;
  /** Divides or joins tables, turns an object, and makes or takes apart a group. */
  rewriteSection(request: SectionRewrite): NativeEditOutcome;
}
export function createObjectGeometryApi(options: {
  wasm: Record<string, any>;
  memory: NativeEditMemory & { copy(pointer: number, length: number): Uint8Array };
  check(): void;
  format?: 'hwp5' | 'hwpx';
}): ObjectGeometryApi;
