import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { createStandaloneObjectDeletionApi } from './hwpx-picture-deletion.mjs';

export function checkedHwpxEquationDeletionTarget(input) {
  const { kind, section, equationNode } = record(input, ['kind', 'section', 'equationNode']);
  if (
    kind !== 'equation' ||
    ![section, equationNode].every(
      (n) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff && !Object.is(n, -0),
    )
  )
    throw Error('InvalidHwpxEquationDeletionTarget');
  return Object.freeze({ kind, section, equationNode });
}

export function createHwpxEquationDeletionApi(options) {
  const api = createStandaloneObjectDeletionApi(
    options,
    'hwpx',
    'equation',
    checkedHwpxEquationDeletionTarget,
  );
  return {
    hwpxEquationDeletionVersion: api.version,
    captureHwpxEquationDeletion: api.capture,
    deleteHwpxEquation: api.apply,
    releaseHwpxEquationDeletion: api.release,
  };
}

export function createHwp5EquationDeletionApi(options) {
  const api = createStandaloneObjectDeletionApi(
    options,
    'hwp5',
    'equation',
    checkedHwpxEquationDeletionTarget,
  );
  return {
    hwp5EquationDeletionVersion: api.version,
    captureHwp5EquationDeletion: api.capture,
    deleteHwp5Equation: api.apply,
    releaseHwp5EquationDeletion: api.release,
  };
}
