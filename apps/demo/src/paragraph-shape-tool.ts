import type { CommandResult, HeadlessEditor } from '@hwpjs/core';
import {
  createParagraphShapeApi,
  supportsParagraphShapeApi,
  type ParagraphShapeCoreApi,
} from './paragraph-shape-api.ts';
import { createParagraphShapePort } from './paragraph-shape-port.ts';
import { createParagraphShapeController } from './paragraph-shape-controller.ts';
import { createParagraphShapeView } from './paragraph-shape-view.ts';
import { rangeShapeReason } from './range-shape-target.ts';
import type { FormattingPresentation } from './surface-formatting-capture.ts';
import type { SurfaceFormattingHost } from './surface-formatting-port.ts';
// 저장값은 거리의 두 배이므로 한 번에 10pt, 기본 크기의 한 글자다.
const MARGIN_STEP = 2000;
const step = (fields: readonly string[], by: number, minimum = 0) => ({ fields, by, minimum });
const marginSteps = {
  'widen-left-margin': step(['left'], 1),
  'narrow-left-margin': step(['left'], -1),
  'widen-right-margin': step(['right'], 1),
  'narrow-right-margin': step(['right'], -1),
  'widen-side-margins': step(['left', 'right'], 1),
  'narrow-side-margins': step(['left', 'right'], -1),
  'indent-first-line': step(['indent'], 1, -Infinity),
  'outdent-first-line': step(['indent'], -1, -Infinity),
};
export type MarginCommand = keyof typeof marginSteps;
export const marginCommands = Object.freeze(Object.keys(marginSteps) as MarginCommand[]);
interface Options {
  root: HTMLElement;
  editor: Pick<HeadlessEditor, 'getEditorState' | 'registerStateListener' | 'dispatchCommand'> &
    Partial<Pick<HeadlessEditor, 'getFormattingCapabilities' | 'queryFormatting'>>;
  core: Partial<ParagraphShapeCoreApi>;
  /** 여러 문단 선택을 소유한 화면 */
  getHost?: () => SurfaceFormattingHost | undefined;
  onClose?(): void;
  onBullet?(): void;
  onPresentationChange?(): void;
  onResult?(result: CommandResult): void;
  onUIError?(error: unknown): void;
  fallback?(): void;
  createView?: typeof createParagraphShapeView;
}
/** 모든 framework는 이 도구를 한 번만 연결합니다. 보통 입력의 presentation에는 Native 조회가 없습니다. */
export function createParagraphShapeTool(options: Options) {
  let disposed = false;
  const modalOpen = () => options.root.ownerDocument.querySelector('dialog:modal') !== null;
  // API presence is not Native atomic support; open still checks actual capabilities.
  const available = supportsParagraphShapeApi(options.editor, options.core);
  const api = available
    ? createParagraphShapeApi(options.editor, options.core, options.getHost)
    : null;
  const spacing = api && createParagraphShapePort(api);
  const controller = api
    ? createParagraphShapeController({
        api,
        getState: () => options.editor.getEditorState(),
        subscribe: (listener) => options.editor.registerStateListener(listener),
        createView: (callbacks) =>
          (options.createView ?? createParagraphShapeView)(options.root, callbacks),
        onClose: () => {
          if (!modalOpen()) options.onClose?.();
        },
        onBullet: options.onBullet,
        onPresentationChange: options.onPresentationChange,
        onResult: options.onResult,
        onUIError: options.onUIError,
        onUnavailable: options.fallback ? () => options.fallback?.() : undefined,
      })
    : undefined;
  const adjustMargins = async (
    names: readonly string[],
    next: (value: number) => number,
  ): Promise<CommandResult | null> => {
    if (!spacing || disposed || modalOpen()) throw Error('ParagraphMarginUnavailable');
    const current = () => options.editor.getEditorState();
    const fields = names.map((name) => `paragraph.margins.${name}`);
    const captured = await spacing.read(current(), current, fields);
    if (disposed || modalOpen()) throw Error('ParagraphMarginUnavailable');
    const changes = new Map<string, number>();
    for (const field of fields) {
      const observed = captured.result.observations.aggregate[field];
      if (observed?.state !== 'known' || typeof observed.value !== 'number' || observed.value % 2)
        throw Error('ParagraphMarginUnavailable');
      changes.set(field, next(observed.value) || 0);
    }
    return spacing.apply(captured, current(), changes);
  };
  return {
    available,
    presentation(shared?: FormattingPresentation) {
      const state = options.editor.getEditorState(),
        current = controller?.presentation(),
        // null이면 여러 문단 선택에 적용할 수 있다.
        range = rangeShapeReason(options.editor, options.getHost, shared);
      const reason = disposed
        ? 'Disposed'
        : !available
          ? 'AtomicFormattingApiRequired'
          : state.status !== 'ready'
            ? 'EditorNotReady'
            : state.selection == null && range !== null
              ? 'MissingSelection'
              : current?.loading || current?.pending
                ? 'FormattingPending'
                : modalOpen()
                  ? 'FormattingDialogOpen'
                  : null;
      // 여러 문단 선택은 Core가 아니라 화면이 소유하므로 선택 없음으로 막지 않게 알린다.
      return {
        enabled: reason === null,
        reason,
        ...(range === null ? { surfaceSelection: true as const } : {}),
      };
    },
    /** 여백 단축키. 글자 크기에 비례하는 여백은 거리로 바꾸지 않고 그대로 둔다. */
    async stepMargins(command: string) {
      if (!Object.hasOwn(marginSteps, command)) return false;
      const { fields, by, minimum } = marginSteps[command as MarginCommand];
      await adjustMargins(fields, (value) => Math.max(minimum, value + by * MARGIN_STEP));
      return true;
    },
    /** 둘째 줄부터 첫 줄의 시작에서 offset(HWPUNIT)만큼 떨어진 곳에 맞춘다. */
    async hang(offset: number, firstLine: boolean) {
      const result = await adjustMargins(['indent'], (value) =>
        // 첫 줄이 아닌 줄의 커서는 이미 들여 쓴 첫 줄만큼 왼쪽에서 잰다.
        Math.min(0, -(2 * offset + (firstLine ? 0 : Math.max(0, value)))),
      );
      // 바꿀 것이 없으면 이미 그 자리에 맞춰져 있다.
      return result?.error === undefined;
    },
    async stepSpacing(direction: -1 | 1) {
      if (!spacing || disposed || modalOpen()) throw Error('ParagraphSpacingUnavailable');
      const current = () => options.editor.getEditorState();
      const captured = await spacing.read(current(), current, [
        'paragraph.spacing.kind',
        'paragraph.spacing.value',
      ]);
      if (disposed || modalOpen()) throw Error('ParagraphSpacingUnavailable');
      const observed = captured.result.observations.aggregate;
      const kind = observed['paragraph.spacing.kind'];
      const value = observed['paragraph.spacing.value'];
      if (
        kind?.state !== 'known' ||
        kind.value !== 'percent' ||
        value?.state !== 'known' ||
        typeof value.value !== 'number' ||
        !Number.isInteger(value.value) ||
        value.value < 0 ||
        value.value > 500
      )
        throw Error('ParagraphSpacingUnavailable');
      const next = Math.min(500, Math.max(0, value.value + direction * 10));
      return spacing.apply(captured, current(), new Map([['paragraph.spacing.value', next]]));
    },
    action(command: string) {
      if (command !== 'paragraph-properties' || !controller) return false;
      if (disposed) return true;
      if (modalOpen()) return true;
      controller.open();
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      controller?.dispose();
    },
  };
}
