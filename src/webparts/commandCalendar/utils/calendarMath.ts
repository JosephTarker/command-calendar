// Local-date helpers for the Month/Week views. setDate math keeps DST correct.

const FULL_MONTH_NAMES: string[] = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const SHORT_MONTH_NAMES: string[] = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];
export const DAY_HEADER_NAMES: string[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// Local-midnight Sunday on/before the given date.
export function weekSundayLocal(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - date.getDay());
}

export function addDays(date: Date, delta: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta);
}

export function addMonths(focus: Date, delta: number): Date {
  return new Date(focus.getFullYear(), focus.getMonth() + delta, 1);
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

// The Sundays of every week of the month in focus
export function weeksOfMonth(focus: Date): Date[] {
  const first: Date = new Date(focus.getFullYear(), focus.getMonth(), 1);
  const last: Date = new Date(focus.getFullYear(), focus.getMonth() + 1, 0);
  const weeks: Date[] = [];
  for (
    let sunday: Date = weekSundayLocal(first);
    sunday.getTime() <= last.getTime();
    sunday = addDays(sunday, 7)
  ) {
    weeks.push(sunday);
  }
  return weeks;
}

// "July 2026"
export function monthLabel(focus: Date): string {
  return `${FULL_MONTH_NAMES[focus.getMonth()]} ${focus.getFullYear()}`;
}

// "Jul 5 - Jul 11, 2026"
export function weekLabel(weekStart: Date): string {
  const end: Date = addDays(weekStart, 6);
  return `${SHORT_MONTH_NAMES[weekStart.getMonth()]} ${weekStart.getDate()} - ${SHORT_MONTH_NAMES[end.getMonth()]} ${end.getDate()}, ${end.getFullYear()}`;
}

// "Sun 7/5" - the Week view column header.
export function dayHeaderLabel(date: Date): string {
  return `${DAY_HEADER_NAMES[date.getDay()]} ${date.getMonth() + 1}/${date.getDate()}`;
}
