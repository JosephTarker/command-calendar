import type { ICalendarEvent } from '../../models/ICalendarEvent';
import type { ITableColumnConfig } from '../../models/ICommandCalendarWebPartProps';
import {
  fiscalLabel,
  fiscalWeekOf,
  horizonLabel,
  horizonOffset,
  sundayOf,
  utcDayNumber,
} from '../../utils/fiscalWeek';

// Table model: events grouped by their start-week Sunday, chronological

const DAY_MS: number = 86400000;

export interface ITableWeekGroup {
  weekStartMs: number;
  horizonOffset: number;
  horizonLabel: string;
  fiscalLabel: string;
  // T+0 - drives the current-week highlight.
  isCurrent: boolean;
  rows: ICalendarEvent[];
}

// Open-ended horizon window; undefined means Earliest/Latest.
export interface IHorizonWindow {
  from?: number;
  to?: number;
}

export function buildTableModel(
  events: ICalendarEvent[],
  today: Date,
  window: IHorizonWindow,
): ITableWeekGroup[] {
  const byWeek: { [sunday: number]: ITableWeekGroup } = {};
  const order: number[] = [];

  for (const event of events) {
    if (event.type === 'background') {
      continue;
    }
    const offset: number = horizonOffset(event.start, today);
    if (window.from !== undefined && offset < window.from) {
      continue;
    }
    if (window.to !== undefined && offset > window.to) {
      continue;
    }
    const sunday: number = sundayOf(utcDayNumber(event.start));
    if (!byWeek[sunday]) {
      byWeek[sunday] = {
        weekStartMs: sunday * DAY_MS,
        horizonOffset: offset,
        horizonLabel: horizonLabel(offset),
        fiscalLabel: fiscalLabel(fiscalWeekOf(event.start)),
        isCurrent: offset === 0,
        rows: [],
      };
      order.push(sunday);
    }
    byWeek[sunday].rows.push(event);
  }

  order.sort((a: number, b: number) => a - b);
  const groups: ITableWeekGroup[] = order.map((sunday: number) => byWeek[sunday]);
  for (const group of groups) {
    group.rows.sort((a: ICalendarEvent, b: ICalendarEvent) => {
      const byStart: number = a.start.getTime() - b.start.getTime();
      if (byStart !== 0) {
        return byStart;
      }
      return (a.end ? a.end.getTime() : 0) - (b.end ? b.end.getTime() : 0);
    });
  }
  return groups;
}

export const BUILT_IN_START: string = '__start__';
export const BUILT_IN_END: string = '__end__';
export const BUILT_IN_TITLE: string = '__title__';

export type TableColumnKind = 'start' | 'end' | 'title' | 'field';

export interface ITableColumnSpec {
  kind: TableColumnKind;
  internalName?: string;
  label: string;
}

const BUILT_IN_KINDS: { [key: string]: TableColumnKind } = {
  [BUILT_IN_START]: 'start',
  [BUILT_IN_END]: 'end',
  [BUILT_IN_TITLE]: 'title',
};

const BUILT_IN_LABELS: { [kind: string]: string } = {
  start: 'Start',
  end: 'End',
  title: 'Title',
};

export function isBuiltInTableColumn(column: string): boolean {
  return Object.prototype.hasOwnProperty.call(BUILT_IN_KINDS, column);
}

export function resolveTableColumns(
  rows: ITableColumnConfig[],
  fieldTitles: { [internalName: string]: string },
): ITableColumnSpec[] {
  const configured: ITableColumnConfig[] = (rows || []).filter((row) => !!row.column);
  const builtInKind = (column: string): TableColumnKind | undefined =>
    isBuiltInTableColumn(column) ? BUILT_IN_KINDS[column] : undefined;
  const toSpec = (row: ITableColumnConfig): ITableColumnSpec => {
    const kind: TableColumnKind = builtInKind(row.column) || 'field';
    const override: string = (row.label || '').trim();
    if (kind === 'field') {
      return {
        kind,
        internalName: row.column,
        label: override || fieldTitles[row.column] || row.column,
      };
    }
    return { kind, label: override || BUILT_IN_LABELS[kind] };
  };
  const hasBuiltIn: boolean = configured.some((row) => builtInKind(row.column) !== undefined);
  const specs: ITableColumnSpec[] = configured.map(toSpec);
  if (hasBuiltIn) {
    return specs;
  }
  return [
    { kind: 'start', label: BUILT_IN_LABELS.start },
    { kind: 'end', label: BUILT_IN_LABELS.end },
    { kind: 'title', label: BUILT_IN_LABELS.title },
  ].concat(specs) as ITableColumnSpec[];
}

// Distinct horizon offsets, feeds From/To selects
export function presentHorizonOffsets(events: ICalendarEvent[], today: Date): number[] {
  const seen: { [offset: number]: boolean } = {};
  const offsets: number[] = [];
  for (const event of events) {
    if (event.type === 'background') {
      continue;
    }
    const offset: number = horizonOffset(event.start, today);
    if (!seen[offset]) {
      seen[offset] = true;
      offsets.push(offset);
    }
  }
  offsets.sort((a: number, b: number) => a - b);
  return offsets;
}
