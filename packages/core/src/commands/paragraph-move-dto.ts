export type ParagraphMoveDirection = 'up' | 'down';
export type ParagraphMoveRequest =
  | {
      readonly direction: ParagraphMoveDirection;
      readonly section: number;
      readonly paragraph: number;
      /** Paragraphs of the same text that go along, the first one included. */
      readonly count: number;
    }
  | {
      readonly direction: ParagraphMoveDirection;
      readonly reference: unknown;
      readonly count: number;
    };
export type ParagraphMoveMessage = {
  readonly kind: 'move-paragraphs';
  readonly request: ParagraphMoveRequest;
};
