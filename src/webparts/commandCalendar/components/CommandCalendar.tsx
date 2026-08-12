import * as React from 'react';
import styles from './CommandCalendar.module.scss';
import type { ICommandCalendarProps } from './ICommandCalendarProps';
import type { ICalendarEvent } from '../models/ICalendarEvent';
import type { ViewMode } from '../models/ICommandCalendarWebPartProps';
import {
  filterColumnList,
  loadAllEvents,
  refreshSourceItem,
  sourceKeyFor,
  ILoadResult,
} from '../data/calendarDataService';
import { resolveWebUrl } from '../data/restListClient';
import { fetchFields, IFieldOption } from '../data/spMetadataClient';
import { sanitizeClassToken } from '../security/sanitizeClass';
import { buildHorizonItems, buildWeekendItems, IBackgroundItem } from '../timeline/backgroundItems';
import {
  buildInstanceCss,
  injectInstanceStyles,
  removeInstanceStyles,
  safeColor,
} from '../timeline/styleInjection';
import { TimelineController } from '../timeline/TimelineController';
import { buildTimelineOptions } from '../timeline/visOptions';
import { TieColorMap } from '../timeline/tiePalette';
import { FilterPane, IFilterColumn } from '../toolbar/FilterPane';
import {
  distinctColumnValues,
  eventPassesFilters,
  hasOwnKey,
  pruneStaleSelections,
  IFilterSelections,
} from '../toolbar/filterModel';
import { TiePane } from '../toolbar/TiePane';
import { HiddenGroupsBar } from '../toolbar/HiddenGroupsBar';
import { Legend } from '../toolbar/Legend';
import { Toolbar, IToolbarViewOption } from '../toolbar/Toolbar';
import { buildViewOptions, resolveView } from '../toolbar/viewOptions';
import { addDays, addMonths, monthLabel, weekLabel, weekSundayLocal } from '../utils/calendarMath';
import { cloneOwnKeyMap, newOwnKeyMap } from '../utils/ownKeyMap';
import { logError, logEvent, logWarn } from '../utils/diagnostics';
import { computeDataWindow, computeInitialView } from '../utils/dateWindows';
import { formatTableDate } from '../utils/dateFormat';
import { MonthView } from '../views/calendar/MonthView';
import { WeekView } from '../views/calendar/WeekView';
import { TableView } from '../views/table/TableView';
import { resolveTableColumns, ITableColumnSpec } from '../views/table/tableModel';
import { compileTooltipTemplate, TooltipRenderer } from '../views/tooltipTemplate';

// Root calendar component

interface ICommandCalendarState {
  events: ICalendarEvent[];
  loading: boolean;
  loadErrors: string[];
  activeView: ViewMode;
  focusDate: Date;
  hiddenCategories: { [name: string]: boolean };
  hiddenLanes: string[];
  filterSelections: IFilterSelections;
  // Display names for declared filter columns
  fieldTitles: { [internalName: string]: string };
  // Tie values currently drawing connector lines - default none.
  tieSelections: { [value: string]: boolean };
  // Second tie system values
  tieSelections2: { [value: string]: boolean };
}

export class CommandCalendar extends React.Component<ICommandCalendarProps, ICommandCalendarState> {
  private _rootRef: React.RefObject<HTMLDivElement> = React.createRef<HTMLDivElement>();
  private _timelineContainer: React.RefObject<HTMLDivElement> = React.createRef<HTMLDivElement>();
  private _toolbarRegion: React.RefObject<HTMLDivElement> = React.createRef<HTMLDivElement>();
  private _fiscalBarRef: React.RefObject<HTMLDivElement> = React.createRef<HTMLDivElement>();
  private _controller: TimelineController | undefined;
  // Guards the async load callbacks
  private _mounted: boolean = false;
  // Stable in-memory tie-value
  private _tieColors: TieColorMap = new TieColorMap();
  private _tieColors2: TieColorMap = new TieColorMap();
  // Poll timers
  private _editWatchers: number[] = [];
  // Compiled admin tooltip template
  private _tooltipRenderer: TooltipRenderer | undefined;
  private _tooltipTemplateSource: string = '';
  private _tooltipTemplateWarnedFor: string = '';
  private _pushEventsTimer: number | undefined;
  private _backgroundsMemo: { key: string; items: IBackgroundItem[] } | undefined;

  public constructor(props: ICommandCalendarProps) {
    super(props);
    this.state = {
      events: [],
      loading: false,
      loadErrors: [],
      activeView: this._implementedView(props.properties.defaultView),
      focusDate: new Date(),
      hiddenCategories: newOwnKeyMap<boolean>(),
      hiddenLanes: [],
      filterSelections: newOwnKeyMap(),
      fieldTitles: newOwnKeyMap<string>(),
      tieSelections: newOwnKeyMap<boolean>(),
      tieSelections2: newOwnKeyMap<boolean>(),
    };
  }

  public componentDidMount(): void {
    this._mounted = true;
    injectInstanceStyles(
      this.props.instanceId,
      buildInstanceCss(this.props.instanceId, this.props.properties),
    );
    window.addEventListener('resize', this._onWindowResize);
    if (this._isConfigured()) {
      this._ensureController();
      this._load();
    }
  }

  public componentWillUnmount(): void {
    this._mounted = false;
    if (this._pushEventsTimer !== undefined) {
      window.clearTimeout(this._pushEventsTimer);
      this._pushEventsTimer = undefined;
    }
    for (const watcher of this._editWatchers) {
      window.clearInterval(watcher);
    }
    this._editWatchers = [];
    window.removeEventListener('resize', this._onWindowResize);
    if (this._controller) {
      this._controller.destroy();
      this._controller = undefined;
    }
    removeInstanceStyles(this.props.instanceId);
  }

  // refresh per settings area
  public componentDidUpdate(prevProps: ICommandCalendarProps): void {
    const prev = prevProps.properties;
    const next = this.props.properties;

    if (this._styleSignature(prevProps) !== this._styleSignature(this.props)) {
      injectInstanceStyles(this.props.instanceId, buildInstanceCss(this.props.instanceId, next));
    }
    if (!this._isConfigured()) {
      return;
    }
    this._ensureController();
    if (this._dataSignature(prevProps) !== this._dataSignature(this.props)) {
      this._load();
      return;
    }
    if (this._controller) {
      if (
        JSON.stringify([prev.groups, prev.enableSubgroups, prev.subgroupColumn]) !==
        JSON.stringify([next.groups, next.enableSubgroups, next.subgroupColumn])
      ) {
        this._controller.setGroups(next.groups, next.enableSubgroups && !!next.subgroupColumn);
        if (
          JSON.stringify(prev.groups.map((group) => group.name)) !==
          JSON.stringify(next.groups.map((group) => group.name))
        ) {
          // multi-value group matching
          this._load();
        } else {
          this._pushEvents();
        }
      }
      if (prev.visJsonProperties !== next.visJsonProperties) {
        this._controller.setOptions(
          buildTimelineOptions(
            next,
            computeDataWindow(next.minDays, next.maxDays),
            computeInitialView(next.initialStartDays, next.initialEndDays),
          ),
        );
      }
      if (prev.autoHideEmptyLanes !== next.autoHideEmptyLanes) {
        this._controller.setAutoHideEmptyLanes(next.autoHideEmptyLanes);
      }
      if (prev.overflowText !== next.overflowText) {
        // CSS is re-injected above 
        this._controller.setOverflowStacking(next.overflowText);
      }
      if (prev.showTimingHorizons !== next.showTimingHorizons) {
        this._pushEvents();
      }
      if (
        prev.showFiscalWeekAxis !== next.showFiscalWeekAxis ||
        prev.calcMaxHeight !== next.calcMaxHeight ||
        prev.fullHeight !== next.fullHeight
      ) {
        this._applySizingOptions();
      }
      if (prev.tieColumn !== next.tieColumn) {
        // color assignments
        this._tieColors = new TieColorMap();
        this.setState({ tieSelections: newOwnKeyMap<boolean>() }, () => this._syncTies());
      }
      if (prev.tieColumn2 !== next.tieColumn2) {
        this._tieColors2 = new TieColorMap();
        this.setState({ tieSelections2: newOwnKeyMap<boolean>() }, () => this._syncTies());
      }
      if (prev.defaultView !== next.defaultView) {
        this._setView(this._implementedView(next.defaultView));
      } else if (
        !buildViewOptions(next).some(
          (option: IToolbarViewOption) => option.key === this.state.activeView,
        )
      ) {
        this._setView(this._implementedView(this.state.activeView));
      }
      this._controller.attachFiscalBar(this._fiscalBarRef.current || undefined);
      this._measureStickyOffset();
    }
  }

  public render(): React.ReactElement<ICommandCalendarProps> {
    const { instanceId } = this.props;
    const configured: boolean = this._isConfigured();
    const activeView: ViewMode = this.state.activeView;
    const isTimeline: boolean = activeView === 'timeline';
    const showTimeline: boolean = configured && isTimeline;
    const headerBanner: React.ReactElement | undefined = this._renderBanner(
      this.props.properties.bannerHeaderText,
      'tcBannerHeader',
    );
    const footerBanner: React.ReactElement | undefined = this._renderBanner(
      this.props.properties.bannerFooterText,
      'tcBannerFooter',
    );

    return (
      <div className={`${styles.commandCalendar} container-${instanceId}`} ref={this._rootRef}>
        <table className="tcPrintFrame">
          {headerBanner && (
            <thead>
              <tr>
                <td>{headerBanner}</td>
              </tr>
            </thead>
          )}
          <tbody>
            <tr>
              <td>
                <div id={`legend-${instanceId}`} className={styles.legend}>
                  {configured && !this.props.properties.hideCategoryLegend && (
                    <Legend
                      categories={this.props.properties.categories}
                      hiddenCategories={this.state.hiddenCategories}
                      onToggle={this._toggleCategory}
                      onIsolate={this._isolateCategory}
                    />
                  )}
                </div>
                <div
                  id={`toolbar-${instanceId}`}
                  className={styles.toolbar}
                  ref={this._toolbarRegion}
                >
                  {configured && (
                    <Toolbar
                      logoUrl={this.props.properties.logoUrl}
                      views={buildViewOptions(this.props.properties)}
                      activeView={activeView}
                      onViewChange={this._setView}
                      navMode={this._navMode(activeView)}
                      calendarLabel={this._calendarLabel(activeView)}
                      onPrev={this._navPrev}
                      onToday={this._navToday}
                      onNext={this._navNext}
                      showPrint={
                        activeView === 'month' || activeView === 'week' || activeView === 'table'
                      }
                      onPrint={this._print}
                    >
                      {this._filterColumns().length > 0 && (
                        <FilterPane
                          columns={this._filterColumns()}
                          events={this.state.events}
                          selections={this.state.filterSelections}
                          onChange={this._onFilterChange}
                        />
                      )}
                      {this.props.properties.tieColumn && isTimeline && (
                        <TiePane
                          label={this.props.properties.tieLabel || 'Ties'}
                          values={distinctColumnValues(
                            this.state.events,
                            this.props.properties.tieColumn,
                          ).filter((value: string) => value !== '')}
                          selected={this.state.tieSelections}
                          colorFor={(value: string) => this._tieColors.colorFor(value)}
                          onChange={this._onTieChange}
                          onHover={(value: string | undefined) => this._onTieHover(0, value)}
                        />
                      )}
                      {this.props.properties.tieColumn2 && isTimeline && (
                        <TiePane
                          label={this.props.properties.tieLabel2 || 'Ties 2'}
                          values={distinctColumnValues(
                            this.state.events,
                            this.props.properties.tieColumn2,
                          ).filter((value: string) => value !== '')}
                          selected={this.state.tieSelections2}
                          colorFor={(value: string) => this._tieColors2.colorFor(value)}
                          onChange={this._onTieChange2}
                          onHover={(value: string | undefined) => this._onTieHover(1, value)}
                        />
                      )}
                    </Toolbar>
                  )}
                </div>
                {configured && this.props.properties.showFiscalWeekAxis && isTimeline && (
                  <div
                    id={`fiscalbar-${instanceId}`}
                    className={`${styles.fiscalBar} tcFiscalBar`}
                    ref={this._fiscalBarRef}
                  />
                )}
                {!configured && this._renderPlaceholder()}
                {configured && this.state.loading && (
                  <div className={styles.placeholder}>Loading events...</div>
                )}
                {this.state.loadErrors.length > 0 && (
                  <div className={styles.loadErrors}>
                    {this.state.loadErrors.map((message: string, index: number) => (
                      <div key={index}>Could not load a source list - {message}</div>
                    ))}
                  </div>
                )}
                <div
                  id={`timeline-${instanceId}`}
                  className={styles.timelineContainer}
                  ref={this._timelineContainer}
                  style={{ display: showTimeline ? undefined : 'none' }}
                />
                {configured && (activeView === 'month' || activeView === 'week') && (
                  <div className="tcPrintOnly tcPrintTitle">{this._calendarLabel(activeView)}</div>
                )}
                {configured && isTimeline && (
                  <div className="tcPrintOnly tcPrintFallback">
                    This view is not printable. Switch to the Month, Week, or Table view to print.
                  </div>
                )}
                <div id={`calviews-${instanceId}`} className={styles.calendarViews}>
                  {configured && !this.state.loading && activeView === 'table' && (
                    <TableView
                      events={this._visibleEvents()}
                      today={new Date()}
                      columns={this._tableColumns()}
                      getCategoryColor={this._getCategoryColor}
                      onOpenItem={this._openItem}
                    />
                  )}
                  {configured && !this.state.loading && activeView === 'month' && (
                    <MonthView
                      focusDate={this.state.focusDate}
                      events={this._visibleEvents()}
                      getCategoryStyle={this._getCategoryStyle}
                      getTooltipHtml={this._getTooltipHtml}
                      onOpenItem={this._openItem}
                    />
                  )}
                  {configured && !this.state.loading && activeView === 'week' && (
                    <WeekView
                      focusDate={this.state.focusDate}
                      events={this._visibleEvents()}
                      getCategoryStyle={this._getCategoryStyle}
                      getTooltipHtml={this._getTooltipHtml}
                      onOpenItem={this._openItem}
                    />
                  )}
                </div>
                <div id={`hiddengroups-${instanceId}`} className={styles.hiddenGroupsBar}>
                  <HiddenGroupsBar
                    hiddenLanes={this.state.hiddenLanes}
                    onRestore={this._restoreLane}
                  />
                </div>
                <div id={`bottomlegend-${instanceId}`} className={styles.bottomLegend} />
              </td>
            </tr>
          </tbody>
          {footerBanner && (
            <tfoot>
              <tr>
                <td>{footerBanner}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    );
  }

  private _renderBanner(text: string, positionClass: string): React.ReactElement | undefined {
    const trimmed: string = (text || '').trim();
    if (trimmed === '') {
      return undefined;
    }
    const p = this.props.properties;
    const size: number = Math.min(48, Math.max(8, p.bannerFontSize || 12));
    return (
      <div
        className={`tcBanner ${positionClass}`}
        style={{
          backgroundColor: safeColor(p.bannerBackgroundColor) || '#323130',
          color: safeColor(p.bannerTextColor) || '#ffffff',
          fontSize: `${size}px`,
        }}
      >
        {trimmed}
      </div>
    );
  }

  private _ensureController(): void {
    if (this._controller || !this._timelineContainer.current) {
      return;
    }
    const properties = this.props.properties;
    const options = buildTimelineOptions(
      properties,
      computeDataWindow(properties.minDays, properties.maxDays),
      computeInitialView(properties.initialStartDays, properties.initialEndDays),
    );
    this._controller = new TimelineController(this._timelineContainer.current, options, {
      onOpenItem: this._openItem,
      onHiddenLanesChange: (hiddenLanes: string[]) => this.setState({ hiddenLanes }),
      getTooltipHtml: this._getTooltipHtml,
    });
    this._controller.setGroups(
      properties.groups,
      properties.enableSubgroups && !!properties.subgroupColumn,
    );
    this._controller.setAutoHideEmptyLanes(properties.autoHideEmptyLanes);
    this._controller.setOverflowStacking(properties.overflowText);
    this._controller.attachFiscalBar(this._fiscalBarRef.current || undefined);
    this._applySizingOptions();
    this._syncTies();
    this._measureStickyOffset();
  }

  private _syncTies(): void {
    if (!this._controller) {
      return;
    }
    this._controller.setTies(
      0,
      this.props.properties.tieColumn || undefined,
      Object.keys(this.state.tieSelections),
      (value: string) => this._tieColors.colorFor(value),
    );
    this._controller.setTies(
      1,
      this.props.properties.tieColumn2 || undefined,
      Object.keys(this.state.tieSelections2),
      (value: string) => this._tieColors2.colorFor(value),
    );
  }

  private _onTieChange = (selected: { [value: string]: boolean }): void => {
    this.setState({ tieSelections: selected }, () => this._syncTies());
  };

  private _onTieChange2 = (selected: { [value: string]: boolean }): void => {
    this.setState({ tieSelections2: selected }, () => this._syncTies());
  };

  private _onTieHover(slot: number, value: string | undefined): void {
    if (this._controller) {
      this._controller.setTieHighlight(value !== undefined ? [`${slot}|${value}`] : []);
    }
  }

  // Sizing modes
  private _applySizingOptions(): void {
    if (!this._controller) {
      return;
    }
    const p = this.props.properties;
    const pinned: boolean = (p.showFiscalWeekAxis || p.calcMaxHeight) && !p.fullHeight;
    this._controller.setOptions({
      verticalScroll: pinned,
      maxHeight: pinned ? Math.max(400, window.innerHeight - 260) : undefined,
    });
  }

  // Print the live DOM
  private _print = (): void => {
    window.print();
  };

  private _load(): void {
    this.setState({ loading: true, loadErrors: [] });
    void loadAllEvents(this.props.context, this.props.properties)
      .then((result: ILoadResult) => {
        if (!this._mounted) {
          return;
        }
        for (const message of result.errors) {
          logWarn('source-load', message);
        }
        logEvent(
          'data-load',
          `${result.events.length} events loaded, ${result.errors.length} source error(s)`,
        );
        this.setState(
          (state: ICommandCalendarState) => ({
            events: result.events,
            loadErrors: result.errors,
            loading: false,
            // prune dissapeared value selections
            filterSelections: pruneStaleSelections(state.filterSelections, result.events),
          }),
          () => this._pushEvents(),
        );
        this._loadFieldTitles();
      })
      .catch((error: Error) => {
        logError('data-load', error);
        if (this._mounted) {
          this.setState({ events: [], loadErrors: [error.message], loading: false });
        }
      });
  }

  // column display values for filters and table
  private _loadFieldTitles(): void {
    const p = this.props.properties;
    if (filterColumnList(p).length === 0 && (p.tableColumns || []).length === 0) {
      return;
    }
    void Promise.all(
      this.props.properties.lists
        .filter((source) => !!source.listId)
        .map((source) => {
          // error handling
          try {
            return fetchFields(
              this.props.context,
              resolveWebUrl(source.siteUrl || '', this.props.context),
              source.listId,
            ).catch((): IFieldOption[] => []);
          } catch {
            logWarn('field-titles', `titles skipped for a source with a bad site URL`);
            return Promise.resolve([] as IFieldOption[]);
          }
        }),
    ).then((fieldSets: IFieldOption[][]) => {
      if (!this._mounted) {
        return;
      }
      const fieldTitles: { [internalName: string]: string } = newOwnKeyMap<string>();
      for (const fields of fieldSets) {
        for (const field of fields) {
          if (!fieldTitles[field.internalName]) {
            fieldTitles[field.internalName] = field.title;
          }
        }
      }
      this.setState({ fieldTitles });
    });
  }

  private _filterColumns(): IFilterColumn[] {
    return filterColumnList(this.props.properties).map((internalName: string) => ({
      internalName,
      displayName: this.state.fieldTitles[internalName] || internalName,
    }));
  }

  private _tableColumns(): ITableColumnSpec[] {
    return resolveTableColumns(this.props.properties.tableColumns || [], this.state.fieldTitles);
  }

  private _onFilterChange = (column: string, selected: { [value: string]: boolean }): void => {
    this.setState(
      (state: ICommandCalendarState) => {
        const filterSelections: IFilterSelections = cloneOwnKeyMap(state.filterSelections);
        if (Object.keys(selected).length === 0) {
          delete filterSelections[column];
        } else {
          filterSelections[column] = selected;
        }
        return { filterSelections };
      },
      () => this._schedulePushEvents(),
    );
  };

  private _schedulePushEvents(): void {
    if (this._pushEventsTimer !== undefined) {
      window.clearTimeout(this._pushEventsTimer);
    }
    this._pushEventsTimer = window.setTimeout(() => {
      this._pushEventsTimer = undefined;
      this._pushEvents();
    }, 100);
  }

  private _backgroundItems(): IBackgroundItem[] {
    const p = this.props.properties;
    const today: Date = new Date();
    const key: string = `${p.minDays}|${p.maxDays}|${p.showTimingHorizons}|${today.toDateString()}`;
    if (!this._backgroundsMemo || this._backgroundsMemo.key !== key) {
      const window = computeDataWindow(p.minDays, p.maxDays);
      const items: IBackgroundItem[] = buildWeekendItems(window);
      if (p.showTimingHorizons) {
        for (const item of buildHorizonItems(window, today)) {
          items.push(item);
        }
      }
      this._backgroundsMemo = { key, items };
    }
    return this._backgroundsMemo.items;
  }

  private _pushEvents(): void {
    if (!this._controller) {
      return;
    }
    this._controller.setEvents(this._visibleEvents(), this._backgroundItems());
    this._measureStickyOffset();
  }

  // view selection logic
  private _implementedView(view: ViewMode): ViewMode {
    return resolveView(view, buildViewOptions(this.props.properties));
  }

  // Toolbar nav flavor
  private _navMode(view: ViewMode): 'none' | 'timeline' | 'calendar' {
    if (view === 'timeline') {
      return 'timeline';
    }
    if (view === 'table') {
      return 'none';
    }
    return 'calendar';
  }

  // "July 2026" / "Jul 5 - Jul 11, 2026" heading - Month/Week nav only.
  private _calendarLabel(view: ViewMode): string | undefined {
    if (view === 'month') {
      return monthLabel(this.state.focusDate);
    }
    if (view === 'week') {
      return weekLabel(weekSundayLocal(this.state.focusDate));
    }
    return undefined;
  }

  // preserve lane visibility during view switching
  private _setView = (view: ViewMode): void => {
    this.setState({ activeView: view }, () => {
      if (this._controller && view === 'timeline') {
        this._pushEvents();
        // redraw containers upon visible
        window.requestAnimationFrame(() => this._controller && this._controller.redraw());
      }
    });
  };

  private _navPrev = (): void => {
    this._navigate(-1);
  };

  private _navNext = (): void => {
    this._navigate(1);
  };

  private _navToday = (): void => {
    if (this.state.activeView === 'month' || this.state.activeView === 'week') {
      this.setState({ focusDate: new Date() });
    } else if (this._controller) {
      this._controller.goToToday();
    }
  };

  private _navigate(direction: -1 | 1): void {
    const view: ViewMode = this.state.activeView;
    if (view === 'month') {
      this.setState({ focusDate: addMonths(this.state.focusDate, direction) });
    } else if (view === 'week') {
      this.setState({ focusDate: addDays(weekSundayLocal(this.state.focusDate), direction * 7) });
    } else if (this._controller) {
      this._controller.page(direction);
    }
  }

  private _toggleCategory = (name: string): void => {
    this.setState(
      (state: ICommandCalendarState) => {
        const hiddenCategories: { [key: string]: boolean } = cloneOwnKeyMap(state.hiddenCategories);
        if (hasOwnKey(hiddenCategories, name)) {
          delete hiddenCategories[name];
        } else {
          hiddenCategories[name] = true;
        }
        return { hiddenCategories };
      },
      () => this._schedulePushEvents(),
    );
  };

  private _isolateCategory = (name: string): void => {
    this.setState(
      () => {
        const hiddenCategories: { [key: string]: boolean } = newOwnKeyMap<boolean>();
        for (const category of this.props.properties.categories) {
          if (category.name && category.name !== name) {
            hiddenCategories[category.name] = true;
          }
        }
        return { hiddenCategories };
      },
      () => this._schedulePushEvents(),
    );
  };

  private _restoreLane = (name: string): void => {
    if (this._controller) {
      this._controller.restoreLane(name);
    }
  };

  private _visibleEvents(): ICalendarEvent[] {
    return this.state.events.filter(
      (event: ICalendarEvent) =>
        (!event.category || !hasOwnKey(this.state.hiddenCategories, event.category)) &&
        eventPassesFilters(event, this.state.filterSelections),
    );
  }


  private _isConfigured(): boolean {
    return this.props.properties.lists.length > 0;
  }

  // data reload for settings that require it
  private _dataSignature(props: ICommandCalendarProps): string {
    const p = props.properties;
    return JSON.stringify([
      p.lists,
      p.minDays,
      p.maxDays,
      p.holidayCategories,
      p.singleDayAsPoint,
      p.tooltipTemplate,
      p.filterColumn1,
      p.filterColumn2,
      p.filterColumn3,
      p.filterColumn4,
      p.filterColumn5,
      p.filterColumn6,
      p.filterColumn7,
      p.filterColumn8,
      p.tieColumn,
      p.tieColumn2,
      p.enableSubgroups,
      p.subgroupColumn,
      p.tableColumns,
      p.styleColumn1,
      p.styleColumn2,
      p.styleColumn3,
      p.styleColumn4,
      p.styleColumn5,
      p.styleColumn6,
      p.styleColumn7,
      p.styleColumn8,
      p.styleColumn9,
      p.styleColumn10,
      p.styleColumn11,
    ]);
  }

  // Settings that only restyle
  private _styleSignature(props: ICommandCalendarProps): string {
    const p = props.properties;
    return JSON.stringify([
      p.categories,
      p.cssOverrides,
      p.allowCssExternalUrls,
      p.hideItemBoxBorder,
      p.overflowText,
      p.fullWidth,
    ]);
  }

  private _measureStickyOffset(): void {
    const toolbarHeight: number = this._toolbarRegion.current
      ? this._toolbarRegion.current.offsetHeight
      : 0;
    if (this._rootRef.current) {
      this._rootRef.current.style.setProperty('--tc-sticky-top', `${toolbarHeight}px`);
    }
    let fiscalHeight: number = 0;
    if (this._fiscalBarRef.current) {
      this._fiscalBarRef.current.style.top = `${toolbarHeight}px`;
      fiscalHeight = this._fiscalBarRef.current.offsetHeight;
    }
    if (this._controller) {
      this._controller.setAxisStickyTop(toolbarHeight + fiscalHeight);
    }
  }

  private _onWindowResize = (): void => {
    this._measureStickyOffset();
    this._applySizingOptions();
    if (this._controller) {
      this._controller.redraw();
    }
  };

  // Tooltip HTML
  private _getTooltipHtml = (event: ICalendarEvent): string => {
    const template: string = (this.props.properties.tooltipTemplate || '').trim();
    if (template !== '') {
      try {
        if (!this._tooltipRenderer || this._tooltipTemplateSource !== template) {
          this._tooltipRenderer = compileTooltipTemplate(template);
          this._tooltipTemplateSource = template;
        }
        return this._tooltipRenderer(event);
      } catch (error) {
        // fall through to the built-in tooltip
        if (this._tooltipTemplateWarnedFor !== template) {
          this._tooltipTemplateWarnedFor = template;
          logWarn(
            'tooltip-template',
            `template failed, using built-in tooltip: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
    }
    const dates: string = `${formatTableDate(event.start)}${event.end ? ` - ${formatTableDate(event.end)}` : ''}`;
    return `<div class="tcTooltipTitle">${event.content}</div><div class="tcTooltipDates">${dates}</div>`;
  };

  // Inline chip styling for Month/Week
  private _getCategoryStyle = (event: ICalendarEvent): React.CSSProperties => {
    for (const category of this.props.properties.categories) {
      if (category.name !== '' && category.name === event.category) {
        return {
          backgroundColor: category.backgroundColor || undefined,
          borderColor: category.borderColor || undefined,
          color: category.textColor || undefined,
        };
      }
    }
    return {};
  };

  private _getCategoryColor = (event: ICalendarEvent): string | undefined => {
    for (const category of this.props.properties.categories) {
      if (category.name !== '' && category.name === event.category) {
        return category.borderColor || category.backgroundColor || undefined;
      }
    }
    // Fallback for events whose category is only carried in the class list.
    const tokens: string[] = event.className.split(' ');
    for (const category of this.props.properties.categories) {
      const token: string = sanitizeClassToken(category.name);
      if (token !== '' && tokens.indexOf(token) !== -1) {
        return category.borderColor || category.backgroundColor || undefined;
      }
    }
    return undefined;
  };

  // Click-through with edit tracking
  private _openItem = (event: ICalendarEvent): void => {
    if (!event.encodedAbsUrl) {
      return;
    }
    if (!event.sourceKey || !this._isSameOrigin(event.encodedAbsUrl)) {
      window.open(event.encodedAbsUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    const handle: Window | null = window.open(event.encodedAbsUrl, '_blank');
    if (!handle) {
      return;
    }
    const startedAt: number = Date.now();
    const watcher: number = window.setInterval(() => {
      const expired: boolean = Date.now() - startedAt > 60 * 60 * 1000;
      if (handle.closed || expired) {
        window.clearInterval(watcher);
        this._editWatchers = this._editWatchers.filter((id: number) => id !== watcher);
        if (!expired) {
          this._refreshItem(event);
        }
      }
    }, 250);
    this._editWatchers.push(watcher);
  };

  // opener handle path guard
  private _isSameOrigin(url: string): boolean {
    try {
      return new URL(url, window.location.href).origin === window.location.origin;
    } catch {
      logWarn('open-item', 'item URL failed to parse; treated as cross-origin');
      return false;
    }
  }

  // in place replace
  private _refreshItem(event: ICalendarEvent): void {
    const lists = this.props.properties.lists;
    let index: number = -1;
    for (let i = 0; i < lists.length; i++) {
      if (sourceKeyFor(i, lists[i]) === event.sourceKey) {
        index = i;
        break;
      }
    }
    if (index === -1) {
      this._load();
      return;
    }
    void refreshSourceItem(
      this.props.context,
      this.props.properties,
      lists[index],
      sourceKeyFor(index, lists[index]),
      event.spId,
    )
      .then((fresh: ICalendarEvent[]) => {
        if (!this._mounted) {
          return;
        }
        this.setState(
          (state: ICommandCalendarState) => ({
            events: state.events
              .filter(
                (existing: ICalendarEvent) =>
                  !(existing.sourceKey === event.sourceKey && existing.spId === event.spId),
              )
              .concat(fresh),
          }),
          () => this._pushEvents(),
        );
      })
      .catch((error: Error) => {
        // failed refresh fallback
        logWarn('item-refresh', `single-item refresh failed, reloading all: ${error.message}`);
        if (this._mounted) {
          this._load();
        }
      });
  }

  private _renderPlaceholder(): React.ReactElement {
    return (
      <div className={styles.placeholder}>
        <div className={styles.placeholderTitle}>{'Command Calendar'}</div>
        <div>
          {this.props.isEditMode
            ? 'No source lists configured yet. Open the web part properties to declare lists, categories, and swimlanes.'
            : 'This calendar has not been configured. A site admin can configure it by editing the page.'}
        </div>
      </div>
    );
  }
}
