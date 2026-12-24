import type { RuntimeProjectionPreference } from './runtime-admission.ts';
import { createReaderRuntime } from '../../../../web/preview/reader-runtime.mjs';
import { ownObservation } from '../state/owned.ts';
import type { RuntimeMessage, RuntimeReply } from '../contracts.ts';
import {
  applyContentPatch,
  diffContent,
  isSharedContent,
  type ContentPatch,
} from './content-sharing.ts';

/** How the content of a reply follows from the content before it. */
export interface SharedReplyContent {
  readonly id: number;
  /** The content the patch applies to. */
  readonly base?: number;
  /** Null when the two are equal. */
  readonly patch?: ContentPatch | null;
}

/** Worker 내부 데이터 생성 전용. Module 등록·Native origin 발급은 하지 않는다. */
export function createWorkerReaderDataRuntime(options: {
  wasmModule: WebAssembly.Module;
  referenceScope?: string;
}) {
  const backend = createReaderRuntime(options);
  const shared = new WeakMap<object, SharedReplyContent>();
  let last: { id: number; content: unknown } | undefined;
  return {
    async request(
      message: RuntimeMessage,
      ownerWindowProjection: RuntimeProjectionPreference = false,
    ): Promise<RuntimeReply> {
      const raw = await backend.request(message, undefined, ownerWindowProjection);
      const meta = backend.outcome(raw);
      if (!isSharedContent(raw.content)) return ownObservation({ ...raw, meta })() as RuntimeReply;
      const base = last;
      const patch = base && diffContent(base.content, raw.content);
      const content = !base
        ? raw.content
        : patch
          ? applyContentPatch(base.content, patch)
          : { ...(base.content as object) };
      const reply = ownObservation({ ...raw, content, meta })() as RuntimeReply;
      last = { id: (base?.id ?? 0) + 1, content: reply.content };
      shared.set(reply, { id: last.id, ...(base ? { base: base.id, patch } : {}) });
      return reply;
    },
    sharedContent: (reply: RuntimeReply) => shared.get(reply),
    dispose() {
      return backend.dispose();
    },
  };
}
