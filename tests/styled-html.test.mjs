import assert from 'node:assert/strict';
import test from 'node:test';
import { cssColor, linesFromHtml, linesToHtml } from '../web/preview/styled-html.mjs';

// As much of a parsed document as the reader looks at.
const text = (data) => ({ nodeType: 3, data });
const element = (localName, attributes, ...children) => {
  const childNodes = children.map((child) => (typeof child === 'string' ? text(child) : child));
  return {
    nodeType: 1,
    localName,
    childNodes,
    children: childNodes.filter((child) => child.nodeType === 1),
    getAttribute: (name) => attributes[name] ?? null,
    querySelector: () => childNodes[0] ?? null,
  };
};
const read = (nodes, style = '') =>
  linesFromHtml(
    'html',
    class {
      parseFromString() {
        return {
          body: element('body', {}, ...nodes),
          querySelectorAll: () => (style ? [{ textContent: style }] : []),
        };
      }
    },
  );
const shown = (lines) => lines.map((line) => line.runs.map((run) => run.text).join(''));

test('HTML keeps what a run and a paragraph say about themselves', () => {
  const lines = read([
    element('h2', { style: 'text-align: center' }, 'Title'),
    element(
      'p',
      {},
      element('b', {}, 'bold'),
      ' and\n  ',
      element(
        'span',
        { style: 'color:rgb(204, 0, 0); font-size:16pt; font-family:"My Font", serif' },
        'red',
      ),
    ),
  ]);
  assert.deepEqual(shown(lines), ['Title', 'bold and red']);
  assert.equal(lines[0].shape.look.alignment, 'CENTER');
  assert.equal(lines[0].runs[0].character.bold, true);
  const [bold, plain, red] = lines[1].runs.map((run) => run.character);
  assert.deepEqual([bold.bold, plain.bold, red.bold], [true, false, false]);
  assert.deepEqual([red.textColor, red.size, red.fonts.hangul.name], [0xcc0000, 1600, 'My Font']);
});

test('lists keep their marks, cells of a row stand between tabs, and empty lines stay', () => {
  assert.deepEqual(
    shown(
      read([
        element('ol', { start: '3' }, element('li', {}, 'three'), element('li', {}, 'four')),
        element('ul', {}, element('li', {}, 'dot')),
        element('p', {}, element('br', {})),
        element(
          'table',
          {},
          element(
            'tr',
            {},
            element('td', {}, element('p', {}, 'a'), element('p', {}, 'b')),
            element('td', {}, 'c'),
          ),
          element('tr', {}, element('td', {}), element('td', {}, 'd')),
        ),
      ]),
    ),
    ['3. three', '4. four', '• dot', '', 'a b\tc', '\td'],
  );
});

test('rules for a class are read, and hidden parts are not', () => {
  const [line] = read(
    [
      element(
        'p',
        { class: 'xl65' },
        'shown',
        element('span', { style: 'display:none' }, 'hidden'),
      ),
    ],
    '<!-- .xl65 {font-weight:700; color:#0000FF;} @page {margin:1cm} -->',
  );
  assert.deepEqual(shown([line]), ['shown']);
  assert.deepEqual([line.runs[0].character.bold, line.runs[0].character.textColor], [true, 0xff]);
});

test('colors without a visible value are left out', () => {
  assert.deepEqual(
    ['#abc', 'rgba(1,2,3,0)', 'transparent', 'rgb(255 128 0 / 50%)', 'WindowText'].map(cssColor),
    [0xaabbcc, null, null, 0xff8000, 0],
  );
});

test('copied lines go out as paragraphs, and a part of one as a run', () => {
  const run = { text: 'a <b>  c', character: { size: 1000, bold: true, textColor: 0xff0000 } };
  const shape = { look: { alignment: 'CENTER' } };
  assert.equal(
    linesToHtml([{ runs: [run], shape, closed: false }]),
    '<span data-hwpjs><span style="font-size:10pt;font-weight:bold;color:#ff0000">a &lt;b&gt;&nbsp; c</span></span>',
  );
  assert.match(
    linesToHtml([
      { runs: [run], shape, closed: true },
      { runs: [], shape, closed: true },
    ]),
    /^<div data-hwpjs><p style="margin:0;text-align:center">.*<\/p><p style="[^"]*"><br><\/p><\/div>$/,
  );
});
