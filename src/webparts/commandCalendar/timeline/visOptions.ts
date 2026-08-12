import type { ICommandCalendarWebPartProps } from '../models/ICommandCalendarWebPartProps';
import type { IDateWindow } from '../utils/dateWindows';
import { logWarn } from '../utils/diagnostics';

// Base vis-timeline options.

export type VisOptionBag = { [key: string]: unknown };

// ~16.7 h - max zoom-in lands at hour level.
export const ZOOM_MIN_MS: number = 60000000;

export function buildTimelineOptions(
  properties: ICommandCalendarWebPartProps,
  dataWindow: IDateWindow,
  initialView: IDateWindow,
): VisOptionBag {
  const defaults: VisOptionBag = {
    min: dataWindow.min,
    max: dataWindow.max,
    start: initialView.min,
    end: initialView.max,
    zoomMin: ZOOM_MIN_MS,
    showCurrentTime: true,
    orientation: 'top',
    minHeight: 50,
    stack: true,
    tooltip: { delay: 100 },
    xss: { disabled: true },
    groupEditable: { order: true },
    margin: { axis: 20, item: { horizontal: 10, vertical: 10 } },
  };
  return deepMerge(defaults, parseVisJson(properties.visJsonProperties));
}

export function parseVisJson(json: string | undefined): VisOptionBag {
  if (!json) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(json);
    if (typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)) {
      return parsed as VisOptionBag;
    }
  } catch {
    // Ignore in JSON
    logWarn('vis-json', 'invalid vis JSON properties; ignored');
  }
  return {};
}

function isPlainObject(value: unknown): value is VisOptionBag {
  return (
    typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date)
  );
}

// Keys that could rebind a prototype chain
const FORBIDDEN_MERGE_KEYS: string[] = ['__proto__', 'constructor', 'prototype'];

// merge plain objects with source winning
export function deepMerge(target: VisOptionBag, source: VisOptionBag): VisOptionBag {
  const result: VisOptionBag = {};
  for (const key of Object.keys(target)) {
    result[key] = target[key];
  }
  for (const key of Object.keys(source)) {
    if (FORBIDDEN_MERGE_KEYS.indexOf(key) !== -1) {
      continue; // prototype-pollution guard
    }
    const existing: unknown = result[key];
    const incoming: unknown = source[key];
    if (isPlainObject(existing) && isPlainObject(incoming)) {
      result[key] = deepMerge(existing, incoming);
    } else {
      result[key] = incoming;
    }
  }
  return result;
}
