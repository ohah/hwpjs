// 버전별 선택 배치와 그 배치의 alpha 부재 계약만 소유합니다.
export function hwp5PictureTailLayout(version) {
  return version === 0x05010000 || version === 0x05010001 || version === 0x05010100
    ? 'with_alpha9'
    : version === 0x05000500 ||
        version === 0x05000400 ||
        version === 0x05000304 ||
        version === 0x05000302
      ? 'dimensions8'
      : version === 0x05000300
        ? 'effects_only'
        : null;
}
export function hwp5PictureTailAlphaSupported(tail) {
  // 적힌 alpha는 그대로 그리고 부재 허용만 버전 프로필로 제한합니다.
  if (Number.isInteger(tail?.image_alpha)) return true;
  const layout = hwp5PictureTailLayout(tail?.fileVersion);
  if (layout === null || tail.layout !== layout) return false;
  return ['dimensions8', 'effects_only'].includes(layout) && tail.image_alpha === null;
}
