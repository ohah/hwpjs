import type { EditorError } from '@hwpjs/core';

/**
 * Whether an editor error means that a document operation failed.
 * A read answered with "unsupported here" or "read only" is a result for its caller, which
 * reports it itself.
 */
export function isFailedOperation(event: EditorError): boolean {
  return !(
    event.read === true &&
    event.error instanceof Error &&
    /^Unsupported|ReadOnly$/.test(event.error.message)
  );
}
