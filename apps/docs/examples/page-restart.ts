import type { HeadlessEditor } from '@ohah/hwpjs';

declare const editor: HeadlessEditor;

// 여기부터 문서에 보입니다.
import { EDIT_PAGE_RESTART_COMMAND } from '@ohah/hwpjs';

const read = await editor.getPageRestarts({ section: 0 });
if (read.state === 'available') {
  const entry = read.entries.find((item) => item.number === 7);
  if (entry) {
    await editor.dispatchCommand(EDIT_PAGE_RESTART_COMMAND, { target: entry.target, number: 30 });
  }
}
