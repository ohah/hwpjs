import { MAX_PRINT_PAGES } from './print-limits.mjs';

export function selectPrintRange(pages, range) {
  if (range === undefined) return pages;
  const { start, end, total } = range ?? {};
  if (
    !Number.isSafeInteger(start) ||
    !Number.isSafeInteger(end) ||
    !Number.isSafeInteger(total) ||
    start < 1 ||
    end < start ||
    end > total
  )
    throw Error('InvalidPrintRange');
  if (total !== pages.length) throw Error('StalePrintDocument');
  if (end - start + 1 > MAX_PRINT_PAGES) throw Error('PrintPageCountBudgetExceeded');
  return pages.slice(start - 1, end).map((page, i) => {
    if (page?.ordinal !== undefined && page.ordinal !== start - 1 + i)
      throw Error('InvalidPrintPageOrderOrGeometry');
    // Keep the physical paper coordinates. Only the PDF numbers start at zero.
    return { ...page, ordinal: i };
  });
}

export function printRangeControls(document, total, run) {
  const controls = document.createElement('div');
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', '인쇄할 쪽 범위');
  controls.style.cssText =
    'display:flex;align-items:center;flex-wrap:wrap;gap:.5rem;margin-bottom:1rem';
  const field = (label, value) => {
    const input = document.createElement('input');
    input.type = 'number';
    input.min = '1';
    input.max = String(total);
    input.value = String(value);
    input.required = true;
    input.style.width = '6em';
    input.setAttribute('aria-label', label);
    const wrapper = document.createElement('label');
    wrapper.append(label + ' ', input);
    controls.append(wrapper);
    return input;
  };
  const start = field('시작 쪽', 1);
  const end = field('마지막 쪽', Math.min(250, total));
  const button = document.createElement('button');
  button.type = 'button';
  button.textContent = '선택한 쪽 준비';
  const advance = document.createElement('button');
  advance.type = 'button';
  advance.textContent = '다음 범위';
  advance.hidden = true;
  controls.append(button, advance);
  let displayed;
  const busy = (value) => {
    start.disabled = end.disabled = button.disabled = advance.disabled = value;
  };
  const submit = () => {
    if (button.disabled) return;
    start.setCustomValidity('');
    end.setCustomValidity('');
    if (!start.reportValidity() || !end.reportValidity()) return;
    if (start.valueAsNumber > end.valueAsNumber)
      end.setCustomValidity('시작 쪽 이후의 번호를 입력해 주세요.');
    else if (end.valueAsNumber - start.valueAsNumber >= MAX_PRINT_PAGES)
      end.setCustomValidity(`한 번에 최대 ${MAX_PRINT_PAGES}쪽까지 준비할 수 있습니다.`);
    if (!end.reportValidity()) return;
    const range = Object.freeze({ start: start.valueAsNumber, end: end.valueAsNumber, total });
    void run(range);
  };
  button.addEventListener('click', submit);
  advance.addEventListener('click', () => {
    if (advance.disabled || !displayed || displayed.end >= total) return;
    start.value = String(displayed.end + 1);
    end.value = String(Math.min(total, displayed.end + (displayed.end - displayed.start + 1)));
    submit();
  });
  controls.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.target === start || e.target === end)) {
      e.preventDefault();
      submit();
    }
  });
  return {
    element: controls,
    busy,
    show(range) {
      displayed = range;
      advance.hidden = !range || range.end === total;
    },
  };
}
