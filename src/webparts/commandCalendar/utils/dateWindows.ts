export interface IDateWindow {
  min: Date;
  max: Date;
}

// Default window
const DEFAULT_MIN_DAYS = 60;
const DEFAULT_MAX_DAYS = 365;

export function computeDataWindow(
  minDays: number,
  maxDays: number,
  now: Date = new Date(),
): IDateWindow {
  const safeMin: number = Number.isFinite(minDays) ? minDays : DEFAULT_MIN_DAYS;
  const safeMax: number = Number.isFinite(maxDays) ? maxDays : DEFAULT_MAX_DAYS;
  return {
    min: new Date(now.getFullYear(), now.getMonth(), now.getDate() - safeMin),
    max: new Date(now.getFullYear(), now.getMonth(), now.getDate() + safeMax, 23, 59, 59, 999),
  };
}

// Initial visible axis range: [today - initialStartDays, today + initialEndDays].
export function computeInitialView(
  initialStartDays: number,
  initialEndDays: number,
  now: Date = new Date(),
): IDateWindow {
  return {
    min: new Date(now.getFullYear(), now.getMonth(), now.getDate() - initialStartDays),
    max: new Date(now.getFullYear(), now.getMonth(), now.getDate() + initialEndDays),
  };
}
