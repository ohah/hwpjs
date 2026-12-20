import type { CreateChartPayload, EditorState, HeadlessEditor, SelectionTarget } from '@hwpjs/core';
import {
  checkedHwp5ChartCreateOptions,
  type Hwp5ChartCreateOptions,
} from '../../../js/hwp5-chart-create.mjs';
import type { Hwp5ChartCreateProfile } from '../../../packages/core/src/commands/hwp5-chart-create-dto.ts';
import {
  HWP5_CHART_CREATE_PROFILE,
  HWP5_COMBO_CHART_CREATE_PROFILE,
  supportsHwp5ChartCreateProfile,
} from '../../../js/hwp5-chart-create-profiles.mjs';

import type { InlineObjectInsertCapture } from './inline-object-insert-port.ts';
import {
  createHwp5ChartCreateInputLane,
  type ChartRasterPayload,
  type ChartRasterPixels,
} from './hwp5-chart-create-input-lane.ts';
import { hwp5ChartRasterSize } from './hwp5-chart-raster-size.mjs';

type Capture = InlineObjectInsertCapture;
type PreviewDraft = Omit<Hwp5ChartCreateOptions, 'profile' | 'preview'>;
type Payload = {
  target: Exclude<CreateChartPayload['target'], { coordinateSpace: 'created-cell-utf16' }>;
  selectionVersion: number;
  options: Hwp5ChartCreateOptions;
};
export interface Hwp5ChartCreatePreviewCore {
  hwp5ChartCreatePreviewMessage(
    payload: Payload,
    state: EditorState,
  ): { kind: 'hwp5-chart-create-preview'; request: unknown };
  getInlineObjectInsertAvailability(
    state: EditorState,
    kind: 'chart',
    chart?: 'combo',
    target?: Capture['target'] | NonNullable<Capture['created']>['target'],
  ): { enabled: boolean; reason?: string };
}
/** Optional read-only UI adapter. It never enables insertion, selects an
 * experimental profile, sends PNG to create, or dispatches an edit command. */
export function createHwp5ChartCreatePreviewPort(options: {
  editor: Pick<HeadlessEditor, 'getEditorState' | 'readResource'> &
    Partial<Pick<HeadlessEditor, 'getHwp5ChartCreatePreviewMessage'>>;
  core: Hwp5ChartCreatePreviewCore;
  inCell?: boolean;
  isCaptureCurrent(capture: Capture): boolean;
  render(
    wire: Uint8Array,
    size: ChartRasterPixels,
    current: () => boolean,
    profile: Hwp5ChartCreateProfile,
    expectedTitle?: string,
  ): Promise<ChartRasterPayload>;
}) {
  type Wrapped = {
    capture: Capture;
    profile: Hwp5ChartCreateProfile;
    title?: string;
    current(): boolean;
  };
  const current = (
    capture: Capture,
    profile: Hwp5ChartCreateProfile = HWP5_CHART_CREATE_PROFILE,
    titled = false,
    seriesCount = 1,
  ) => {
    try {
      const state = options.editor.getEditorState(),
        content = state.content as Record<string, unknown> | undefined;
      const combo = profile === HWP5_COMBO_CHART_CREATE_PROFILE;
      return (
        state === capture.state &&
        capture.kind === 'chart' &&
        state.status === 'ready' &&
        content?.format === 'hwp5' &&
        content.chartCreationAvailable === true &&
        (!titled || content.hwp5ChartCreateTitleVersion === 1) &&
        (combo
          ? content.hwp5ChartCreateComboVersion === 1
          : supportsHwp5ChartCreateProfile(
              content.hwp5ChartCreateProfileVersion,
              profile,
              seriesCount,
            )) &&
        options.isCaptureCurrent(capture) === true &&
        options.core.getInlineObjectInsertAvailability(
          state,
          'chart',
          combo ? 'combo' : undefined,
          capture.created?.target ?? capture.target,
        ).enabled === true
      );
    } catch {
      return false;
    }
  };
  const makeOptions = (draft: PreviewDraft, profile: string) => {
    // Reject an explicit HWPX chart family instead of silently dropping it.
    if (Object.hasOwn(draft, 'chart')) throw Error('UnsupportedChartCreateProfile');
    return checkedHwp5ChartCreateOptions({
      ...draft,
      profile,
      preview: hwp5ChartRasterSize(draft, options.inCell),
    });
  };
  const lane = createHwp5ChartCreateInputLane<Wrapped>({
    preview: async (draft, wrapped) => {
      if (!wrapped.current()) throw Error('StaleChartCreateInput');
      const capture = wrapped.capture;
      const target =
        capture.created?.target ??
        capture.target ??
        (capture.state.selection as SelectionTarget | null);
      if (!target) throw Error('StaleChartCreateInput');
      const draftOptions = {
        selectionVersion: capture.state.stateVersion,
        options: makeOptions(draft, wrapped.profile),
      };
      const request =
        target.coordinateSpace === 'created-cell-utf16'
          ? options.editor.getHwp5ChartCreatePreviewMessage?.({ target, ...draftOptions })
          : options.core.hwp5ChartCreatePreviewMessage({ target, ...draftOptions }, capture.state);
      if (!request) throw Error('UnsupportedChartInsertOwner');
      const reply = await options.editor.readResource(request, { token: capture.state.token });
      if (!wrapped.current()) throw Error('StaleChartCreateInput');
      if (
        reply.kind !== 'hwp5-chart-create-preview' ||
        reply.error ||
        !(reply.preview instanceof Uint8Array)
      )
        throw Error('InvalidChartCreatePreview');
      return reply.preview;
    },
    render: (wire, size, live, wrapped) =>
      options.render(wire, size, live, wrapped.profile, wrapped.title),
  });
  type Prepared = Awaited<ReturnType<typeof lane.prepare>>;
  const issued = new WeakSet<Prepared>();
  return {
    async prepare(capture: Capture, draft: PreviewDraft, profile: string): Promise<Prepared> {
      if (!current(capture)) throw Error('StaleChartCreateInput');
      const checked = makeOptions(draft, profile);
      if (!current(capture, checked.profile, false, checked.series.length))
        throw Error('UnsupportedChartCreateProfile');
      const titled = Object.hasOwn(checked, 'title');
      if (titled && !current(capture, checked.profile, true, checked.series.length))
        throw Error('ChartCreateTitleUnavailable');
      const wrapped = Object.freeze({
        capture,
        profile: checked.profile,
        title: checked.title,
        current: () => current(capture, checked.profile, titled, checked.series.length),
      });
      const value = await lane.prepare(wrapped, draft, checked.preview);
      issued.add(value);
      return value;
    },
    current(value: Prepared) {
      return issued.has(value) && lane.current(value);
    },
    take(value: Prepared) {
      if (!issued.has(value)) throw Error('StaleChartCreateInput');
      const taken = lane.take(value);
      issued.delete(value);
      return Object.freeze({
        capture: taken.capture.capture,
        options: makeOptions(taken.options, taken.capture.profile),
      });
    },
    invalidate: () => lane.invalidate(),
    dispose: () => lane.dispose(),
  };
}
