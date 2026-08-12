// Field-value cleanup + date parsing

const MULTI_DELIMITER: string = ';#';

// Normalize SharePoint field encodings to display text
export function cleanFieldValue(raw: string | undefined): string {
  if (raw === undefined || raw === null) {
    return '';
  }
  let value: string = String(raw);
  if (value.indexOf(MULTI_DELIMITER) !== -1) {
    const parts: string[] = value.split(MULTI_DELIMITER);
    const nonEmpty: string[] = parts.filter((part: string) => part !== '');
    if (parts.length === 2 && parts[0] !== '') {
      value = parts[1];
    } else if (parts[0] === '') {
      value = nonEmpty.join(', ');
    } else if (
      nonEmpty.length % 2 === 0 &&
      nonEmpty.every((part: string, index: number) => index % 2 === 1 || /^\d+$/.test(part))
    ) {
      value = nonEmpty.filter((part: string, index: number) => index % 2 === 1).join(', ');
    } else {
      value = nonEmpty.join(', ');
    }
  }
  return normalizeTrailingZeros(value.trim());
}

function normalizeTrailingZeros(value: string): string {
  if (/^-?\d+\.\d*0+$/.test(value)) {
    return String(parseFloat(value));
  }
  return value;
}

// return calc column with SOAP
const CALCULATED_TYPE_PREFIX: RegExp = /^(?:string|float|datetime|boolean);#/i;

export function stripCalculatedPrefix(raw: string | undefined): string | undefined {
  if (raw === undefined || raw === null) {
    return undefined;
  }
  return String(raw).replace(CALCULATED_TYPE_PREFIX, '');
}

export interface IDateParseOptions {
  // render as calendar days (all day events)
  allDay?: boolean;
}
export function parseSpDate(
  raw: string | undefined,
  options?: IDateParseOptions,
): Date | undefined {
  const cleaned: string | undefined = stripCalculatedPrefix(raw);
  if (!cleaned) {
    return undefined;
  }
  let text: string = cleaned.trim();
  if (text === '') {
    return undefined;
  }
  if (text.indexOf(' ') !== -1 && text.indexOf('T') === -1) {
    text = text.replace(' ', 'T');
  }
  if (options && options.allDay) {
    text = text.replace(/Z$/i, '');
  }
  const parsed: Date = new Date(text);
  return isNaN(parsed.getTime()) ? undefined : parsed;
}

// (extendEndTimeAllDay, default true).
export function extendMidnightEndToEndOfDay(end: Date): Date {
  if (
    end.getHours() === 0 &&
    end.getMinutes() === 0 &&
    end.getSeconds() === 0 &&
    end.getMilliseconds() === 0
  ) {
    const extended: Date = new Date(end.getTime());
    extended.setHours(23, 59, 59, 999);
    return extended;
  }
  return end;
}
