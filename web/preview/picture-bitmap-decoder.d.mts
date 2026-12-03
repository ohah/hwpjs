export function createPictureBitmapDecoder<T = ImageBitmap>(
  module: undefined,
  options?: { bitmap?: (blob: Blob) => Promise<T> },
): (bytes: Uint8Array) => Promise<T>;
export function createPictureBitmapDecoder(
  module: WebAssembly.Module | BufferSource | (() => Promise<WebAssembly.Module>) | undefined,
): (bytes: Uint8Array) => Promise<ImageBitmap>;
