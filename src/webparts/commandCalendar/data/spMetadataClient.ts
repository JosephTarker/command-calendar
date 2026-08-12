import type { WebPartContext } from '@microsoft/sp-webpart-base';
import { getJson } from './spHttp';
import { assertListId, assertViewId } from './restListClient';

// Property-pane metadata: Site URL -> lists -> views/fields.
// Each fetch promise is cached per key (failed promises evicted to allow retry).

const promiseCache: { [key: string]: Promise<unknown> } = {};

function cached<T>(key: string, factory: () => Promise<T>): Promise<T> {
  if (!promiseCache[key]) {
    promiseCache[key] = factory().catch((error: Error) => {
      delete promiseCache[key];
      throw error;
    });
  }
  return promiseCache[key] as Promise<T>;
}

export interface IListOption {
  id: string;
  title: string;
  // BaseTemplate 106 = classic Events list, SOAP/recurrence path.
  isCalendar: boolean;
}

export interface IViewOption {
  id: string;
  title: string;
}

export interface IFieldOption {
  internalName: string;
  title: string;
  typeAsString: string;
  readOnly: boolean;
  // Calculated columns
  outputType?: number;
}

interface IRawList {
  Id: string;
  Title: string;
  Hidden: boolean;
  BaseTemplate: number;
  BaseType: number;
}

interface IRawField {
  InternalName: string;
  Title: string;
  TypeAsString: string;
  ReadOnlyField: boolean;
  OutputType?: number;
}

// System lists excluded from the picker
export const EXCLUDED_LIST_TITLES: string[] = [
  'Access Requests',
  'App Packages',
  'Apps for SharePoint',
  'appdata',
  'appfiles',
  'Composed Looks',
  'Content and Structure Reports',
  'Content type publishing error log',
  'Converted Forms',
  'Device Channels',
  'Form Templates',
  'fpdatasources',
  'Get started with Apps for Office and SharePoint',
  'List Template Gallery',
  'Long Running Operation Status',
  'Maintenance Log Library',
  'Master Docs',
  'Master Page Gallery',
  'MicroFeed',
  'NintexFormXml',
  'Quick Deploy Items',
  'Relationships List',
  'Reusable Content',
  'Reporting Metadata',
  'Reporting Templates',
  'Search Config List',
  'Sharing Links',
  'Site Assets',
  'Site Pages',
  'Solution Gallery',
  'Style Library',
  'Suggested Content Browser Locations',
  'TaxonomyHiddenList',
  'Theme Gallery',
  'User Information List',
  'Web Part Gallery',
  'wfpub',
  'wfsvc',
  'Workflow History',
  'Workflow Tasks',
];

export function isPickableList(list: {
  title: string;
  hidden: boolean;
  baseType: number;
}): boolean {
  if (list.hidden || list.baseType !== 0) {
    return false;
  }
  return (
    EXCLUDED_LIST_TITLES.map((t: string) => t.toLowerCase()).indexOf(list.title.toLowerCase()) ===
    -1
  );
}

// Web URL is valid when /_api/web answers with an Id
export function validateWebUrl(context: WebPartContext, webUrl: string): Promise<boolean> {
  return cached(`web:${webUrl}`, async (): Promise<boolean> => {
    try {
      const web: { Id?: string } = await getJson(context, `${webUrl}/_api/web?$select=Id`);
      return !!web.Id;
    } catch {
      return false;
    }
  });
}

export function fetchLists(context: WebPartContext, webUrl: string): Promise<IListOption[]> {
  return cached(`lists:${webUrl}`, async (): Promise<IListOption[]> => {
    const data: { value: IRawList[] } = await getJson(
      context,
      `${webUrl}/_api/web/lists?$select=BaseTemplate,BaseType,Id,Hidden,Title` +
        `&$filter=IsCatalog eq false and IsPrivate eq false&$orderby=Title`,
    );
    return data.value
      .filter((list: IRawList) =>
        isPickableList({ title: list.Title, hidden: list.Hidden, baseType: list.BaseType }),
      )
      .map((list: IRawList) => ({
        id: list.Id,
        title: list.Title,
        isCalendar: list.BaseTemplate === 106,
      }));
  });
}

export function fetchViews(
  context: WebPartContext,
  webUrl: string,
  listId: string,
): Promise<IViewOption[]> {
  return cached(`views:${webUrl}:${listId}`, async (): Promise<IViewOption[]> => {
    assertListId(listId);
    const data: { value: { Id: string; Title: string }[] } = await getJson(
      context,
      `${webUrl}/_api/web/lists(guid'${listId}')/views` +
        `?$select=Id,Title&$filter=PersonalView ne true and Hidden ne true`,
    );
    return data.value.map((view: { Id: string; Title: string }) => ({
      id: view.Id,
      title: view.Title,
    }));
  });
}

// CAML (chosen view) merged into the item query as server-side filter
export function fetchViewQuery(
  context: WebPartContext,
  webUrl: string,
  listId: string,
  viewId: string,
): Promise<string> {
  return cached(`viewquery:${webUrl}:${listId}:${viewId}`, async (): Promise<string> => {
    assertListId(listId);
    assertViewId(viewId);
    const view: { ViewQuery?: string } = await getJson(
      context,
      `${webUrl}/_api/web/lists(guid'${listId}')/views(guid'${viewId}')?$select=ViewQuery`,
    );
    return view.ViewQuery || '';
  });
}

export function fetchFields(
  context: WebPartContext,
  webUrl: string,
  listId: string,
): Promise<IFieldOption[]> {
  return cached(`fields:${webUrl}:${listId}`, async (): Promise<IFieldOption[]> => {
    assertListId(listId);
    const data: { value: IRawField[] } = await getJson(
      context,
      `${webUrl}/_api/web/lists(guid'${listId}')/fields` +
        `?$select=Id,InternalName,Title,ReadOnlyField,TypeAsString,OutputType` +
        `&$filter=TypeAsString ne 'Computed' and Hidden eq false`,
    );
    return data.value.map((field: IRawField) => ({
      internalName: field.InternalName,
      title: field.Title,
      typeAsString: field.TypeAsString,
      readOnly: field.ReadOnlyField,
      outputType: field.OutputType,
    }));
  });
}

const TITLE_ELIGIBLE_TYPES: string[] = [
  'Text',
  'Note',
  'Choice',
  'MultiChoice',
  'Lookup',
  'LookupMulti',
  'User',
  'UserMulti',
  'File',
  'URL',
];

// Event Title picker
export function titleFieldOptions(fields: IFieldOption[]): IFieldOption[] {
  return fields.filter(
    (field: IFieldOption) =>
      field.typeAsString === 'Calculated' ||
      (!field.readOnly && TITLE_ELIGIBLE_TYPES.indexOf(field.typeAsString) !== -1),
  );
}

const OUTPUT_TYPE_DATETIME: number = 4;

// Start/End pickers
export function dateFieldOptions(fields: IFieldOption[]): IFieldOption[] {
  return fields.filter(
    (field: IFieldOption) =>
      field.typeAsString === 'DateTime' ||
      (field.typeAsString === 'Calculated' && field.outputType === OUTPUT_TYPE_DATETIME),
  );
}
