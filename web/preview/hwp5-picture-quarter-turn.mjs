import { validateHwp5DrawingMatrixSources } from '../../js/hwp5-drawing-matrix-sources.mjs';

// 표 83~85. 합성 결과만 같아도 이동과 회전이 서로 상쇄됐을 수 있으므로
// 같은 본문 그림의 원본 행렬 한 쌍을 함께 확인한다.
export function hwp5PictureQuarterTurn(content, owner, local, tail) {
  const { section, componentNode, controlNode, source } = owner.root;
  if (
    owner.grouped ||
    owner.attributes !== 0x80000 ||
    ![90, 270].includes(owner.angle) ||
    source.matrix_pairs !== 1 ||
    source.component_extra_bytes !== 0 ||
    tail?.effects_flags !== 0 ||
    tail.extra_bytes !== 0 ||
    [content.hwp5DrawingComponentErrors, content.hwp5DrawingMatrixErrors].some((errors) =>
      errors?.some((row) => row.section === section),
    )
  )
    return null;
  const same = (row) => row.section === section && row.component_node === componentNode;
  const frames = content.hwp5DrawingComponents?.filter(same);
  const frame = frames?.[0];
  if (
    frames?.length !== 1 ||
    frame.owner_node !== controlNode ||
    frame.kind_id !== source.kind_id ||
    frame.second_id !== source.kind_id ||
    frame.group_count !== 0 ||
    frame.offset_x !== 0 ||
    frame.offset_y !== 0 ||
    frame.attributes !== owner.attributes ||
    frame.rotation_angle !== owner.angle ||
    frame.current_width !== source.current_width ||
    frame.current_height !== source.current_height ||
    frame.matrix_pairs !== 1 ||
    frame.extra_bytes !== 0
  )
    return null;
  const rows = content.hwp5DrawingMatrices?.filter(same);
  if (rows?.length !== 3 || rows.some((row) => row.owner_node !== controlNode)) return null;
  validateHwp5DrawingMatrixSources(rows);
  const bytes = new DataView(new ArrayBuffer(8));
  const matrices = rows.map(({ kind, bits }) => ({
    kind,
    values: bits.map(([lo, hi]) => {
      bytes.setUint32(0, lo, true);
      bytes.setUint32(4, hi, true);
      return bytes.getFloat64(0, true);
    }),
  }));
  if (!matrices[1].values.every((value, i) => value === local[i])) return null;
  return {
    matrices,
    quarterTurn: {
      angle: owner.angle,
      rotateImage: true,
      current: [frame.current_width, frame.current_height],
      center: [frame.rotation_x, frame.rotation_y],
    },
  };
}
