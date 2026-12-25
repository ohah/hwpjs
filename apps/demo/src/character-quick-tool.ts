import type { CharacterFormattingPatch, FormattingQueryResult } from '@hwpjs/core';
import type { CharacterShapePort } from './character-shape-port.ts';
import type { ActionAvailability } from './shell-contract.ts';

type Aggregate = FormattingQueryResult['observations']['aggregate'];
type Plan = (values: Aggregate) => CharacterFormattingPatch;
/** 여러 값이 섞였거나 읽을 수 없으면 짐작해서 고치지 않는다. */
const known = (values: Aggregate, field: string): unknown => {
  const observed = values[`character.${field}`];
  if (observed?.state === 'mixed') throw Error('MixedCharacterValue');
  if (observed?.state !== 'known') throw Error('UnknownCharacterValue');
  return observed.value;
};
/** 언어마다 지금 값에서 1%씩 옮긴다. */
const step =
  (field: 'charSpacing' | 'ratio', by: number, minimum: number, maximum: number): Plan =>
  (values) => ({
    [field]: Object.fromEntries(
      Object.entries(known(values, field) as Record<string, number>).map(([language, value]) => [
        language,
        Math.min(maximum, Math.max(minimum, value + by)),
      ]),
    ),
  });
const script =
  (kind: 'superscript' | 'subscript'): Plan =>
  (values) => {
    const effects = values['character.effects'];
    const current =
      effects?.state === 'known'
        ? (effects.value as { script?: string } | null)?.script
        : undefined;
    return { effects: { script: current === kind ? 'normal' : kind } };
  };
const color =
  (textColor: number): Plan =>
  () => ({ textColor });
const plans = {
  'widen-char-spacing': step('charSpacing', 1, -50, 50),
  'narrow-char-spacing': step('charSpacing', -1, -50, 50),
  'widen-char-ratio': step('ratio', 1, 50, 200),
  'narrow-char-ratio': step('ratio', -1, 50, 200),
  superscript: script('superscript'),
  subscript: script('subscript'),
  'plain-text': () => ({
    bold: false,
    italic: false,
    underline: { kind: 'none' },
    strike: { enabled: false },
    outlineKind: 'none',
    effects: { relief: 'none', script: 'normal' },
    shadow: { kind: 'none' },
  }),
  'text-color-black': color(0x000000),
  'text-color-red': color(0xff0000),
  'text-color-blue': color(0x0000ff),
  'text-color-purple': color(0xff00ff),
  'text-color-green': color(0x00ff00),
  'text-color-yellow': color(0xffff00),
  'text-color-cyan': color(0x00ffff),
  'text-color-white': color(0xffffff),
} satisfies Record<string, Plan>;
export type CharacterQuickCommand = keyof typeof plans;
const messages: Readonly<Record<string, string>> = {
  MissingSelection: '모양을 바꿀 글자를 먼저 선택하세요.',
  EmptyCharacterSelection: '모양을 바꿀 글자를 먼저 선택하세요.',
  MixedCharacterValue: '선택한 글자의 값이 서로 달라 한 단계씩 바꿀 수 없습니다.',
};

/** 창을 열지 않고 선택한 글자의 모양을 바로 바꾼다. 쓰기 권한은 글자 모양 창과 같은 port가 판단한다. */
export function createCharacterQuickTool(options: {
  port: CharacterShapePort;
  onStatus: (message: string) => void;
}) {
  let closed = false;
  return {
    presentation(dialog: ActionAvailability | undefined) {
      const availability = dialog ?? { enabled: false };
      return Object.fromEntries(
        Object.keys(plans).map((command) => [command, availability]),
      ) as Record<CharacterQuickCommand, ActionAvailability>;
    },
    handles: (command: string): command is CharacterQuickCommand => Object.hasOwn(plans, command),
    async action(command: CharacterQuickCommand): Promise<void> {
      try {
        const observation = options.port.capture();
        await options.port.prepare(observation);
        const values = options.port.atomic(observation)?.query.observations.aggregate;
        if (!values) throw Error('AtomicCharacterUnavailable');
        const applied = await options.port.apply(
          observation,
          { atomic: plans[command](values) },
          () => !closed,
        );
        if (closed) return;
        if (applied.kind === 'rejected') throw Error(applied.error);
        const error = applied.kind === 'command' ? applied.result.error : undefined;
        if (error) throw Error(error);
        options.onStatus('글자 모양을 바꿨습니다.');
      } catch (error) {
        const code = error instanceof Error ? error.message : '';
        if (!closed)
          options.onStatus(messages[code] ?? '현재 선택의 글자 모양을 바꿀 수 없습니다.');
      }
    },
    dispose() {
      closed = true;
    },
  };
}
