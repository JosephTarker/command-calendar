import type { IDateWindow } from '../utils/dateWindows';
import { horizonLabel, horizonOffset } from '../utils/fiscalWeek';

// Generated background items: weekend shading and timing horizons

export interface IBackgroundItem {
  id: string;
  start: Date;
  end: Date;
  type: 'background';
  className: string;
  content?: string;
}

// Local-midnight Sunday on/before given date
function localWeekSunday(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - date.getDay());
}

const MAX_WEEKS = 1200;

function isValidWindow(window: IDateWindow): boolean {
  return Number.isFinite(window.min.getTime()) && Number.isFinite(window.max.getTime());
}

// Weekend class
export function buildWeekendItems(window: IDateWindow): IBackgroundItem[] {
  const items: IBackgroundItem[] = [];
  if (!isValidWindow(window)) {
    return items;
  }
  const firstSunday: Date = localWeekSunday(window.min);
  for (let week = 0; week < MAX_WEEKS; week++) {
    const saturday: Date = new Date(
      firstSunday.getFullYear(),
      firstSunday.getMonth(),
      firstSunday.getDate() + week * 7 + 6,
    );
    if (saturday.getTime() > window.max.getTime()) {
      break;
    }
    const monday: Date = new Date(
      saturday.getFullYear(),
      saturday.getMonth(),
      saturday.getDate() + 2,
    );
    items.push({
      id: `weekend-${week}`,
      start: saturday,
      end: monday,
      type: 'background',
      className: 'weekend',
    });
  }
  return items;
}

// Tiled timing horizon watermark
function watermarkHtml(label: string): string {
  const id: string = `tcHz-${label
    .replace(/\+/g, 'p')
    .replace(/-/g, 'm')
    .replace(/[^A-Za-z0-9]/g, '')}`;
  return (
    `<svg class="tcHorizonWatermark" xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" preserveAspectRatio="none">` +
    `<defs><pattern id="${id}" width="88" height="48" patternUnits="userSpaceOnUse">` +
    `<text x="44" y="29" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="12" fill="#605e5c">${label}</text>` +
    `</pattern></defs>` +
    `<rect width="100%" height="100%" fill="url(#${id})"/>` +
    `</svg>`
  );
}

// Full-height weekly bands for timing horizon
export function buildHorizonItems(window: IDateWindow, today: Date): IBackgroundItem[] {
  const items: IBackgroundItem[] = [];
  if (!isValidWindow(window)) {
    return items;
  }
  const firstSunday: Date = localWeekSunday(window.min);
  for (let week = 0; week < MAX_WEEKS; week++) {
    const sunday: Date = new Date(
      firstSunday.getFullYear(),
      firstSunday.getMonth(),
      firstSunday.getDate() + week * 7,
    );
    if (sunday.getTime() > window.max.getTime()) {
      break;
    }
    const nextSunday: Date = new Date(
      sunday.getFullYear(),
      sunday.getMonth(),
      sunday.getDate() + 7,
    );
    const offset: number = horizonOffset(sunday, today);
    const label: string = horizonLabel(offset);
    const parity: string = ((offset % 2) + 2) % 2 === 0 ? 'horizon-even' : 'horizon-odd';
    let tense: string = 'horizon-current';
    if (offset > 0) {
      tense = 'horizon-future';
    } else if (offset < 0) {
      tense = 'horizon-past';
    }
    items.push({
      id: `horizon-${week}`,
      start: sunday,
      end: nextSunday,
      type: 'background',
      className: `horizon ${parity} ${tense}`,
      content: watermarkHtml(label),
    });
  }
  return items;
}
