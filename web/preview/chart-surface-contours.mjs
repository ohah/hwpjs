import { addFamilyStroke } from './chart-family-geometry.mjs';

const levels = [0.25, 0.5, 0.75];
// Each level crosses a quadrilateral in at most two straight segments.
export const surfaceContourStrokesPerCell = 2 * levels.length;

export function addSurfaceContours(geometry, points, values, seriesNode, sharedLevelEdges) {
  for (const [colorIndex, level] of levels.entries()) {
    const offsets = values.map((value) => value - level);
    const crossings = [];
    for (let edge = 0; edge < 4; edge++) {
      const next = (edge + 1) % 4;
      const a = offsets[edge],
        b = offsets[next];
      // Treat equality as above on every cell so shared edges agree.
      if (a < 0 === b < 0) continue;
      const size = Math.max(Math.abs(a), Math.abs(b));
      const left = Math.abs(a) / size,
        right = Math.abs(b) / size;
      const p = points[edge],
        q = points[next];
      crossings.push({
        corner: a === 0 ? edge : b === 0 ? next : null,
        x: (right * p.x + left * q.x) / (left + right),
        y: (right * p.y + left * q.y) / (left + right),
      });
    }
    const stroke = (i, j) => {
      const a = crossings[i],
        b = crossings[j];
      if (a.x === b.x && a.y === b.y) return;
      // Adjacent cells can both trace an edge whose endpoints equal the level.
      if (a.corner !== null && b.corner !== null && Math.abs(a.corner - b.corner) % 2 === 1) {
        const [first, last] = a.x < b.x || (a.x === b.x && a.y < b.y) ? [a, b] : [b, a];
        const edge = `${colorIndex}:${first.x},${first.y}:${last.x},${last.y}`;
        if (sharedLevelEdges.has(edge)) return;
        sharedLevelEdges.add(edge);
      }
      addFamilyStroke(geometry, { x: a.x, y: a.y }, { x: b.x, y: b.y }, seriesNode, {
        color_index: colorIndex,
      });
    };
    if (crossings.length === 2) stroke(0, 1);
    if (crossings.length !== 4) continue;

    // Bilinear saddle decision, following Nielson and Hamann (1991), section 2.
    // For cyclic corners a,b,c,d shifted by the level, the determinant
    // a*c - b*d gives the pairing. At zero the level factors into two lines.
    const size = Math.max(...offsets.map(Math.abs));
    const [a, b, c, d] = offsets.map((value) => value / size);
    const determinant = a * c - b * d;
    if (determinant > 0) {
      stroke(0, 1);
      stroke(2, 3);
    } else if (determinant < 0) {
      stroke(0, 3);
      stroke(1, 2);
    } else {
      stroke(0, 2);
      stroke(1, 3);
    }
  }
}
