// 공개 geometry DTO는 Core가 소유하며 실행 코드나 Native 권한을 포함하지 않습니다.
export interface ObjectGeometrySelector {
  readonly kind: 'chart' | 'drawing' | 'picture';
  readonly section: number;
  readonly node: number;
}
export interface ObjectGeometryFrame {
  readonly width: number;
  readonly height: number;
  readonly horizontalOffset: number;
  readonly verticalOffset: number;
  readonly treatAsCharacter: boolean;
}
export type ObjectGeometryPatch = Partial<ObjectGeometryFrame>;
/** Where an object goes in the order in which objects cover each other. */
export type ObjectOrderPlace = 'front' | 'forward' | 'backward' | 'back';
/** A change that writes the records of a table or an object anew. */
export type SectionRewriteAction =
  | 'table-divide'
  | 'table-join'
  | 'turn-by'
  | 'turn-to'
  | 'flip-horizontal'
  | 'flip-vertical'
  | 'group'
  | 'ungroup'
  /** The distances of a floating object. */
  | 'place'
  /** The size of an object that turned, or of a group. */
  | 'resize'
  | 'table-flip-rows'
  | 'table-flip-columns'
  | 'table-transpose'
  /** The size that a table names for itself. Its cells keep theirs. */
  | 'table-size'
  /** A line between two columns that moves in some rows only. */
  | 'table-line'
  /** The brightness, the contrast and the colors of a picture. */
  | 'picture-look'
  | 'shadow'
  | 'fix-size'
  | 'lock'
  /** The color, the width and the style of a line. */
  | 'line-look'
  | 'fill'
  /** How the text goes around an object. */
  | 'flow'
  /** Whether a line of the text holds an object like a letter. */
  | 'stand'
  | 'margins'
  /** The side, the gap and the width of a caption. */
  | 'caption'
  /** What an object is counted with. */
  | 'number-kind'
  /** Whether a box holds the first letter of its paragraph. */
  | 'drop-cap'
  /** The points of a polygon or a curve. */
  | 'points'
  /** The place of an object inside its group. */
  | 'shift'
  | 'part-remove';
export interface ObjectGeometryOwner {
  readonly ownerNode: number;
  readonly componentNode: number | null;
  readonly paragraph: number;
  readonly anchorUnit: number;
  readonly sourceSha256: readonly number[];
  readonly link: string;
}
export interface ObjectGeometryObservation {
  readonly format: 'hwp5' | 'hwpx';
  readonly selector: ObjectGeometrySelector;
  readonly owner: ObjectGeometryOwner;
  readonly frame: ObjectGeometryFrame;
  readonly editable: Readonly<{ size: boolean; position: boolean; inlinePlacement?: boolean }>;
  readonly reason: string | null;
  readonly historyRevision: number;
  readonly binding: Readonly<{ session: string; serial: string }>;
}
