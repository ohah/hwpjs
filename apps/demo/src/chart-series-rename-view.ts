export function createChartSeriesRenameView<Choice>(options: {
  body: HTMLElement;
  onSelect(choice: Choice | null): void;
  onInput(value: string): void;
}) {
  const doc = options.body.ownerDocument;
  const group = doc.createElement('section');
  const label = doc.createElement('label');
  const nameLabel = doc.createElement('label');
  const select = doc.createElement('select');
  const field = doc.createElement('textarea');
  const message = doc.createElement('p');
  let choices: readonly { label: string; choice: Choice }[] = [];
  group.setAttribute('aria-label', '차트 계열 이름 변경');
  group.hidden = true;
  label.textContent = '이름을 변경할 계열 ';
  nameLabel.textContent = '계열 이름 ';
  select.setAttribute('aria-label', '이름을 변경할 계열');
  field.setAttribute('aria-label', '계열 이름');
  field.rows = 1;
  message.setAttribute('role', 'status');
  label.append(select);
  nameLabel.append(field);
  group.append(label, nameLabel, message);
  options.body.append(group);
  const change = () => {
    if (!select.disabled)
      options.onSelect(
        select.value === '' ? null : (choices[Number(select.value)]?.choice ?? null),
      );
  };
  const input = () => {
    if (!field.disabled) options.onInput(field.value);
  };
  select.addEventListener('change', change);
  field.addEventListener('input', input);
  return {
    showChoices(next: typeof choices, initiallySelected = false) {
      choices = next;
      group.hidden = next.length === 0;
      const rows = next.map(({ label }, index) => {
        const option = doc.createElement('option');
        option.textContent = label;
        option.value = String(index);
        return option;
      });
      if (!initiallySelected) {
        const placeholder = doc.createElement('option');
        placeholder.value = '';
        placeholder.textContent = '계열 선택';
        rows.unshift(placeholder);
      }
      select.replaceChildren(...rows);
      select.value = initiallySelected ? '0' : '';
    },
    showName(name: string | null) {
      nameLabel.hidden = name === null;
      field.value = name ?? '';
    },
    refresh(actionsDisabled: boolean, inputDisabled: boolean, error?: string) {
      select.disabled = actionsDisabled;
      field.disabled = inputDisabled || nameLabel.hidden === true;
      field.setAttribute('aria-invalid', String(error !== undefined));
      message.textContent = error ?? '';
    },
    destroy() {
      select.removeEventListener('change', change);
      field.removeEventListener('input', input);
      group.remove();
    },
  };
}
