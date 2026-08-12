import { SPHttpClient, SPHttpClientResponse } from '@microsoft/sp-http';
import type { WebPartContext } from '@microsoft/sp-webpart-base';
import type { IListSourceConfig } from '../models/ICommandCalendarWebPartProps';
import type { IDateWindow } from '../utils/dateWindows';
import type { IAdvancedListConfig } from './advancedListConfig';
import {
  andCaml,
  buildCalendarWhere,
  buildGetListItemsEnvelope,
  buildItemIdWhere,
  buildPlainWhere,
  buildQueryOptionsXml,
  buildViewFieldsXml,
  extractWhereInner,
  normalizeExtraFilter,
  stripDateRangesOverlap,
} from './camlBuilder';
import type { IRawListItem } from './eventBuilder';
import {
  assertInternalName,
  assertListId,
  assertViewId,
  collectSourceColumns,
  fetchDisplayFormUrl,
  resolveWebUrl,
  IListItemsResult,
} from './restListClient';
import { fetchViewQuery } from './spMetadataClient';

// SOAP GetListItems in case recurrance

const SOAP_ACTION: string = 'http://schemas.microsoft.com/sharepoint/soap/GetListItems';
const MAX_PAGES: number = 50;

interface ISoapPage {
  rows: Element[];
  nextPosition: string | undefined;
}

async function postGetListItems(
  context: WebPartContext,
  webUrl: string,
  envelope: string,
): Promise<ISoapPage> {
  const response: SPHttpClientResponse = await context.spHttpClient.post(
    `${webUrl}/_vti_bin/lists.asmx`,
    SPHttpClient.configurations.v1,
    {
      headers: {
        'Content-Type': 'text/xml; charset=utf-8',
        SOAPAction: SOAP_ACTION,
        Accept: 'text/xml',
      },
      body: envelope,
    },
  );
  if (!response.ok) {
    throw new Error(`SOAP GetListItems failed with status ${response.status}`);
  }
  const text: string = await response.text();
  const doc: Document = new DOMParser().parseFromString(text, 'text/xml');
  const fault: Element | null = doc.getElementsByTagName('faultstring').item(0);
  if (fault) {
    throw new Error(`SOAP fault: ${fault.textContent || 'unknown'}`);
  }
  let rowNodes: HTMLCollectionOf<Element> = doc.getElementsByTagName('z:row');
  if (rowNodes.length === 0) {
    rowNodes = doc.getElementsByTagNameNS('#RowsetSchema', 'row');
  }
  const rows: Element[] = [];
  for (let index = 0; index < rowNodes.length; index++) {
    rows.push(rowNodes.item(index) as Element);
  }
  let data: Element | null = doc.getElementsByTagName('rs:data').item(0);
  if (!data) {
    data = doc.getElementsByTagNameNS('urn:schemas-microsoft-com:rowset', 'data').item(0);
  }
  const nextPosition: string | null | undefined = data
    ? data.getAttribute('ListItemCollectionPositionNext')
    : undefined;
  return { rows, nextPosition: nextPosition || undefined };
}

function rowToRawItem(row: Element, displayFormUrl: string): IRawListItem {
  const rawId: string = row.getAttribute('ows_ID') || '0';
  const spId: number = parseInt(rawId, 10) || 0;
  return {
    spId,
    allDayEvent: row.getAttribute('ows_fAllDayEvent') === '1',
    encodedAbsUrl: displayFormUrl
      ? `${displayFormUrl}?ID=${spId}`
      : row.getAttribute('ows_EncodedAbsUrl') || undefined,
    getField: (name: string): string | undefined => {
      const value: string | null = row.getAttribute(`ows_${name}`);
      return value === null ? undefined : value;
    },
  };
}

// Fetch source via SOAP.
export async function fetchSoapListItems(
  context: WebPartContext,
  source: IListSourceConfig,
  window: IDateWindow,
  referencedColumns: string[],
  advanced: IAdvancedListConfig,
  itemId?: number,
): Promise<IListItemsResult> {
  assertListId(source.listId);
  const webUrl: string = resolveWebUrl(source.siteUrl, context);
  const displayFormUrl: string = await fetchDisplayFormUrl(context, webUrl, source.listId);

  const wanted: string[] = collectSourceColumns(source, referencedColumns);
  for (const name of wanted) {
    assertInternalName(name);
  }
  const viewFields: string[] = wanted.slice();
  const pushField = (name: string): void => {
    if (viewFields.indexOf(name) === -1) {
      viewFields.push(name);
    }
  };
  pushField('ID');
  pushField('EncodedAbsUrl');
  if (source.isCalendar) {
    pushField('EventDate');
    pushField('EndDate');
    pushField('fAllDayEvent');
    pushField('fRecurrence');
    pushField('RecurrenceData');
  }

  let viewWhere: string = '';
  if (source.viewId) {
    assertViewId(source.viewId);
    const viewQuery: string = await fetchViewQuery(context, webUrl, source.listId, source.viewId);
    viewWhere = stripDateRangesOverlap(extractWhereInner(viewQuery));
  }
  let baseWhere: string;
  if (itemId !== undefined) {
    baseWhere = buildItemIdWhere(itemId);
  } else if (source.isCalendar) {
    baseWhere = buildCalendarWhere(window.min);
  } else {
    baseWhere = buildPlainWhere(
      source.startColumn,
      source.endColumn || undefined,
      window.min,
      window.max,
    );
  }
  const where: string = andCaml([baseWhere, viewWhere, normalizeExtraFilter(advanced.camlFilter)]);

  const items: IRawListItem[] = [];
  let pagingPosition: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const envelope: string = buildGetListItemsEnvelope(
      source.listId,
      where,
      buildViewFieldsXml(viewFields),
      buildQueryOptionsXml({
        expandRecurrence: !!source.isCalendar,
        dateInUtc: advanced.dateInUtc,
        pagingPosition,
      }),
    );
    const result: ISoapPage = await postGetListItems(context, webUrl, envelope);
    for (const row of result.rows) {
      items.push(rowToRawItem(row, displayFormUrl));
    }
    if (!result.nextPosition) {
      break;
    }
    pagingPosition = result.nextPosition;
  }
  return { items, displayFormUrl };
}
