import type { HeadlessEditor, Hwp5ChartDataCapture, Hwp5ChartDataEditor } from '@hwpjs/core';
import { checkedHwpxChartCreateTitle } from '../../../js/hwpx-inline-object-insert.mjs';
import { createChartPropertiesTitleView } from './chart-properties-title-view.ts';
import { createObjectPropertiesEditGate } from './object-properties-edit-gate.ts';
import { createObjectGeometryForm } from './object-geometry-form.ts';
import { createDialogLayer } from './dialog-layer.ts';
import { pictureMillimeters } from './object-properties-input.ts';
import {
  createHwp5ChartPropertiesPort,
  type Hwp5ChartPropertiesTarget,
} from './hwp5-chart-properties-port.ts';

export interface Hwp5ChartPropertiesTitlePort extends Pick<
  Hwp5ChartDataEditor,
  'current' | 'apply'
> {
  capture(target: Hwp5ChartPropertiesTarget): Promise<Hwp5ChartDataCapture | null>;
}

function validTitle(value: string) {
  try {
    return checkedHwpxChartCreateTitle(value) === value;
  } catch {
    return false;
  }
}

/** Read-only display identity and independent fresh Native edit authority. */
export function createHwp5ChartPropertiesTool(options: {
  root: HTMLElement;
  editor: HeadlessEditor;
  onStatus(text: string): void;
  onClose(): void;
  onEditData?(target: Hwp5ChartPropertiesTarget): void;
  canEditData?(target: Hwp5ChartPropertiesTarget): Promise<boolean>;
  titlePort?: Hwp5ChartPropertiesTitlePort;
}) {
  const port = createHwp5ChartPropertiesPort(options.editor);
  type Observation = ReturnType<typeof port.observe>;
  const titlePort = options.titlePort;
  let closed = false;
  let session: {
    observation: Observation;
    layer: ReturnType<typeof createDialogLayer>;
    gate?: ReturnType<typeof createObjectPropertiesEditGate>;
    geometry?: ReturnType<typeof createObjectGeometryForm>;
    titleView?: ReturnType<typeof createChartPropertiesTitleView>;
  } | null = null;
  const close = (restore = false) => {
    const old = session;
    const applied = old !== null && applying(old);
    session = null;
    old?.titleView?.dispose();
    old?.geometry?.dispose();
    old?.layer.destroy();
    if (restore && old && !closed && (applied || port.current(old.observation))) options.onClose();
  };
  const sameDocument = (observation: Observation) => {
    const now = options.editor.getEditorState();
    return (
      now.editorId === observation.state.editorId &&
      now.documentId === observation.state.documentId &&
      now.generation === observation.state.generation &&
      now.status === 'ready'
    );
  };
  /** The dialog's own edit moves the document past the observation; that is not an invalidation. */
  const applying = (value: NonNullable<typeof session>) =>
    value.gate?.busy === true && sameDocument(value.observation);
  const unsubscribe = port.subscribe(() => {
    if (session && !port.current(session.observation) && !applying(session)) close();
  });
  return {
    open(target: Hwp5ChartPropertiesTarget) {
      if (closed || session?.titleView?.applying) return;
      let observation: Observation;
      try {
        observation = port.observe(target);
      } catch (error) {
        options.onStatus((error as Error).message);
        return;
      }
      if (
        session &&
        port.current(session.observation) &&
        session.observation.target.section === target.section &&
        session.observation.target.controlNode === target.controlNode
      )
        return;
      close();
      const layer = createDialogLayer(options.root, {
        role: 'hwp5-chart-properties',
        title: 'HWP5 차트 속성',
        mode: 'modal',
        onDismiss: () => {
          if (session === current && !current.titleView?.applying) close(true);
        },
      });
      const current: NonNullable<typeof session> = { observation, layer };
      session = current;
      const doc = options.root.ownerDocument,
        rows = doc.createElement('dl'),
        status = doc.createElement('p'),
        button = doc.createElement('button');
      status.setAttribute('role', 'status');
      status.textContent = '차트 속성을 읽고 있습니다.';
      button.type = 'button';
      button.textContent = '닫기';
      button.addEventListener('click', () => {
        if (session === current && !current.titleView?.applying) close(true);
      });
      layer.body.append(rows, status);
      layer.footer.append(button);
      layer.show(button);
      if (closed || session !== current || !port.current(observation)) {
        if (session === current) close();
        return;
      }
      void port
        .capture(observation)
        .then((capture) => {
          if (closed || session !== current || !port.current(observation)) return;
          const gate = createObjectPropertiesEditGate(() => {
            if (session === current && !port.current(observation)) close();
          });
          current.gate = gate;
          const live = () => !closed && session === current && port.current(observation);
          let editableCapture: Hwp5ChartDataCapture | null = null;
          let edit: HTMLButtonElement | undefined;
          const refresh = () => {
            button.disabled = current.titleView?.applying === true;
            if (edit) edit.disabled = !!current.titleView?.composing || !gate.allowed('geometry');
          };
          const row = (name: string, value: string) => {
            const dt = doc.createElement('dt'),
              dd = doc.createElement('dd');
            dt.textContent = name;
            dd.textContent = value;
            rows.append(dt, dd);
            return [dt, dd] as const;
          };
          const titleRow = row(
            capture.title?.shortened ? '제목 (일부)' : '제목',
            capture.title?.lines.join('\n') ?? '확인할 수 없음',
          );
          row('너비', pictureMillimeters(capture.width) + ' mm');
          row('높이', pictureMillimeters(capture.height) + ' mm');
          if (capture.geometrySelector)
            current.geometry = createObjectGeometryForm(
              layer.body,
              layer.footer,
              options.editor,
              capture.geometrySelector,
              () => {
                if (session === current) close(true);
              },
              gate,
            );
          const cellInfo = capture.geometrySelector
            ? '너비는 셀 안쪽 너비까지 변경할 수 있습니다. 높이에 따라 행이 늘어납니다.'
            : '표 셀에 삽입된 차트입니다. 여기서는 크기와 위치를 바꿀 수 없습니다.';
          status.textContent = !capture.inCell
            ? '크기와 위치는 현재 개체의 편집 가능 여부에 따라 변경할 수 있습니다.'
            : cellInfo;
          const showDataEdit = () => {
            if (!options.onEditData || !live()) return;
            edit = doc.createElement('button');
            edit.type = 'button';
            edit.textContent = '차트 데이터 편집';
            edit.addEventListener('click', () => {
              if (!live() || edit?.disabled) return;
              close();
              options.onEditData?.(observation.target);
            });
            layer.footer.append(edit);
            refresh();
            status.textContent = !capture.inCell
              ? '값과 범주는 데이터 편집에서 수정할 수 있습니다. 크기와 위치는 현재 개체의 편집 가능 여부를 따릅니다.'
              : capture.geometrySelector
                ? cellInfo
                : '차트 데이터 편집에서 값과 이름을 바꿀 수 있습니다. 표 셀 안의 크기와 위치는 유지됩니다.';
          };
          if (titlePort) {
            const applyTitle = async (value: string | null) => {
              const retained = editableCapture;
              const expected = retained?.chartTitle;
              if (
                !retained ||
                expected === undefined ||
                value === expected ||
                ((expected === null || value === null) &&
                  retained.chartTitleCanChangePresence !== true) ||
                (value !== null && !validTitle(value))
              )
                return;
              try {
                if (!live() || !titlePort.current(retained) || !live()) {
                  if (session === current) close(true);
                  return;
                }
                editableCapture = null;
                const result = await titlePort.apply(retained, [
                  { chart_title: { expected, value } },
                ]);
                if (closed || session !== current || !sameDocument(observation)) return;
                close(
                  result.status === 'committed-with-snapshot' ||
                    result.status === 'known-no-op' ||
                    result.status === 'rejected-unapplied',
                );
                options.onStatus(
                  result.status === 'committed-with-snapshot'
                    ? value === null
                      ? '차트 제목을 지웠습니다.'
                      : expected === null
                        ? '차트 제목을 추가했습니다.'
                        : '차트 제목을 변경했습니다.'
                    : result.status === 'known-no-op'
                      ? (result.error ?? '차트 제목이 같습니다. 변경하지 않았습니다.')
                      : result.status === 'rejected-unapplied'
                        ? (result.error ??
                          '차트 제목을 변경할 수 없습니다. 개체 속성을 다시 열어주세요.')
                        : '차트 제목이 반영됐을 수 있습니다. 문서와 표시를 확인하세요.',
                );
              } catch {
                if (!closed && session === current) {
                  close();
                  options.onStatus('차트 제목 변경 결과를 확인할 수 없습니다. 문서를 확인하세요.');
                }
              }
            };
            const createTitleView = () =>
              createChartPropertiesTitleView({
                body: layer.body,
                footer: layer.footer,
                rows: 1,
                gate,
                onChange: refresh,
                onApply: applyTitle,
                onClear: () => applyTitle(null),
              });
            if (!capture.inCell) current.titleView = createTitleView();
            void titlePort
              .capture(observation.target)
              .then((retained) => {
                if (
                  !retained ||
                  (capture.inCell && retained.cellDataOnly !== true) ||
                  retained.state !== observation.state ||
                  retained.target.section !== observation.target.section ||
                  retained.target.controlNode !== observation.target.controlNode ||
                  !live() ||
                  !titlePort.current(retained) ||
                  !live()
                )
                  return;
                showDataEdit();
                if (capture.inCell) {
                  if (retained.cellTitleEditable !== true) return;
                  current.titleView = createTitleView();
                }
                editableCapture = retained;
                const title = retained.chartTitle;
                const canChangePresence = retained.chartTitleCanChangePresence === true;
                if (
                  (typeof title === 'string' && validTitle(title)) ||
                  (title === null && canChangePresence)
                ) {
                  for (const element of titleRow) element.hidden = true;
                  current.titleView?.show(title, validTitle, canChangePresence);
                }
              })
              .catch(() => {});
          } else if (!capture.inCell && options.canEditData && options.onEditData)
            void options
              .canEditData(observation.target)
              .then((enabled) => {
                if (enabled) showDataEdit();
              })
              .catch(() => {});
        })
        .catch((error) => {
          if (!closed && session === current) {
            close();
            options.onStatus((error as Error).message);
          }
        });
    },
    dispose() {
      if (closed) return;
      closed = true;
      unsubscribe();
      close();
    },
  };
}
