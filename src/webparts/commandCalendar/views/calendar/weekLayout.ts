import type { ICalendarEvent } from '../../models/ICalendarEvent';
import { utcDayNumber } from '../../utils/fiscalWeek';

// Shared Month/Week layout

export const CHIP_HEADER_H: number = 22;
export const CHIP_LANE_H: number = 20;

export interface IPackedChip {
  event: ICalendarEvent;
  startCol: number;
  endCol: number;
  lane: number;
}

function isLocalMidnight(date: Date): boolean {
  return (
    date.getHours() === 0 &&
    date.getMinutes() === 0 &&
    date.getSeconds() === 0 &&
    date.getMilliseconds() === 0
  );
}

export function packWeek(events: ICalendarEvent[], weekStart: Date): IPackedChip[] {
  const weekStartDay: number = utcDayNumber(weekStart);
  const chips: IPackedChip[] = [];
  const laneColumns: boolean[][] = [];

  for (const event of events) {
    if (event.type === 'background') {
      continue;
    }
    const startDay: number = utcDayNumber(event.start);
    let endDay: number = event.end ? utcDayNumber(event.end) : startDay;
    // Exclusive midnight end does not occupy the day it lands on.
    if (event.end && isLocalMidnight(event.end) && endDay > startDay) {
      endDay -= 1;
    }
    if (endDay < weekStartDay || startDay > weekStartDay + 6) {
      continue;
    }
    const startCol: number = Math.max(0, startDay - weekStartDay);
    const endCol: number = Math.min(6, endDay - weekStartDay);

    let lane: number = 0;
    for (; ; lane++) {
      if (!laneColumns[lane]) {
        laneColumns[lane] = [false, false, false, false, false, false, false];
        break;
      }
      let free: boolean = true;
      for (let col = startCol; col <= endCol; col++) {
        if (laneColumns[lane][col]) {
          free = false;
          break;
        }
      }
      if (free) {
        break;
      }
    }
    for (let col = startCol; col <= endCol; col++) {
      laneColumns[lane][col] = true;
    }
    chips.push({ event, startCol, endCol, lane });
  }
  return chips;
}

export function laneCount(chips: IPackedChip[]): number {
  let max: number = -1;
  for (const chip of chips) {
    if (chip.lane > max) {
      max = chip.lane;
    }
  }
  return max + 1;
}
