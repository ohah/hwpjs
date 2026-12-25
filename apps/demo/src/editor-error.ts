import type { EditorError } from '@hwpjs/core';

/**
 * Whether an editor error means that a document operation failed.
 * A read answered with "unsupported here", "read only" or "the document has none" (a picture
 * frame without an image, or one with its image in another file) is a result for its caller, which
 * reports it itself.
 */
export function isFailedOperation(event: EditorError): boolean {
  return !(
    event.read === true &&
    event.error instanceof Error &&
    /^(?:Unsupported|Missing|External)|ReadOnly$/.test(event.error.message)
  );
}
