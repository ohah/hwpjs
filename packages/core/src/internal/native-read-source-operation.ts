import { surfaceOperation } from '../commands/surface-protocol.ts';
// Typed editor requests that the generic surface protocol does not carry.
const reads = new Set([
  'bookmarks',
  'created-cell-text-target',
  'document-insert-capabilities',
  'hwp5-equation-script-capture',
  'hwp5-equation-script-close',
  'inline-object-owner',
  'named-field-parameters',
  'object-geometry-query',
  'page-restarts-query',
  'page-settings-capabilities',
  'paragraph-bullet-definitions',
  'picture-crop-query',
  'picture-crop-release',
  'source-table-cell-split-capabilities',
]);
const mutations = new Set([
  'edit-objects',
  'edit-page-restart',
  'hwp5-equation-script-edit',
  'insert-document',
  'insert-image',
  'object-geometry-set',
  'picture-crop-set',
  'source-table-cell-height',
  'source-table-cell-merge',
  'source-table-cell-split',
  'source-table-cell-width',
  'write-page-settings',
]);
/** Read-source lifetime classification only. Never grants a generic surface operation. */
export const isNativeReadSourceRead = (kind: string): boolean =>
  surfaceOperation(kind) === 'read' || reads.has(kind);
export const isNativeReadSourceMutation = (kind: string): boolean =>
  surfaceOperation(kind) === 'mutation' || mutations.has(kind);
