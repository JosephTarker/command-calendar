// Tie geometry: Connect right edge to left edge

export interface ITiePoint {
  // Box left edge
  left: number;
  // Box right edge
  right: number;
  // Box vertical center
  y: number;
}

const MIN_CONTROL_OFFSET: number = 24;
const MAX_CONTROL_OFFSET: number = 120;

// SVG S-Loop
export function buildTiePathD(points: ITiePoint[]): string {
  if (points.length < 2) {
    return '';
  }
  let d: string = '';
  for (let index = 1; index < points.length; index++) {
    const from: ITiePoint = points[index - 1];
    const to: ITiePoint = points[index];
    const startX: number = from.right;
    const endX: number = to.left;
    const span: number = Math.abs(endX - startX);
    const control: number = Math.max(MIN_CONTROL_OFFSET, Math.min(MAX_CONTROL_OFFSET, span / 2));
    d +=
      `M ${round(startX)} ${round(from.y)} ` +
      `C ${round(startX + control)} ${round(from.y)}, ` +
      `${round(endX - control)} ${round(to.y)}, ` +
      `${round(endX)} ${round(to.y)} `;
  }
  return d.trim();
}

function round(value: number): number {
  return Math.round(value * 10) / 10;
}
