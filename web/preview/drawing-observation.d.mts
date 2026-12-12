export interface DrawingObservation {
  readonly row: Readonly<{
    section: number;
    drawingNode: number;
    hostParagraph: number;
    anchorUnit: number;
    source: Readonly<{ group_context?: unknown; text?: unknown }>;
  }>;
  readonly geometry: unknown;
  /** Proven current source geometry only; grants no selection, token or write authority. */
  readonly activationSafe: boolean;
  readonly groupedTextboxInsets?: true;
  readText():
    | Readonly<{
        state: 'available';
        paragraphs: readonly Readonly<{ paragraph: number; text: string }>[];
      }>
    | Readonly<{ state: 'unavailable' }>;
}
/** Ephemeral synchronous query. Caller must still fence the current Core state and selected object. */
export function createDrawingObservationQuery(content: unknown): Readonly<{
  get(section: unknown, drawingNode: unknown): DrawingObservation | null;
}>;

/** Selection-path lookup includes canonical standalone HWPX rectangles, lines and full ellipses. */
export const createDrawingSelectionObservationQuery: typeof createDrawingObservationQuery;

/** Properties lookup admits validated standalone bare shapes for geometry alone. */
export function createDrawingPropertiesObservationQuery(content: unknown): Readonly<{
  get(
    section: unknown,
    drawingNode: unknown,
  ): (DrawingObservation & { readonly geometryOnly?: true }) | null;
}>;
