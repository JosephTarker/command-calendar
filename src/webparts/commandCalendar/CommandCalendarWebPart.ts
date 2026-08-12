import * as React from 'react';
import * as ReactDom from 'react-dom';
import { Version, DisplayMode } from '@microsoft/sp-core-library';
import { SPPermission } from '@microsoft/sp-page-context';
import {
  type IPropertyPaneConfiguration,
  type IPropertyPaneDropdownOption,
  type IPropertyPaneField,
  PropertyPaneButton,
  PropertyPaneButtonType,
  PropertyPaneDropdown,
  PropertyPaneLabel,
  PropertyPaneLink,
  PropertyPaneTextField,
  PropertyPaneToggle,
} from '@microsoft/sp-property-pane';
import { BaseClientSideWebPart } from '@microsoft/sp-webpart-base';
import { PanelType } from '@fluentui/react/lib/Panel';
import { PropertyFieldCollectionData } from '@pnp/spfx-property-controls/lib/PropertyFieldCollectionData';
import { PropertyFieldNumber } from '@pnp/spfx-property-controls/lib/PropertyFieldNumber';
import {
  PropertyFieldColorPicker,
  PropertyFieldColorPickerStyle,
} from '@pnp/spfx-property-controls/lib/PropertyFieldColorPicker';
import * as strings from 'CommandCalendarWebPartStrings';
import PnPTelemetry from '@pnp/telemetry-js';
import { initDiagnostics, logEvent, logWarn } from './utils/diagnostics';

import { CommandCalendar } from './components/CommandCalendar';
import type { ICommandCalendarProps } from './components/ICommandCalendarProps';
import type { ICommandCalendarWebPartProps } from './models/ICommandCalendarWebPartProps';
import { resolveWebUrl } from './data/restListClient';
import { fetchFields, IFieldOption } from './data/spMetadataClient';
import {
  categoriesFields,
  groupsFields,
  tableColumnsFields,
  listsFields,
} from './propertyPane/collectionFields';
import { buildViewOptions } from './toolbar/viewOptions';
import { CodeEditorPanel, EditorLanguage } from './propertyPane/CodeEditorPanel';
import { buildSharedFieldOptions } from './propertyPane/sharedFields';
import { sanitizeCss, stripJavascriptProtocol } from './security/sanitizeHtml';
import { isValidSupportLink } from './security/urlGuards';

type EditableCodeProperty = 'visJsonProperties' | 'tooltipTemplate' | 'cssOverrides';

interface IEditorRequest {
  property: EditableCodeProperty;
  language: EditorLanguage;
  title: string;
}

export default class CommandCalendarWebPart extends BaseClientSideWebPart<ICommandCalendarWebPartProps> {
  private _sharedFieldOptions: IPropertyPaneDropdownOption[] | undefined;
  private _sharedFieldsLoading: boolean = false;
  // Bumped when lists changes to detect stale load.
  private _sharedFieldsGeneration: number = 0;
  private _editorRequest: IEditorRequest | undefined;

  protected onInit(): Promise<void> {
    PnPTelemetry.getInstance().optOut();
    return super.onInit();
  }

  public render(): void {
    initDiagnostics(this.context.manifest.version, this.instanceId);
    const calendar: React.ReactElement<ICommandCalendarProps> = React.createElement(
      CommandCalendar,
      {
        instanceId: this.instanceId,
        isEditMode: this.displayMode === DisplayMode.Edit,
        properties: this.properties,
        context: this.context,
      },
    );
    // Editor panel renders through a Fluent Layer portal
    const editor: React.ReactElement | undefined = this._editorRequest
      ? React.createElement(CodeEditorPanel, {
          key: this._editorRequest.property,
          title: this._editorRequest.title,
          value:
            (this.properties as unknown as { [key: string]: string })[
              this._editorRequest.property
            ] || '',
          onSave: this._onEditorSave,
          onDismiss: this._onEditorDismiss,
        })
      : undefined;

    ReactDom.render(React.createElement(React.Fragment, null, calendar, editor), this.domElement);
  }

  private _openEditor(
    property: EditableCodeProperty,
    language: EditorLanguage,
    title: string,
  ): void {
    this._editorRequest = { property, language, title };
    this.render();
  }

  // Value applied only on Save
  private _onEditorSave = (value: string): void => {
    const request: IEditorRequest | undefined = this._editorRequest;
    if (!request) {
      return;
    }
    let cleaned: string = value;
    if (request.language === 'css') {
      cleaned = sanitizeCss(value, this.properties.allowCssExternalUrls === true);
    } else if (request.language === 'html') {
      cleaned = stripJavascriptProtocol(value);
    }
    const oldValue: string = (this.properties as unknown as { [key: string]: string })[
      request.property
    ];
    (this.properties as unknown as { [key: string]: string })[request.property] = cleaned;
    this._editorRequest = undefined;
    this.onPropertyPaneFieldChanged(request.property, oldValue, cleaned);
    this.context.propertyPane.refresh();
    this.render();
  };

  private _onEditorDismiss = (): void => {
    this._editorRequest = undefined;
    this.render();
  };

  protected onDispose(): void {
    ReactDom.unmountComponentAtNode(this.domElement);
  }

  protected get dataVersion(): Version {
    return Version.parse('1.0');
  }

  // Admin pane gated behind page-edit rights; users without Manage Web permission only receive view
  private _isSiteAdmin(): boolean {
    return this.context.pageContext.web.permissions.hasPermission(SPPermission.manageWeb);
  }

  protected onPropertyPaneConfigurationStart(): void {
    void this._ensureSharedFields();
  }

  protected onPropertyPaneFieldChanged(
    propertyPath: string,
    oldValue: unknown,
    newValue: unknown,
  ): void {
    // Initial view must lie within the data window
    if (this.properties.initialStartDays > this.properties.minDays) {
      this.properties.initialStartDays = this.properties.minDays;
    }
    if (this.properties.initialEndDays > this.properties.maxDays) {
      this.properties.initialEndDays = this.properties.maxDays;
    }
    if (propertyPath === 'lists') {
      this._sharedFieldOptions = undefined;
      this._sharedFieldsGeneration++;
      void this._ensureSharedFields();
    }
    logEvent('config', `property "${propertyPath}" changed by admin`);
    super.onPropertyPaneFieldChanged(propertyPath, oldValue, newValue);
  }

  // Shared field list: loaded once per pane session, union across configured lists
  private async _ensureSharedFields(): Promise<void> {
    if (this._sharedFieldOptions || this._sharedFieldsLoading) {
      return;
    }
    const generation: number = this._sharedFieldsGeneration;
    const sources = this.properties.lists.filter((source) => !!source.listId);
    if (sources.length === 0) {
      this._sharedFieldOptions = [];
      return;
    }
    this._sharedFieldsLoading = true;
    let fieldSets: IFieldOption[][];
    try {
      fieldSets = await Promise.all(
        sources.map((source) => {
          // A source with a bad site URL contributes no fields (its own
          // row shows the validation error).
          try {
            return fetchFields(
              this.context,
              resolveWebUrl(source.siteUrl || '', this.context),
              source.listId,
            ).catch((): IFieldOption[] => []);
          } catch {
            logWarn('pane-fields', 'fields skipped for a source with a bad site URL');
            return Promise.resolve([] as IFieldOption[]);
          }
        }),
      );
    } finally {
      this._sharedFieldsLoading = false;
    }
    if (generation !== this._sharedFieldsGeneration) {
      // discard and reload for the new list set.
      return this._ensureSharedFields();
    }
    this._sharedFieldOptions = buildSharedFieldOptions(fieldSets);
    this.context.propertyPane.refresh();
  }

  private _sharedOptions(): IPropertyPaneDropdownOption[] {
    if (!this._sharedFieldOptions) {
      return [{ key: '', text: strings.LoadingFieldsOption }];
    }
    const options: IPropertyPaneDropdownOption[] = [{ key: '', text: strings.NoneOption }];
    for (const option of this._sharedFieldOptions) {
      options.push(option);
    }
    return options;
  }

  private _sharedFieldDropdown(property: string, label: string): IPropertyPaneField<object> {
    return PropertyPaneDropdown(property, {
      label,
      options: this._sharedOptions(),
      selectedKey: (this.properties as unknown as { [key: string]: string })[property],
    }) as IPropertyPaneField<object>;
  }

  protected getPropertyPaneConfiguration(): IPropertyPaneConfiguration {
    if (!this._isSiteAdmin()) {
      return {
        pages: [
          {
            header: { description: strings.Page1Description },
            groups: [
              {
                groupName: strings.AboutGroupName,
                groupFields: [PropertyPaneLabel('adminOnly', { text: strings.AdminOnlyMessage })],
              },
            ],
          },
        ],
      };
    }

    const filterDropdowns: IPropertyPaneField<object>[] = [];
    for (let n = 1; n <= 8; n++) {
      filterDropdowns.push(
        this._sharedFieldDropdown(`filterColumn${n}`, `${strings.FilterColumnLabel} ${n}`),
      );
    }
    const styleDropdowns: IPropertyPaneField<object>[] = [];
    for (let n = 1; n <= 11; n++) {
      styleDropdowns.push(
        this._sharedFieldDropdown(
          `styleColumn${n}`,
          `${strings.StyleColumnLabel} ${n} (dp${n === 1 ? '' : n}-)`,
        ),
      );
    }

    return {
      pages: [
        {
          header: { description: strings.DataPageDescription },
          displayGroupsAsAccordion: true,
          groups: [
            {
              groupName: strings.DataSourcesGroupName,
              groupFields: [
                PropertyFieldCollectionData('categories', {
                  key: 'categories',
                  label: strings.CategoriesLabel,
                  panelHeader: strings.CategoriesLabel,
                  manageBtnLabel: strings.CategoriesManageButton,
                  panelProps: { type: PanelType.largeFixed },
                  enableSorting: true,
                  value: this.properties.categories,
                  fields: categoriesFields(),
                }),
                PropertyFieldCollectionData('groups', {
                  key: 'groups',
                  label: strings.GroupsLabel,
                  panelHeader: strings.GroupsLabel,
                  manageBtnLabel: strings.GroupsManageButton,
                  panelProps: { type: PanelType.largeFixed },
                  enableSorting: true,
                  value: this.properties.groups,
                  fields: groupsFields(),
                }),
                PropertyFieldCollectionData('lists', {
                  key: 'lists',
                  label: strings.ListsLabel,
                  panelHeader: strings.ListsLabel,
                  manageBtnLabel: strings.ListsManageButton,
                  // 12 columns; the default large panel clips them with no
                  // horizontal scroll - near-full-width fluid panel instead.
                  panelProps: { type: PanelType.smallFluid },
                  value: this.properties.lists,
                  fields: listsFields(
                    this.context,
                    () => this.properties.categories,
                    () => this.properties.groups,
                  ),
                }),
              ],
            },
            {
              groupName: strings.DateSettingsGroupName,
              isCollapsed: true,
              groupFields: [
                PropertyFieldNumber('minDays', {
                  key: 'minDays',
                  label: strings.MinDaysLabel,
                  value: this.properties.minDays,
                  minValue: 0,
                  maxValue: 3650,
                }),
                PropertyFieldNumber('maxDays', {
                  key: 'maxDays',
                  label: strings.MaxDaysLabel,
                  value: this.properties.maxDays,
                  minValue: 1,
                  maxValue: 3650,
                }),
                PropertyFieldNumber('initialStartDays', {
                  key: 'initialStartDays',
                  label: strings.InitialStartDaysLabel,
                  value: this.properties.initialStartDays,
                  minValue: 0,
                  maxValue: 3650,
                }),
                PropertyFieldNumber('initialEndDays', {
                  key: 'initialEndDays',
                  label: strings.InitialEndDaysLabel,
                  value: this.properties.initialEndDays,
                  minValue: 1,
                  maxValue: 3650,
                }),
              ],
            },
          ],
        },
        {
          header: { description: strings.ViewsPageDescription },
          // Required whenever groups use isCollapsed: without accordion mode
          // SPFx renders collapsed groups as inert headers with no expander,
          // leaving the page looking empty.
          displayGroupsAsAccordion: true,
          groups: [
            {
              groupName: strings.ViewToolbarGroupName,
              isCollapsed: true,
              groupFields: [
                PropertyPaneToggle('showTimelineView', { label: strings.ShowTimelineViewLabel }),
                PropertyPaneTextField('timelineViewName', {
                  label: strings.TimelineViewNameLabel,
                  placeholder: 'Timeline',
                }),
                PropertyPaneToggle('showMonthView', { label: strings.ShowMonthViewLabel }),
                PropertyPaneTextField('monthViewName', {
                  label: strings.MonthViewNameLabel,
                  placeholder: 'Month',
                }),
                PropertyPaneToggle('showWeekView', { label: strings.ShowWeekViewLabel }),
                PropertyPaneTextField('weekViewName', {
                  label: strings.WeekViewNameLabel,
                  placeholder: 'Week',
                }),
                PropertyPaneToggle('showTableView', { label: strings.ShowTableViewLabel }),
                PropertyPaneTextField('tableViewName', {
                  label: strings.TableViewNameLabel,
                  placeholder: 'Table',
                }),
              ],
            },
            {
              groupName: strings.VisualizationGroupName,
              isCollapsed: true,
              groupFields: [
                PropertyPaneTextField('logoUrl', {
                  label: strings.LogoUrlLabel,
                  placeholder: 'https or site-relative URL',
                }),
                PropertyPaneTextField('holidayCategories', {
                  label: strings.HolidayCategoriesLabel,
                  placeholder: 'Comma-separated names',
                }),
                PropertyPaneToggle('fullWidth', { label: strings.FullWidthLabel }),
                PropertyPaneToggle('fullHeight', { label: strings.FullHeightLabel }),
                PropertyPaneToggle('autoHideEmptyLanes', {
                  label: strings.AutoHideEmptyLanesLabel,
                }),
                PropertyPaneToggle('calcMaxHeight', { label: strings.CalcMaxHeightLabel }),
                PropertyPaneToggle('singleDayAsPoint', { label: strings.SingleDayAsPointLabel }),
                PropertyPaneToggle('overflowText', { label: strings.OverflowTextLabel }),
                PropertyPaneToggle('hideItemBoxBorder', { label: strings.HideItemBoxBorderLabel }),
                PropertyPaneToggle('showTimingHorizons', {
                  label: strings.ShowTimingHorizonsLabel,
                }),
                PropertyPaneToggle('hideCategoryLegend', {
                  label: strings.HideCategoryLegendLabel,
                }),
                PropertyPaneTextField('bannerHeaderText', {
                  label: strings.BannerHeaderTextLabel,
                }),
                PropertyPaneTextField('bannerFooterText', {
                  label: strings.BannerFooterTextLabel,
                }),
                PropertyFieldColorPicker('bannerBackgroundColor', {
                  label: strings.BannerBackgroundColorLabel,
                  selectedColor: this.properties.bannerBackgroundColor,
                  onPropertyChange: this.onPropertyPaneFieldChanged.bind(this),
                  properties: this.properties,
                  style: PropertyFieldColorPickerStyle.Inline,
                  key: 'bannerBackgroundColor',
                }),
                PropertyFieldColorPicker('bannerTextColor', {
                  label: strings.BannerTextColorLabel,
                  selectedColor: this.properties.bannerTextColor,
                  onPropertyChange: this.onPropertyPaneFieldChanged.bind(this),
                  properties: this.properties,
                  style: PropertyFieldColorPickerStyle.Inline,
                  key: 'bannerTextColor',
                }),
                PropertyFieldNumber('bannerFontSize', {
                  key: 'bannerFontSize',
                  label: strings.BannerFontSizeLabel,
                  value: this.properties.bannerFontSize,
                  minValue: 8,
                  maxValue: 48,
                }),
              ],
            },
            {
              groupName: strings.FilteringGroupName,
              isCollapsed: true,
              groupFields: [
                PropertyPaneToggle('showFiscalWeekAxis', {
                  label: strings.ShowFiscalWeekAxisLabel,
                }),
                PropertyPaneDropdown('defaultView', {
                  label: strings.DefaultViewLabel,
                  // Only views visible in the toolbar, using custom names
                  options: buildViewOptions(this.properties).map((option) => ({
                    key: option.key,
                    text: option.label,
                  })),
                  selectedKey: this.properties.defaultView,
                }),
                ...filterDropdowns,
                this._sharedFieldDropdown('tieColumn', strings.TieColumnLabel),
                PropertyPaneTextField('tieLabel', { label: strings.TieLabelLabel }),
                this._sharedFieldDropdown('tieColumn2', strings.TieColumn2Label),
                PropertyPaneTextField('tieLabel2', { label: strings.TieLabel2Label }),
                PropertyPaneToggle('enableSubgroups', { label: strings.EnableSubgroupsLabel }),
                this._sharedFieldDropdown('subgroupColumn', strings.SubgroupColumnLabel),
                ...styleDropdowns,
              ],
            },
            {
              groupName: strings.TableViewGroupName,
              isCollapsed: true,
              groupFields: [
                PropertyFieldCollectionData('tableColumns', {
                  key: 'tableColumns',
                  label: strings.TableColumnsLabel,
                  panelHeader: strings.TableColumnsLabel,
                  panelDescription: strings.TableColumnsPanelDescription,
                  manageBtnLabel: strings.TableColumnsManageButton,
                  panelProps: { type: PanelType.largeFixed },
                  enableSorting: true,
                  value: this.properties.tableColumns,
                  fields: tableColumnsFields(this.context, () => this.properties.lists),
                }),
              ],
            },
          ],
        },
        {
          header: { description: strings.AdvancedPageDescription },
          groups: [
            {
              groupName: strings.AdvancedGroupName,
              groupFields: [
                PropertyPaneTextField('supportLinkUrl', {
                  label: strings.SupportLinkUrlLabel,
                  placeholder: 'https://...',
                  onGetErrorMessage: (value: string): string =>
                    value === '' || isValidSupportLink(value) ? '' : strings.SupportLinkError,
                }),
                PropertyPaneTextField('supportLinkText', { label: strings.SupportLinkTextLabel }),
                PropertyPaneButton('visJsonEditor', {
                  text: strings.VisJsonLabel,
                  buttonType: PropertyPaneButtonType.Normal,
                  icon: 'Code',
                  onClick: () =>
                    this._openEditor('visJsonProperties', 'json', strings.VisJsonLabel),
                }),
                PropertyPaneButton('tooltipEditor', {
                  text: strings.TooltipTemplateLabel,
                  buttonType: PropertyPaneButtonType.Normal,
                  icon: 'Code',
                  onClick: () =>
                    this._openEditor('tooltipTemplate', 'html', strings.TooltipTemplateLabel),
                }),
                PropertyPaneButton('cssEditor', {
                  text: strings.CssOverridesLabel,
                  buttonType: PropertyPaneButtonType.Normal,
                  icon: 'Code',
                  onClick: () => this._openEditor('cssOverrides', 'css', strings.CssOverridesLabel),
                }),
                PropertyPaneToggle('allowCssExternalUrls', {
                  label: strings.AllowCssExternalUrlsLabel,
                }),
              ],
            },
          ],
        },
        {
          header: { description: strings.AboutPageDescription },
          groups: [
            {
              groupName: strings.AboutGroupName,
              groupFields: [
                PropertyPaneLabel('versionLabel', {
                  text: `${strings.VersionLabel}: ${this.context.manifest.version}`,
                }),
                ...(isValidSupportLink(this.properties.supportLinkUrl)
                  ? [
                      PropertyPaneLink('supportLink', {
                        href: this.properties.supportLinkUrl,
                        text: this.properties.supportLinkText || this.properties.supportLinkUrl,
                        target: '_blank',
                      }),
                    ]
                  : []),
              ],
            },
          ],
        },
      ],
    };
  }
}
