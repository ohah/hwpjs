import type { SelectionTarget } from './commands.ts';

/** 본문 문단이나 저장된 표의 셀 문단입니다. 머리말·각주·글상자는 여기에 들지 않습니다. */
export function selectsBodyOrCell(target: Pick<SelectionTarget, 'owner' | 'section'>): boolean {
  const prefix = `section:${target.section}:`;
  return (
    target.owner.startsWith(prefix) &&
    /^(?:body|table:\d+:list:\d+)$/.test(target.owner.slice(prefix.length))
  );
}
