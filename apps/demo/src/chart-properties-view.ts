import { createChartPropertiesTitleView } from './chart-properties-title-view.ts';
import { isChartTitleChangeValue } from './hwpx-chart-title-port.ts';
import { createObjectPropertiesEditGate } from './object-properties-edit-gate.ts';
import { createObjectGeometryForm, type ObjectGeometryEditor } from './object-geometry-form.ts';
import { createDialogLayer } from './dialog-layer.ts';
import { pictureMillimeters } from './object-properties-input.ts';
import type { ChartPropertiesViewFactory } from './chart-properties-controller.ts';

export function chartPropertiesViewFactory(
  root: HTMLElement,
  editor?: ObjectGeometryEditor,
): ChartPropertiesViewFactory {
  return (callbacks) => {
    const doc = root.ownerDocument;
    const gate = createObjectPropertiesEditGate(() => {
      if (!disposed) callbacks.onSettled?.();
    });
    let projectedTitle: readonly HTMLElement[] = [];
    let dataAvailable = false;
    let geometry: ReturnType<typeof createObjectGeometryForm> | undefined;
    let disposed = false;
    const dismiss = () => {
      if (!disposed && !titleView.applying) callbacks.onDismiss();
    };
    const layer = createDialogLayer(root, {
      role: 'chart-properties',
      title: '개체 속성',
      mode: 'modal',
      onDismiss: dismiss,
    });
    const rows = doc.createElement('dl'),
      status = doc.createElement('p');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    const edit = doc.createElement('button'),
      close = doc.createElement('button');
    edit.type = close.type = 'button';
    edit.textContent = '데이터 편집';
    close.textContent = '닫기';
    edit.dataset.role = 'chart-properties-edit-data';
    close.dataset.role = 'chart-properties-close';
    edit.disabled = true;
    const onEdit = () => {
      if (!disposed && !edit.disabled) callbacks.onEditData();
    };
    edit.addEventListener('click', onEdit);
    close.addEventListener('click', dismiss);
    layer.body.append(rows, status);
    const titleView = createChartPropertiesTitleView({
      body: layer.body,
      footer: layer.footer,
      gate,
      onApply: async (value) => callbacks.onApplyTitle?.(value),
      onClear: callbacks.onApplyTitle ? async () => callbacks.onApplyTitle?.(null) : undefined,
      onChange: refresh,
    });
    layer.footer.append(edit, close);
    function refresh() {
      close.disabled = titleView.applying;
      edit.disabled =
        disposed || titleView.composing || !dataAvailable || !gate.allowed('geometry');
    }
    layer.show(close);
    const row = (name: string, value: string) => {
      const term = doc.createElement('dt'),
        detail = doc.createElement('dd');
      term.textContent = name;
      detail.textContent = value;
      rows.append(term, detail);
      return [term, detail] as const;
    };
    const mm = (value: unknown) =>
      typeof value === 'number' &&
      Number.isInteger(value) &&
      value >= -0x80000000 &&
      value <= 0xffffffff
        ? `${value < 0 ? '−' : ''}${value === 0 ? '0' : pictureMillimeters(Math.abs(value))} mm`
        : '확인할 수 없음';
    return {
      applying: () => gate.busy,
      focus: () => {
        if (!disposed) close.focus();
      },
      showCapture(capture, availability) {
        if (disposed) return;
        rows.replaceChildren();
        dataAvailable = !!capture && availability.enabled === true;
        refresh();
        status.textContent = capture
          ? availability.enabled
            ? ''
            : (availability.reason ?? '현재 차트 데이터를 편집할 수 없습니다.')
          : '현재 차트 속성을 읽고 있습니다.';
        if (!capture) return;
        if (!geometry)
          geometry = createObjectGeometryForm(
            layer.body,
            layer.footer,
            editor,
            { kind: 'chart', section: capture.target.section, node: capture.target.wrapper },
            dismiss,
            gate,
          );
        const g = capture.source.host.geometry;
        projectedTitle = row(
          capture.title?.shortened ? '제목 (일부)' : '제목',
          capture.title ? capture.title.lines.join('\n') : '확인할 수 없음',
        );
        for (const element of projectedTitle) element.hidden = titleView.shown;
        row('너비', g.width_relative === 4 ? mm(g.width) : '상대 크기 또는 확인할 수 없음');
        row('높이', g.height_relative === 2 ? mm(g.height) : '상대 크기 또는 확인할 수 없음');
        row(
          '글자처럼 취급',
          g.treat_as_character === true
            ? '예'
            : g.treat_as_character === false
              ? '아니오'
              : '확인할 수 없음',
        );
        row('가로 위치 간격', mm(g.horizontal_offset));
        row('세로 위치 간격', mm(g.vertical_offset));
      },
      showTitle(capture) {
        if (disposed || !callbacks.onApplyTitle) return;
        for (const element of projectedTitle) element.hidden = true;
        titleView.show(
          capture.title,
          (value) => isChartTitleChangeValue(capture, value),
          capture.titleCanChangePresence === true,
        );
      },
      destroy() {
        if (disposed) return;
        disposed = true;
        titleView.dispose();
        edit.removeEventListener('click', onEdit);
        close.removeEventListener('click', dismiss);
        geometry?.dispose();
        layer.destroy();
      },
    };
  };
}
