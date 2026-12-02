import { isChartTitleValue, type ChartTitleCapture } from './hwpx-chart-title-port.ts';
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
    const gate = createObjectPropertiesEditGate();
    let title: ChartTitleCapture | undefined;
    let projectedTitle: readonly HTMLElement[] = [];
    let composing = false;
    let applyingTitle = false;
    let dataAvailable = false;
    let geometry: ReturnType<typeof createObjectGeometryForm> | undefined;
    let disposed = false;
    const dismiss = () => {
      if (!disposed && !applyingTitle) callbacks.onDismiss();
    };
    const layer = createDialogLayer(root, {
      role: 'chart-properties',
      title: '개체 속성',
      mode: 'modal',
      onDismiss: dismiss,
    });
    const rows = doc.createElement('dl'),
      status = doc.createElement('p');
    const titleLabel = doc.createElement('label'),
      titleField = doc.createElement('textarea'),
      titleStatus = doc.createElement('p'),
      applyTitle = doc.createElement('button');
    titleLabel.textContent = '차트 제목';
    titleLabel.hidden = titleStatus.hidden = applyTitle.hidden = true;
    titleField.dataset.role = 'chart-properties-title';
    titleField.setAttribute('aria-label', '차트 제목');
    titleField.rows = 2;
    titleStatus.setAttribute('role', 'status');
    titleLabel.append(titleField);
    applyTitle.type = 'button';
    applyTitle.textContent = '제목 적용';
    applyTitle.dataset.role = 'chart-properties-apply-title';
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
    layer.body.append(rows, titleLabel, titleStatus, status);
    layer.footer.append(applyTitle, edit, close);
    function refresh() {
      const value = titleField.value;
      const invalid = !!title && !isChartTitleValue(value, title.maxBytes);
      const changed = !!title && value !== title.title;
      applyTitle.disabled =
        disposed || composing || !changed || invalid || !gate.allowed('chartTitle');
      titleField.disabled = disposed || !title || gate.busy;
      close.disabled = applyingTitle;
      edit.disabled = disposed || composing || !dataAvailable || !gate.allowed('geometry');
      titleField.setAttribute('aria-invalid', String(invalid));
      titleStatus.textContent = invalid
        ? '지원되는 문자와 제목 길이 범위로 입력하세요.'
        : gate.conflict
          ? '차트 제목과 크기·위치는 따로 적용하세요.'
          : '';
    }
    const unsubscribeGate = gate.subscribe(refresh);
    const onTitleInput = () => {
      gate.setDirty('chartTitle', !!title && titleField.value !== title.title);
      refresh();
    };
    titleField.addEventListener('input', onTitleInput);
    titleField.addEventListener('compositionstart', () => {
      composing = true;
      refresh();
    });
    titleField.addEventListener('compositionend', () => {
      composing = false;
      onTitleInput();
    });
    applyTitle.addEventListener('click', async (event) => {
      if (
        disposed ||
        applyTitle.disabled ||
        (event as MouseEvent & { isComposing?: boolean }).isComposing
      )
        return;
      const apply = callbacks.onApplyTitle;
      if (!apply || !gate.begin('chartTitle')) return;
      applyingTitle = true;
      refresh();
      try {
        await apply(titleField.value);
      } finally {
        applyingTitle = false;
        gate.end('chartTitle');
      }
    });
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
        for (const element of projectedTitle) element.hidden = !!title;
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
        title = capture;
        titleField.value = capture.title;
        titleLabel.hidden = titleStatus.hidden = applyTitle.hidden = false;
        for (const element of projectedTitle) element.hidden = true;
        refresh();
      },
      destroy() {
        if (disposed) return;
        disposed = true;
        unsubscribeGate();
        edit.removeEventListener('click', onEdit);
        close.removeEventListener('click', dismiss);
        geometry?.dispose();
        layer.destroy();
      },
    };
  };
}
