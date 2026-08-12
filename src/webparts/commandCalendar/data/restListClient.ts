import type { WebPartContext } from '@microsoft/sp-webpart-base';
import type { IListSourceConfig } from '../models/ICommandCalendarWebPartProps';
import type { IDateWindow } from '../utils/dateWindows';
import type { IRawListItem } from './eventBuilder';
import { getJson, IRequestFailure } from './spHttp';
import { newOwnKeyMap } from '../utils/ownKeyMap';

// REST transport

const GUID_PATTERN: RegExp = /^[0-9a-fA-F]{8}-(?:[0-9a-fA-F]{4}-){3}[0-9a-fA-F]{12}$/;
// Internal names are ASCII
const INTERNAL_NAME_PATTERN: RegExp = /^[A-Za-z0-9_]+$/;
const PAGE_SIZE: number = 1000;
const MAX_PAGES: number = 50;
// Field types whose values live behind a lookup and need $expand on REST.
const LOOKUP_TYPES: { [type: string]: boolean } = {
  Lookup: true,
  LookupMulti: true,
  User: true,
  UserMulti: true,
};

export interface IListItemsResult {
  items: IRawListItem[];
  // Absolute DispForm.aspx URL; click-through appends ?ID=<id>.
  displayFormUrl: string;
}

interface IRestRow {
  Id: number;
  [field: string]: unknown;
}

// Validate column name before $select/$filter/CAML.
export function assertInternalName(name: string): void {
  if (!INTERNAL_NAME_PATTERN.test(name)) {
    throw new Error(`Invalid column internal name: "${name}"`);
  }
}

// Validate a list id before OData guid'...' / SOAP envelope.
export function assertListId(listId: string): void {
  if (!GUID_PATTERN.test(listId)) {
    throw new Error(`Invalid list id: "${listId}"`);
  }
}

// Validate a view id before views(guid'...') path segment
export function assertViewId(viewId: string): void {
  if (!GUID_PATTERN.test(viewId)) {
    throw new Error(`Invalid view id: "${viewId}"`);
  }
}

// Resolve site URL to absolute web URL, must remain on site origin
export function resolveWebUrl(siteUrl: string, context: WebPartContext): string {
  const trimmed: string = (siteUrl || '').trim().replace(/\/+$/, '');
  if (trimmed === '') {
    return context.pageContext.web.absoluteUrl.replace(/\/+$/, '');
  }
  const pageOrigin: string = new URL(context.pageContext.web.absoluteUrl).origin;
  if (/^https?:\/\//i.test(trimmed)) {
    let origin: string;
    try {
      origin = new URL(trimmed).origin;
    } catch {
      throw new Error(`Invalid site URL: "${siteUrl}"`);
    }
    if (origin !== pageOrigin) {
      throw new Error(`Site URL must be on ${pageOrigin}: "${siteUrl}"`);
    }
    return trimmed;
  }
  if (/^\/(?!\/)/.test(trimmed)) {
    return pageOrigin + trimmed;
  }
  throw new Error(`Invalid site URL: "${siteUrl}"`);
}

// collapse expanded objects to title
function entryText(entry: unknown): string {
  if (entry !== null && typeof entry === 'object') {
    const title: unknown = (entry as { Title?: unknown }).Title;
    if (title !== null && title !== undefined) {
      return String(title);
    }
  }
  return String(entry);
}

// Normalize raw REST cell to expected string shape
export function toFieldString(value: unknown): string | undefined {
  if (value === null || value === undefined) {
    return undefined;
  }
  if (Array.isArray(value)) {
    return value.map((entry: unknown) => entryText(entry)).join(', ');
  }
  if (typeof value === 'object') {
    const results: unknown = (value as { results?: unknown }).results;
    if (Array.isArray(results)) {
      return results.map((entry: unknown) => entryText(entry)).join(', ');
    }
    const title: unknown = (value as { Title?: unknown }).Title;
    return title === null || title === undefined ? undefined : String(title);
  }
  return String(value);
}

// Columns source needs: title, dates, Field: category/group, and referenced columns
export function collectSourceColumns(
  source: IListSourceConfig,
  referencedColumns: string[],
): string[] {
  const columns: string[] = [];
  const push = (name: string | undefined): void => {
    if (name && columns.indexOf(name) === -1) {
      columns.push(name);
    }
  };
  push(source.titleColumn);
  push(source.compactTitleColumn);
  push(source.tableTitleColumn);
  push(source.startColumn);
  push(source.endColumn);
  for (const setting of [source.category, source.group]) {
    if (setting && setting.toLowerCase().indexOf('field:') === 0) {
      push(setting.substring('field:'.length));
    }
  }
  for (const column of referencedColumns) {
    push(column);
  }
  return columns;
}

// Absolute DispForm.aspx URL
export async function fetchDisplayFormUrl(
  context: WebPartContext,
  webUrl: string,
  listId: string,
): Promise<string> {
  const listInfo: { DefaultDisplayFormUrl?: string } = await getJson(
    context,
    `${webUrl}/_api/web/lists(guid'${listId}')?$select=DefaultDisplayFormUrl`,
  );
  return listInfo.DefaultDisplayFormUrl
    ? `${new URL(webUrl).origin}${listInfo.DefaultDisplayFormUrl}`
    : '';
}

// if false = removed
export async function itemExists(
  context: WebPartContext,
  source: IListSourceConfig,
  itemId: number,
): Promise<boolean> {
  assertListId(source.listId);
  const webUrl: string = resolveWebUrl(source.siteUrl, context);
  try {
    const item: { Id?: number } = await getJson(
      context,
      `${webUrl}/_api/web/lists(guid'${source.listId}')/items(${itemId})?$select=Id`,
    );
    return !!item.Id;
  } catch (error) {
    if ((error as IRequestFailure).status === 404) {
      return false;
    }
    throw error;
  }
}

export async function fetchListItems(
  context: WebPartContext,
  source: IListSourceConfig,
  window: IDateWindow,
  referencedColumns: string[],
  itemId?: number,
): Promise<IListItemsResult> {
  assertListId(source.listId);
  const webUrl: string = resolveWebUrl(source.siteUrl, context);
  const listApi: string = `${webUrl}/_api/web/lists(guid'${source.listId}')`;
  const displayFormUrl: string = await fetchDisplayFormUrl(context, webUrl, source.listId);

  const fieldsInfo: { value: { InternalName: string; TypeAsString: string }[] } = await getJson(
    context,
    `${listApi}/fields?$select=InternalName,TypeAsString`,
  );
  // internal name over field type for the existence checks and lookup expansion.
  const existing: { [name: string]: string } = newOwnKeyMap<string>();
  for (const field of fieldsInfo.value) {
    existing[field.InternalName] = field.TypeAsString;
  }

  const wanted: string[] = collectSourceColumns(source, referencedColumns);
  for (const name of wanted) {
    assertInternalName(name);
  }
  if (existing[source.titleColumn] === undefined || existing[source.startColumn] === undefined) {
    throw new Error(
      `Configured title/start column not found on the list ("${source.titleColumn}"/"${source.startColumn}")`,
    );
  }
  // Workaround to allow REST API to pull lookup columns
  const selectColumns: string[] = ['Id'];
  const expandColumns: string[] = [];
  for (const name of wanted) {
    if (existing[name] === undefined) {
      continue;
    }
    if (LOOKUP_TYPES[existing[name]]) {
      selectColumns.push(`${name}/Title`);
      expandColumns.push(name);
    } else {
      selectColumns.push(name);
    }
  }
  if (source.isCalendar && existing.fAllDayEvent !== undefined) {
    selectColumns.push('fAllDayEvent');
  }

  // Window bound: Geq(endField ?? startField, min) AND Leq(startField, max)
  const min: string = `datetime'${window.min.toISOString()}'`;
  const max: string = `datetime'${window.max.toISOString()}'`;
  const start: string = source.startColumn;
  let lowerBound: string = `${start} ge ${min}`;
  if (source.endColumn && existing[source.endColumn] !== undefined) {
    lowerBound =
      `(${source.endColumn} ge ${min} or ` +
      `(${source.endColumn} eq null and ${start} ge ${min}))`;
  }
  const filter: string =
    itemId !== undefined ? `Id eq ${itemId}` : `${lowerBound} and ${start} le ${max}`;

  const expand: string = expandColumns.length > 0 ? `&$expand=${expandColumns.join(',')}` : '';
  let url: string | undefined =
    `${listApi}/items?$select=${selectColumns.join(',')}${expand}` +
    `&$filter=${encodeURIComponent(filter)}&$top=${PAGE_SIZE}`;

  const items: IRawListItem[] = [];
  for (let page = 0; page < MAX_PAGES && url; page++) {
    const data: { value: IRestRow[]; 'odata.nextLink'?: string } = await getJson(context, url);
    for (const row of data.value) {
      items.push({
        spId: row.Id,
        allDayEvent:
          row.fAllDayEvent === true || row.fAllDayEvent === '1' || row.fAllDayEvent === 1,
        encodedAbsUrl: displayFormUrl ? `${displayFormUrl}?ID=${row.Id}` : undefined,
        getField: (name: string): string | undefined =>
          row[name] === undefined ? toFieldString(row[`OData_${name}`]) : toFieldString(row[name]),
      });
    }
    url = data['odata.nextLink'];
  }
  return { items, displayFormUrl };
}
