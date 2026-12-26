import { createDrawingPropertiesObservationQuery } from '../../../web/preview/drawing-observation.mjs';
import { currentHwp5ChartDataTarget } from '../../../web/preview/hwp5-chart-resources.mjs';
import type {
  CanvasObjectActivation,
  CanvasObjectPropertiesRequest,
  CanvasSelectedObject,
} from '@hwpjs/vanilla';
import type { HeadlessEditor } from '@hwpjs/core';

import type { DrawingPropertiesTarget } from './drawing-properties-port.ts';

type Host = {
  getSelectedObject?(): CanvasSelectedObject | null;
  registerObjectPropertiesRequest?(
    listener: (event: CanvasObjectPropertiesRequest) => void,
  ): () => void;
  registerObjectActivation?(listener: (event: CanvasObjectActivation) => void): () => void;
};
export function connectObjectActivation(
  host: Host | undefined,
  editor: Pick<HeadlessEditor, 'getEditorState'>,
  tools: {
    picture: { open(): void };
    hwp5Chart?: { open(target: { section: number; controlNode: number }): void };
    chart: { open(target: { section: number; wrapper: number }): void };
    drawing: { open(target: DrawingPropertiesTarget): void };
    /** One window for what pictures, shapes and groups share. False for an object it cannot show. */
    look?(selection: CanvasSelectedObject, more: () => void, tab?: 'line' | 'fill'): boolean;
  },
  /** The selection to return to when the opened dialog closes. */
  onOpen: (selection: CanvasSelectedObject) => void = () => {},
) {
  const dispatch = (event: CanvasObjectActivation | CanvasObjectPropertiesRequest) => {
    const state = editor.getEditorState(),
      token = event.token,
      target = event.target;
    if (
      state.status !== 'ready' ||
      state.historyRecoveryRequired ||
      !['editorId', 'documentId', 'generation', 'operationRevision', 'viewRevision'].every(
        (key) => (state as any)[key] === (token as any)[key],
      )
    )
      return;
    if (target.kind === 'equation') return;
    if (target.kind === 'picture' || target.kind === 'drawing') {
      const selection = host?.getSelectedObject?.() ?? event;
      const more = () => dispatchOwn(host?.getSelectedObject?.() ?? selection);
      if (tools.look?.(selection, more, 'tab' in event ? event.tab : undefined)) return;
    }
    dispatchOwn(event);
  };
  /** The window of one kind of object, with what only that kind has. */
  const dispatchOwn = (
    event: CanvasObjectActivation | CanvasObjectPropertiesRequest | CanvasSelectedObject,
  ) => {
    const state = editor.getEditorState(),
      { token, target } = event;
    const content = state.content as any;
    let drawingToken: DrawingPropertiesTarget['token'];
    if (target.kind === 'hwp5-chart') {
      if (!currentHwp5ChartDataTarget(content, target)) return;
    } else if (target.kind === 'drawing') {
      const observed = createDrawingPropertiesObservationQuery(content).get(
        target.section,
        target.drawingNode,
      );
      if (!observed?.activationSafe && !observed?.groupedTextboxInsets) return;
      if (
        observed.geometryOnly === true ||
        (content?.format === 'hwpx' && content.hwpxTextboxInnerInsetsAvailable === true) ||
        (content?.format === 'hwp5' && content.hwp5TextboxInnerInsetsAvailable === true)
      )
        drawingToken = token;
    } else {
      const [rows, field] =
        target.kind === 'chart'
          ? [content?.chartTargets, 'wrapper']
          : [content?.pictures, 'pictureNode'];
      if (
        !Array.isArray(rows) ||
        rows.filter(
          (row) => row?.section === target.section && row?.[field] === (target as any)[field],
        ).length !== 1
      )
        return;
    }
    if (editor.getEditorState() !== state) return;
    // A double click opens the dialog over the object its first click selected.
    onOpen(host?.getSelectedObject?.() ?? event);
    if (editor.getEditorState() !== state) return;
    if (target.kind === 'hwp5-chart')
      tools.hwp5Chart?.open({ section: target.section, controlNode: target.controlNode });
    else if (target.kind === 'chart')
      tools.chart.open({ section: target.section, wrapper: target.wrapper });
    else if (target.kind === 'picture') tools.picture.open();
    else if (target.kind === 'drawing')
      tools.drawing.open({
        section: target.section,
        drawingNode: target.drawingNode,
        ...(drawingToken ? { token: drawingToken } : {}),
      });
  };
  const stop = host?.registerObjectActivation?.((event) => {
    if (event.type === 'double-click') dispatch(event);
  });
  let stopProperties: (() => void) | undefined;
  try {
    stopProperties = host?.registerObjectPropertiesRequest?.((event) => {
      if (event.type === 'properties-shortcut' || event.type === 'properties-command')
        dispatch(event);
    });
  } catch (error) {
    stop?.();
    throw error;
  }
  return () => {
    stop?.();
    stopProperties?.();
  };
}
