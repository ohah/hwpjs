import test from 'node:test';
import assert from 'node:assert/strict';
import { sectionObjectContent } from '../../web/preview/section-object-content.mjs';

test('section projection retains only its own original HWP5 drawing roots', () => {
  const roots = [0, 1].map((section) => ({ section, componentNode: 34 }));
  const input = {
    hwp5Drawings: roots,
    hwp5ChartTargets: roots.map(({ section }) => ({ section, controlNode: 11 })),
    pictures: roots.map((root) => ({ section: root.section, pictureNode: 34 })),
  };
  const before = structuredClone(input),
    declared = new Map([
      [0, {}],
      [1, {}],
    ]);
  for (const section of [0, 1]) {
    const projected = sectionObjectContent(input, section, declared);
    assert.deepEqual(projected.hwp5Drawings, [roots[section]]);
    assert.equal(projected.hwp5Drawings[0], roots[section]);
    assert.deepEqual(projected.hwp5ChartTargets, [input.hwp5ChartTargets[section]]);
    assert.deepEqual(projected.pictures, [input.pictures[section]]);
  }
  assert.deepEqual(input, before);
});

test('section projection validates original root ownership before filtering', () => {
  for (const roots of [null, {}, [null], [{}], [{ section: -1 }], [{ section: 0.5 }]])
    assert.throws(() => sectionObjectContent({ hwp5Drawings: roots }, 0), {
      message: 'AmbiguousSectionObjects',
    });
  assert.throws(
    () =>
      sectionObjectContent(
        { hwp5Drawings: [{ section: 2 }] },
        0,
        new Map([
          [0, {}],
          [1, {}],
        ]),
      ),
    { message: 'UnsupportedPageSections' },
  );
});

test('a chart is absent in a different section, and an undeclared owner is rejected', () => {
  const declared = new Set([0, 1]);
  const row = { section: 0, controlNode: 9 };
  assert.deepEqual(
    sectionObjectContent({ hwp5ChartTargets: [row] }, 1, declared).hwp5ChartTargets,
    [],
  );
  assert.throws(
    () => sectionObjectContent({ hwp5ChartTargets: [row] }, 1, new Set([1])),
    /UnsupportedPageSections/,
  );
});
