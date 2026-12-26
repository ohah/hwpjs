/** Copied lines as HTML that other programs read, and the look of HTML that they copy. */
const escaped = (text) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replace(/ (?= |$)|^ /g, '&nbsp;')
    .replaceAll('\t', '<span style="white-space:pre">\t</span>');
const hex = (color) => `#${color.toString(16).padStart(6, '0')}`;

function characterCss(character) {
  if (!character) return '';
  const lines = [
    character.underline && character.underline.kind !== 'none' && 'underline',
    character.strike?.enabled && 'line-through',
  ].filter(Boolean);
  const script = character.effects?.script;
  return [
    character.size && `font-size:${character.size / 100}pt`,
    character.bold && 'font-weight:bold',
    character.italic && 'font-style:italic',
    lines.length && `text-decoration:${lines.join(' ')}`,
    character.textColor !== undefined && `color:${hex(character.textColor)}`,
    character.shade?.kind === 'color' && `background-color:${hex(character.shade.color)}`,
    script === 'superscript' && 'vertical-align:super',
    script === 'subscript' && 'vertical-align:sub',
    character.fonts?.hangul &&
      `font-family:'${character.fonts.hangul.name.replace(/['";\\]/g, '')}'`,
  ]
    .filter(Boolean)
    .join(';');
}
const CSS_ALIGN = {
  JUSTIFY: 'justify',
  LEFT: 'left',
  RIGHT: 'right',
  CENTER: 'center',
  DISTRIBUTE: 'justify',
  DISTRIBUTE_SPACE: 'justify',
};

export function linesToHtml(lines) {
  const runs = (line) =>
    line.runs
      .map(
        ({ text, character }) =>
          `<span style="${escaped(characterCss(character))}">${escaped(text)}</span>`,
      )
      .join('');
  if (lines.length === 1 && !lines[0].closed) return `<span data-hwpjs>${runs(lines[0])}</span>`;
  const paragraphs = lines.map((line) => {
    const { alignment, spacing } = line.shape?.look ?? {};
    const css = [
      'margin:0',
      alignment && `text-align:${CSS_ALIGN[alignment]}`,
      spacing && `line-height:${spacing.value}%`,
    ].filter(Boolean);
    return `<p style="${css.join(';')}">${runs(line) || '<br>'}</p>`;
  });
  return `<div data-hwpjs>${paragraphs.join('')}</div>`;
}

const BLOCKS = new Set(
  'address article aside blockquote center dd div dl dt fieldset figcaption figure footer form h1 h2 h3 h4 h5 h6 header hr li main nav ol p pre section table tbody tfoot thead tr ul'.split(
    ' ',
  ),
);
export const HIDDEN = new Set('head script style title template noscript meta link'.split(' '));
const HEADING = { h1: 2, h2: 1.5, h3: 1.17, h4: 1, h5: 0.83, h6: 0.67 };
const FONT_SIZES = [0, 750, 1000, 1200, 1350, 1800, 2400, 3600];
const SYSTEM_FONT =
  /^(-|system-ui|ui-|blinkmac|sans-serif|serif|monospace|cursive|fantasy|inherit|initial|unset|var\()/i;
export const ALIGNED = {
  left: 'LEFT',
  start: 'LEFT',
  right: 'RIGHT',
  end: 'RIGHT',
  center: 'CENTER',
  justify: 'JUSTIFY',
};
const NAMED = {
  black: 0,
  white: 0xffffff,
  red: 0xff0000,
  green: 0x008000,
  blue: 0x0000ff,
  yellow: 0xffff00,
  gray: 0x808080,
  grey: 0x808080,
  silver: 0xc0c0c0,
  maroon: 0x800000,
  navy: 0x000080,
  purple: 0x800080,
  teal: 0x008080,
  olive: 0x808000,
  lime: 0x00ff00,
  aqua: 0x00ffff,
  cyan: 0x00ffff,
  fuchsia: 0xff00ff,
  magenta: 0xff00ff,
  orange: 0xffa500,
  windowtext: 0,
};

/** 0xRRGGBB, or null for a color that shows nothing or is not known. */
export function cssColor(value) {
  const text = value?.trim().toLowerCase();
  if (!text) return null;
  if (Object.hasOwn(NAMED, text)) return NAMED[text];
  const digits = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(text)?.[1];
  if (digits) return parseInt(digits.length === 3 ? digits.replace(/./g, '$&$&') : digits, 16);
  const parts = /^rgba?\(([^)]*)\)$/
    .exec(text)?.[1]
    .split(/[\s,/]+/)
    .filter(Boolean);
  if (!parts || parts.length < 3) return null;
  const alpha =
    parts[3] === undefined ? 1 : parseFloat(parts[3]) / (parts[3].endsWith('%') ? 100 : 1);
  const channels = parts
    .slice(0, 3)
    .map((part) => Math.round(parseFloat(part) * (part.endsWith('%') ? 2.55 : 1)));
  if (!(alpha > 0) || channels.some((channel) => !(channel >= 0 && channel <= 255))) return null;
  return channels.reduce((color, channel) => color * 256 + channel, 0);
}

/** A length in hundredths of a point. `em` is the size around it. */
function cssSize(value, em) {
  const [, number, unit] = /^([\d.]+)(px|pt|em|rem|%)$/.exec(value?.trim() ?? '') ?? [];
  const amount = parseFloat(number);
  if (!(amount > 0)) return null;
  const size = {
    px: amount * 75,
    pt: amount * 100,
    em: amount * em,
    rem: amount * 1200,
    '%': (amount * em) / 100,
  }[unit];
  return size >= 100 && size <= 409600 ? Math.round(size / 10) * 10 : null;
}
/** Declarations of a style attribute or a rule. */
const declarations = (css) =>
  Object.fromEntries(
    css
      .replaceAll('&quot;', "'")
      .split(/;(?![^(]*\))/)
      .flatMap((part) => {
        const colon = part.indexOf(':');
        return colon > 0
          ? [
              [
                part.slice(0, colon).trim().toLowerCase(),
                part
                  .slice(colon + 1)
                  .replace(/!important/i, '')
                  .trim(),
              ],
            ]
          : [];
      }),
  );

/** Rules for one tag or class, as spreadsheets and word processors write them. */
export function styleRules(document) {
  const rules = new Map();
  for (const element of document.querySelectorAll('style')) {
    const text = element.textContent.replace(/<!--|-->|\/\*[\s\S]*?\*\//g, '');
    for (const [, selectors, css] of text.matchAll(/([^{}]+)\{([^{}]*)\}/g))
      for (const selector of selectors.split(',').map((part) => part.trim().toLowerCase()))
        if (/^[a-z0-9]*(\.[\w-]+)?$/.test(selector) && selector)
          rules.set(selector, { ...rules.get(selector), ...declarations(css) });
  }
  return (element) => {
    const name = element.localName,
      inline = declarations(element.getAttribute('style') ?? '');
    if (!rules.size) return inline;
    const classes = (element.getAttribute('class') ?? '')
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    return Object.assign(
      {},
      rules.get(name),
      ...classes.flatMap((part) => [rules.get(`.${part}`), rules.get(`${name}.${part}`)]),
      inline,
    );
  };
}

export function elementCharacter(name, element, css, outer) {
  const next = { ...outer };
  const em = outer.size ?? 1200;
  if (['b', 'strong', 'th'].includes(name) || HEADING[name]) next.bold = true;
  if (['i', 'em', 'cite', 'var'].includes(name)) next.italic = true;
  if (['u', 'ins'].includes(name)) next.underline = { kind: 'bottom' };
  if (['s', 'strike', 'del'].includes(name)) next.strike = { enabled: true };
  if (name === 'sup' || name === 'sub')
    next.effects = { script: name === 'sup' ? 'superscript' : 'subscript' };
  if (HEADING[name]) next.size = Math.round((em * HEADING[name]) / 10) * 10;
  if (name === 'font') {
    const color = cssColor(element.getAttribute('color')),
      size = FONT_SIZES[Number(element.getAttribute('size'))];
    if (color !== null) next.textColor = color;
    if (size) next.size = size;
  }
  const weight = css['font-weight'];
  if (weight) next.bold = weight.startsWith('bold') || Number(weight) >= 600;
  if (css['font-style']) next.italic = /italic|oblique/.test(css['font-style']);
  const line = css['text-decoration-line'] ?? css['text-decoration'];
  if (line?.includes('underline')) next.underline = { kind: 'bottom' };
  if (line?.includes('line-through')) next.strike = { enabled: true };
  if (/^(super|sub)$/.test(css['vertical-align'] ?? ''))
    next.effects = { script: css['vertical-align'] === 'super' ? 'superscript' : 'subscript' };
  const color = cssColor(css.color),
    back = cssColor(css['background-color'] ?? css.background ?? css['mso-highlight']),
    size = cssSize(css['font-size'], em);
  if (color !== null) next.textColor = color;
  if (back !== null && back !== 0xffffff) next.shade = { kind: 'color', color: back };
  if (size) next.size = size;
  const face = (css['font-family'] ?? (name === 'font' ? element.getAttribute('face') : ''))
    ?.split(',')[0]
    .replace(/["']/g, '')
    .trim();
  if (face && !SYSTEM_FONT.test(face))
    next.fonts = Object.fromEntries(
      ['hangul', 'latin', 'hanja', 'japanese', 'other', 'symbol', 'user'].map((language) => [
        language,
        { name: face },
      ]),
    );
  return next;
}

// Text without marks of its own does not take those of the text around the caret.
export const PLAIN = {
  bold: false,
  italic: false,
  underline: { kind: 'none' },
  strike: { enabled: false },
};

export function parseHtml(html, Parser) {
  try {
    const document = new Parser().parseFromString(html, 'text/html');
    return document?.body ? document : null;
  } catch {
    return null;
  }
}

/**
 * The lines of some nodes. Cells of a row stand between tabs, and lists keep their marks. A table
 * that `takeObject` reads stands between the lines as what it returns.
 */
export function linesOfNodes(nodes, styleOf, outer = PLAIN, outerLook = {}, takeObject = null) {
  const lines = [];
  let line = null;
  const open = (look) =>
    (line ??= (lines.push({ runs: [], closed: true, shape: { look } }), lines.at(-1)));
  const close = () => {
    const last = line?.runs.at(-1);
    if (last) last.text = last.text.replace(/ $/, '');
    line = null;
  };
  const add = (text, character, look, pre) => {
    let shown = pre ? text : text.replace(/[ \t\r\n\f]+/g, ' ');
    if (!pre && (!line || !line.runs.length || line.runs.at(-1).text.endsWith(' ')))
      shown = shown.replace(/^ /, '');
    if (!shown) return;
    open(look);
    line.runs.push({ text: shown.replaceAll('\u00a0', ' '), character });
  };
  const walk = (node, character, look, pre, list) => {
    if (node.nodeType === 3) {
      if (!pre) return add(node.data, character, look, false);
      node.data.split(/\r\n?|\n/).forEach((text, index) => {
        if (index) {
          open(look);
          close();
        }
        add(text, character, look, true);
      });
      return;
    }
    if (node.nodeType !== 1) return;
    const name = node.localName;
    if (HIDDEN.has(name)) return;
    const css = styleOf(node);
    if (css.display === 'none' || css['mso-hide'] === 'all') return;
    if (name === 'br') {
      open(look);
      close();
      return;
    }
    const next = elementCharacter(name, node, css, character);
    if (name === 'table' || name === 'img') {
      const object = takeObject?.(node, css, character, look);
      if (object) {
        close();
        lines.push(object);
        return;
      }
    }
    const align =
      ALIGNED[
        (
          css['text-align'] ??
          node.getAttribute('align') ??
          (name === 'center' ? 'center' : '')
        ).toLowerCase()
      ];
    const percent = /^([\d.]+)(%?)$/.exec(css['line-height'] ?? '');
    const spacing = percent && Math.round(Number(percent[1]) * (percent[2] ? 1 : 100));
    const block = BLOCKS.has(name);
    const inner = {
      ...look,
      ...(block && align && { alignment: align }),
      ...(block &&
        spacing >= 50 &&
        spacing <= 500 && { spacing: { kind: 'percent', value: spacing } }),
    };
    if (block) close();
    if (name === 'li') {
      const mark = list?.ordered ? `${list.next++}. ` : '• ';
      add(`${'  '.repeat(Math.max(0, (list?.depth ?? 1) - 1))}${mark}`, PLAIN, inner, true);
    }
    const inside =
      name === 'ol' || name === 'ul'
        ? {
            ordered: name === 'ol',
            next: Number(node.getAttribute('start')) || 1,
            depth: (list?.depth ?? 0) + 1,
          }
        : list;
    const keeps = css['white-space']
      ? /^(pre|break-spaces)/.test(css['white-space'])
      : pre || name === 'pre';
    const empty = lines.length;
    if (name === 'tr' && takeObject) {
      // Rows that only lay out a page. Their cells hold text, and maybe tables, of their own.
      for (const cell of node.children) {
        close();
        walk(cell, next, inner, false, null);
        close();
      }
    } else if (name === 'tr') {
      [...node.children].forEach((cell, index) => {
        if (index) add('\t', next, inner, true);
        // The paragraphs of a cell stay on the line of its row.
        walkCell(cell, elementCharacter(cell.localName, cell, styleOf(cell), next), inner);
      });
    } else for (const child of node.childNodes) walk(child, next, inner, keeps, inside);
    // An empty paragraph is an empty line.
    if (name === 'p' && lines.length === empty && !line) open(inner);
    if (block) close();
  };
  const walkCell = (cell, character, look) => {
    let text = false;
    const visit = (node, outer) => {
      if (node.nodeType === 3) {
        const before = line?.runs.length ?? 0;
        add(node.data, outer, look, false);
        text ||= (line?.runs.length ?? 0) > before;
      } else if (node.nodeType === 1 && !HIDDEN.has(node.localName)) {
        if ((BLOCKS.has(node.localName) || node.localName === 'br') && text)
          add(' ', outer, look, true);
        const css = styleOf(node);
        for (const child of node.childNodes)
          visit(child, elementCharacter(node.localName, node, css, outer));
      }
    };
    for (const child of cell.childNodes) visit(child, character);
  };
  for (const node of nodes) walk(node, outer, outerLook, false, null);
  close();
  return lines;
}

/** The lines of HTML text. */
export function linesFromHtml(html, Parser) {
  const document = parseHtml(html, Parser);
  if (!document) return null;
  const { body } = document;
  const lines = linesOfNodes([body], styleRules(document));
  while (lines.length && !lines.at(-1).runs.length) lines.pop();
  if (lines.length === 1 && !body.querySelector('p,div,li,h1,h2,h3,h4,h5,h6,tr'))
    lines[0].closed = false;
  return lines;
}
