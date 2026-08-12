import type { ICalendarEvent, CalendarEventType } from '../models/ICalendarEvent';
import type { IGroupConfig } from '../models/ICommandCalendarWebPartProps';
import { sanitizeHtml } from '../security/sanitizeHtml';
import { sanitizeClassToken } from '../security/sanitizeClass';
import {
  cleanFieldValue,
  parseSpDate,
  extendMidnightEndToEndOfDay,
  stripCalculatedPrefix,
} from './fieldValues';
import { nextId } from './idService';
import { cloneOwnKeyMap, newOwnKeyMap } from '../utils/ownKeyMap';

const DAY_MS: number = 86400000;

// Dual-form setting: "Static:<name>" fixed, "Field:<internalName>" per item.
export interface ISourceSetting {
  kind: 'static' | 'field';
  value: string;
}

export function parseSourceSetting(setting: string | undefined): ISourceSetting | undefined {
  if (!setting) {
    return undefined;
  }
  const separator: number = setting.indexOf(':');
  if (separator === -1) {
    return undefined;
  }
  const kind: string = setting.substring(0, separator).toLowerCase();
  const value: string = setting.substring(separator + 1);
  if ((kind !== 'static' && kind !== 'field') || value === '') {
    return undefined;
  }
  return { kind: kind as 'static' | 'field', value };
}

// raw items
export interface IRawListItem {
  spId: number;
  encodedAbsUrl?: string;
  allDayEvent?: boolean;
  getField(internalName: string): string | undefined;
}

export interface IEventBuildSettings {
  titleColumn: string;
  compactTitleColumn?: string;
  tableTitleColumn?: string;
  startColumn: string;
  endColumn?: string;
  // "Static:<categoryName>" or "Field:<internalName>"
  categorySetting?: string;
  // "Static:<groupName>" or "Field:<internalName>"
  groupSetting?: string;
  groups: IGroupConfig[];
  // Promote category names to background
  holidayCategories: string[];
  // Style columns by slot
  styleColumns: (string | undefined)[];
  subgroupColumn?: string;
  // Extra columns copied onto the event
  referencedColumns: string[];
  windowMin: Date;
  windowMax: Date;
  singleDayAsPoint: boolean;
  extendEndTimeAllDay: boolean;
}

// Build normalized events for one item
export function buildEvents(item: IRawListItem, settings: IEventBuildSettings): ICalendarEvent[] {
  // Titles keep their HTML
  const rawTitle: string | undefined = stripCalculatedPrefix(item.getField(settings.titleColumn));
  if (rawTitle === undefined || rawTitle === '') {
    return [];
  }

  const start: Date | undefined = parseSpDate(item.getField(settings.startColumn), {
    allDay: item.allDayEvent,
  });
  if (!start) {
    return [];
  }
  let end: Date | undefined = settings.endColumn
    ? parseSpDate(item.getField(settings.endColumn), { allDay: item.allDayEvent })
    : undefined;
  if (end && settings.extendEndTimeAllDay) {
    end = extendMidnightEndToEndOfDay(end);
  }
  if (end && end.getTime() < start.getTime()) {
    end = undefined;
  }
  const effectiveEnd: Date = end || start;
  if (
    effectiveEnd.getTime() < settings.windowMin.getTime() ||
    start.getTime() > settings.windowMax.getTime()
  ) {
    return [];
  }

  const categoryName: string = resolveSingleValue(settings.categorySetting, item);
  const isHoliday: boolean =
    categoryName !== '' &&
    settings.holidayCategories.some(
      (holiday: string) => holiday.toLowerCase() === categoryName.toLowerCase(),
    );

  let type: CalendarEventType = end ? 'range' : 'point';
  if (settings.singleDayAsPoint && end && end.getTime() - start.getTime() <= DAY_MS) {
    type = 'point';
  }
  if (isHoliday) {
    type = 'background';
  }

  // Group assignment; and clone if declared to multiple fields
  let groupNames: (string | undefined)[] = [undefined];
  if (!isHoliday) {
    const groupSetting: ISourceSetting | undefined = parseSourceSetting(settings.groupSetting);
    if (groupSetting && groupSetting.kind === 'static') {
      groupNames = [groupSetting.value];
    } else if (groupSetting && groupSetting.kind === 'field') {
      const candidates: string[] = cleanFieldValue(item.getField(groupSetting.value))
        .split(',')
        .map((candidate: string) => candidate.trim())
        .filter((candidate: string) => candidate !== '');
      const matched: string[] = candidates.filter((candidate: string) =>
        settings.groups.some((group: IGroupConfig) => group.name === candidate),
      );
      groupNames = matched.length > 0 ? matched : [undefined];
    }
  }

  const classes: string[] = [];
  const categoryClass: string = sanitizeClassToken(categoryName);
  if (categoryClass !== '') {
    classes.push(categoryClass);
  }
  settings.styleColumns.forEach((column: string | undefined, index: number) => {
    if (!column) {
      return;
    }
    const token: string = sanitizeClassToken(cleanFieldValue(item.getField(column)));
    if (token !== '') {
      classes.push(`${index === 0 ? 'dp' : `dp${index + 1}`}-${token}`);
    }
  });

  const subgroup: string | undefined = settings.subgroupColumn
    ? cleanFieldValue(item.getField(settings.subgroupColumn)) || undefined
    : undefined;

  const columns: { [internalName: string]: string } = newOwnKeyMap<string>();
  for (const columnName of settings.referencedColumns) {
    columns[columnName] = cleanFieldValue(item.getField(columnName));
  }

  const content: string = sanitizeHtml(rawTitle);
  const compactContent: string | undefined = settings.compactTitleColumn
    ? sanitizeHtml(stripCalculatedPrefix(item.getField(settings.compactTitleColumn))) || undefined
    : undefined;
  const tableContent: string | undefined = settings.tableTitleColumn
    ? sanitizeHtml(stripCalculatedPrefix(item.getField(settings.tableTitleColumn))) || undefined
    : undefined;

  return groupNames.map((groupName: string | undefined) => ({
    id: nextId(),
    spId: item.spId,
    content,
    compactContent,
    tableContent,
    start: new Date(start.getTime()),
    end: end ? new Date(end.getTime()) : undefined,
    type,
    category: categoryName || undefined,
    group: isHoliday ? undefined : groupName,
    subgroup,
    className: classes.join(' '),
    encodedAbsUrl: item.encodedAbsUrl,
    columns: cloneOwnKeyMap(columns),
  }));
}

// Resolve single-valued dual-form setting; multi-value fields first
function resolveSingleValue(setting: string | undefined, item: IRawListItem): string {
  const parsed: ISourceSetting | undefined = parseSourceSetting(setting);
  if (!parsed) {
    return '';
  }
  if (parsed.kind === 'static') {
    return parsed.value;
  }
  const first: string = cleanFieldValue(item.getField(parsed.value)).split(',')[0];
  return first ? first.trim() : '';
}
