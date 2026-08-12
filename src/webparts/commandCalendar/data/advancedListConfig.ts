import { logWarn } from '../utils/diagnostics';

// Per-list JSON
export interface IAdvancedListConfig {
  visible: boolean;
  camlFilter: string;
  dateInUtc: boolean;
  extendEndTimeAllDay: boolean;
}

export function defaultAdvancedListConfig(): IAdvancedListConfig {
  return {
    visible: true,
    camlFilter: '',
    dateInUtc: true,
    extendEndTimeAllDay: true,
  };
}

export function parseAdvancedListConfig(json: string | undefined): IAdvancedListConfig {
  const config: IAdvancedListConfig = defaultAdvancedListConfig();
  if (!json) {
    return config;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    logWarn('advanced-json', 'invalid Advanced JSON on a source list; defaults used');
    return config;
  }
  if (typeof parsed !== 'object' || parsed === null) {
    return config;
  }
  const source: { [key: string]: unknown } = parsed as { [key: string]: unknown };
  if (typeof source.visible === 'boolean') {
    config.visible = source.visible;
  }
  if (typeof source.camlFilter === 'string') {
    config.camlFilter = source.camlFilter;
  }
  if (typeof source.dateInUtc === 'boolean') {
    config.dateInUtc = source.dateInUtc;
  }
  if (typeof source.extendEndTimeAllDay === 'boolean') {
    config.extendEndTimeAllDay = source.extendEndTimeAllDay;
  }
  return config;
}
