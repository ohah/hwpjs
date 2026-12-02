import { emptyChartSeriesXyPoint, type ChartSeriesXyPoint } from './chart-series-draft.ts';

export function createChartSeriesXyFields(options: {
  host: HTMLElement;
  bubble: boolean;
  minPoints: number;
  maxPoints: number;
  fixedRows?: boolean;
  update(points: readonly ChartSeriesXyPoint[]): void;
  focusNext(event: KeyboardEvent, target: HTMLElement): void;
  apply: HTMLButtonElement;
}) {
  const { host, bubble, minPoints, maxPoints } = options;
  const doc = host.ownerDocument;
  const rows = doc.createElement('div');
  const add = doc.createElement('button');
  add.type = 'button';
  add.textContent = '점 추가';
  host.append(rows);
  if (!options.fixedRows) host.append(add);

  const axes = bubble ? (['x', 'y', 'size'] as const) : (['x', 'y'] as const);
  let fields: HTMLInputElement[][] = [];
  let removes: HTMLButtonElement[] = [];
  let points: readonly ChartSeriesXyPoint[] = [];
  let disabled = true;
  let actionsDisabled = true;
  function resize(next: readonly ChartSeriesXyPoint[], focusIndex: number) {
    if (actionsDisabled || next.length < minPoints || next.length > maxPoints) return;
    options.update(next);
    fields[focusIndex]?.[0]?.focus();
  }
  add.addEventListener('click', () =>
    resize([...points, emptyChartSeriesXyPoint(bubble)], points.length),
  );
  function syncDisabled() {
    add.disabled = actionsDisabled || points.length >= maxPoints;
    for (const remove of removes) remove.disabled = actionsDisabled || points.length <= minPoints;
    for (const row of fields) for (const input of row) input.disabled = disabled;
  }
  return {
    first() {
      return fields[0]?.[0];
    },
    show(next: readonly ChartSeriesXyPoint[]) {
      points = next;
      if (next.length !== fields.length) {
        rows.replaceChildren();
        fields = [];
        removes = [];
        next.forEach((_, index) => {
          const row = doc.createElement('div');
          const controls = axes.map((axis, column) => {
            const label = doc.createElement('label');
            const input = doc.createElement('input');
            const prefix = options.fixedRows ? '새 점' : `점 ${index + 1}`;
            const text = `${prefix} ${axis === 'size' ? '크기' : axis.toUpperCase()}`;
            label.textContent = text + ' ';
            input.type = 'text';
            input.inputMode = 'decimal';
            input.setAttribute('aria-label', text);
            input.addEventListener('input', () => {
              if (disabled || fields[index]?.[column] !== input) return;
              options.update(
                points.map((point, i) => (i === index ? { ...point, [axis]: input.value } : point)),
              );
            });
            input.addEventListener('keydown', (event) => {
              if (disabled || fields[index]?.[column] !== input) return;
              options.focusNext(
                event,
                fields[index]?.[column + 1] ?? fields[index + 1]?.[0] ?? options.apply,
              );
            });
            label.append(input);
            row.append(label);
            return input;
          });
          const remove = doc.createElement('button');
          remove.type = 'button';
          remove.textContent = `점 ${index + 1} 삭제`;
          remove.addEventListener('click', () => {
            if (removes[index] !== remove || remove.disabled) return;
            resize(
              points.filter((_, i) => i !== index),
              Math.min(index, points.length - 2),
            );
          });
          if (!options.fixedRows) row.append(remove);
          rows.append(row);
          fields.push(controls);
          removes.push(remove);
        });
      }
      for (const [index, row] of fields.entries())
        for (const [column, input] of row.entries()) {
          const value = next[index][axes[column]] ?? '';
          if (input.value !== value) input.value = value;
        }
      syncDisabled();
    },
    refresh(inputDisabled: boolean, buttonsDisabled: boolean) {
      disabled = inputDisabled;
      actionsDisabled = buttonsDisabled;
      syncDisabled();
    },
    destroy() {
      disabled = actionsDisabled = true;
      rows.remove();
      add.remove();
    },
  };
}
