import type { HeadlessEditor, ParagraphBullet } from '@hwpjs/core';
import { createParagraphShapeApi, type ParagraphShapeCoreApi } from './paragraph-shape-api.ts';
import { isRangeShapeTarget } from './range-shape-target.ts';
import type { SurfaceFormattingHost } from './surface-formatting-port.ts';
import { numberingShapes, type DefineParagraph } from './definition-tools.ts';

const field = 'paragraph.bullet';
const lastLevel = 6;
const commands = [
  'paragraph-number',
  'paragraph-outline',
  'deepen-number',
  'raise-number',
] as const;
export type ParagraphNumberCommand = (typeof commands)[number];
export const isParagraphNumberCommand = (command: string): command is ParagraphNumberCommand =>
  (commands as readonly string[]).includes(command);
export const paragraphNumberCommands = commands;
const reasons: Readonly<Record<string, string>> = {
  MissingSelection: '번호를 붙일 문단에 커서를 놓으세요.',
  MissingNumberingDefinition: '이 문서에는 문단 번호 정의가 없어 번호를 붙일 수 없습니다.',
  NotNumbered: '문단 번호가 있는 문단에서 수준을 바꿀 수 있습니다.',
};
type Numbered = Extract<ParagraphBullet, { kind: 'number' | 'outline' }>;

/** 문단 번호를 붙이거나 떼고 수준을 바꾼다. 번호 모양은 마지막에 고른 것이나 문서의 첫 번호 정의를 쓴다. */
export function createParagraphNumberTool(options: {
  editor: HeadlessEditor;
  core: ParagraphShapeCoreApi;
  getHost(): SurfaceFormattingHost | undefined;
  /** 문서에 번호 정의를 더하고 고른 문단에 붙인다. */
  define?: DefineParagraph;
  /** 개요 번호 모양이 없는 구역에 하나 만든다. */
  prepareOutline?(): Promise<boolean>;
  onStatus(message: string): void;
}) {
  const { editor } = options;
  const api = createParagraphShapeApi(editor, options.core, options.getHost);
  let disposed = false;
  /** 마지막에 고른 번호 모양. 다음 문단에도 같은 모양을 붙인다. */
  let preferred: number | undefined;
  /** 방금 만든 글머리표나 번호. 고른 셀 모두에 붙일 때 쓴다. */
  let made: { readonly kind: string; readonly id: number } | undefined;

  function next(
    command: ParagraphNumberCommand,
    current: unknown,
    numberings: readonly number[],
  ): ParagraphBullet {
    const kind = (current as Numbered | null)?.kind;
    const numbered = kind === 'number' || kind === 'outline' ? (current as Numbered) : null;
    if (command === 'paragraph-outline')
      return kind === 'outline' ? { kind: 'none' } : { kind: 'outline', id: 0, level: 0 };
    if (command === 'paragraph-number') {
      if (kind === 'number') return { kind: 'none' };
      const id =
        preferred !== undefined && numberings.includes(preferred) ? preferred : numberings[0];
      if (id === undefined) throw Error('MissingNumberingDefinition');
      return { kind: 'number', id, level: 0 };
    }
    if (!numbered) throw Error('NotNumbered');
    const level = (numbered.level ?? 0) + (command === 'deepen-number' ? 1 : -1);
    return { ...numbered, level: Math.min(lastLevel, Math.max(0, level)) };
  }
  const tool = {
    /** 커서가 있는 문단의 번호 모양을 다음에도 쓴다. */
    async remember() {
      const target = api.target(editor.getEditorState());
      if (!target) return;
      const { observations } = await api.query(target, { fields: [field] }).catch(() => ({
        observations: null,
      }));
      const observed = observations?.aggregate[field];
      const bullet =
        observed?.state === 'known'
          ? (observed.value as Exclude<ParagraphBullet, { kind: 'none' }> | null)
          : null;
      if (bullet?.kind === 'number') preferred = bullet.id;
      made = bullet?.id ? bullet : undefined;
    },
    /** 마지막에 고른 번호 모양을 고른 셀 모두에 붙인다. 모양을 만든 편집과 함께 되돌아간다. */
    async spread() {
      const target = api.target(editor.getEditorState());
      if (!made || !isRangeShapeTarget(target)) return;
      const { kind, id } = made;
      const bullet: ParagraphBullet =
        kind === 'number' ? { kind: 'number', id, level: 0 } : { kind: 'existing', id };
      const patch = { paragraph: { bullet } };
      const result = await target.apply(patch, true).catch(() => null);
      if (!disposed && (!result || result.error)) options.onStatus('첫 셀에만 적용했습니다.');
    },
    async run(command: ParagraphNumberCommand) {
      try {
        if (command === 'paragraph-outline' && !(await options.prepareOutline?.())) return;
        const state = editor.getEditorState();
        const target = api.target(state);
        if (state.status !== 'ready' || !target) throw Error('MissingSelection');
        const capabilities = await api.capabilities({ token: state.token });
        const { observations } = await api.query(target, { fields: [field] });
        if (disposed || editor.getEditorState() !== state) return;
        const observed = observations.aggregate[field];
        const numberings = (capabilities.atomic && capabilities.numberings) || [];
        const current = observed?.state === 'known' ? observed.value : null;
        // 새 문서에는 번호 정의가 없다. 한글의 첫 모양으로 하나 만든다.
        if (command === 'paragraph-number' && !numberings.length && options.define) {
          const [levels] = Object.values(numberingShapes);
          const placed = await options.define(
            (paragraphs) => ({ kind: 'numbering', numbering: { levels, paragraphs } }),
            '문단 번호 1수준을 적용했습니다.',
          );
          if (placed) await tool.remember();
          return;
        }
        const bullet = next(command, current, numberings);
        const result = await api.dispatch(api.command, {
          target,
          selectionVersion: state.stateVersion,
          patch: { paragraph: { bullet } },
        });
        if (disposed) return;
        if (result.error) throw Error(result.error);
        const outline = bullet.kind === 'outline' || command === 'paragraph-outline';
        options.onStatus(
          bullet.kind === 'none'
            ? `${outline ? '개요를' : '문단 번호를'} 없앴습니다.`
            : `${outline ? '개요' : '문단 번호'} ${((bullet as Numbered).level ?? 0) + 1}수준을 적용했습니다.`,
        );
      } catch (error) {
        const code = error instanceof Error ? error.message : '';
        if (!disposed) options.onStatus(reasons[code] ?? '현재 문단에는 번호를 붙일 수 없습니다.');
      }
    },
    dispose() {
      disposed = true;
    },
  };
  return tool;
}
