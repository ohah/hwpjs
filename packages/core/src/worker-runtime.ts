import {
  hwp5VerticalMarginsBackendQualified,
  copyHwp5VerticalMarginsModuleBytes,
} from '../../../js/hwp5-vertical-margins-qualification.mjs';
import {
  createNativeReadSourceLifecycle,
  bindNativeReadSourceRuntime,
} from './internal/native-read-source-origin.ts';
import { requestNamedFields } from './editor/named-fields.ts';
// @ts-ignore The shared constructor allocates a fresh Native instance.
import { createNewDocumentBytes } from '../../../js/new-document.mjs';
// @ts-ignore The R2 codec owns the bounded exact donor view and Native binding.
import { copyDocumentInsertRuntimeMessage } from '../../../js/hwpx-document-insert.mjs';
import type { RuntimeProjectionPreference } from './internal/runtime-admission.ts';
import { bindRuntimeAdmission } from './internal/runtime-admission.ts';
import { createNativeWorkerWitness } from './internal/native-worker-origin.ts';
import type {
  EditorRuntime,
  RuntimeFactory,
  RuntimeMessage,
  RuntimeReply,
  RuntimeRequestContext,
} from './contracts.ts';
import { createWasmModuleLoader, readKnownNativeModule } from './wasm-module-loader.ts';
import { copyOwned, ownObservation } from './state/owned.ts';
import { applyContentPatch } from './internal/content-sharing.ts';
import {
  bindNativeRuntimeOrigin,
  canonicalRuntimeDescriptors,
  nativeOrigin,
  allowsOwnerWindowProjection,
  sameRequestContext,
} from './internal/native-runtime-origin.ts';
import type {
  NativeRuntimeOrigin,
  NativeModuleContract,
} from './internal/native-runtime-origin.ts';
import { KNOWN_WORKER_CODE_SHA256 } from './internal/known-worker-code.ts';
interface RuntimeWorker {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  terminate(): void;
  addEventListener(type: string, listener: (event: any) => void): void;
  removeEventListener(type: string, listener: (event: any) => void): void;
}
export interface WorkerRuntimeOptions {
  workerURL?: string | URL;
  wasmURL?: string | URL;
  wasmModule?: WebAssembly.Module;
  loadWasmModule?: () => Promise<WebAssembly.Module>;
  workerFactory?: (url: string | URL) => RuntimeWorker;
}
export type WorkerRuntimeFactory = RuntimeFactory & { preload(): Promise<WebAssembly.Module> };
const ownedWorkers = new WeakSet<object>();
let scopeSequence = 0;
const origins = new WeakMap<
  object,
  {
    valid: () => boolean;
    read: (reply: RuntimeReply, ctx: RuntimeRequestContext) => NativeRuntimeOrigin | undefined;
  }
>();
export function consumeWorkerNativeGeometryOrigin(
  runtime: object,
  reply: RuntimeReply,
  ctx: RuntimeRequestContext,
) {
  return origins.get(runtime)?.read(reply, ctx);
}
export function workerNativeGeometryAuthority(runtime: object) {
  return origins.get(runtime)?.valid() === true;
}
export function createWorkerEditorRuntime(options: WorkerRuntimeOptions = {}): EditorRuntime {
  if (scopeSequence >= Number.MAX_SAFE_INTEGER) throw Error('WorkerIdentityExhausted');
  const referenceScope = `worker:${++scopeSequence}`;
  const defaultURL = new URL('./worker.js', import.meta.url),
    custom = options.workerFactory !== undefined || options.workerURL !== undefined;
  let worker: RuntimeWorker | undefined,
    closed = false,
    failure: Error | undefined,
    sequence = 0,
    publication = 0,
    canonicalCode = false,
    tainted = false,
    poisoned = false,
    blobURL: string | undefined,
    contract: NativeModuleContract | undefined,
    verticalModule: WebAssembly.Module | undefined;
  const trustedReplies = new WeakSet<object>();
  // The last whole content of the worker, as this side owns it.
  let sharedContent: { id: number; content: unknown } | undefined;
  const contentIds = new WeakMap<object, number>();
  const transportWitness = createNativeWorkerWitness();
  const pending = new Map<
      number,
      { resolve: (reply: RuntimeReply) => void; reject: (error: Error) => void }
    >(),
    proofs = new WeakMap<object, NativeRuntimeOrigin>();
  let runtime: EditorRuntime;
  const trustedTransport = () => {
    if (canonicalCode && !custom && !transportWitness.current(worker)) tainted = true;
    if (!canonicalRuntimeDescriptors(runtime, request, dispose, Object.prototype)) tainted = true;
    return (
      !closed &&
      !tainted &&
      !poisoned &&
      !custom &&
      canonicalCode &&
      transportWitness.current(worker)
    );
  };
  const valid = () => trustedTransport() && !!contract;
  const verticalValid = () =>
    trustedTransport() && hwp5VerticalMarginsBackendQualified(verticalModule);
  const readSources = createNativeReadSourceLifecycle(() => contract, valid);
  const rejectAll = (e: Error) => {
    for (const item of pending.values()) item.reject(e);
    pending.clear();
  };
  const receive = (event: MessageEvent) => {
    const value = event.data;
    if (!value || !Number.isSafeInteger(value.id)) return;
    const item = pending.get(value.id);
    if (!item) return;
    pending.delete(value.id);
    if (typeof value.transportError === 'string') item.reject(Error(value.transportError));
    else if (!value.reply || typeof value.reply.kind !== 'string')
      item.reject(Error('MalformedWorkerReply'));
    else {
      if (transportWitness.accepts(event, value)) trustedReplies.add(value.reply);
      if (value.contentPatch !== undefined) {
        // The unchanged parts are the objects of the content before, which nobody copies again.
        if (!sharedContent || sharedContent.id !== value.contentBase) {
          item.reject(Error('MalformedWorkerReply'));
          return;
        }
        try {
          value.reply.content =
            value.contentPatch === null
              ? { ...(sharedContent.content as object) }
              : applyContentPatch(sharedContent.content, value.contentPatch);
        } catch (error) {
          item.reject(error instanceof Error ? error : Error(String(error)));
          return;
        }
      }
      if (Number.isSafeInteger(value.contentId)) contentIds.set(value.reply, value.contentId);
      item.resolve(value.reply);
    }
  };
  function shutdown(reason: Error) {
    if (closed) return;
    closed = true;
    readSources.revoke();
    failure = reason;
    rejectAll(reason);
    if (worker) {
      worker.removeEventListener('message', receive);
      worker.removeEventListener('error', failed);
      worker.removeEventListener('messageerror', failed);
      worker.terminate();
    }
    if (blobURL) URL.revokeObjectURL(blobURL);
  }
  function failed() {
    shutdown(Error('WorkerRuntimeFailed'));
  }
  function attach(w: RuntimeWorker) {
    if (ownedWorkers.has(w)) throw Error('WorkerAlreadyOwned');
    ownedWorkers.add(w);
    worker = w;
    w.addEventListener('message', receive);
    w.addEventListener('error', failed);
    w.addEventListener('messageerror', failed);
  }
  if (options.workerFactory) attach(options.workerFactory(options.workerURL ?? defaultURL));
  else if (options.workerURL !== undefined)
    attach(new Worker(options.workerURL, { type: 'module' }));
  async function canonicalWorker() {
    if (worker) return;
    if (globalThis.crypto?.subtle) {
      try {
        const response = await fetch(defaultURL, { cache: 'no-cache' });
        if (response.ok) {
          const bytes = new Uint8Array(await response.arrayBuffer()).slice(),
            digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
          const hash = Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
          if (hash === KNOWN_WORKER_CODE_SHA256) {
            canonicalCode = true;
            blobURL = URL.createObjectURL(new Blob([bytes], { type: 'text/javascript' }));
          }
        }
      } catch {
        /* Unknown packaged code keeps the ordinary Worker path without authority. */
      }
    }
    if (closed) throw Error('RuntimeDisposed');
    attach(new Worker(blobURL ?? defaultURL, { type: 'module' }));
  }
  const send = (
    message: unknown,
    admission?: () => void,
    projection: RuntimeProjectionPreference = false,
    transfer?: Transferable[],
  ): Promise<RuntimeReply> =>
    new Promise((resolve, reject) => {
      if (closed) {
        reject(failure ?? Error('RuntimeDisposed'));
        return;
      }
      const id = ++sequence;
      pending.set(id, { resolve, reject });
      try {
        admission?.();
        const envelope = {
          id,
          message,
          ...(sharedContent ? { contentBase: sharedContent.id } : {}),
          ...(projection === true
            ? { viewProjection: 'owner-window-v1' }
            : projection && typeof projection === 'object'
              ? { viewProjection: projection }
              : {}),
        };
        if (transfer) worker!.postMessage(envelope, transfer);
        else worker!.postMessage(envelope);
      } catch (error) {
        pending.delete(id);
        reject(error instanceof Error ? error : Error(String(error)));
      }
    });
  const load =
    options.loadWasmModule ??
    (options.wasmModule
      ? async () => options.wasmModule!
      : createWasmModuleLoader({ url: options.wasmURL }));
  const ready = Promise.resolve()
    .then(load)
    .then(async (module) => {
      contract = readKnownNativeModule(module);
      verticalModule = module;
      await canonicalWorker();
      const verticalBytes = trustedTransport()
        ? copyHwp5VerticalMarginsModuleBytes(module)
        : undefined;
      return send(
        {
          kind: 'initialize-runtime',
          wasmModule: module,
          referenceScope,
          ...(verticalBytes ? { hwp5VerticalMarginsModuleBytes: verticalBytes } : {}),
        },
        undefined,
        false,
        verticalBytes ? [verticalBytes.buffer as ArrayBuffer] : undefined,
      );
    });
  void ready.catch((e) => shutdown(e instanceof Error ? e : Error(String(e))));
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
    const insertion =
      Object.getOwnPropertyDescriptor(message, 'kind')?.value === 'insert-document'
        ? (copyDocumentInsertRuntimeMessage(message) as RuntimeMessage & { bytes: Uint8Array })
        : undefined;
    const owned = insertion ?? copyOwned(message),
      captured = context ? { ...context } : undefined,
      kind = owned.kind;
    const readTicket = readSources.begin(kind, captured);
    await ready;
    const raw = await send(
      owned,
      admission,
      allowsOwnerWindowProjection(contract) && valid() ? ownedProjection : false,
      insertion ? [insertion.bytes.buffer as ArrayBuffer] : undefined,
    );
    const reply = ownObservation({
      ...raw,
      meta: { ...raw.meta, ...(captured ? { context: captured } : {}) },
    })() as RuntimeReply;
    const contentId = contentIds.get(raw);
    if (contentId !== undefined) sharedContent = { id: contentId, content: reply.content };
    if (/MutationUncertain|HistoryMutationUncertain/.test(String(reply.error ?? '')))
      poisoned = true;
    if (
      reply.content !== undefined ||
      reply.error ||
      reply.meta?.changed === true ||
      ['splice', 'splice-current', 'undo', 'redo', 'format'].includes(kind)
    )
      publication++;
    const trusted = trustedReplies.has(raw);
    trustedReplies.delete(raw);
    readSources.publish(readTicket, reply, captured, publication, trusted);
    const proof = trusted
      ? nativeOrigin(kind, reply, captured, publication, contract, valid)
      : undefined;
    if (proof) proofs.set(reply, proof);
    return reply;
  }
  function dispose() {
    shutdown(Error('RuntimeDisposed'));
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
      !custom &&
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
        valid()) &&
      // This command re-resolves its complete value target inside the worker.
      // Its transport fence conveys no native binding or geometry authority.
      (kind === 'set-named-field-value' ||
        kind === 'rename-named-field' ||
        kind === 'set-named-field-parameters' ||
        kind === 'edit-paragraph-bullet-definition' ||
        kind === 'create-named-field' ||
        (canonicalCode && transportWitness.current(worker))),
  );
  origins.set(runtime, {
    valid,
    read: (reply, ctx) => {
      if (!valid()) return;
      const proof = proofs.get(reply);
      proofs.delete(reply);
      return proof && sameRequestContext(proof.context, ctx) ? proof : undefined;
    },
  });
  bindNativeReadSourceRuntime(runtime, readSources.consume);
  bindNativeRuntimeOrigin(runtime, (reply, ctx) =>
    consumeWorkerNativeGeometryOrigin(runtime, reply, ctx),
  );
  return runtime;
}
export function createWorkerRuntimeFactory(
  options: WorkerRuntimeOptions = {},
): WorkerRuntimeFactory {
  const captured = { ...options },
    load =
      captured.loadWasmModule ??
      (captured.wasmModule
        ? async () => captured.wasmModule!
        : createWasmModuleLoader({ url: captured.wasmURL }));
  let compiled: Promise<WebAssembly.Module> | undefined;
  const loadWasmModule = () => {
    if (compiled) return compiled;
    const p = Promise.resolve().then(load);
    compiled = p;
    void p.catch(() => {
      if (compiled === p) compiled = undefined;
    });
    return p;
  };
  return Object.assign(() => createWorkerEditorRuntime({ ...captured, loadWasmModule }), {
    preload: loadWasmModule,
    async createDocumentBytes(format: 'hwp5' | 'hwpx'): Promise<Uint8Array> {
      return createNewDocumentBytes(await loadWasmModule(), format);
    },
  });
}
