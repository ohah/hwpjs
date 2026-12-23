import type { ParagraphFormattingPatch } from '@hwpjs/core';
import type { ParagraphShapePresentation } from './paragraph-shape-controller.ts';
import { paragraphMeasure, type ParagraphMeasure } from './paragraph-shape-number.ts';
type Kind = NonNullable<ParagraphFormattingPatch['spacing']>['kind'];
export const paragraphSpacingLabels: Record<Kind, string> = {
  percent: '글자에 따라',
  fixed: '고정 값',
  between: '여백만 지정',
  at_least: '최소',
};
const isKind = (value: unknown): value is Kind =>
  typeof value === 'string' && Object.hasOwn(paragraphSpacingLabels, value);
export function paragraphSpacingInput(model: ParagraphShapePresentation) {
  const values = model.captured?.result.observations.aggregate;
  const original = values?.['paragraph.spacing.kind'];
  const amount = values?.['paragraph.spacing.value'];
  const capabilities = model.captured?.capabilities;
  const declared = capabilities?.atomic ? capabilities.fields : undefined;
  const kind = original?.state === 'known' ? original.value : undefined;
  // 문단마다 종류가 다르면 값의 단위도 다르다. 종류를 새로 고르면 그 단위로 다시 적는다.
  const mixed = original?.state === 'mixed';
  const source = paragraphMeasure(amount?.unit);
  const sourceKnown = isKind(kind) && source === (kind === 'percent' ? 'percent' : 'distance');
  const available = !!(
    declared?.['paragraph.spacing.kind']?.writable &&
    declared?.['paragraph.spacing.value']?.writable &&
    original?.writable &&
    (mixed || (amount?.writable && sourceKnown))
  );
  const draftKind = model.draft.get('paragraph.spacing.kind');
  const effective = draftKind ?? kind;
  const kindChanged = draftKind !== undefined && draftKind !== kind;
  const measure: ParagraphMeasure | null =
    (kindChanged ? available : sourceKnown) && isKind(effective)
      ? effective === 'percent'
        ? 'percent'
        : 'distance'
      : null;
  return {
    available,
    reason: '원본 종류·단위와 두 필드의 쓰기 권한을 확인할 수 없습니다.',
    kindChanged,
    mixed,
    measure,
    unit: measure === 'percent' ? '%' : measure === 'distance' ? 'pt' : '',
    needsValue: kindChanged && !model.draft.has('paragraph.spacing.value'),
  };
}
