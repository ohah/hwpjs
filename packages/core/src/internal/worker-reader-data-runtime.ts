import type { RuntimeProjectionPreference } from './runtime-admission.ts';
import { createReaderRuntime } from '../../../../web/preview/reader-runtime.mjs';
import { ownObservation } from '../state/owned.ts';
import type { RuntimeMessage, RuntimeReply } from '../contracts.ts';
import { createContentJournal } from './content-journal.ts';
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
  const journal = createContentJournal();
  const backend = createReaderRuntime({
    ...options,
    copiesReplies: true,
    contentPatches: { apply: applyContentPatch, diff: diffContent, path: journal.path },
  });
  const shared = new WeakMap<object, SharedReplyContent>();
  let last: { id: number; content: unknown; revision: unknown } | undefined;
  const own = (value: object): RuntimeReply => {
    try {
      return ownObservation(value)() as RuntimeReply;
    } catch {
      // Such as an object with a getter, which a clone turns into a plain one.
      return ownObservation(structuredClone(value))() as RuntimeReply;
    }
  };
  return {
    async request(
      message: RuntimeMessage,
      ownerWindowProjection: RuntimeProjectionPreference = false,
    ): Promise<RuntimeReply> {
      const raw = await backend.request(message, undefined, ownerWindowProjection);
      const meta = backend.outcome(raw);
      if (!isSharedContent(raw.content)) return own({ ...raw, meta });
      const base = last,
        known = base ? backend.contentPatch(raw) : null,
        follows = known !== null && known.base === base!.content;
      const patch = follows ? known.patch : base && diffContent(base.content, raw.content);
      const content =
        !base || follows
          ? raw.content
          : patch
            ? applyContentPatch(base.content, patch)
            : { ...(base.content as object) };
      const reply = own({ ...raw, content, meta });
      const revision = raw.historyRevision;
      if (typeof revision !== 'number' || typeof base?.revision !== 'number') journal.clear();
      else if (patch) journal.record(base.revision, revision, base.content, reply.content, patch);
      last = { id: (base?.id ?? 0) + 1, content: reply.content, revision };
      backend.keepContent(raw, reply.content);
      shared.set(reply, { id: last.id, ...(base ? { base: base.id, patch } : {}) });
      return reply;
    },
    sharedContent: (reply: RuntimeReply) => shared.get(reply),
    dispose() {
      return backend.dispose();
    },
  };
}
