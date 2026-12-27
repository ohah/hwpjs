export interface ParagraphMove {
  /** The number of the last paragraph that keeps its own. */
  readonly last: number;
  readonly shift: number;
}
export declare function movedParagraphs(value: unknown, key: string, move: ParagraphMove): unknown;
export declare function movedBack<Move extends ParagraphMove>(move: Move): Move;
