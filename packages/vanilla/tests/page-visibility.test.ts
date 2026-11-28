import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstVisiblePage, indexPageVisibility } from '../src/page-visibility.ts';

test('ordered layouts find a late visible page without revisiting preceding pages', () => {
  let reads = 0;
  const pages = Array.from({ length: 10_000 }, (_, index) => ({
    paper: {
      x: index % 2 === 0 ? 0 : 600,
      get y() {
        reads++;
        return index * 1000;
      },
      width: 500,
      height: 900,
    },
  }));
  const visibility = indexPageVisibility(pages);
  assert.ok(visibility?.verticallyOrdered);
  reads = 0;
  assert.equal(firstVisiblePage(visibility, 10, 9_998_000, 490, 9_998_300), 9_999);
  assert.ok(reads < 30);
  assert.equal(firstVisiblePage(visibility, 10, 9_998_900, 490, 9_999_000), null);
  assert.equal(firstVisiblePage(visibility, 500, 9_998_000, 600, 10_000_000), null);
  assert.equal(firstVisiblePage(visibility, 601, 9_998_000, 900, 10_000_000), 10_000);
});

test('overlapping or unordered paper bounds keep layout order and reject invalid geometry', () => {
  const visibility = indexPageVisibility([
    { paper: { x: 500, y: 100, width: 700, height: 800 } },
    { paper: { x: 0, y: 0, width: 1100, height: 900 } },
    { paper: { x: 0, y: 120, width: 800, height: 100 } },
  ]);
  assert.ok(visibility && !visibility.verticallyOrdered);
  assert.equal(firstVisiblePage(visibility, 500, 105, 1000, 200), 1);
  assert.equal(firstVisiblePage(visibility, 0, 105, 500, 200), 2);
  assert.equal(indexPageVisibility([{ paper: { x: 0, y: 0, width: 0, height: 1 } }]), null);
  assert.equal(indexPageVisibility([undefined]), null);
});
