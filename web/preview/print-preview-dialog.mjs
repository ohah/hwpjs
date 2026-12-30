import { printRangeControls } from './print-range.mjs';
import { MAX_PRINT_PAGES } from './print-limits.mjs';
import { openBrowserPrintTarget } from './browser-print-target.mjs';
import { createPrintPdf } from './print-pdf.mjs';

const active = new WeakMap();

/** What stopped the pages, with the code for a report behind it. */
function refusal(message) {
  if (!/^[A-Z][a-z]+[A-Z]\w*(:|$)/.test(message)) return message;
  if (message === 'IncompletePrintLayout:InlineChartPageOverflow')
    return '차트가 본문 영역을 벗어났습니다. 차트 크기를 줄이거나 새 문단에 놓아 주세요.';
  if (message === 'StalePrintDocument') return '문서가 바뀌었습니다. 인쇄 미리보기를 다시 여세요.';
  const text = message.startsWith('IncompletePrintLayout')
    ? '아직 쪽으로 나눌 수 없는 내용이 있는 문서입니다.'
    : /Budget/.test(message)
      ? '쪽이 너무 많거나 커서 한 번에 만들 수 없습니다.'
      : '아직 인쇄할 수 없는 개체가 있습니다.';
  return `${text} (${message})`;
}

export function openPrintPreview(
  document,
  capture,
  { signal, filename = '문서.pdf', isCurrent = () => true } = {},
) {
  if (active.has(document)) throw Error('PrintPreviewAlreadyOpen');
  signal?.throwIfAborted();
  const realm = document.defaultView;
  const dialog = document.createElement('dialog');
  if (!realm || typeof dialog.showModal !== 'function') throw Error('PrintPreviewUnavailable');
  const cancel = new AbortController();
  const title = document.createElement('h2');
  const status = document.createElement('p');
  const toolbar = document.createElement('div');
  const image = document.createElement('img');
  const download = document.createElement('a');
  const makeButton = (text) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    return button;
  };
  const previous = makeButton('이전 쪽');
  const next = makeButton('다음 쪽');
  const close = makeButton('닫기');
  const print = makeButton('브라우저에서 인쇄');
  const invoker = document.activeElement;
  let job,
    pageUrl,
    pdfUrl,
    printTarget,
    ranges,
    originalToken,
    ordinal = 0,
    ended = false;

  dialog.setAttribute('aria-label', '인쇄 미리보기');
  dialog.className = 'hwpjs-print-preview';
  dialog.style.cssText = 'width:min(800px,90vw);max-height:90vh;padding:1rem;overflow:auto';
  toolbar.style.cssText =
    'display:flex;flex-wrap:wrap;gap:.75rem;align-items:center;margin-bottom:.75rem';
  title.textContent = '인쇄 미리보기';
  status.role = 'status';
  status.textContent = '문서 페이지를 준비하는 중입니다.';
  image.style.cssText =
    'display:block;max-width:100%;max-height:65vh;object-fit:contain;margin:auto';
  image.hidden = true;
  image.style.display = 'none';
  previous.disabled = next.disabled = true;
  download.textContent = 'PDF 다운로드';
  download.hidden = true;
  print.disabled = true;
  close.autofocus = true;
  toolbar.append(previous, next, print, download, close);
  dialog.append(title, status, toolbar, image);

  const name = Array.from(String(filename), (character) => {
    const unit = character.charCodeAt(0);
    return unit < 32 || unit === 127 || '/\\:*?"<>|'.includes(character) ? '_' : character;
  })
    .join('')
    .trim()
    .slice(0, 180);
  const update = () => {
    if (pageUrl) realm.URL.revokeObjectURL(pageUrl);
    const page = job.pages[ordinal];
    pageUrl = realm.URL.createObjectURL(page.jpeg);
    image.src = pageUrl;
    const range = job.shownRange;
    image.alt = `${ordinal + (range?.start ?? 1)}쪽 미리보기`;
    image.hidden = false;
    image.style.display = 'block';
    status.textContent = `${ordinal + 1} / ${job.pages.length}쪽${
      job.undrawnObjects ? ` · 표시하지 못한 개체 ${job.undrawnObjects}개` : ''
    }`;
    if (range)
      status.textContent += ` · 전체 ${range.total}쪽 중 ${range.start}~${range.end}쪽 · 화면 기준`;
    if (job.estimatedGroups)
      status.textContent += ` · 글상자 묶음 ${job.estimatedGroups}개의 크기 기준을 좌표로 추정`;
    if (job.approximateOutlines)
      status.textContent += ` · 도형 ${job.approximateOutlines}개는 원본 위치에 윤곽만 표시`;
    if (job.approximatePaperForm)
      status.textContent += ' · 양식의 표와 도형을 종이 기준으로 근사 배치';
    if (job.approximateLabels)
      status.textContent += ` · 타원 글자 ${job.approximateLabels}개를 가운데에 근사 배치`;
    previous.disabled = ordinal === 0;
    next.disabled = ordinal === job.pages.length - 1;
  };
  let resolveClosed;
  const closed = new Promise((resolve) => (resolveClosed = resolve));
  const cleanup = () => {
    if (ended) return;
    ended = true;
    cancel.abort(Error('PrintPreviewClosed'));
    printTarget?.close();
    signal?.removeEventListener('abort', cleanup);
    if (pageUrl) realm.URL.revokeObjectURL(pageUrl);
    if (pdfUrl) realm.URL.revokeObjectURL(pdfUrl);
    job = null;
    active.delete(document);
    if (dialog.open) dialog.close();
    dialog.remove();
    if (invoker?.isConnected) invoker.focus?.();
    resolveClosed();
  };
  download.addEventListener('click', (event) => {
    if (job && isCurrent(job.token)) return;
    event.preventDefault();
    status.textContent = '문서가 변경됐습니다. 미리보기를 다시 열어 주세요.';
    download.hidden = true;
    print.disabled = true;
  });
  print.addEventListener('click', async () => {
    if (!job || printTarget) return;
    if (!isCurrent(job.token)) {
      status.textContent = '문서가 변경됐습니다. 미리보기를 다시 열어 주세요.';
      print.disabled = true;
      download.hidden = true;
      return;
    }
    print.disabled = true;
    ranges?.busy(true);
    status.textContent = '브라우저 인쇄를 준비하는 중입니다.';
    let target;
    try {
      target = openBrowserPrintTarget(document, job, {
        signal: cancel.signal,
        title: name || '문서 인쇄',
        isCurrent,
        onClose(reason) {
          printTarget = null;
          ranges?.busy(false);
          if (ended) return;
          if (reason === 'afterprint' || reason === 'target-closed') update();
          print.disabled = !job || !isCurrent(job.token);
        },
      });
      printTarget = target;
      await target.ready;
      if (ended || printTarget !== target) return;
      status.textContent = '브라우저 인쇄 창에서 인쇄 또는 취소를 선택해 주세요.';
      target.print();
    } catch (error) {
      if (printTarget === target) printTarget = null;
      ranges?.busy(false);
      if (ended) return;
      if (error.message === 'StalePrintDocument') {
        status.textContent = '문서가 변경됐습니다. 미리보기를 다시 열어 주세요.';
        download.hidden = true;
      } else status.textContent = `브라우저 인쇄를 열지 못했습니다. ${error.message}`;
      print.disabled = !job || !isCurrent(job.token);
    }
  });
  close.addEventListener('click', cleanup);
  dialog.addEventListener('cancel', (event) => {
    event.preventDefault();
    cleanup();
  });
  dialog.addEventListener('close', cleanup);
  previous.addEventListener('click', () => {
    if (job && ordinal > 0) {
      ordinal--;
      update();
    }
  });
  next.addEventListener('click', () => {
    if (job && ordinal + 1 < job.pages.length) {
      ordinal++;
      update();
    }
  });
  document.body.append(dialog);
  try {
    dialog.showModal();
  } catch (error) {
    cleanup();
    throw error;
  }
  active.set(document, dialog);
  signal?.addEventListener('abort', cleanup, { once: true });
  if (signal?.aborted) cleanup();
  const prepare = async (shownRange) => {
    try {
      cancel.signal.throwIfAborted();
      if (shownRange) {
        if (printTarget) return false;
        ranges.busy(true);
        download.hidden = true;
        print.disabled = previous.disabled = next.disabled = true;
        image.hidden = true;
        image.style.display = 'none';
        image.removeAttribute('src');
        download.removeAttribute('href');
        job = null;
        ordinal = 0;
        if (pageUrl) realm.URL.revokeObjectURL(pageUrl);
        if (pdfUrl) realm.URL.revokeObjectURL(pdfUrl);
        pdfUrl = pageUrl = undefined;
        if (!isCurrent(originalToken)) throw Error('StalePrintDocument');
        status.textContent = `${shownRange.start}~${shownRange.end}쪽을 준비하는 중입니다.`;
      }
      const result = await capture({
        signal: cancel.signal,
        encoding: 'jpeg',
        scale: 2,
        ...(shownRange ? { shownRange } : {}),
      });
      if (
        shownRange &&
        (!isCurrent(originalToken) ||
          result.shownRange !== shownRange ||
          result.pages.length !== shownRange.end - shownRange.start + 1)
      )
        throw Error('StalePrintDocument');
      const encoded = await createPrintPdf(result, { signal: cancel.signal });
      cancel.signal.throwIfAborted();
      if (!isCurrent(result.token)) throw Error('StalePrintDocument');
      job = result;
      pdfUrl = realm.URL.createObjectURL(encoded);
      download.href = pdfUrl;
      download.download = /\.pdf$/i.test(name) ? name : `${name || '문서'}.pdf`;
      if (shownRange) {
        download.download = download.download.replace(
          /\.pdf$/i,
          `-${shownRange.start}-${shownRange.end}.pdf`,
        );
        download.textContent = `PDF 다운로드 (${shownRange.start}~${shownRange.end}쪽)`;
        ranges.show(shownRange);
      }
      download.hidden = false;
      print.disabled = false;
      update();
      return true;
    } catch (error) {
      if (!ended) {
        if (
          !ranges &&
          error.message === 'PrintPageCountBudgetExceeded' &&
          Number.isSafeInteger(error.pageCount) &&
          error.pageCount > MAX_PRINT_PAGES &&
          error.token &&
          isCurrent(error.token)
        ) {
          originalToken = error.token;
          ranges = printRangeControls(document, error.pageCount, prepare);
          dialog.insertBefore(ranges.element, toolbar);
          status.textContent = `전체 ${error.pageCount}쪽입니다. 화면에 보이는 문서를 한 번에 최대 ${MAX_PRINT_PAGES}쪽씩 나누어 출력할 수 있습니다.`;
        } else status.textContent = `출력을 준비하지 못했습니다. ${refusal(error.message)}`;
      }
      return false;
    } finally {
      if (!ended) ranges?.busy(false);
    }
  };
  const ready = prepare();
  return Object.freeze({ close: cleanup, ready, closed });
}
