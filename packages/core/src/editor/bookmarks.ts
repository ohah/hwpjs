/** A named place in the text. `unit` counts the text of the paragraph in `content.paragraphs`. */
export interface Bookmark {
  readonly section: number;
  readonly paragraph: number;
  readonly unit: number;
  readonly name: string;
}
