export function decodePictureOwners(bytes, { includeImageSource = false } = {}) {
  const fail = () => {
    throw new Error('InvalidPictureOwners');
  };
  if (!(bytes instanceof Uint8Array) || bytes.length > 32 * 1024 * 1024) fail();
  let rows;
  try {
    rows = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    fail();
  }
  if (!Array.isArray(rows) || rows.length > 100000) fail();
  const uint = (value) => Number.isInteger(value) && value >= 0 && value <= 0xffffffff;
  const seen = new Set();
  return rows.map((row) => {
    if (!row || !uint(row.picture_node) || seen.has(row.picture_node)) fail();
    seen.add(row.picture_node);
    if (row.owner === null) {
      if (typeof row.failure !== 'string' || !/^[A-Za-z][A-Za-z0-9]{0,127}$/.test(row.failure))
        fail();
      return { pictureNode: row.picture_node, owner: null, error: row.failure };
    }
    if (
      row.failure !== null ||
      !row.owner ||
      !uint(row.owner.paragraph) ||
      row.owner.paragraph === 0 ||
      !uint(row.owner.anchor_node) ||
      !uint(row.owner.anchor_unit)
    )
      fail();
    return {
      pictureNode: row.picture_node,
      owner: {
        paragraph: row.owner.paragraph,
        anchorNode: row.owner.anchor_node,
        anchorUnit: row.owner.anchor_unit,
      },
      error: null,
      ...(includeImageSource && Object.hasOwn(row, 'image_source') && row.image_source !== null
        ? { imageSource: decodeImageSource(row.image_source, uint) }
        : {}),
    };
  });
}

function decodeImageSource(source, uint) {
  const reason = (value) => typeof value === 'string' && /^[A-Za-z][A-Za-z0-9]{0,127}$/.test(value);
  if (source?.state === 'unsupported' && reason(source.reason))
    return { state: 'unsupported', reason: source.reason };
  const raw = (value) => value === null || (typeof value === 'string' && value.length <= 256);
  if (
    source?.state !== 'observed' ||
    !uint(source.image_node) ||
    !(
      source.resource_id === null ||
      (typeof source.resource_id === 'string' && source.resource_id.length <= 4096)
    ) ||
    !raw(source.bright_raw) ||
    !raw(source.contrast_raw) ||
    !raw(source.effect_raw) ||
    !raw(source.alpha_raw) ||
    !uint(source.unknown_attributes) ||
    !['absent', 'empty', 'unsupported'].includes(source.effects_state) ||
    !['absent', 'unsupported', 'hairline'].includes(source.border_state) ||
    (source.border_state === 'hairline'
      ? !uint(source.hairline_rgb) ||
        source.hairline_rgb > 0xffffff ||
        source.effects_state === 'unsupported'
      : source.hairline_rgb != null)
  )
    return { state: 'unsupported', reason: 'InvalidPictureImageSource' };
  const turn = source.quarter_turn;
  const pair = (v) => Array.isArray(v) && v.length === 2 && Array.from(v).every(uint);
  const quarterTurn =
    turn &&
    [90, 270].includes(turn.angle) &&
    typeof turn.rotate_image === 'boolean' &&
    pair(turn.current) &&
    pair(turn.center)
      ? {
          angle: turn.angle,
          rotateImage: turn.rotate_image,
          current: turn.current,
          center: turn.center,
        }
      : null;
  return {
    state: 'observed',
    ...(quarterTurn && { quarterTurn }),
    imageNode: source.image_node,
    resourceId: source.resource_id,
    brightRaw: source.bright_raw,
    contrastRaw: source.contrast_raw,
    effectRaw: source.effect_raw,
    alphaRaw: source.alpha_raw,
    unknownAttributes: source.unknown_attributes,
    effectsState: source.effects_state,
    borderState: source.border_state,
    ...(source.border_state === 'hairline' && { hairlineRgb: source.hairline_rgb }),
  };
}
