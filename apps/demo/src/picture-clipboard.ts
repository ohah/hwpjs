import { createPictureBitmapDecoder } from '../../../web/preview/picture-bitmap-decoder.mjs';

/** The picture that is selected on the page. */
export interface SelectedPictureSource {
  /** Its size on the page. */
  readonly width?: number;
  readonly height?: number;
  read(): Promise<Uint8Array>;
  /** Puts the picture into the clipboard as an object of the document, with its image. */
  write?(clipboard: PictureClipboard, image: Promise<Blob>): Promise<void>;
  canRemove(): boolean;
  remove(): boolean;
}
type Size = { readonly width: number; readonly height: number };
export interface PictureClipboard {
  write?(items: ClipboardItem[]): Promise<void>;
}

let copied: { pixels: Size; size: Size } | undefined;

/** A pasted picture keeps the size that it had on the page. An image of a clipboard has none. */
export const copiedPictureSize = (pixels: Size): Size | null =>
  copied?.pixels.width === pixels.width && copied.pixels.height === pixels.height
    ? copied.size
    : null;

export const canCopyPicture = (clipboard: PictureClipboard | null | undefined): boolean =>
  typeof clipboard?.write === 'function' && typeof ClipboardItem === 'function';

const isPng = (bytes: Uint8Array) =>
  [0x89, 0x50, 0x4e, 0x47].every((byte, index) => bytes[index] === byte);

/** Browsers write no other image than PNG. */
async function pngOf({ width, height, read }: SelectedPictureSource): Promise<Blob> {
  const bytes = await read();
  const bitmap = await createPictureBitmapDecoder(undefined, {})(bytes);
  try {
    const pixels = { width: bitmap.width, height: bitmap.height };
    copied = width && height ? { pixels, size: { width, height } } : undefined;
    if (isPng(bytes)) return new Blob([bytes.slice().buffer], { type: 'image/png' });
    const canvas = new OffscreenCanvas(pixels.width, pixels.height);
    canvas.getContext('2d')!.drawImage(bitmap as CanvasImageSource, 0, 0);
    return await canvas.convertToBlob({ type: 'image/png' });
  } finally {
    bitmap.close?.();
  }
}

/** The clipboard takes the promise, because the press that allows it does not last long. */
export async function copyPicture(
  source: SelectedPictureSource,
  clipboard: PictureClipboard,
): Promise<void> {
  const image = pngOf(source);
  if (source.write) await source.write(clipboard, image);
  else await clipboard.write!([new ClipboardItem({ 'image/png': image })]);
}
