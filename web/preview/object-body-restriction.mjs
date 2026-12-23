// '본문 영역으로 제한'(HWP5 배치 속성 13비트, HWPX flowWithText)은 세로 위치의 기준이
// 문단일 때만 효력이 있습니다. 종이나 쪽을 기준으로 놓인 개체는 값이 있어도 제한하지 않습니다.
export function restrictsToBody(position) {
  return position?.flags?.[1] === true && position.relations?.[0] === 2;
}
