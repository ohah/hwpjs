// What automatic filling writes into the empty cells of a block, from the cells before them.
const cycles = [
  '월화수목금토일',
  '갑을병정무기경신임계',
  '자축인묘진사오미신유술해',
  '가나다라마바사아자차카타파하',
  '甲乙丙丁戊己庚辛壬癸',
  '子丑寅卯辰巳午未申酉戌亥',
  '月火水木金土日',
  '①②③④⑤⑥⑦⑧⑨⑩',
  'ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ',
].map((letters) => [...letters]);
const words = [
  ['월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일'],
  ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
  ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ],
];
const around = (value, length) => ((value % length) + length) % length;
/** Text around one number, as in `제3장` or `1,200`. */
const numbered = (text) => /^(\D*?)([+-]?\d[\d,]*(?:\.\d+)?)(\D*)$/.exec(text);

function listOf(seeds) {
  return [...cycles, ...words].find((list) => seeds.every((seed) => list.includes(seed)));
}
function step(places) {
  return places.length > 1 ? places.at(-1) - places.at(-2) : 1;
}
/** The text `index` places behind the last one given. */
function continued(seeds) {
  const list = listOf(seeds);
  if (list) {
    const places = seeds.map((seed) => list.indexOf(seed)),
      by = places.length > 1 ? around(step(places), list.length) || 0 : 1;
    return (index) => list[around(places.at(-1) + by * index, list.length)];
  }
  const parts = seeds.map(numbered);
  const last = parts.at(-1);
  if (parts.every((part) => part && part[1] === last[1] && part[3] === last[3])) {
    const texts = parts.map((part) => part[2]);
    const values = texts.map((text) => Number(text.replaceAll(',', '')));
    const digits = Math.max(...texts.map((text) => text.split('.')[1]?.length ?? 0)),
      grouped = texts.some((text) => text.includes(',')),
      padded = /^0\d/.test(texts.at(-1)) ? texts.at(-1).length : 0,
      by = step(values);
    // The months of a year begin again.
    const months = last[1] === '' && last[3] === '월' && values.every((n) => n >= 1 && n <= 12);
    return (index) => {
      const value = values.at(-1) + by * index;
      const next = (months ? around(value - 1, 12) + 1 : value).toFixed(digits);
      const [whole, rest] = next.split('.');
      const shown = grouped ? whole.replace(/\B(?=(\d{3})+$)/g, ',') : whole.padStart(padded, '0');
      return last[1] + shown + (rest ? `.${rest}` : '') + last[3];
    };
  }
  return (index) => seeds[(index - 1) % seeds.length];
}
/** The empty places behind the first texts. Null when there is nothing to go by. */
function filled(texts) {
  const given = texts.findIndex((text) => text === '');
  if (given <= 0) return null;
  const next = continued(texts.slice(0, given));
  return texts.map((text, index) => (index < given || text ? text : next(index - given + 1)));
}

/**
 * The texts of a block with its empty cells filled. Columns that begin with text go on downward, and
 * then rows go on to the right. Null when no cell changes.
 */
export function filledMatrix(matrix) {
  const rows = matrix.map((row) => row.map((text) => text.trim()));
  let changed = false;
  if (rows.length > 1)
    for (const column of rows[0].keys()) {
      const next = filled(rows.map((row) => row[column]));
      if (!next) continue;
      changed = true;
      next.forEach((text, row) => (rows[row][column] = text));
    }
  for (const [index, row] of rows.entries()) {
    const next = filled(row);
    if (!next) continue;
    changed = true;
    rows[index] = next;
  }
  return changed ? rows : null;
}
