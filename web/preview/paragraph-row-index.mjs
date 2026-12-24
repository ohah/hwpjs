// 셀마다 문서 전체를 훑지 않도록 배열마다 문단 위치를 한 번만 색인합니다.
const indexes = new WeakMap();

function buildIndex(rows) {
  const positions = new Map();
  let repeated = false;
  rows.forEach((row, position) => {
    const key = `${row?.section}:${row?.paragraph}`;
    const found = positions.get(key);
    if (found) {
      found.push(position);
      repeated = true;
    } else positions.set(key, [position]);
  });
  const index = { length: rows.length, positions, repeated };
  indexes.set(rows, index);
  return index;
}

function currentIndex(rows) {
  const index = indexes.get(rows);
  return index?.length === rows.length ? index : buildIndex(rows);
}

/** Every row of one paragraph, in array order: `rows.filter(...)` without the scan. */
export function rowsOfParagraph(rows, section, paragraph) {
  const matches = (row) => row && row.section === section && row.paragraph === paragraph;
  const known = currentIndex(rows).positions.get(`${section}:${paragraph}`);
  if (known?.every((position) => matches(rows[position])))
    return known.map((position) => rows[position]);
  // 색인에 없거나 어긋나면 직접 훑습니다. 제자리에서 바뀐 배열로 드러난 때만 색인을 다시 만듭니다.
  const found = rows.filter(matches);
  if (known || found.length) buildIndex(rows);
  return found;
}

/** Whether two rows name the same paragraph, which an owner lookup must refuse. */
export function repeatsParagraph(rows) {
  return currentIndex(rows).repeated;
}
