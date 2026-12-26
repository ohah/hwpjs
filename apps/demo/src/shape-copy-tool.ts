import type { HeadlessEditor } from '@hwpjs/core';
import { FORMAT_TEXT_RANGES_COMMAND, getSelectionFormatting } from '@hwpjs/core';
import { createDialogLayer } from './dialog-layer.ts';
import { takesBack } from './edit-steps.ts';
import { createShapeCopyPort } from './shape-copy-port.ts';
import type { FormattingPresentation } from './surface-formatting-capture.ts';
import type { SurfaceFormattingHost } from './surface-formatting-port.ts';
import { createCellShapeCopyPort, type CellCopySelection } from './shape-copy-cell-port.ts';
export function createShapeCopyTool(o: {
  getCellSelection?: () => CellCopySelection | null;
  hasCellBlock?: () => boolean;
  caret?: { capture(): object | null; place(cell: object): unknown };
  /** 여러 문단 선택을 소유한 화면 */
  getHost?: () => SurfaceFormattingHost | undefined;
  root: HTMLElement;
  editor: HeadlessEditor;
  onStatus: (text: string) => void;
  onPresentationChange: () => void;
  onClose: () => void;
}) {
  const doc = o.root.ownerDocument,
    port = createShapeCopyPort(o.editor, o.getHost),
    cellPort = createCellShapeCopyPort(o.editor);
  const inCell = () => {
    const state = o.editor.getEditorState(),
      t = getSelectionFormatting(state).target;
    return !!(state.content as any)?.paragraphs?.find(
      (p: any) => p.section === t?.section && p.paragraph === t?.paragraph,
    )?.tableCell;
  };
  let closed = false,
    activeDialog: (() => void) | undefined,
    busy = false,
    key229 = false;
  const composing = new Set<EventTarget>();
  const events = new AbortController();
  const active = () => {
    for (const node of composing) if ((node as Node).isConnected === false) composing.delete(node);
    return !closed && !key229 && composing.size === 0;
  };
  o.root.addEventListener(
    'compositionstart',
    (e) => {
      if (e.target) composing.add(e.target);
      o.onPresentationChange();
    },
    { capture: true, signal: events.signal },
  );
  o.root.addEventListener(
    'compositionend',
    (e) => {
      if (e.target) composing.delete(e.target);
      key229 = false;
      o.onPresentationChange();
    },
    { capture: true, signal: events.signal },
  );
  o.root.addEventListener(
    'keydown',
    (e) => {
      if ((e as KeyboardEvent).keyCode === 229 || (e as KeyboardEvent).isComposing) key229 = true;
    },
    { capture: true, signal: events.signal },
  );
  o.root.addEventListener(
    'keyup',
    () => {
      key229 = false;
      o.onPresentationChange();
    },
    { capture: true, signal: events.signal },
  );
  const note = (text: string) => {
    if (!closed) o.onStatus(text);
  };
  const unsubscribe = o.editor.registerStateListener(() => {
    cellPort.presentation();
    port.presentation(); // Discard a previous document's copied scalar DTO.
    o.onPresentationChange();
  });
  const hasCopy = () => port.hasCopy() || cellPort.hasCopy();
  /** 셀 블록에 셀 모양을 적용하고 그 안의 글에 본문 모양을 적용한다. 실행 취소는 한 번이다. */
  async function applyToCells(selection: CellCopySelection) {
    const { witness } = selection,
      cell = o.caret?.capture();
    const token = o.editor.getEditorState().token;
    let result: Awaited<ReturnType<typeof cellPort.apply>> | null = null,
      undoCells: (() => Promise<boolean>) | undefined;
    if (cellPort.hasCopy()) {
      result = await cellPort.apply(active, selection);
      if (!['committed-with-snapshot', 'known-no-op'].includes(String(result.status)))
        return result;
      if (result.status === 'committed-with-snapshot') undoCells = takesBack(o.editor);
    }
    const patch = port.patch();
    if (!patch) return result!;
    const state = o.editor.getEditorState();
    if (
      !active() ||
      state.status !== 'ready' ||
      state.token.documentId !== token.documentId ||
      state.token.generation !== token.generation
    )
      throw Error('StaleShapeCopy');
    const wanted = new Set(witness.cells.flatMap((cell) => [...cell.paragraphs]));
    const { paragraphs } = state.content as unknown as {
      paragraphs: { section: number; paragraph: number; text: string }[];
    };
    const ranges = paragraphs
      .filter((row) => row.section === witness.section && wanted.has(row.paragraph))
      .map(({ section, paragraph, text }) => ({
        section,
        paragraph,
        startUnit: 0,
        endUnit: text.length,
      }))
      // 글자 모양만 복사했으면 빈 셀에는 바꿀 글자가 없다.
      .filter((range) => patch.paragraph !== undefined || range.endUnit > 0);
    if (!ranges.length) return result ?? { status: 'known-no-op' as const };
    const formatted = await o.editor.dispatchCommand(FORMAT_TEXT_RANGES_COMMAND, {
      schemaVersion: 1,
      ranges,
      patch,
      ...(result?.status === 'committed-with-snapshot' && { undoWithPrevious: true as const }),
      layoutToken: state.token,
      stateVersion: state.stateVersion,
    });
    if (formatted.status === 'rejected-unapplied') await undoCells?.();
    // 여러 범위를 바꾸면 선택이 풀리므로 커서를 원래 셀에 다시 놓는다.
    if (formatted.status === 'committed-with-snapshot' && cell && active()) o.caret?.place(cell);
    return formatted;
  }
  const errorText = () =>
    '현재 선택에서 모양을 복사하거나 적용할 수 없습니다. 문서·선택·지원 항목을 다시 확인하세요.';
  return {
    presentation(shared?: FormattingPresentation) {
      const reason = !active()
        ? '한글 입력 조합을 마친 뒤 사용하세요.'
        : busy || activeDialog || doc.querySelector('dialog:modal')
          ? '열린 창이나 진행 중인 작업을 먼저 마치세요.'
          : null;
      if (reason) return { enabled: false, reason };
      if (o.hasCellBlock?.()) {
        if (!hasCopy() || !o.getCellSelection?.())
          return { enabled: false, reason: '먼저 원본 셀이나 글의 모양을 복사하세요.' };
        return cellPort.presentation();
      }
      const text = port.presentation(shared);
      return inCell() && !text.enabled ? cellPort.presentation() : text;
    },
    async action(command: string) {
      if (command !== 'format-copy') return false;
      if (!this.presentation().enabled) {
        note(errorText());
        return true;
      }
      const state = o.editor.getEditorState(),
        target = getSelectionFormatting(state).target,
        range = target || o.hasCellBlock?.() ? null : port.range();
      if (!target && !range) {
        note(errorText());
        return true;
      }
      const cellMode = inCell(),
        cellSelection = o.getCellSelection?.();
      if (!target || target.startUnit !== target.endUnit || o.hasCellBlock?.()) {
        busy = true;
        o.onPresentationChange();
        try {
          const block = o.hasCellBlock?.() === true;
          if (block && !cellSelection) throw Error('CellSelectionUnavailable');
          // 글만 고른 곳에는 본문 모양을, 본문 모양을 기억하지 않았으면 그 셀에 셀 모양을 적용한다.
          const result = block
            ? await applyToCells(cellSelection!)
            : cellMode && !port.hasCopy()
              ? await cellPort.apply(active, cellSelection)
              : await port.apply(active, range);
          if (result.status === 'committed-with-snapshot' || result.status === 'known-no-op') {
            note('선택한 지원 항목의 모양을 적용했습니다.');
            if (active() && 'state' in result && o.editor.getEditorState() === result.state)
              o.onClose();
          } else if (result.status === 'committed-refresh-required')
            note('모양이 반영됐습니다. 화면을 새로 확인한 뒤 계속하세요.');
          else if (result.error === 'ProtectedCell')
            note('보호된 셀에는 모양을 적용할 수 없습니다.');
          else note(errorText());
        } catch {
          note(errorText());
        } finally {
          busy = false;
          o.onPresentationChange();
        }
        return true;
      }
      let disposed = false,
        loading = true;
      const captured: { body?: any; cell?: any } = {};
      const current = () => active() && !disposed && o.editor.getEditorState() === state;
      const layer = createDialogLayer(o.root, {
        role: 'shape-copy',
        title: '모양 복사',
        mode: 'modal',
        onDismiss: () => {
          if (active()) close();
        },
      });
      const text = doc.createElement('p');
      text.textContent =
        '복사할 항목을 선택하고 [복사]를 누르세요. 적용할 부분을 블록으로 선택한 뒤 모양 복사를 다시 실행하세요.';
      const fields = doc.createElement('div'),
        notice = doc.createElement('p');
      notice.setAttribute('role', 'status');
      notice.textContent = '모양을 불러오는 중입니다.';
      layer.body.append(text, fields, notice);
      type Mode = 'none' | 'character' | 'paragraph' | 'both' | 'style';
      let mode: Mode = cellMode ? 'none' : 'character';
      const sections = new Map<string, HTMLElement>();
      const modes = doc.createElement('fieldset'),
        modesTitle = doc.createElement('legend');
      modesTitle.textContent = '본문 모양 복사';
      modes.append(modesTitle);
      fields.append(modes);
      const radios = new Map<Mode, HTMLInputElement>();
      for (const [value, labelText] of [
        ...(cellMode ? ([['none', '셀 모양만 복사']] as const) : []),
        ['character', '글자 모양'],
        ['paragraph', '문단 모양'],
        ['both', '글자 모양과 문단 모양 둘 다 복사'],
        ['style', '문단 스타일'],
      ] as const) {
        const label = doc.createElement('label'),
          radio = doc.createElement('input');
        radio.type = 'radio';
        radio.name = 'shape-copy-mode';
        radio.value = value;
        radio.checked = value === mode;
        radio.dataset.role = 'shape-copy-mode-' + value;
        label.append(radio, doc.createTextNode(labelText));
        modes.append(label);
        radios.set(value, radio);
        radio.addEventListener('change', () => {
          if (radio.checked) {
            mode = value;
            render();
          }
        });
      }
      const controls: {
        input: HTMLInputElement;
        id: string;
        group: 'character' | 'paragraph' | 'cell';
      }[] = [];
      const shown = (group: string) =>
        group === 'cell' || group === mode || (mode === 'both' && group !== 'style');
      const selected = (cell: boolean) => {
        const ids = controls
          .filter(
            (c) =>
              c.input.checked &&
              !c.input.disabled &&
              shown(c.group) &&
              (c.group === 'cell') === cell,
          )
          .map((c) => c.id);
        return !cell && mode === 'style' ? ['paragraph.style'] : ids;
      };
      const copy = doc.createElement('button'),
        cancel = doc.createElement('button');
      copy.type = cancel.type = 'button';
      copy.textContent = '복사';
      cancel.textContent = '취소';
      copy.dataset.role = 'shape-copy-confirm';
      cancel.dataset.role = 'shape-copy-cancel';
      layer.footer.append(copy, cancel);
      layer.setDefaultButton(copy);
      const render = () => {
        copy.disabled = loading || !current() || !(selected(false).length || selected(true).length);
        for (const [group, section] of sections) section.hidden = !shown(group);
      };
      function close() {
        if (disposed) return;
        disposed = true;
        unlisten();
        layer.destroy();
        activeDialog = undefined;
        if (!closed) {
          o.onClose();
          o.onPresentationChange();
        }
      }
      const unlisten = o.editor.registerStateListener(() => {
        notice.textContent = '문서나 선택이 바뀌었습니다. 다시 여세요.';
        render();
      });
      activeDialog = close;
      cancel.addEventListener('click', () => {
        if (active()) close();
      });
      layer.element.addEventListener('compositionstart', (e) => {
        if (e.target) composing.add(e.target);
        render();
      });
      layer.element.addEventListener('compositionend', (e) => {
        if (e.target) composing.delete(e.target);
        key229 = false;
        render();
      });
      layer.element.addEventListener('keydown', (e) => {
        if ((e as KeyboardEvent).keyCode === 229 || (e as KeyboardEvent).isComposing) {
          key229 = true;
          render();
        }
      });
      layer.element.addEventListener('keyup', () => {
        key229 = false;
        render();
      });
      copy.addEventListener('click', () => {
        if (copy.disabled || !current()) return;
        const body = selected(false),
          cell = selected(true);
        try {
          port.clear();
          cellPort.clear();
          if (body.length) port.remember(captured.body, body, current);
          if (cell.length) cellPort.remember(captured.cell, cell, current);
          note(
            cell.length
              ? body.length
                ? '셀 모양과 본문 모양을 기억했습니다. 대상 셀을 블록으로 선택한 뒤 모양 복사를 다시 실행하세요.'
                : '셀 모양을 기억했습니다. 대상 셀을 블록으로 선택한 뒤 모양 복사를 다시 실행하세요.'
              : '선택한 모양 항목을 기억했습니다. 대상 본문을 블록으로 선택한 뒤 모양 복사를 다시 실행하세요.',
          );
          close();
        } catch {
          notice.textContent = errorText();
          render();
        }
      });
      render();
      layer.show(cancel);
      o.onPresentationChange();
      try {
        if (cellMode) captured.cell = await cellPort.readSource(current);
        // 빈 셀에는 글자 모양이 없을 수 있다. 그때는 셀 모양만 복사한다.
        captured.body = await port.readSource(current).catch((error) => {
          if (!cellMode) throw error;
        });
        if (!current()) return true;
        const options = [...(captured.cell?.options ?? []), ...(captured.body?.options ?? [])];
        for (const [value, radio] of radios) {
          if (value === 'none') continue;
          const part = options.filter((d) =>
            value === 'both' ? ['character', 'paragraph'].includes(d.group) : d.group === value,
          );
          radio.disabled = !part.some((d) => d.enabled);
          radio.title = radio.disabled
            ? (part[0]?.reason ?? '현재 모양을 확인할 수 없습니다.')
            : '';
        }
        for (const group of [...(cellMode ? ['cell'] : []), 'character', 'paragraph'] as (
          | 'cell'
          | 'character'
          | 'paragraph'
        )[]) {
          const section = doc.createElement('fieldset'),
            legend = doc.createElement('legend');
          legend.textContent =
            group === 'cell' ? '셀 모양 복사' : group === 'character' ? '글자 모양' : '문단 모양';
          section.append(legend);
          for (const option of options.filter((d) => d.group === group)) {
            const label = doc.createElement('label'),
              input = doc.createElement('input');
            input.type = 'checkbox';
            input.disabled = !option.enabled;
            // 본문 모양은 종류만 고르면 지원하는 항목을 모두 복사한다. 빼고 싶은 항목만 끈다.
            input.checked = group !== 'cell' && option.enabled;
            input.dataset.shapeCopyField = option.id;
            input.setAttribute('aria-label', option.label);
            label.append(
              input,
              doc.createTextNode(option.label + (option.enabled ? '' : ' — ' + option.reason)),
            );
            input.addEventListener('change', render);
            section.append(label);
            controls.push({ input, id: option.id, group });
          }
          sections.set(group, section);
          fields.append(section);
        }
        notice.textContent = '체크한 항목만 복사합니다.';
      } catch {
        if (!disposed) notice.textContent = errorText();
      } finally {
        loading = false;
        if (!disposed) {
          render();
          // 여는 동안 사용자가 옮기지 않았으면 Enter로 바로 복사할 수 있게 한다.
          if (!copy.disabled && doc.activeElement === cancel) copy.focus();
        }
      }
      return true;
    },
    dispose() {
      closed = true;
      activeDialog?.();
      unsubscribe();
      events.abort();
      composing.clear();
      port.dispose();
      cellPort.dispose();
    },
  };
}
