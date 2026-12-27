import type { RuntimeProjectionPreference } from '../../packages/core/src/internal/runtime-admission.ts';
import type { ContentPatch } from '../../packages/core/src/internal/content-sharing.ts';
import type { RuntimeMessage, RuntimeReply } from '../../packages/core/src/contracts.ts';
/** 기존 JavaScript 전송 경계의 타입이며 Native 검증 증거가 아닙니다. */
export interface ReaderRuntimeOptions {
  /** Applies patches to a content, and knows those between revisions of the edit history. */
  readonly contentPatches?: {
    apply(before: unknown, patch: ContentPatch): unknown;
    diff(before: unknown, after: unknown): ContentPatch | null;
    path(from: number, to: number): readonly ContentPatch[] | null;
  };
  /** The caller copies each reply before the next request. */
  copiesReplies?: boolean;
  /** What is known of the header already, when another open document has the same. */
  readonly headerResources?: Map<string, unknown>;
  readonly wasmModule?: WebAssembly.Module;
  readonly loadWasmModule?: () => Promise<WebAssembly.Module>;
  readonly referenceScope?: string;
  readonly allowReload?: boolean;
}
export function createReaderRuntime(options?: ReaderRuntimeOptions): {
  request(
    message: RuntimeMessage,
    admission?: () => void,
    ownerWindowProjection?: RuntimeProjectionPreference,
  ): Promise<RuntimeReply>;
  outcome(reply: RuntimeReply): NonNullable<RuntimeReply['meta']>;
  contentPatch(
    reply: RuntimeReply,
  ): { readonly base: unknown; readonly patch: ContentPatch | null } | null;
  keepContent(reply: RuntimeReply, content: unknown): void;
  dispose(): Promise<void>;
};

export function copyRuntimeMessage(message: RuntimeMessage): RuntimeMessage;
