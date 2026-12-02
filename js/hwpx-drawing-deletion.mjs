import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { createStandaloneObjectDeletionApi } from './hwpx-picture-deletion.mjs';

export function checkedHwpxDrawingDeletionTarget(input) {
  const { kind, section, drawingNode } = record(input, ['kind', 'section', 'drawingNode']);
  if (
    kind !== 'drawing' ||
    ![section, drawingNode].every(
      (n) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff && !Object.is(n, -0),
    )
  )
    throw Error('InvalidHwpxDrawingDeletionTarget');
  return Object.freeze({ kind, section, drawingNode });
}

export function createHwpxDrawingDeletionApi(options) {
  const api = createStandaloneObjectDeletionApi(
    options,
    'hwpx',
    'drawing',
    checkedHwpxDrawingDeletionTarget,
  );
  return {
    hwpxDrawingDeletionVersion: api.version,
    captureHwpxDrawingDeletion: api.capture,
    deleteHwpxDrawing: api.apply,
    releaseHwpxDrawingDeletion: api.release,
  };
}

export function createHwp5DrawingDeletionApi(options) {
  const api = createStandaloneObjectDeletionApi(
    options,
    'hwp5',
    'drawing',
    checkedHwpxDrawingDeletionTarget,
  );
  return {
    hwp5DrawingDeletionVersion: api.version,
    captureHwp5DrawingDeletion: api.capture,
    deleteHwp5Drawing: api.apply,
    releaseHwp5DrawingDeletion: api.release,
  };
}
