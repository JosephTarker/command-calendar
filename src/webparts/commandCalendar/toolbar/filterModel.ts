import type { ICalendarEvent } from '../models/ICalendarEvent';
import { newOwnKeyMap } from '../utils/ownKeyMap';

// Filter semantics

export interface IFilterSelections {
  [column: string]: { [value: string]: boolean };
}

export function hasOwnKey(map: { [key: string]: boolean }, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(map, key);
}

// Distinct loaded values for a column, sorted; missing values surface as ''.
export function distinctColumnValues(events: ICalendarEvent[], column: string): string[] {
  const seen: { [value: string]: boolean } = newOwnKeyMap<boolean>();
  const values: string[] = [];
  for (const event of events) {
    if (event.type === 'background') {
      continue;
    }
    const value: string = event.columns[column] !== undefined ? event.columns[column] : '';
    if (!hasOwnKey(seen, value)) {
      seen[value] = true;
      values.push(value);
    }
  }
  values.sort((a: string, b: string) => {
    if (a < b) {
      return -1;
    }
    return a > b ? 1 : 0;
  });
  return values;
}

export function selectedCount(selections: IFilterSelections, column: string): number {
  const selected: { [value: string]: boolean } | undefined = selections[column];
  return selected ? Object.keys(selected).length : 0;
}

export function eventPassesFilters(event: ICalendarEvent, selections: IFilterSelections): boolean {
  if (event.type === 'background') {
    return true;
  }
  for (const column of Object.keys(selections)) {
    const selected: { [value: string]: boolean } = selections[column];
    if (Object.keys(selected).length === 0) {
      continue;
    }
    const value: string = event.columns[column] !== undefined ? event.columns[column] : '';
    if (!hasOwnKey(selected, value)) {
      return false;
    }
  }
  return true;
}

// Drop selections whose values no longer exist in the loaded data
export function pruneStaleSelections(
  selections: IFilterSelections,
  events: ICalendarEvent[],
): IFilterSelections {
  const pruned: IFilterSelections = newOwnKeyMap();
  for (const column of Object.keys(selections)) {
    const present: string[] = distinctColumnValues(events, column);
    const kept: { [value: string]: boolean } = newOwnKeyMap<boolean>();
    for (const value of Object.keys(selections[column])) {
      if (present.indexOf(value) !== -1) {
        kept[value] = true;
      }
    }
    if (Object.keys(kept).length > 0) {
      pruned[column] = kept;
    }
  }
  return pruned;
}
