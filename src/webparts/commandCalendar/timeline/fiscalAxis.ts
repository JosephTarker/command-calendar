import { addDays, weekSundayLocal } from '../utils/calendarMath';
import { fiscalWeekOf, IFiscalWeek } from '../utils/fiscalWeek';

// Fiscal-week axis geometry

export interface IFiscalCell {
  left: number;
  width: number;
  label: string;
  title: string;
  isWeekOne: boolean;
}

export function computeFiscalCells(
  windowStart: Date,
  windowEnd: Date,
  axisLeft: number,
  axisWidth: number,
): IFiscalCell[] {
  const startMs: number = windowStart.getTime();
  const span: number = windowEnd.getTime() - startMs;
  if (span <= 0 || axisWidth <= 0) {
    return [];
  }
  const cells: IFiscalCell[] = [];
  for (
    let sunday: Date = weekSundayLocal(windowStart);
    sunday.getTime() < windowEnd.getTime();
    sunday = addDays(sunday, 7)
  ) {
    const weekEndMs: number = addDays(sunday, 7).getTime();
    const rawLeft: number = axisLeft + ((sunday.getTime() - startMs) / span) * axisWidth;
    const rawRight: number = axisLeft + ((weekEndMs - startMs) / span) * axisWidth;
    const left: number = Math.max(axisLeft, rawLeft);
    const right: number = Math.min(axisLeft + axisWidth, rawRight);
    if (right - left < 1) {
      continue;
    }
    const week: IFiscalWeek = fiscalWeekOf(sunday);
    cells.push({
      left,
      width: right - left,
      label: week.week === 1 ? `FY${week.fiscalYear % 100}-W${week.week}` : `W${week.week}`,
      title: `FY${week.fiscalYear} Week ${week.week}`,
      isWeekOne: week.week === 1,
    });
  }
  return cells;
}
