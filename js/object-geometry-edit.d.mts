import type {
  ObjectGeometrySelector,
  ObjectGeometryFrame,
  ObjectGeometryPatch,
  ObjectGeometryOwner,
  ObjectGeometryObservation,
} from '../packages/core/src/commands/object-geometry-dto.ts';
export type {
  ObjectGeometrySelector,
  ObjectGeometryFrame,
  ObjectGeometryPatch,
  ObjectGeometryOwner,
  ObjectGeometryObservation,
} from '../packages/core/src/commands/object-geometry-dto.ts';
/** Places in the order of their Native numbers. */
export const OBJECT_ORDER_PLACES: readonly import('../packages/core/src/commands/object-geometry-dto.ts').ObjectOrderPlace[];
export function checkedObjectOrder(value: unknown): Readonly<{
  section: number;
  node: number;
  place: import('../packages/core/src/commands/object-geometry-dto.ts').ObjectOrderPlace;
  past: number | null;
  historyRevision: number;
}>;
/** Kinds in the order of their Native numbers. */
export const OBJECT_GEOMETRY_KINDS: readonly ObjectGeometrySelector['kind'][];
export function ownObjectGeometryRecord(
  value: unknown,
  allowed: readonly string[],
  required?: readonly string[],
): Record<string, any>;
export function checkedObjectGeometrySelector(value: unknown): ObjectGeometrySelector;
export function checkedObjectGeometryPatch(value: unknown): ObjectGeometryPatch;
export function checkedObjectGeometryFrame(value: unknown): ObjectGeometryFrame;
export function checkedObjectGeometryOwner(value: unknown): ObjectGeometryOwner;
export function checkedObjectGeometryObservation(value: unknown): ObjectGeometryObservation;
export function objectGeometryMessage(
  observation: ObjectGeometryObservation,
  patch: ObjectGeometryPatch,
): Readonly<{
  kind: 'object-geometry-set';
  request: Readonly<{
    selector: ObjectGeometrySelector;
    owner: ObjectGeometryOwner;
    expected: ObjectGeometryFrame;
    historyRevision: number;
    binding: Readonly<{ session: string; serial: string }>;
    patch: ObjectGeometryPatch;
  }>;
}>;
