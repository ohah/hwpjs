import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { layoutHwp5PageContent } from '../web/preview/hwp5-page-layout.mjs';
import { layoutPageContent } from '../web/preview/page-content-layout.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { floatingObjects, groupAround } from '../web/preview/object-arrangement.mjs';
import { groupMembers, objectDetail, objectLocked } from '../web/preview/object-details.mjs';
import { lookEdits, memberLook, objectLook } from '../web/preview/object-look.mjs';
import { resizeEdit, rewrittenFrame } from '../web/preview/object-frame.mjs';
import {
  dropCapAt,
  dropCapEdits,
  dropCapRemoval,
  dropCapSource,
  dropCapText,
} from '../web/preview/drop-cap.mjs';
import { editedPoints, nearestEdge, pagePoints, pointsOf } from '../web/preview/object-points.mjs';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const fixture = (name) =>
  new Uint8Array(
    readFileSync(new URL('../apps/docs/docs/public/editor/fixtures/' + name, import.meta.url)),
  );
async function open(format, bytes) {
  const runtime = createReaderRuntime({ wasmModule });
  const ask = async (message) => {
    const reply = await runtime.request(message);
    assert.equal(reply.error, undefined, reply.error);
    return reply;
  };
  await ask({ kind: 'load', format, bytes });
  let { content } = await ask({ kind: 'enable' });
  return {
    get content() {
      return content;
    },
    async edit(...edits) {
      content = (await ask({ kind: 'edit-objects', edits })).content ?? content;
    },
    async travel(kind) {
      ({ content } = await ask({ kind }));
    },
    save: async () => (await ask({ kind: 'save', allowStaleLayout: true })).bytes,
  };
}
const change = (name, node, more = {}) => ({
  action: 'rewrite',
  change: name,
  section: 0,
  node,
  ...more,
});
const insert = (format, options) => ({
  action: 'insert',
  section: 0,
  paragraph: 0,
  // The settings of the section stand in front of the text of HWP.
  unit: format === 'hwp5' ? 16 : 0,
  options,
});
const formats = [
  ['hwpx', 'hwpx'],
  ['hwp5', 'hwp'],
];
const target = ({ content }, index = 0) => floatingObjects(content, 0)[index].target;

for (const [format, extension] of formats)
  test(format + ': the points of a polygon and of a curve move, come and go', async () => {
    for (const kind of ['polygon', 'curve']) {
      const document = await open(format, fixture('charstyle.' + extension));
      const points = [
        [0, 6000],
        [3000, 0],
        [6000, 5000],
        [9000, 1000],
      ];
      await document.edit(
        insert(format, { kind, box: { width: 9000, height: 6000, x: 20000, y: 40000, points } }),
      );
      const own = pointsOf(document.content, target(document));
      assert.deepEqual(own.points, points);
      assert.equal(own.curved, kind === 'curve');
      // The page puts it at places that a computer cannot write down exactly.
      const box = { x: 436.8 + 1e-9, y: 103.1, width: 120, height: 80 };
      const placed = pagePoints(own, box);
      // A new point on the last part, 10 pixels above the box.
      const [left, top] = [placed[0][0], placed[1][1]];
      const at = [left + 100, top - 10],
        edge = nearestEdge(placed, [left + 100, top + 40]);
      assert.equal(edge, 2);
      placed.splice(edge + 1, 0, at);
      await document.edit(editedPoints(own, box, placed, own.modes.toSpliced(3, 0, own.modes[2])));
      const saved = await open(format, await document.save());
      const next = pointsOf(saved.content, target(saved));
      assert.deepEqual(next.points, [
        [0, 6750],
        [3000, 750],
        [6000, 5750],
        [7500, 0],
        [9000, 1750],
      ]);
      const { source } = saved.content.polygons[0];
      assert.deepEqual(
        [
          source.geometry.height,
          source.geometry.vertical_offset,
          source.geometry.horizontal_offset,
        ],
        [6750, 39250, 20000],
      );
      // A curve goes smoothly through its points and a polygon straight.
      assert.equal(source.rendering_polygon.length > 5, kind === 'curve');
      await document.travel('undo');
      assert.deepEqual(pointsOf(document.content, target(document)).points, points);
    }
  });

for (const [format, extension] of formats)
  test(format + ': one object of a group moves and looks different', async () => {
    const document = await open(format, fixture('shaperect.' + extension));
    const [first, second] = floatingObjects(document.content, 0);
    await document.edit(
      change('group', first.node, {
        members: [
          { node: first.node, x: 0, y: 0 },
          { node: second.node, x: 3000, y: 9000 },
        ],
      }),
    );
    const group = ({ content }) =>
      floatingObjects(content, 0).find(({ node }) => groupAround(content, 0, node)).target;
    const members = groupMembers(document.content, group(document));
    assert.equal(members.length, 2);
    const look = memberLook(document.content, group(document), members[1].nodes[0]);
    assert.deepEqual([look.horizontalOffset, look.verticalOffset], [3000, 9000]);
    const before = rewrittenFrame(document.content, group(document)).frame;
    await document.edit(
      ...lookEdits(look, {
        horizontalOffset: -2000,
        line: { color: '#ff0000', width: 200, style: 1 },
        fill: '#00ff80',
      }),
    );
    const saved = await open(format, await document.save());
    const [, moved] = groupMembers(saved.content, group(saved));
    const now = memberLook(saved.content, group(saved), moved.nodes[0]);
    // The group begins where its leftmost object does.
    assert.equal(now.horizontalOffset, 0);
    assert.deepEqual(now.line, { color: '#ff0000', width: 200, style: 1 });
    assert.equal(now.fill, '#00ff80');
    const after = rewrittenFrame(saved.content, group(saved)).frame;
    assert.equal(after.horizontalOffset, before.horizontalOffset - 2000);
    assert.equal(after.width, before.width + 2000);
  });

for (const [format, extension] of formats)
  test(format + ': one object of a group gets another size and another one goes', async () => {
    const document = await open(format, fixture('shaperect.' + extension));
    const [first, second] = floatingObjects(document.content, 0);
    await document.edit(
      change('group', first.node, {
        members: [
          { node: first.node, x: 0, y: 0 },
          { node: second.node, x: 3000, y: 9000 },
        ],
      }),
    );
    const group = ({ content }) =>
      floatingObjects(content, 0).find(({ node }) => groupAround(content, 0, node)).target;
    const part = (own, index) =>
      memberLook(own.content, group(own), groupMembers(own.content, group(own))[index].nodes[0]);
    const [low, look] = [part(document, 0), part(document, 1)];
    const before = rewrittenFrame(document.content, group(document)).frame;
    const [width, height] = [look.width + 20000, look.height + 1500];
    const [edit] = lookEdits(look, { width, height, horizontalOffset: 4000 });
    assert.deepEqual([edit.x, edit.y, edit.width, edit.height], [1000, 0, width, height]);
    await document.edit(edit);
    const saved = await open(format, await document.save());
    const now = part(saved, 1);
    assert.deepEqual(
      [now.width, now.height, now.horizontalOffset, now.verticalOffset],
      [width, height, 4000, 9000],
    );
    // The other one stays as it is, and the group reaches around both.
    const other = part(saved, 0);
    assert.deepEqual([other.width, other.height], [low.width, low.height]);
    const after = rewrittenFrame(saved.content, group(saved)).frame;
    assert.equal(after.width, 4000 + width);
    assert.equal(after.horizontalOffset, before.horizontalOffset);

    const node = group(saved).drawingNode;
    await saved.edit(change('part-remove', node, { inside: other.inside }));
    const left = await open(format, await saved.save());
    assert.equal(groupMembers(left.content, group(left)).length, 1);
    const alone = part(left, 0);
    assert.deepEqual(
      [alone.width, alone.height, alone.horizontalOffset, alone.verticalOffset],
      [width, height, 0, 0],
    );
    const end = rewrittenFrame(left.content, group(left)).frame;
    assert.equal(end.horizontalOffset, before.horizontalOffset + 4000);
    assert.equal(end.width, width);
    const last = group(left).drawingNode;
    await assert.rejects(left.edit(change('part-remove', last, { inside: alone.inside })));
    await saved.travel('undo');
    assert.equal(groupMembers(saved.content, group(saved)).length, 2);
  });

for (const [format, extension] of formats)
  test(format + ': a shape is filled with a pattern and with gradients', async () => {
    let document = await open(format, fixture('shaperect.' + extension));
    for (const fill of [
      'pattern:BACK_SLASH:#ffeecc:#3366cc',
      'gradient:LINEAR:45:50:50:#ff0000:#0000ff',
      'gradient:RADIAL:0:30:70:#ffffff:#008000',
      'gradient:SQUARE:0:50:50:#ffffff:#008000',
      '#123456',
      'none',
    ]) {
      await document.edit(...lookEdits(objectLook(document.content, target(document)), { fill }));
      document = await open(format, await document.save());
      assert.equal(objectLook(document.content, target(document)).fill, fill);
    }
  });

for (const [format, extension] of formats)
  test(format + ': an object is protected and counted with others', async () => {
    const document = await open(format, fixture('shaperect.' + extension));
    const look = objectLook(document.content, target(document));
    assert.equal(look.numbers, 1);
    assert.equal(look.locked, format === 'hwpx' ? false : null);
    await document.edit(...lookEdits(look, { numbers: 2, locked: true, width: look.width + 750 }));
    const saved = await open(format, await document.save());
    const now = objectLook(saved.content, target(saved));
    assert.equal(now.numbers, 2);
    assert.equal(now.width, look.width + 750);
    assert.equal(objectLocked(saved.content, target(saved)), format === 'hwpx');
    if (format === 'hwpx') {
      await assert.rejects(saved.edit(change('place', now.node, { x: 0, y: 0 })));
      await saved.edit(...lookEdits(now, { locked: false, horizontalOffset: 5000 }));
      assert.equal(objectLook(saved.content, target(saved)).horizontalOffset, 5000);
    }
  });

test('hwpx: a file that writes its colors backwards gets new ones that way too', async () => {
  // Hancom Office 10.0.0.5060 made this file.
  const document = await open('hwpx', fixture('shaperect.hwpx'));
  const known = new Set(floatingObjects(document.content, 0).map(({ order }) => order));
  await document.edit(
    insert('hwpx', {
      kind: 'rectangle',
      box: {
        width: 6000,
        height: 6000,
        x: 9000,
        y: 9000,
        look: { lineColor: 0xff0000, lineWidth: 100, fill: 0x0000ff },
      },
    }),
  );
  const added = ({ content }) =>
    floatingObjects(content, 0).find(({ order }) => !known.has(order)).target;
  const look = objectLook(document.content, added(document));
  assert.deepEqual([look.line.color, look.fill], ['#ff0000', '#0000ff']);
  await document.edit(
    ...lookEdits(look, { fill: '#00ffff', shadow: { kind: 4, color: '#ff8000', x: 300, y: 300 } }),
  );
  const saved = await open('hwpx', await document.save());
  const now = objectLook(saved.content, added(saved));
  assert.deepEqual([now.line.color, now.fill, now.shadow.color], ['#ff0000', '#00ffff', '#ff8000']);
  assert.equal(objectDetail(saved.content, added(saved)).drop, 0);
});

for (const [format, extension] of formats)
  test(format + ': a first letter goes into a box, changes and comes back', async () => {
    const document = await open(format, fixture('parashape.' + extension));
    const place = { section: 0, paragraph: 3 };
    const text = ({ content }) => content.paragraphs.find((row) => row.paragraph === 3).text;
    const before = text(document);
    const decorate = async (look) => {
      const first = dropCapEdits(document.content, place, look);
      await document.edit(...first.edits);
      await document.edit(...dropCapText(document.content, place, { ...first, ...look }).edits);
    };
    await decorate({ style: 'double', line: '#ff0000', fill: '#ffff00', gap: 850 });
    assert.equal(text(document), '\ufffc' + before.slice(1));
    const made = dropCapAt(document.content, place);
    assert.deepEqual(
      [made.style, made.letter, made.line, made.fill, made.gap],
      ['double', before[0], '#ff0000', '#ffff00', 850],
    );
    await decorate({ style: 'margin', line: null, fill: null, gap: 300 });
    const saved = await open(format, await document.save());
    const now = dropCapSource(saved.content, place);
    assert.deepEqual([now.made, now.style, now.line, now.fill], [true, 'margin', null, null]);
    await saved.edit(dropCapRemoval(saved.content, place));
    assert.equal(text(saved), before);
    assert.equal(dropCapAt(saved.content, place), null);
  });

for (const [format, extension] of formats)
  test(format + ': a caption goes to another side with another gap', async () => {
    const document = await open(format, fixture('textbox.' + extension));
    const look = objectLook(document.content, target(document));
    assert.equal(look.caption.side, 3);
    await document.edit(...lookEdits(look, { caption: { side: 2, gap: 1417, whole: true } }));
    const saved = await open(format, await document.save());
    assert.deepEqual(objectLook(saved.content, target(saved)).caption, {
      ...look.caption,
      side: 2,
      gap: 1417,
      whole: true,
    });
  });

for (const [format, extension] of formats)
  test(format + ': shapes of every kind that turned half way take a new size', async () => {
    const document = await open(format, fixture('charstyle.' + extension));
    const points = [
      [0, 0],
      [9000, 0],
      [4000, 5000],
      [0, 0],
    ];
    const kinds = ['ellipse', 'polygon', 'line', 'rectangle'];
    for (const kind of kinds)
      await document.edit(
        insert(format, {
          kind,
          box: {
            width: 9000,
            height: 5000,
            x: 20000,
            y: 40000,
            ...(kind === 'polygon' && { points }),
          },
        }),
      );
    for (const [index, kind] of kinds.entries()) {
      const own = () => rewrittenFrame(document.content, target(document, index));
      await document.edit(
        change('turn-to', floatingObjects(document.content, 0)[index].node, { value: 45 }),
      );
      assert.deepEqual([own().frame.width, own().frame.height], [9000, 5000], kind);
      assert.equal(own().angle, 45);
      await document.edit(resizeEdit(own(), { width: 12000 }));
      assert.deepEqual([own().frame.width, own().frame.height], [12000, 5000], kind);
    }
  });

for (const [format, extension] of formats)
  test(format + ': text goes around shapes that hold none', async () => {
    for (const kind of format === 'hwpx'
      ? ['rectangle', 'ellipse', 'curve']
      : ['polygon', 'curve']) {
      const document = await open(format, fixture('parashape.' + extension));
      await document.edit({
        action: 'insert',
        section: 0,
        paragraph: 3,
        unit: 0,
        options: {
          kind,
          box: {
            width: 6000,
            height: 4000,
            x: 500,
            y: 300,
            ...((kind === 'polygon' || kind === 'curve') && {
              points: [
                [0, 4000],
                [3000, 0],
                [6000, 4000],
              ],
            }),
            look: { wrap: 'square', down: 'para', across: 'para' },
          },
        },
      });
      const measure = (text) => ({ width: [...text].length * 10, height: 13 });
      const { content } = document;
      const page =
        format === 'hwpx'
          ? layoutPageContent(content, measure, 10000)
          : layoutHwp5PageContent(content, measure, 10000);
      assert.equal(page.state, 'paginated', kind);
      const width = (paragraph) =>
        page.rows.find((row) => row.kind === 'text' && row.paragraph === paragraph).width;
      assert.ok(width(3) < width(2), kind);
      const look = objectLook(content, target(document));
      assert.equal(look.wrap, 0);
      assert.ok([0, 1, 3].every((wrap) => look.wraps.includes(wrap)));
      // The page moves it by an edit of its own.
      assert.equal(rewrittenFrame(content, target(document)).editable.position, true);
    }
  });
