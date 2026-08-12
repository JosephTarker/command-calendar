const OFFSET: number = 12;
const EDGE_PAD: number = 8;

export function placeTooltip(tooltip: HTMLElement, x: number, y: number): void {
  const maxLeft: number = window.innerWidth - tooltip.offsetWidth - EDGE_PAD;
  const maxTop: number = window.innerHeight - tooltip.offsetHeight - EDGE_PAD;
  tooltip.style.left = `${Math.max(EDGE_PAD, Math.min(x + OFFSET, maxLeft))}px`;
  tooltip.style.top = `${Math.max(EDGE_PAD, Math.min(y + OFFSET, maxTop))}px`;
}
