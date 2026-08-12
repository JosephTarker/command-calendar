const DAY_NAMES: string[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES: string[] = [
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

// Table view date format: "Mon, Jul 6, 2026 9:00 AM"
export function formatTableDate(date: Date | undefined): string {
  if (!date) {
    return '';
  }
  const base: string = `${DAY_NAMES[date.getDay()]}, ${MONTH_NAMES[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
  const time: string = formatTime(date);
  return time === '' ? base : `${base} ${time}`;
}

function formatTime(date: Date): string {
  const hours: number = date.getHours();
  const minutes: number = date.getMinutes();
  if (hours === 0 && minutes === 0) {
    return '';
  }
  const hour12: number = ((hours + 11) % 12) + 1;
  const paddedMinutes: string = minutes < 10 ? `0${minutes}` : String(minutes);
  return `${hour12}:${paddedMinutes} ${hours < 12 ? 'AM' : 'PM'}`;
}
