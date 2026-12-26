import { projectGroupedShape } from './grouped-shape-page-projection.mjs';
import { pageQuad } from './turned-quad.mjs';

// 채우기 영역과 테두리 원점을 분리해 자식의 이동을 두 번 적용하지 않습니다.
export function projectGroupedRectangle(drawing, root, paragraphs, pageRows) {
  const projected = projectGroupedShape(drawing, root, paragraphs, pageRows);
  if (projected.state !== 'placed') return projected;
  const placed = pageQuad(projected.points);
  if (!placed) return { state: 'unavailable', error: 'UnsupportedGroupedRectangleTransform' };
  return {
    ...projected,
    origin: { x: projected.rectangle.x, y: projected.rectangle.y },
    rectangle: placed.rectangle,
    ...(placed.quad && { quad: placed.quad }),
  };
}
