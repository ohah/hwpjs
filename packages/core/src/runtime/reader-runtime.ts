import { hwp5VerticalMarginsBackendQualified } from '../../../../js/hwp5-vertical-margins-qualification.mjs';
import {
  createNativeReadSourceLifecycle,
  bindNativeReadSourceRuntime,
} from '../internal/native-read-source-origin.ts';
import { requestNamedFields } from '../editor/named-fields.ts';
import type { RuntimeProjectionPreference } from '../internal/runtime-admission.ts';
import { bindRuntimeAdmission } from '../internal/runtime-admission.ts';
import type {
  EditorRuntime,
  RuntimeFactory,
  RuntimeMessage,
  RuntimeRequestContext,
  RuntimeReply,
} from '../contracts.ts';
// @ts-ignore Shared constructor ABI owns byte allocation and copying.
import { createNewDocumentBytes } from '../../../../js/new-document.mjs';
import { createReaderRuntime } from '../../../../web/preview/reader-runtime.mjs';
import { copyOwned, ownObservation } from '../state/owned.ts';
import { readKnownNativeModule } from '../wasm-module-loader.ts';
import {
  bindNativeRuntimeOrigin,
  canonicalRuntimeDescriptors,
  nativeOrigin,
  allowsOwnerWindowProjection,
  sameRequestContext,
} from '../internal/native-runtime-origin.ts';
import type { NativeRuntimeOrigin } from '../internal/native-runtime-origin.ts';
const origins = new WeakMap<
  object,
  {
    read: (reply: RuntimeReply, ctx: RuntimeRequestContext) => NativeRuntimeOrigin | undefined;
    valid: () => boolean;
  }
>();
export function consumeReaderNativeGeometryOrigin(
  runtime: object,
  reply: RuntimeReply,
  ctx: RuntimeRequestContext,
) {
  return origins.get(runtime)?.read(reply, ctx);
}
export function readerNativeGeometryAuthority(runtime: object) {
  return origins.get(runtime)?.valid() === true;
}
export interface ReaderRuntimeOptions {
  wasmModule?: WebAssembly.Module;
  referenceScope?: string;
  loadWasmModule?: () => Promise<WebAssembly.Module>;
}
export function createReaderEditorRuntime(options: ReaderRuntimeOptions = {}): EditorRuntime {
  let verticalModule = options.wasmModule;
  let contract = options.wasmModule ? readKnownNativeModule(options.wasmModule) : undefined,
    closed = false,
    sequence = 0,
    tainted = false,
    poisoned = false;
  const backend = createReaderRuntime({
    ...options,
    ...(options.loadWasmModule
      ? {
          loadWasmModule: async () => {
            const module = await options.loadWasmModule!();
            verticalModule = module;
            contract = readKnownNativeModule(module);
            return module;
          },
        }
      : {}),
  });
  const replies = new WeakMap<object, NativeRuntimeOrigin>();
  let runtime: EditorRuntime;
  const trustedTransport = () => {
    if (!canonicalRuntimeDescriptors(runtime, request, dispose, Object.prototype)) tainted = true;
    return !closed && !tainted && !poisoned;
  };
  const valid = () => trustedTransport() && !!contract;
  const verticalValid = () =>
    trustedTransport() && hwp5VerticalMarginsBackendQualified(verticalModule);
  const readSources = createNativeReadSourceLifecycle(() => contract, valid);
  async function request(message: RuntimeMessage, context?: RuntimeRequestContext) {
    return requestInternal(message, context);
  }
  async function requestInternal(
    message: RuntimeMessage,
    context?: RuntimeRequestContext,
    admission?: () => void,
    projection: RuntimeProjectionPreference = false,
  ) {
    let ownedProjection: RuntimeProjectionPreference = false;
    try {
      ownedProjection = copyOwned(projection);
    } catch {
      /* malformed hint keeps full reply */
    }
    const captured = context ? { ...context } : undefined,
      kind = message.kind;
    const readTicket = readSources.begin(kind, captured);
    const raw = await backend.request(
      message,
      admission,
      allowsOwnerWindowProjection(contract) && valid() ? ownedProjection : false,
    );
    const reply = ownObservation({
      ...raw,
      meta: { ...backend.outcome(raw), ...(captured ? { context: captured } : {}) },
    })() as RuntimeReply;
    if (/MutationUncertain|HistoryMutationUncertain/.test(String(reply.error ?? '')))
      poisoned = true;
    if (
      reply.content !== undefined ||
      reply.error ||
      reply.meta?.changed === true ||
      ['splice', 'splice-current', 'undo', 'redo', 'format'].includes(kind)
    )
      sequence++;
    readSources.publish(readTicket, reply, captured, sequence, true);
    const origin = nativeOrigin(kind, reply, captured, sequence, contract, valid);
    if (origin) replies.set(reply, origin);
    return reply;
  }
  function dispose() {
    closed = true;
    readSources.revoke();
    return backend.dispose();
  }
  runtime = {
    request,
    dispose,
    readNamedFields: (context) => requestNamedFields(request, context),
  };
  bindRuntimeAdmission(
    runtime,
    (message, context, admission, projection) =>
      requestInternal(message, context, admission, projection),
    (kind) =>
      !closed &&
      !poisoned &&
      (!['hwp5-vertical-object-margins-query', 'hwp5-vertical-object-margins-set'].includes(
        kind ?? '',
      ) ||
        verticalValid()) &&
      (![
        'hwp5-picture-delete-capture',
        'hwp5-drawing-delete-capture',
        'hwpx-drawing-delete-capture',
        'hwpx-equation-delete-capture',
        'hwpx-textbox-inner-insets-capture',
        'hwp5-textbox-inner-insets-capture',
        'hwp5-equation-delete-capture',
        'hwp5-equation-color-capture',
        'hwpx-equation-color-capture',
        'hwpx-drawing-outline-color-capture',
        'hwpx-drawing-outline-width-capture',
        'hwpx-drawing-outline-style-capture',
        'hwpx-drawing-fill-color-capture',
        'hwp5-drawing-fill-color-capture',
        'hwp5-drawing-outline-color-capture',
        'hwp5-drawing-outline-width-capture',
        'hwp5-drawing-outline-style-capture',
        'hwpx-table-caption-side-capture',
        'hwpx-table-caption-lateral-capture',
        'hwp5-table-caption-side-capture',
        'hwp5-table-caption-lateral-capture',
        'hwpx-picture-delete-capture',
        'hwp5-picture-delete-apply',
        'hwp5-drawing-delete-apply',
        'hwpx-drawing-delete-apply',
        'hwpx-equation-delete-apply',
        'hwpx-textbox-inner-insets-apply',
        'hwp5-textbox-inner-insets-apply',
        'hwp5-equation-delete-apply',
        'hwp5-equation-color-apply',
        'hwpx-equation-color-apply',
        'hwpx-drawing-outline-color-apply',
        'hwpx-drawing-outline-width-apply',
        'hwpx-drawing-outline-style-apply',
        'hwpx-drawing-fill-color-apply',
        'hwp5-drawing-fill-color-apply',
        'hwp5-drawing-outline-color-apply',
        'hwp5-drawing-outline-width-apply',
        'hwp5-drawing-outline-style-apply',
        'hwpx-table-caption-side-apply',
        'hwpx-table-caption-lateral-apply',
        'hwp5-table-caption-side-apply',
        'hwp5-table-caption-lateral-apply',
        'hwpx-picture-delete-apply',
        'hwp5-picture-delete-release',
        'hwp5-drawing-delete-release',
        'hwpx-drawing-delete-release',
        'hwpx-equation-delete-release',
        'hwpx-textbox-inner-insets-release',
        'hwp5-textbox-inner-insets-release',
        'hwp5-equation-delete-release',
        'hwp5-equation-color-release',
        'hwpx-equation-color-release',
        'hwpx-drawing-outline-color-release',
        'hwpx-drawing-outline-width-release',
        'hwpx-drawing-outline-style-release',
        'hwpx-drawing-fill-color-release',
        'hwp5-drawing-fill-color-release',
        'hwp5-drawing-outline-color-release',
        'hwp5-drawing-outline-width-release',
        'hwp5-drawing-outline-style-release',
        'hwpx-table-caption-side-release',
        'hwpx-table-caption-lateral-release',
        'hwp5-table-caption-side-release',
        'hwp5-table-caption-lateral-release',
        'hwpx-picture-delete-release',
        'picture-crop-query',
        'picture-crop-set',
        'picture-crop-release',
        'picture-anchored-resize-query',
        'picture-anchored-resize-set',
        'picture-replacement-query',
        'picture-replace',
        'original-table-default-insets-query',
        'created-table-default-insets-query',
        'original-cell-insets-query',
        'original-cell-vertical-alignment-query',
        'original-cell-vertical-alignment-batch-query',
        'original-table-default-insets-set',
        'created-table-default-insets-set',
        'original-cell-insets-set',
        'hwp5-table-delete',
        'original-table-delete',
        'created-table-delete',
        'original-cell-vertical-alignment-set',
        'original-cell-vertical-alignment-batch-set',
        'object-outer-margins-query',
        'hwp5-hyperlink-locate',
        'hwpx-hyperlink-locate',
        'hwpx-hyperlink-options',
        'hwp5-hyperlink-retarget',
        'hwp5-hyperlink-insert',
        'hwpx-hyperlink-apply',
        'object-body-flow-query',
        'object-outer-margins-set',
        'object-body-flow-set',
      ].includes(kind ?? '') ||
        valid()),
  );
  origins.set(runtime, {
    valid,
    read: (reply, ctx) => {
      if (!valid()) return;
      const o = replies.get(reply);
      replies.delete(reply);
      return o && sameRequestContext(o.context, ctx) ? o : undefined;
    },
  });
  bindNativeReadSourceRuntime(runtime, readSources.consume);
  bindNativeRuntimeOrigin(runtime, (reply, ctx) =>
    consumeReaderNativeGeometryOrigin(runtime, reply, ctx),
  );
  return runtime;
}
export function createReaderRuntimeFactory(options: ReaderRuntimeOptions = {}): RuntimeFactory {
  const captured = { ...options };
  return Object.assign(() => createReaderEditorRuntime(captured), {
    async createDocumentBytes(format: 'hwp5' | 'hwpx'): Promise<Uint8Array> {
      const module = captured.wasmModule ?? (await captured.loadWasmModule?.());
      if (!module) throw Error('ExplicitWasmRequired');
      return createNewDocumentBytes(module, format);
    },
  });
}
