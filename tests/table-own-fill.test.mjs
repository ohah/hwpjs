import assert from 'node:assert/strict';
import test from 'node:test';
import { tableBorderPaintIndex, tableBorderPlanForBox } from '../web/preview/table-border-plan.mjs';

const pattern = (background) => ({
  fill_known: true,
  unknown_fill_bytes: null,
  extra_bytes: 0,
  additional_bytes: 0,
  gradient: null,
  image: null,
  alpha: null,
  fill_flags: 1,
  pattern: { kind: -1, background, foreground: 0 },
});
const line = { kind: 0, width: 0, color: 0 };
const bare = { ...pattern(0), fill_flags: 0, pattern: null };
const looks = { attributes: 0 };

test('표 자체의 배경색은 배경이 없는 셀에 보인다', () => {
  const cell = (listNode, border_fill_id) => ({
    listNode,
    layoutSource: { table_record_node: 1, list_node: listNode, border_fill_id },
  });
  const content = {
    hwp5BorderFillSources: [
      { id: 1, ...looks, borders: [line, line, line, line, line], ...bare },
      { id: 2, ...looks, borders: [line, line, line, line, line], ...pattern(0xffffff) },
      { id: 3, ...looks, borders: [line, line, line, line, line], ...pattern(0x0000ff) },
    ],
    tables: [
      {
        section: 0,
        tableNode: 1,
        layoutSource: { table_record_node: 1, border_fill_id: 2, zone_count: 0 },
        cells: [cell(5, 1), cell(6, 3)],
      },
    ],
  };
  const index = tableBorderPaintIndex(content);
  const fill = (listNode) =>
    tableBorderPlanForBox(index, { section: 0, tableNode: 1, listNode }).fill;
  assert.deepEqual(fill(5), { state: 'solid', color: '#ffffff' });
  assert.deepEqual(fill(6), { state: 'solid', color: '#ff0000' });
});
