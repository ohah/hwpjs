import type { ControlInsertOptions, FieldText, HeadlessEditor, SelectionTarget } from '@hwpjs/core';
import {
  commandTarget,
  createReferenceTargets,
  type ReferencePlace as Place,
} from './reference-targets.ts';
import { takesBack } from './edit-steps.ts';
import type { ActionAvailability } from './shell-contract.ts';

/** Works the text of cross references out again, and the lines of the table of contents. */
export function createRefreshFieldsTool(options: {
  editor: HeadlessEditor;
  placePage(place: Place): number | null | undefined;
  insert(
    place: Place,
    value: ControlInsertOptions,
    done: string,
    refused: string,
    undoWithPrevious?: boolean,
  ): Promise<boolean>;
  moveCaret(place: Place): Promise<void>;
  /** Writes the table of contents again. Null when there is none, or nothing for it. */
  contents(): Promise<boolean | null>;
  presentation(): ActionAvailability;
  onStatus(text: string): void;
  onClose(): void;
}) {
  const { editor } = options;
  const targets = createReferenceTargets(options);
  let busy = false,
    disposed = false;
  const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 16));

  /** The page of a place is known once the pages are laid out again. */
  async function settled(places: readonly Place[]): Promise<void> {
    for (let turn = 0; turn < 300 && !disposed; turn++) {
      if (places.every((place) => options.placePage(place))) return;
      await pause();
    }
  }
  async function changes() {
    const found = await targets.read();
    const known = found.references.flatMap((reference) => {
      const named = commandTarget(reference.command, found.targets);
      return named ? [{ reference, ...named }] : [];
    });
    await settled(known.flatMap(({ target, content }) => (content === 'page' ? [target] : [])));
    const texts: FieldText[] = [];
    for (const { reference, target, content } of known) {
      const { section, paragraph, start, end } = reference;
      const text = targets.shown(target, content, reference);
      const now = targets.rowOf(reference)?.text.slice(start, end);
      if (text && now !== undefined && text !== now)
        texts.push({ section, paragraph, start, end, text });
    }
    return { texts, lost: found.references.length - known.length };
  }

  return {
    presentation: options.presentation,
    async run() {
      if (busy || disposed) return;
      busy = true;
      try {
        const { selection } = editor.getEditorState() as { selection?: SelectionTarget | null };
        const { formulas } = await targets.read();
        const contents = await options.contents();
        let undoSteps = contents === true ? takesBack(editor) : undefined;
        let joined = contents === true,
          calculated = false,
          changed = 0,
          lost = 0;
        for (const section of formulas) {
          const row = targets.first(section);
          if (!row || !(await options.insert(row, { kind: 'recalculate' }, '', '', joined)))
            continue;
          joined = calculated = true;
          undoSteps = takesBack(editor);
        }
        // Text of another length can move what is behind it to the next page.
        for (let round = 0; round < 3 && !disposed; round++) {
          const found = await changes();
          lost = found.lost;
          if (!found.texts.length) break;
          for (const section of new Set(found.texts.map((text) => text.section))) {
            const fieldTexts = found.texts.filter((text) => text.section === section);
            const { paragraph, start } = fieldTexts[0];
            const place = { section, paragraph, unit: start };
            if (
              !(await options.insert(place, { kind: 'field-texts', fieldTexts }, '', '', joined))
            ) {
              await undoSteps?.();
              return options.onStatus('상호 참조를 새로 고치지 못했습니다.');
            }
            joined = true;
            undoSteps = takesBack(editor);
            if (round === 0) changed += fieldTexts.length;
          }
        }
        if (disposed) return;
        if (joined && selection)
          await options
            .moveCaret({
              section: selection.section,
              paragraph: selection.paragraph,
              unit: selection.startUnit,
            })
            .catch(() => {});
        const done = [
          ...(calculated ? ['표 계산식'] : []),
          ...(contents ? ['차례'] : []),
          ...(changed ? [`상호 참조 ${changed}개`] : []),
        ].join(', ');
        options.onStatus(
          [
            done ? `새로 고쳤습니다: ${done}` : '새로 고칠 내용이 없습니다.',
            ...(lost ? [`대상이 없는 상호 참조가 ${lost}개 있습니다.`] : []),
          ].join(' '),
        );
      } catch {
        if (!disposed) options.onStatus('이 문서의 필드는 새로 고칠 수 없습니다.');
      } finally {
        busy = false;
        if (!disposed) options.onClose();
      }
    },
    dispose() {
      disposed = true;
    },
  };
}
