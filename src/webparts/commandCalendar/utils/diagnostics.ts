import { Log } from '@microsoft/sp-core-library';

const LOG_SOURCE: string = 'CommandCalendar';

let stamp: string = '';

export function initDiagnostics(version: string, instanceId: string): void {
  stamp = `v${version} ${instanceId.substring(0, 8)}`;
}

function format(area: string, message: string): string {
  return `[${new Date().toISOString()}] [${stamp}] ${area}: ${message}`;
}

export function logError(area: string, error: unknown): void {
  const message: string = error instanceof Error ? error.message : String(error);
  Log.error(LOG_SOURCE, new Error(format(area, message)));
}

export function logWarn(area: string, message: string): void {
  Log.warn(LOG_SOURCE, format(area, message));
}

export function logEvent(area: string, message: string): void {
  Log.info(LOG_SOURCE, format(area, message));
}
