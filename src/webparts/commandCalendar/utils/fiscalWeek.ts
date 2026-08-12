// US federal fiscal calendar: FY starts Oct 1; weeks run Sun-Sat. Week 1 is the
// week whose Sunday is on/before Oct 1.

const DAY_MS: number = 86400000;

// Local calendar date; UTC day number (day 0 = 1970-01-01, a Thursday).
export function utcDayNumber(date: Date): number {
  return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY_MS);
}

// Day number of the Sunday on or before the given day number.
export function sundayOf(dayNumber: number): number {
  return dayNumber - ((dayNumber + 4) % 7);
}

export interface IFiscalWeek {
  fiscalYear: number;
  week: number;
}

// Day number of week 1's Sunday: the Sunday on/before Oct 1 of fiscalYear - 1.
function week1Sunday(fiscalYear: number): number {
  return sundayOf(Math.floor(Date.UTC(fiscalYear - 1, 9, 1) / DAY_MS));
}

export function fiscalWeekOf(date: Date): IFiscalWeek {
  const sunday: number = sundayOf(utcDayNumber(date));
  const sundayDate: Date = new Date(sunday * DAY_MS);
  let fiscalYear: number =
    sundayDate.getUTCMonth() >= 9 ? sundayDate.getUTCFullYear() + 1 : sundayDate.getUTCFullYear();
  // Straddling-week reassignment: the week containing Oct 1 is week 1 of the new FY.
  if (sunday === week1Sunday(fiscalYear + 1)) {
    fiscalYear = fiscalYear + 1;
  }
  return { fiscalYear, week: Math.floor((sunday - week1Sunday(fiscalYear)) / 7) + 1 };
}

// Whole weeks between the week of 'date' and the week of 'today': 0 = this week, -1 = last week, +1 = next week.
export function horizonOffset(date: Date, today: Date): number {
  return (sundayOf(utcDayNumber(date)) - sundayOf(utcDayNumber(today))) / 7;
}

export function horizonLabel(offset: number): string {
  return offset < 0 ? `T-${-offset}` : `T+${offset}`;
}

// Table/axis fiscal label, e.g. "FY26-W40".
export function fiscalLabel(fiscalWeek: IFiscalWeek): string {
  return `FY${fiscalWeek.fiscalYear % 100}-W${fiscalWeek.week}`;
}
