import type { CharacterFontLanguage, FormatTextRangesRequest } from '@hwpjs/core';
import { createFontNameView, type FontNameViewState } from './font-name-view.ts';
import { createTextColorView } from './text-color-view.ts';
// @ts-ignore The same checks as for a text selection.
import { characterColorArg } from '../../../js/character-color-args.mjs';
// @ts-ignore The same checks as for a text selection.
import { characterFontNameArgs } from '../../../js/character-font-name-args.mjs';
// @ts-ignore Canonical language order.
import { FONT_LANGUAGES } from '../../../js/font-face-identity.mjs';

interface ChosenCells {
  readonly writable: boolean;
  format(request: Pick<FormatTextRangesRequest, 'patch'>): void;
}
type FontFace = { readonly language: string; readonly name: string };
const languages = FONT_LANGUAGES as readonly CharacterFontLanguage[];
const every = <T>(value: T) =>
  Object.fromEntries(languages.map((language) => [language, value])) as Record<
    CharacterFontLanguage,
    T
  >;
const passes = (check: () => unknown) => {
  try {
    check();
    return true;
  } catch {
    return false;
  }
};

/** The dialogs for the color and the font of chosen table cells. The cells are kept while one is open. */
export function createCellBlockValueTool(options: {
  root: HTMLElement;
  capture(): ChosenCells | null | undefined;
  fontFaces(): readonly FontFace[];
}) {
  let view: { show(): void; dispose(): void; isComposing(): boolean } | undefined;
  const close = () => {
    view?.dispose();
    view = undefined;
  };
  const cancel = () => {
    if (!view?.isComposing()) close();
  };
  const apply = (cells: ChosenCells, patch: FormatTextRangesRequest['patch']) => {
    close();
    cells.format({ patch });
  };

  function openColor(cells: ChosenCells) {
    let draft = '';
    const valid = () => passes(() => characterColorArg(draft));
    const refresh = () =>
      dialog.update({
        value: null,
        reason: null,
        draft,
        pending: false,
        stale: false,
        error: draft && !valid() ? 'InvalidCharacterColor' : null,
        canApply: valid(),
      });
    const dialog = createTextColorView(options.root, {
      onInput(value) {
        draft = value;
        refresh();
      },
      onApply() {
        if (valid())
          apply(cells, { character: { textColor: Number.parseInt(draft.slice(1), 16) } });
      },
      onCancel: cancel,
    });
    view = dialog;
    refresh();
    dialog.show();
  }

  function openFont(cells: ChosenCells, first: FontNameViewState['language']) {
    let language = first,
      draft = '';
    const faces = options.fontFaces();
    const lists = new Map<string | null, readonly string[]>([[null, []]]);
    for (const id of ['representative', ...languages])
      lists.set(id, [
        ...new Set(
          faces
            .filter((face) => id === 'representative' || face.language.toLowerCase() === id)
            .map((face) => face.name),
        ),
      ]);
    const valid = () =>
      language !== null &&
      passes(() =>
        characterFontNameArgs(language === 'representative' ? languages[0] : language, draft),
      );
    const refresh = () =>
      dialog.update({
        languages,
        values: every({ kind: 'unknown' as const }),
        reasons: every(null),
        language,
        draft,
        suggestions: lists.get(language)!,
        pending: false,
        refreshRequired: false,
        stale: false,
        error: draft && !valid() ? 'InvalidFontName' : null,
        canApply: valid(),
      });
    const dialog = createFontNameView(options.root, {
      onLanguage(value) {
        language = value === '' ? null : (value as CharacterFontLanguage | 'representative');
        refresh();
      },
      onInput(value) {
        draft = value;
        refresh();
      },
      onApply() {
        if (!valid()) return;
        const chosen = language === 'representative' ? languages : [language!];
        apply(cells, {
          character: {
            fonts: Object.fromEntries(
              (chosen as readonly CharacterFontLanguage[]).map((id) => [id, { name: draft }]),
            ),
          },
        });
      },
      onCancel: cancel,
    });
    view = dialog;
    refresh();
    dialog.show();
  }

  return {
    /** Opens the dialog when cells are chosen. */
    open(action: { command: string; language?: FontNameViewState['language'] }): boolean {
      const cells = options.capture();
      if (!cells?.writable) return false;
      close();
      if (action.command === 'text-color') openColor(cells);
      else openFont(cells, action.language ?? 'representative');
      return true;
    },
    dispose: close,
  };
}
