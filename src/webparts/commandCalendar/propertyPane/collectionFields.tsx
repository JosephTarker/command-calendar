import * as React from 'react';
import {
  CustomCollectionFieldType,
  ICustomCollectionField,
} from '@pnp/spfx-property-controls/lib/PropertyFieldCollectionData';
import type { WebPartContext } from '@microsoft/sp-webpart-base';
import type {
  ICategoryConfig,
  IGroupConfig,
  IListSourceConfig,
} from '../models/ICommandCalendarWebPartProps';
import { resolveWebUrl } from '../data/restListClient';
import {
  dateFieldOptions,
  fetchFields,
  fetchLists,
  fetchViews,
  titleFieldOptions,
  validateWebUrl,
  IFieldOption,
  IListOption,
  IViewOption,
} from '../data/spMetadataClient';
import { AsyncDropdown, IAsyncDropdownOption } from './AsyncDropdown';
import { buildSharedFieldOptions, labelFieldOptions } from './sharedFields';
import { BUILT_IN_START, BUILT_IN_END, BUILT_IN_TITLE } from '../views/table/tableModel';

// Collection-editor field definitions

type OnUpdate = (fieldId: string, value: unknown) => void;

interface IListRow {
  siteUrl?: string;
  listId?: string;
  [key: string]: unknown;
}

export function categoriesFields(): ICustomCollectionField[] {
  return [
    { id: 'name', title: 'Name', type: CustomCollectionFieldType.string, required: true },
    // Color swatches open the Fluent color picker
    {
      id: 'borderColor',
      title: 'Border',
      type: CustomCollectionFieldType.color,
      defaultValue: '#97b0f8',
    },
    {
      id: 'backgroundColor',
      title: 'Background',
      type: CustomCollectionFieldType.color,
      defaultValue: '#d5ddf6',
    },
    {
      id: 'textColor',
      title: 'Text',
      type: CustomCollectionFieldType.color,
      defaultValue: '#1a1a1a',
    },
    {
      id: 'visible',
      title: 'Visible',
      type: CustomCollectionFieldType.boolean,
      defaultValue: true,
    },
    {
      id: 'advancedStyles',
      title: 'Advanced styles',
      type: CustomCollectionFieldType.string,
      placeholder: 'CSS declarations',
    },
  ];
}

export function groupsFields(): ICustomCollectionField[] {
  return [
    { id: 'name', title: 'Name', type: CustomCollectionFieldType.string, required: true },
    { id: 'className', title: 'CSS class', type: CustomCollectionFieldType.string },
    {
      id: 'visible',
      title: 'Visible',
      type: CustomCollectionFieldType.boolean,
      defaultValue: true,
    },
    { id: 'html', title: 'Label HTML (optional)', type: CustomCollectionFieldType.string },
  ];
}

function fieldDropdown(
  context: WebPartContext,
  id: string,
  title: string,
  filter: (fields: IFieldOption[]) => IFieldOption[],
  emptyLabel: string | undefined,
  required: boolean,
): ICustomCollectionField {
  return {
    id,
    title,
    type: CustomCollectionFieldType.custom,
    required,
    onCustomRender: (field, value, onUpdate: OnUpdate, item: IListRow) => {
      const disabled: boolean = !item.listId;
      const defaultEmptyLabel: string = required ? 'Select...' : '(none)';
      return React.createElement(AsyncDropdown, {
        key: `${item.siteUrl || ''}|${item.listId || ''}|${id}`,
        ariaLabel: title,
        value: (value as string) || '',
        emptyLabel: emptyLabel !== undefined ? emptyLabel : defaultEmptyLabel,
        disabled,
        loadOptions: async (): Promise<IAsyncDropdownOption[]> => {
          if (!item.listId) {
            return [];
          }
          const webUrl: string = resolveWebUrl(item.siteUrl || '', context);
          const fields: IFieldOption[] = await fetchFields(context, webUrl, item.listId);
          return labelFieldOptions(filter(fields));
        },
        onChange: (key: string) => onUpdate(id, key),
      });
    },
  };
}

// Dual-form picker: Static:<configured name> or Field:<internal name>
function dualSourceDropdown(
  context: WebPartContext,
  id: string,
  title: string,
  staticNames: () => string[],
  staticPrefixLabel: string,
): ICustomCollectionField {
  return {
    id,
    title,
    type: CustomCollectionFieldType.custom,
    onCustomRender: (field, value, onUpdate: OnUpdate, item: IListRow) => {
      return React.createElement(AsyncDropdown, {
        key: `${item.siteUrl || ''}|${item.listId || ''}|${id}`,
        ariaLabel: title,
        value: (value as string) || '',
        emptyLabel: '(none)',
        loadOptions: async (): Promise<IAsyncDropdownOption[]> => {
          const options: IAsyncDropdownOption[] = staticNames()
            .filter((name: string) => name !== '')
            .map((name: string) => ({
              key: `Static:${name}`,
              text: `${staticPrefixLabel}: ${name}`,
            }));
          if (item.listId) {
            const webUrl: string = resolveWebUrl(item.siteUrl || '', context);
            const fields: IFieldOption[] = await fetchFields(context, webUrl, item.listId);
            for (const option of labelFieldOptions(fields)) {
              options.push({ key: `Field:${option.key}`, text: option.text });
            }
          }
          return options;
        },
        onChange: (key: string) => onUpdate(id, key),
      });
    },
  };
}

// Extra Table-view columns editor
export function tableColumnsFields(
  context: WebPartContext,
  getLists: () => IListSourceConfig[],
): ICustomCollectionField[] {
  return [
    {
      id: 'column',
      title: 'Column',
      type: CustomCollectionFieldType.custom,
      required: true,
      onCustomRender: (field, value, onUpdate: OnUpdate) => {
        return React.createElement(AsyncDropdown, {
          key: 'tableColumn',
          ariaLabel: 'Column',
          value: (value as string) || '',
          emptyLabel: 'Select...',
          loadOptions: async (): Promise<IAsyncDropdownOption[]> => {
            const sources: IListSourceConfig[] = getLists().filter(
              (source: IListSourceConfig) => !!source.listId,
            );
            const perList: IFieldOption[][] = await Promise.all(
              sources.map((source: IListSourceConfig) =>
                fetchFields(
                  context,
                  resolveWebUrl(source.siteUrl || '', context),
                  source.listId,
                ).catch((): IFieldOption[] => []),
              ),
            );
            const options: IAsyncDropdownOption[] = [
              { key: BUILT_IN_START, text: 'Start (built-in)' },
              { key: BUILT_IN_END, text: 'End (built-in)' },
              { key: BUILT_IN_TITLE, text: 'Title (built-in)' },
            ];
            for (const option of buildSharedFieldOptions(perList)) {
              options.push(option);
            }
            return options;
          },
          onChange: (key: string) => onUpdate('column', key),
        });
      },
    },
    {
      id: 'label',
      title: 'Header label (blank = column title)',
      type: CustomCollectionFieldType.string,
    },
  ];
}

export function listsFields(
  context: WebPartContext,
  getCategories: () => ICategoryConfig[],
  getGroups: () => IGroupConfig[],
): ICustomCollectionField[] {
  return [
    {
      id: 'siteUrl',
      // Short titles
      title: 'Site URL',
      placeholder: '(blank = this site)',
      type: CustomCollectionFieldType.string,
      deferredValidationTime: 500,
      onGetErrorMessage: async (value: string): Promise<string> => {
        const trimmed: string = (value || '').trim();
        if (trimmed === '') {
          return '';
        }
        if (!/^https?:\/\//i.test(trimmed) && !/^\/(?!\/)/.test(trimmed)) {
          return 'Enter an absolute https:// URL or a server-relative /sites/... path.';
        }
        // reject external origin absolute URLs
        let webUrl: string;
        try {
          webUrl = resolveWebUrl(trimmed, context);
        } catch (error) {
          return (error as Error).message;
        }
        const ok: boolean = await validateWebUrl(context, webUrl);
        return ok ? '' : 'This URL is not a SharePoint web (check for list/page paths).';
      },
    },
    {
      id: 'listId',
      title: 'List',
      type: CustomCollectionFieldType.custom,
      required: true,
      onCustomRender: (field, value, onUpdate: OnUpdate, item: IListRow) => {
        return React.createElement(AsyncDropdown, {
          key: `${item.siteUrl || ''}|listId`,
          ariaLabel: 'List',
          value: (value as string) || '',
          emptyLabel: 'Select...',
          loadOptions: async (): Promise<IAsyncDropdownOption[]> => {
            const webUrl: string = resolveWebUrl(item.siteUrl || '', context);
            const lists: IListOption[] = await fetchLists(context, webUrl);
            return lists.map((list: IListOption) => ({
              key: list.id,
              text: list.title,
              data: list,
            }));
          },
          onChange: (key: string, option?: IAsyncDropdownOption) => {
            onUpdate('listId', key);
            onUpdate('isCalendar', !!(option && (option.data as IListOption).isCalendar));
            // reload pickers via remount
            onUpdate('viewId', '');
            onUpdate('titleColumn', '');
            onUpdate('compactTitleColumn', '');
            onUpdate('tableTitleColumn', '');
            onUpdate('startColumn', '');
            onUpdate('endColumn', '');
          },
        });
      },
    },
    {
      id: 'viewId',
      title: 'View',
      type: CustomCollectionFieldType.custom,
      onCustomRender: (field, value, onUpdate: OnUpdate, item: IListRow) => {
        return React.createElement(AsyncDropdown, {
          key: `${item.siteUrl || ''}|${item.listId || ''}|viewId`,
          ariaLabel: 'View',
          value: (value as string) || '',
          emptyLabel: '(all items)',
          disabled: !item.listId,
          loadOptions: async (): Promise<IAsyncDropdownOption[]> => {
            if (!item.listId) {
              return [];
            }
            const webUrl: string = resolveWebUrl(item.siteUrl || '', context);
            const views: IViewOption[] = await fetchViews(context, webUrl, item.listId);
            return views.map((view: IViewOption) => ({ key: view.id, text: view.title }));
          },
          onChange: (key: string) => onUpdate('viewId', key),
        });
      },
    },
    fieldDropdown(context, 'titleColumn', 'Title column', titleFieldOptions, undefined, true),
    fieldDropdown(
      context,
      'compactTitleColumn',
      'Compact title',
      titleFieldOptions,
      '(use title)',
      false,
    ),
    fieldDropdown(
      context,
      'tableTitleColumn',
      'Table title',
      titleFieldOptions,
      '(use title)',
      false,
    ),
    fieldDropdown(context, 'startColumn', 'Start column', dateFieldOptions, undefined, true),
    fieldDropdown(
      context,
      'endColumn',
      'End column',
      dateFieldOptions,
      '(single-date items)',
      false,
    ),
    dualSourceDropdown(
      context,
      'category',
      'Category',
      () => getCategories().map((c: ICategoryConfig) => c.name),
      'Category',
    ),
    dualSourceDropdown(
      context,
      'group',
      'Group/Row',
      () => getGroups().map((g: IGroupConfig) => g.name),
      'Row',
    ),
    {
      id: 'advancedJson',
      title: 'Advanced',
      placeholder: '(JSON)',
      type: CustomCollectionFieldType.string,
    },
  ];
}
