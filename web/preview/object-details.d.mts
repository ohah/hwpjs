/** What an object keeps beside its look. */
export interface ObjectDetail {
  readonly section: number;
  readonly nodes: readonly number[];
  readonly locked: boolean;
  /** Counted with nothing (0), the pictures (1), the tables (2) or the formulas (3). */
  readonly number: number | null;
  /** Holds the first letter of a paragraph: two lines high (1), three (2) or in the margin (3). */
  readonly drop: number;
  /** On the left (0), on the right (1), above (2) or below (3). */
  readonly caption: Readonly<{ side: number; gap: number; width: number; whole: boolean }> | null;
  /** The size of a group and of an object that turned, before it turned. */
  readonly sides: readonly [number, number] | null;
  /** Clockwise, in degrees. */
  readonly angle: number;
  readonly group: number | null;
  readonly parent: number | null;
  readonly corners: readonly (readonly [number, number])[] | null;
  readonly text: boolean;
}
export function attachObjectDetails<Content>(editor: unknown, content: Content): Content;
export function objectDetail(content: unknown, target: unknown): ObjectDetail | undefined;
export function objectLocked(content: unknown, target: unknown): boolean;
export function groupMembers(
  content: unknown,
  group: Readonly<{ section: number; drawingNode: number }>,
): ObjectDetail[];
export function memberBox(
  member: Pick<ObjectDetail, 'corners'>,
): Readonly<{ x: number; y: number; width: number; height: number }>;
