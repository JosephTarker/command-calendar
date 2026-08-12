import type { WebPartContext } from '@microsoft/sp-webpart-base';
import type { ICalendarEvent } from '../models/ICalendarEvent';
import type {
  ICommandCalendarWebPartProps,
  IListSourceConfig,
} from '../models/ICommandCalendarWebPartProps';
import { computeDataWindow, IDateWindow } from '../utils/dateWindows';
import { parseAdvancedListConfig, IAdvancedListConfig } from './advancedListConfig';
import { buildEvents, IEventBuildSettings, IRawListItem } from './eventBuilder';
import { fetchListItems, itemExists, IListItemsResult } from './restListClient';
import { fetchSoapListItems } from './soapListClient';
import { extractTooltipColumns } from '../views/tooltipTemplate';
import { isBuiltInTableColumn } from '../views/table/tableModel';

export interface ILoadResult {
  events: ICalendarEvent[];
  // Per-source failure messages
  errors: string[];
}

// per-source event key. Include list-row index so two sources refresh independently
export function sourceKeyFor(index: number, source: IListSourceConfig): string {
  return `${index}:${source.listId}`;
}

// style-column slots
export function styleColumnSlots(properties: ICommandCalendarWebPartProps): (string | undefined)[] {
  return [
    properties.styleColumn1,
    properties.styleColumn2,
    properties.styleColumn3,
    properties.styleColumn4,
    properties.styleColumn5,
    properties.styleColumn6,
    properties.styleColumn7,
    properties.styleColumn8,
    properties.styleColumn9,
    properties.styleColumn10,
    properties.styleColumn11,
  ].map((column: string) => (column ? column : undefined));
}

export function filterColumnList(properties: ICommandCalendarWebPartProps): string[] {
  return [
    properties.filterColumn1,
    properties.filterColumn2,
    properties.filterColumn3,
    properties.filterColumn4,
    properties.filterColumn5,
    properties.filterColumn6,
    properties.filterColumn7,
    properties.filterColumn8,
  ].filter((column: string) => !!column);
}

// Extra columns loaded onto events: filters, ties, subgroup, style, Table-view columns, tooltip tokens
export function referencedColumns(properties: ICommandCalendarWebPartProps): string[] {
  const columns: string[] = [];
  const push = (name: string | undefined): void => {
    if (name && columns.indexOf(name) === -1) {
      columns.push(name);
    }
  };
  for (const column of filterColumnList(properties)) {
    push(column);
  }
  push(properties.tieColumn);
  push(properties.tieColumn2);
  push(properties.subgroupColumn);
  for (const tableColumn of properties.tableColumns || []) {
    if (!isBuiltInTableColumn(tableColumn.column)) {
      push(tableColumn.column);
    }
  }
  for (const column of styleColumnSlots(properties)) {
    push(column);
  }
  for (const column of extractTooltipColumns(properties.tooltipTemplate)) {
    push(column);
  }
  return columns;
}

function parseHolidayCategories(raw: string): string[] {
  return (raw || '')
    .split(/[;,]/)
    .map((token: string) => token.trim())
    .filter((token: string) => token !== '');
}

// SOAP for calendars, required for views
function usesSoap(source: IListSourceConfig, advanced: IAdvancedListConfig): boolean {
  return !!source.isCalendar || !!source.viewId || advanced.camlFilter.trim() !== '';
}

function buildSettings(
  source: IListSourceConfig,
  properties: ICommandCalendarWebPartProps,
  window: IDateWindow,
  advanced: IAdvancedListConfig,
  referenced: string[],
): IEventBuildSettings {
  return {
    titleColumn: source.isCalendar && !source.titleColumn ? 'Title' : source.titleColumn,
    compactTitleColumn: source.compactTitleColumn || undefined,
    tableTitleColumn: source.tableTitleColumn || undefined,
    startColumn: source.isCalendar && !source.startColumn ? 'EventDate' : source.startColumn,
    endColumn: source.isCalendar && !source.endColumn ? 'EndDate' : source.endColumn || undefined,
    categorySetting: source.category || undefined,
    groupSetting: source.group || undefined,
    groups: properties.groups,
    holidayCategories: parseHolidayCategories(properties.holidayCategories),
    styleColumns: styleColumnSlots(properties),
    subgroupColumn: properties.enableSubgroups ? properties.subgroupColumn || undefined : undefined,
    referencedColumns: referenced,
    windowMin: window.min,
    windowMax: window.max,
    singleDayAsPoint: properties.singleDayAsPoint,
    extendEndTimeAllDay: advanced.extendEndTimeAllDay,
  };
}

function buildSourceEvents(
  items: IRawListItem[],
  settings: IEventBuildSettings,
  sourceKey: string,
): ICalendarEvent[] {
  const events: ICalendarEvent[] = [];
  for (const item of items) {
    for (const event of buildEvents(item, settings)) {
      event.sourceKey = sourceKey;
      events.push(event);
    }
  }
  return events;
}

async function loadOneSource(
  context: WebPartContext,
  source: IListSourceConfig,
  sourceKey: string,
  properties: ICommandCalendarWebPartProps,
  window: IDateWindow,
  referenced: string[],
): Promise<ICalendarEvent[]> {
  const advanced: IAdvancedListConfig = parseAdvancedListConfig(source.advancedJson);
  if (!advanced.visible) {
    return [];
  }
  const result: IListItemsResult = usesSoap(source, advanced)
    ? await fetchSoapListItems(context, source, window, referenced, advanced)
    : await fetchListItems(context, source, window, referenced);
  return buildSourceEvents(
    result.items,
    buildSettings(source, properties, window, advanced, referenced),
    sourceKey,
  );
}

// single item refresh
export async function refreshSourceItem(
  context: WebPartContext,
  properties: ICommandCalendarWebPartProps,
  source: IListSourceConfig,
  sourceKey: string,
  spId: number,
): Promise<ICalendarEvent[]> {
  const advanced: IAdvancedListConfig = parseAdvancedListConfig(source.advancedJson);
  const exists: boolean = await itemExists(context, source, spId);
  if (!exists) {
    return [];
  }
  const window: IDateWindow = computeDataWindow(properties.minDays, properties.maxDays);
  const referenced: string[] = referencedColumns(properties);
  const result: IListItemsResult = usesSoap(source, advanced)
    ? await fetchSoapListItems(context, source, window, referenced, advanced, spId)
    : await fetchListItems(context, source, window, referenced, spId);
  return buildSourceEvents(
    result.items,
    buildSettings(source, properties, window, advanced, referenced),
    sourceKey,
  );
}

// parallel source load
export async function loadAllEvents(
  context: WebPartContext,
  properties: ICommandCalendarWebPartProps,
): Promise<ILoadResult> {
  const window: IDateWindow = computeDataWindow(properties.minDays, properties.maxDays);
  const referenced: string[] = referencedColumns(properties);
  const errors: string[] = [];
  const loads: Promise<ICalendarEvent[]>[] = properties.lists.map(
    (source: IListSourceConfig, index: number) =>
      loadOneSource(
        context,
        source,
        sourceKeyFor(index, source),
        properties,
        window,
        referenced,
      ).catch((error: Error) => {
        errors.push(`${source.siteUrl || '(current site)'}: ${error.message}`);
        return [];
      }),
  );
  const perSource: ICalendarEvent[][] = await Promise.all(loads);
  const events: ICalendarEvent[] = [];
  for (const sourceEvents of perSource) {
    for (const event of sourceEvents) {
      events.push(event);
    }
  }
  return { events, errors };
}
