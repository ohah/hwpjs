import { createWasmModuleLoader } from '@hwpjs/core/runtime';
import { createPictureBitmapDecoder } from '../../../web/preview/picture-bitmap-decoder.mjs';
import { demoRuntimeAssets } from './runtime-assets.ts';

/** This private demo host keeps its built-in editor.readResource provider unchanged after mount.
 * Rotate the provider token before any future byte/reader/decoder policy change.
 * Neither token grants Native geometry or edit authority.
 */
export function createDemoSurfaceEnvironment() {
  const measurementEpoch = Object.freeze({});
  const stableProviderEpoch = Object.freeze({});
  const wasmURL = import.meta.env?.DEV
    ? '/hwpjs/hwpjs.wasm'
    : demoRuntimeAssets(import.meta.url).wasmURL;
  const decodeImage = createPictureBitmapDecoder(createWasmModuleLoader({ url: wasmURL }));
  return Object.freeze({
    geometryMeasurementEpoch: () => measurementEpoch,
    resourceProviderEpoch: () => stableProviderEpoch,
    decodeImage,
  });
}
