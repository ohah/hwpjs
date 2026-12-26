import { readStoredZip, writeStoredZip } from './stored-zip.mjs';

/** Lines and tables as an HWPX document, written into the parts of a new one. */
const PACKAGE = 'Contents/content.hpf',
  HEADER = 'Contents/header.xml',
  SECTION = 'Contents/section0.xml';
const LANGUAGES = ['hangul', 'latin', 'hanja', 'japanese', 'other', 'symbol', 'user'];
/** Left and right, top and bottom, as a new table of Hangul has them. */
const INSETS = 'left="510" right="510" top="141" bottom="141"';

const escaped = (text) =>
  text
    .toWellFormed()
    // Characters that XML does not take.
    .replace(/[\p{Cc}\ufffe\uffff]/gu, (letter) =>
      letter > '\x7e' && letter < '\ufffe' ? letter : '',
    )
    .replace(/[&<>"]/g, (letter) => `&#${letter.charCodeAt(0)};`);
/** Some HWPX documents write the bytes of a color the other way round. */
const colorWriter = (encoding) => (color) => {
  const value =
    encoding === 'colorref24' ? ((color & 0xff) << 16) | (color & 0xff00) | (color >>> 16) : color;
  return `#${value.toString(16).padStart(6, '0')}`;
};

/** Resources of one kind. A look that comes again keeps its number. */
function numbered(first, write) {
  const ids = new Map(),
    written = [];
  return {
    written,
    of(value) {
      const key = JSON.stringify(value);
      if (!ids.has(key)) {
        ids.set(key, first + ids.size);
        written.push(write(value, ids.get(key)));
      }
      return ids.get(key);
    },
  };
}
const languages = (name, values) =>
  `<hh:${name} ${LANGUAGES.map((language, index) => `${language}="${values[index]}"`).join(' ')}/>`;

function characterXml(faces, hex) {
  return (look, id) => {
    const { size = 1000, textColor = 0, shade, underline, strike, effects, fonts = {} } = look;
    const each = (values, usual) => LANGUAGES.map((language) => values?.[language] ?? usual);
    const script = { superscript: '<hh:supscript/>', subscript: '<hh:subscript/>' };
    return [
      `<hh:charPr id="${id}" height="${size}" textColor="${hex(textColor)}" shadeColor="${shade?.kind === 'color' ? hex(shade.color) : 'none'}" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="1">`,
      languages(
        'fontRef',
        LANGUAGES.map((language) => faces[language].of(fonts[language]?.name)),
      ),
      languages('ratio', each(look.ratio, 100)),
      languages('spacing', each(look.charSpacing, 0)),
      languages('relSz', each(null, 100)),
      languages('offset', each(null, 0)),
      look.italic ? '<hh:italic/>' : '',
      look.bold ? '<hh:bold/>' : '',
      underline && underline.kind !== 'none'
        ? `<hh:underline type="${underline.kind === 'top' ? 'TOP' : 'BOTTOM'}" shape="SOLID" color="${hex(textColor)}"/>`
        : '',
      strike?.enabled ? `<hh:strikeout shape="SOLID" color="${hex(textColor)}"/>` : '',
      script[effects?.script] ?? '',
      '</hh:charPr>',
    ].join('');
  };
}
const borderXml =
  (hex) =>
  ({ edges, fill }, id) => {
    const [left, right, top, bottom] = edges.map(
      (edge) => edge ?? { style: 'NONE', width: 12, color: 0 },
    );
    const line = (name, { style, width, color }) =>
      `<hh:${name}Border type="${style}" width="${width < 100 ? width / 100 : (width / 100).toFixed(1)} mm" color="${hex(color)}"/>`;
    return [
      `<hh:borderFill id="${id}" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">`,
      line('left', left),
      line('right', right),
      line('top', top),
      line('bottom', bottom),
      Number.isInteger(fill)
        ? `<hc:fillBrush><hc:winBrush faceColor="${hex(fill)}" hatchColor="#000000" alpha="0"/></hc:fillBrush>`
        : '',
      '</hh:borderFill>',
    ].join('');
  };
/** Adds resources behind those of the new document. */
function withResources(header, group, written) {
  if (!written.length) return header;
  const end = `</hh:${group}>`;
  return header
    .replace(new RegExp(`<hh:${group} itemCnt="(\\d+)">`), (_, count) => {
      return `<hh:${group} itemCnt="${Number(count) + written.length}">`;
    })
    .replace(end, () => written.join('') + end);
}

/**
 * `template` is the new document of the engine. The colors are written as in the document that
 * takes over the resources.
 */
export function hwpxTableDocument(template, { blocks, base, colors }) {
  const hex = colorWriter(colors);
  const parts = new Map(readStoredZip(template)),
    decoder = new TextDecoder();
  let header = decoder.decode(parts.get(HEADER)),
    section = decoder.decode(parts.get(SECTION));
  const faces = Object.fromEntries(
    LANGUAGES.map((language) => [
      language,
      numbered(
        1,
        (name, id) => `<hh:font id="${id}" face="${escaped(name)}" type="TTF" isEmbedded="0"/>`,
      ),
    ]),
  );
  // The new document has one font, which text without a font keeps.
  for (const own of Object.values(faces)) {
    const { of } = own;
    own.of = (name) => (name ? of(name) : 0);
  }
  const characters = numbered(1, characterXml(faces, hex)),
    borders = numbered(2, borderXml(hex));
  const [, shape] = /(<hh:paraPr id="0".*?<\/hh:paraPr>)/s.exec(header);
  const paragraphs = numbered(1, ({ alignment, spacing }, id) =>
    shape
      .replace('id="0"', `id="${id}"`)
      .replace(/<hh:align horizontal="\w+"/, `<hh:align horizontal="${alignment ?? 'LEFT'}"`)
      .replace(
        /<hh:lineSpacing [^>]*>/,
        `<hh:lineSpacing type="PERCENT" value="${spacing?.value ?? 160}" unit="HWPUNIT"/>`,
      ),
  );

  let count = 0;
  const textXml = (text) => text.split('\t').map(escaped).join('<hp:tab/>');
  const runXml = ({ text, character }) =>
    `<hp:run charPrIDRef="${characters.of({ ...base.character, ...character })}"><hp:t>${textXml(text)}</hp:t></hp:run>`;
  const paragraphXml = (look, runs) =>
    `<hp:p id="${++count}" paraPrIDRef="${paragraphs.of({ ...base.paragraph, ...look })}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">${runs}</hp:p>`;
  const lineXml = (line) =>
    paragraphXml(
      line.shape?.look,
      line.runs.map(runXml).join('') || runXml({ text: '', character: null }),
    );

  const pictures = [];
  function pictureXml({ bytes, mime, pixels, width, height }) {
    const name = `picture${pictures.length + 1}`;
    const id = ++count;
    pictures.push({
      name,
      bytes,
      mime,
      path: `BinData/${name}.${mime === 'image/png' ? 'png' : 'jpg'}`,
    });
    const same = '<hc:NAME e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/>';
    const sides = 'left="0" right="0" top="0" bottom="0"';
    // As the engine writes a new picture. The part that shows counts 75 for a pixel.
    return [
      `<hp:pic id="${id}" zOrder="0" numberingType="PICTURE" textWrap="SQUARE" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" href="" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" groupLevel="0" instid="${id}" reverse="0">`,
      `<hp:offset x="0" y="0"/><hp:orgSz width="${width}" height="${height}"/><hp:curSz width="${width}" height="${height}"/><hp:flip horizontal="0" vertical="0"/>`,
      `<hp:rotationInfo angle="0" centerX="${width >> 1}" centerY="${height >> 1}" rotateimage="1"/>`,
      `<hp:renderingInfo>${['transMatrix', 'scaMatrix', 'rotMatrix'].map((name) => same.replace('NAME', name)).join('')}</hp:renderingInfo>`,
      `<hp:imgRect><hc:pt0 x="0" y="0"/><hc:pt1 x="${width}" y="0"/><hc:pt2 x="${width}" y="${height}"/><hc:pt3 x="0" y="${height}"/></hp:imgRect>`,
      `<hp:imgClip left="0" right="${pixels.width * 75}" top="0" bottom="${pixels.height * 75}"/><hp:inMargin ${sides}/>`,
      `<hc:img binaryItemIDRef="${name}" bright="0" contrast="0" effect="REAL_PIC" alpha="0"/><hp:effects/>`,
      `<hp:sz width="${width}" widthRelTo="ABSOLUTE" height="${height}" heightRelTo="ABSOLUTE" protect="0"/>`,
      `<hp:pos treatAsChar="1" affectLSpacing="1" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="PARA" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/><hp:outMargin ${sides}/></hp:pic>`,
    ].join('');
  }

  function tableXml({ rows, columns, widths, heights, cells }) {
    const across = (list, from, size) =>
      list.slice(from, from + size).reduce((sum, value) => sum + value, 0);
    const line = { style: 'SOLID', width: 12, color: 0 };
    const cellXml = (cell) => {
      const { row, column, rowSpan, columnSpan, lines, fill, edges, vertical } = cell;
      const border = borders.of({
        edges: edges ?? [line, line, line, line],
        fill: fill === 0xffffff ? null : fill,
      });
      return [
        `<hp:tc name="" header="0" hasMargin="0" protect="0" editable="0" dirty="0" borderFillIDRef="${border}">`,
        `<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="${vertical ?? 'CENTER'}" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">`,
        (lines.length ? lines : [{ runs: [] }]).map(lineXml).join(''),
        '</hp:subList>',
        `<hp:cellAddr colAddr="${column}" rowAddr="${row}"/><hp:cellSpan colSpan="${columnSpan}" rowSpan="${rowSpan}"/>`,
        `<hp:cellSz width="${across(widths, column, columnSpan)}" height="${across(heights, row, rowSpan)}"/><hp:cellMargin ${INSETS}/></hp:tc>`,
      ].join('');
    };
    const inRows = Array.from({ length: rows }, () => []);
    for (const cell of cells.toSorted((a, b) => a.column - b.column)) inRows[cell.row].push(cell);
    return [
      `<hp:tbl id="${++count}" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="0" rowCnt="${rows}" colCnt="${columns}" cellSpacing="0" borderFillIDRef="${borders.of({ edges: [line, line, line, line], fill: null })}" noAdjust="0">`,
      `<hp:sz width="${across(widths, 0, columns)}" widthRelTo="ABSOLUTE" height="${across(heights, 0, rows)}" heightRelTo="ABSOLUTE" protect="0"/>`,
      '<hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>',
      `<hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin ${INSETS}/>`,
      ...inRows.map((row) => `<hp:tr>${row.map(cellXml).join('')}</hp:tr>`),
      '</hp:tbl>',
    ].join('');
  }
  const xml = blocks
    .flatMap((block) =>
      block.lines
        ? block.lines.map(lineXml)
        : paragraphXml(
            {},
            `<hp:run charPrIDRef="${characters.of(base.character)}">${block.table ? tableXml(block.table) : pictureXml(block.picture)}</hp:run>`,
          ),
    )
    .join('');
  // The first paragraph takes over the settings of the section.
  const [settings] = /<hp:run charPrIDRef="0"><hp:secPr.*<\/hp:ctrl>/s.exec(section);
  section = section.replace(/<hp:p .*<\/hp:p>/s, () =>
    xml.replace(/<hp:p [^>]*>/, (opening) => `${opening}${settings}</hp:run>`),
  );
  header = withResources(header, 'borderFills', borders.written);
  header = withResources(header, 'charProperties', characters.written);
  header = withResources(header, 'paraProperties', paragraphs.written);
  for (const language of LANGUAGES) {
    const { written } = faces[language];
    header = header.replace(
      new RegExp(
        `(<hh:fontface lang="${language.toUpperCase()}" fontCnt=")1(">.*?)(</hh:fontface>)`,
        's',
      ),
      (_, before, fonts, end) => `${before}${1 + written.length}${fonts}${written.join('')}${end}`,
    );
  }
  parts.set(HEADER, header);
  parts.set(SECTION, section);
  const items = pictures.map(
    ({ name, path, mime }) =>
      `<opf:item id="${name}" href="${path}" media-type="${mime}" isEmbeded="1"/>`,
  );
  parts.set(
    PACKAGE,
    decoder
      .decode(parts.get(PACKAGE))
      .replace('</opf:manifest>', () => `${items.join('')}</opf:manifest>`),
  );
  for (const { path, bytes } of pictures) parts.set(path, bytes);
  const bytes = writeStoredZip([...parts]);
  // The engine counts paragraphs from one.
  return blocks.length > 1 ? { bytes } : { object: { section: 0, paragraph: 1, unit: 0 }, bytes };
}
