import type { SelectionTarget } from './commands.ts';

/** 링크와 누름틀, 메모를 넣을 수 있는 글입니다. 본문과 셀에 각주·미주·머리말·꼬리말·글상자의 글을 더합니다. */
export function takesLink(target: Pick<SelectionTarget, 'owner' | 'section'>): boolean {
  const prefix = `section:${target.section}:`;
  return (
    selectsBodyOrCell(target) ||
    (target.owner.startsWith(prefix) &&
      /^(?:(?:footnote|endnote|header|footer):\d+|drawing:\d+:text):list:\d+$/.test(
        target.owner.slice(prefix.length),
      ))
  );
}

/** 표를 넣을 수 있는 글입니다. 본문과 셀, 머리말·꼬리말, 글상자의 글입니다. */
export function holdsTable(target: Pick<SelectionTarget, 'owner' | 'section'>): boolean {
  return takesLink(target) && !/^section:\d+:(?:footnote|endnote):/.test(target.owner);
}

/** 본문 문단이나 저장된 표의 셀 문단입니다. 머리말·각주·글상자는 여기에 들지 않습니다. */
export function selectsBodyOrCell(target: Pick<SelectionTarget, 'owner' | 'section'>): boolean {
  const prefix = `section:${target.section}:`;
  return (
    target.owner.startsWith(prefix) &&
    /^(?:body|table:\d+:list:\d+)$/.test(target.owner.slice(prefix.length))
  );
}
