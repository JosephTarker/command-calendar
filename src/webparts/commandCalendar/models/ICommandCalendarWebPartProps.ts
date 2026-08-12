export type ViewMode = 'timeline' | 'month' | 'week' | 'table';

// One extra Table-view column.
export interface ITableColumnConfig {
  // Column internal name.
  column: string;
  // Header label override.
  label: string;
}

// One category: item color, legend, background promotion
export interface ICategoryConfig {
  name: string;
  borderColor: string;
  backgroundColor: string;
  textColor: string;
  visible: boolean;
  // Extra CSS declarations for this category
  advancedStyles: string;
}

// One swimlane (vis group). Collection order = display order.
export interface IGroupConfig {
  name: string;
  className: string;
  visible: boolean;
  // Optional Handlebars lane label
  html: string;
}

// One list source. category/group accepts "Static:<id>" or "Field:<internalName>".
export interface IListSourceConfig {
  siteUrl: string;
  listId: string;
  // Optional view id
  viewId: string;
  titleColumn: string;
  compactTitleColumn: string;
  tableTitleColumn: string;
  startColumn: string;
  endColumn: string;
  category: string;
  group: string;
  // Per-list JSON (camlFilter, dateInUtc, extendEndTimeAllDay, visible).
  advancedJson: string;
  // BaseTemplate 106 (classic Events list) -> SOAP/recurrence path.
  isCalendar?: boolean;
}

// persisted web-part properties
export interface ICommandCalendarWebPartProps {
  categories: ICategoryConfig[];
  groups: IGroupConfig[];
  lists: IListSourceConfig[];

  // Visualization settings
  logoUrl: string;
  holidayCategories: string;
  fullWidth: boolean;
  fullHeight: boolean;
  autoHideEmptyLanes: boolean;
  calcMaxHeight: boolean;
  singleDayAsPoint: boolean;
  overflowText: boolean;
  hideItemBoxBorder: boolean;
  showTimingHorizons: boolean;
  // Hide category legend above toolbar
  hideCategoryLegend: boolean;

  // Header/footer banners shown on every view and in print
  bannerHeaderText: string;
  bannerFooterText: string;
  bannerBackgroundColor: string;
  bannerTextColor: string;
  bannerFontSize: number;

  // Per-view toolbar visibility
  showTimelineView: boolean;
  showMonthView: boolean;
  showWeekView: boolean;
  showTableView: boolean;
  timelineViewName: string;
  monthViewName: string;
  weekViewName: string;
  tableViewName: string;

  // Filtering & linking
  showFiscalWeekAxis: boolean;
  defaultView: ViewMode;
  filterColumn1: string;
  filterColumn2: string;
  filterColumn3: string;
  filterColumn4: string;
  filterColumn5: string;
  filterColumn6: string;
  filterColumn7: string;
  filterColumn8: string;
  // Tie column 1
  tieColumn: string;
  // Tie column 2
  tieColumn2: string;
  // Tie 1 control name
  tieLabel: string;
  // Tie 2 control name
  tieLabel2: string;
  enableSubgroups: boolean;
  subgroupColumn: string;

  // Table view
  // Extra Table-view columns
  tableColumns: ITableColumnConfig[];

  styleColumn1: string;
  styleColumn2: string;
  styleColumn3: string;
  styleColumn4: string;
  styleColumn5: string;
  styleColumn6: string;
  styleColumn7: string;
  styleColumn8: string;
  styleColumn9: string;
  styleColumn10: string;
  styleColumn11: string;

  // Date windows (days relative to today)
  minDays: number;
  maxDays: number;
  initialStartDays: number;
  initialEndDays: number;

  // Advanced
  supportLinkUrl: string;
  supportLinkText: string;
  visJsonProperties: string;
  tooltipTemplate: string;
  cssOverrides: string;
  // Allow url() in admin CSS. Off by default (block external CSS beacons).
  allowCssExternalUrls: boolean;
}
