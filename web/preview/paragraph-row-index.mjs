// 셀마다 문서 전체를 훑지 않도록 배열마다 문단 위치를 한 번만 색인합니다.
const indexes = new WeakMap();

function buildIndex(rows) {
  const positions = new Map();
  rows.forEach((row, position) => {
    const key = `${row?.section}:${row?.paragraph}`;
    const found = positions.get(key);
    if (found) found.push(position);
    else positions.set(key, [position]);
  });
  const index = { length: rows.length, positions };
  indexes.set(rows, index);
  return index;
}

/** Every row of one paragraph, in array order: `rows.filter(...)` without the scan. */
export function rowsOfParagraph(rows, section, paragraph) {
  const key = `${section}:${paragraph}`;
  const matches = (row) => row && row.section === section && row.paragraph === paragraph;
  const index = indexes.get(rows);
  const known = index?.length === rows.length ? index.positions.get(key) : undefined;
  // 배열을 제자리에서 고친 경우에는 색인을 다시 만듭니다.
  const positions = known?.every((position) => matches(rows[position]))
    ? known
    : (buildIndex(rows).positions.get(key) ?? []);
  return positions.map((position) => rows[position]).filter(matches);
}
