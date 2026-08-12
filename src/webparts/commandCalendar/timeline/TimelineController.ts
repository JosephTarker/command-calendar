import { DataSet, Timeline, TimelineOptions } from 'vis-timeline/standalone';
import 'vis-timeline/styles/vis-timeline-graph2d.css';
import type { ICalendarEvent } from '../models/ICalendarEvent';
import type { IGroupConfig } from '../models/ICommandCalendarWebPartProps';
import { sanitizeHtml } from '../security/sanitizeHtml';
import type { IBackgroundItem } from './backgroundItems';
import { computeFiscalCells, IFiscalCell } from './fiscalAxis';
import { buildTiePathD, ITiePoint } from './tieGeometry';
import type { VisOptionBag } from './visOptions';
import { newOwnKeyMap } from '../utils/ownKeyMap';
import { logWarn } from '../utils/diagnostics';

let overflowMeasureWarned: boolean = false;
import { TimelineKeyboardNav, IKeyboardNavItem } from './timelineKeyboardNav';

// Timeline view's timeline-vis instance

interface IVisItem {
  id: string;
  content: string;
  start: Date;
  end?: Date;
  type: string;
  group?: string;
  subgroup?: string;
  className: string;
  // backpointer
  sourceObj?: ICalendarEvent;
}

interface IVisGroup {
  id: string;
  content: string;
  order: number;
  visible: boolean;
  className?: string;
  subgroupStack?: boolean;
  subgroupOrder?: string;
}

// vis click/contextmenu event payload subset
interface IVisClickProps {
  what?: string;
  group?: string | number;
  item?: string | number;
  event: Event;
}

interface ITieSlotState {
  column: string | undefined;
  selected: { [value: string]: boolean };
  colorFor: ((value: string) => string) | undefined;
}

// Minimal shapes of vis's internal item/itemset objects the overflow-stacking patch touches.
interface IVisInternalItem {
  width?: number;
  top?: number | null;
  data?: { type?: string; content?: string };
  dom?: { box?: HTMLElement };
  redraw?: (...args: unknown[]) => unknown;
  __tcLabelWidth?: number;
  __tcLabelFor?: string;
}

interface IVisItemProto {
  redraw?: (...args: unknown[]) => unknown;
  __tcOverflowPatched?: boolean;
}

interface IVisItemSet {
  items?: { [id: string]: IVisInternalItem };
  markDirty?: (options: { refreshItems?: boolean; restackGroups?: boolean }) => void;
}

export interface ITimelineControllerCallbacks {
  onOpenItem: (event: ICalendarEvent) => void;
  onHiddenLanesChange: (hiddenLaneNames: string[]) => void;
  // Return sanitized tooltip HTML for an event
  getTooltipHtml: (event: ICalendarEvent) => string;
}

export class TimelineController {
  private _timeline: Timeline | undefined;
  private _container: HTMLElement;
  private _items: DataSet<IVisItem>;
  private _groups: DataSet<IVisGroup>;
  private _callbacks: ITimelineControllerCallbacks;
  private _autoHideEmptyLanes: boolean = false;
  private _userHidden: { [groupId: string]: boolean } = newOwnKeyMap<boolean>();
  private _autoHidden: { [groupId: string]: boolean } = newOwnKeyMap<boolean>();
  // Lanes configured visible:false
  private _configHidden: { [groupId: string]: boolean } = newOwnKeyMap<boolean>();
  private _subgroupsEnabled: boolean = false;
  private _fiscalBar: HTMLElement | undefined;
  // Two independently configured tie system
  private _tieSlots: ITieSlotState[] = [
    { column: undefined, selected: newOwnKeyMap<boolean>(), colorFor: undefined },
    { column: undefined, selected: newOwnKeyMap<boolean>(), colorFor: undefined },
  ];
  // Spotlighted (slot|value) keys
  private _tieHighlightKeys: { [key: string]: boolean } = newOwnKeyMap<boolean>();
  private _tieRenderScheduled: boolean = false;
  private _fiscalRenderScheduled: boolean = false;
  // Overflow-title mode: make stacking account for the label overflow
  private _overflowStacking: boolean = false;
  private _restackScheduled: boolean = false;
  private _axisStickyTop: number | undefined;
  private _keyboardNav: TimelineKeyboardNav | undefined;
  private _forceItemReplace: boolean = false;
  private _plainTextCache: { [html: string]: string } = newOwnKeyMap<string>();
  private _plainTextCacheSize: number = 0;

  public constructor(
    container: HTMLElement,
    options: VisOptionBag,
    callbacks: ITimelineControllerCallbacks,
  ) {
    this._container = container;
    this._callbacks = callbacks;
    this._items = new DataSet<IVisItem>([]);
    this._groups = new DataSet<IVisGroup>([]);

    const visOptions: VisOptionBag = {
      ...options,
      tooltip: {
        ...(options.tooltip as object),
        template: (item: IVisItem): string =>
          item.sourceObj ? this._callbacks.getTooltipHtml(item.sourceObj) : item.content,
      },
      groupOrder: (a: IVisGroup, b: IVisGroup): number => a.order - b.order,
      groupOrderSwap: (a: IVisGroup, b: IVisGroup): void => {
        const order: number = a.order;
        a.order = b.order;
        b.order = order;
      },
    };

    this._timeline = new Timeline(
      container,
      this._items,
      this._groups,
      visOptions as unknown as TimelineOptions,
    );

    this._timeline.on('click', (props: IVisClickProps) => this._onClick(props));
    this._timeline.on('contextmenu', (props: IVisClickProps) => this._onContextMenu(props));
    // Hovering an event spotlights its tie connectors
    this._timeline.on('itemover', (props: IVisClickProps) => {
      if (props.item === undefined) {
        return;
      }
      const item: IVisItem | null = this._items.get(String(props.item));
      const keys: string[] = [];
      if (item && item.sourceObj) {
        for (let slot = 0; slot < this._tieSlots.length; slot++) {
          const tie: ITieSlotState = this._tieSlots[slot];
          if (!tie.column) {
            continue;
          }
          const value: string | undefined = item.sourceObj.columns[tie.column];
          if (value && Object.prototype.hasOwnProperty.call(tie.selected, value)) {
            keys.push(`${slot}|${value}`);
          }
        }
      }
      this.setTieHighlight(keys);
    });
    this._timeline.on('itemout', () => this.setTieHighlight([]));
    this._timeline.on('rangechange', () => {
      this._renderFiscalBar();
      this._renderTieOverlay();
    });
    this._timeline.on('rangechanged', () => {
      this._runAutoHide();
      this._renderFiscalBar();
      this._renderTieOverlay();
      // Box width change with zoom
      if (this._overflowStacking) {
        this._scheduleRestack();
      }
    });
    this._timeline.on('changed', () => {
      this._renderFiscalBar();
      this._renderTieOverlay();
      this._applyAxisStickyTop();
    });

    this._keyboardNav = new TimelineKeyboardNav(
      container,
      {
        getItems: (): IKeyboardNavItem[] =>
          this._items
            .get()
            .filter((item: IVisItem) => item.type !== 'background' && !!item.sourceObj)
            .map((item: IVisItem) => ({
              id: item.id,
              startMs: item.start.getTime(),
              label: this._plainItemLabel(item),
            })),
        select: (id: string): void => {
          if (this._timeline) {
            this._timeline.setSelection([id]);
            this._timeline.focus(id, { animation: false });
          }
        },
        open: (id: string): void => {
          const item: IVisItem | null = this._items.get(id);
          if (item && item.sourceObj) {
            this._callbacks.onOpenItem(item.sourceObj);
          }
        },
        clear: (): void => {
          if (this._timeline) {
            this._timeline.setSelection([]);
          }
        },
      },
      'Timeline events. Use the Left and Right arrow keys to move between events, Enter to open one, Escape to clear.',
    );
  }

  private _plainText(html: string): string {
    let text: string | undefined = this._plainTextCache[html];
    if (text === undefined) {
      if (this._plainTextCacheSize > 5000) {
        this._plainTextCache = newOwnKeyMap<string>();
        this._plainTextCacheSize = 0;
      }
      const parsed: Document = new DOMParser().parseFromString(html, 'text/html');
      text = (parsed.body.textContent || '').trim();
      this._plainTextCache[html] = text;
      this._plainTextCacheSize++;
    }
    return text;
  }

  private _plainItemLabel(item: IVisItem): string {
    return `${this._plainText(item.content)}, ${item.start.toDateString()}`;
  }

  public setAxisStickyTop(px: number): void {
    this._axisStickyTop = px;
    this._applyAxisStickyTop();
  }

  private _applyAxisStickyTop(): void {
    const axis: HTMLElement | null = this._container.querySelector('.vis-panel.vis-top');
    if (!axis) {
      return;
    }
    axis.style.marginLeft = axis.style.left || '';
    if (this._axisStickyTop !== undefined) {
      axis.style.top = `${this._axisStickyTop}px`;
    }
  }

  public destroy(): void {
    if (this._keyboardNav) {
      this._keyboardNav.destroy();
      this._keyboardNav = undefined;
    }
    if (this._timeline) {
      this._timeline.destroy();
      this._timeline = undefined;
    }
  }

  // Replace all event + background items
  public setEvents(events: ICalendarEvent[], backgroundItems: IBackgroundItem[]): void {
    const visItems: IVisItem[] = [];
    for (const event of events) {
      visItems.push({
        id: event.id,
        content: event.content,
        start: event.start,
        end: event.end,
        type: event.type,
        group: event.type === 'background' ? undefined : event.group,
        subgroup: this._subgroupsEnabled ? event.subgroup : undefined,
        className: event.className,
        sourceObj: event,
      });
    }
    for (const background of backgroundItems) {
      visItems.push({
        id: background.id,
        content: background.content || '',
        start: background.start,
        end: background.end,
        type: 'background',
        className: background.className,
      });
    }
    if (this._forceItemReplace) {
      this._forceItemReplace = false;
      this._items.clear();
      this._items.add(visItems);
    } else {
      const incoming: { [id: string]: boolean } = newOwnKeyMap<boolean>();
      for (const item of visItems) {
        incoming[item.id] = true;
      }
      const removeIds: string[] = [];
      for (const id of this._items.getIds()) {
        if (!incoming[String(id)]) {
          removeIds.push(String(id));
        }
      }
      const adds: IVisItem[] = visItems.filter(
        (item: IVisItem) => this._items.get(item.id) === null,
      );
      if (removeIds.length > 0) {
        this._items.remove(removeIds);
      }
      if (adds.length > 0) {
        this._items.add(adds);
      }
    }
    this._runAutoHide();
    if (this._overflowStacking) {
      this._scheduleRestack();
    }
  }

  // Rebuild lanes from config. Preserve runtime hide state by lane name.
  public setGroups(groups: IGroupConfig[], subgroupsEnabled: boolean): void {
    this._subgroupsEnabled = subgroupsEnabled;
    this._forceItemReplace = true;
    this._configHidden = newOwnKeyMap<boolean>();
    const visGroups: IVisGroup[] = [];
    for (let index = 0; index < groups.length; index++) {
      const group: IGroupConfig = groups[index];
      if (!group.name) {
        continue;
      }
      if (group.visible === false) {
        this._configHidden[group.name] = true;
      }
      const visGroup: IVisGroup = {
        id: group.name,
        content: sanitizeHtml(group.html || group.name),
        order: index,
        visible:
          group.visible !== false && !this._userHidden[group.name] && !this._autoHidden[group.name],
        className: group.className || undefined,
      };
      if (subgroupsEnabled) {
        visGroup.subgroupStack = true;
        visGroup.subgroupOrder = 'subgroup';
      }
      visGroups.push(visGroup);
    }
    this._groups.clear();
    this._groups.add(visGroups);
  }

  public setAutoHideEmptyLanes(enabled: boolean): void {
    this._autoHideEmptyLanes = enabled;
    this._runAutoHide();
  }

  // Overflow-title mode.
  public setOverflowStacking(enabled: boolean): void {
    if (this._overflowStacking === enabled) {
      return;
    }
    this._overflowStacking = enabled;
    if (enabled) {
      this._container.classList.add('tcOverflowStacking');
    } else {
      this._container.classList.remove('tcOverflowStacking');
    }
    this._scheduleRestack();
  }

  private _scheduleRestack(): void {
    if (this._restackScheduled) {
      return;
    }
    this._restackScheduled = true;
    window.requestAnimationFrame(() => {
      this._restackScheduled = false;
      this._restackNow();
    });
  }

  // Force a from scratch restack so the patched label aware widths take effect
  private _restackNow(): void {
    if (!this._timeline) {
      return;
    }
    this._patchRangeItemPrototype();
    const itemSet: IVisItemSet | undefined = (
      this._timeline as unknown as { itemSet?: IVisItemSet }
    ).itemSet;
    if (itemSet && typeof itemSet.markDirty === 'function') {
      itemSet.markDirty({ refreshItems: true, restackGroups: true });
    }
    this._timeline.redraw();
  }

  // One-time patch of vis's RangeItem prototype
  private _patchRangeItemPrototype(): void {
    const itemSet: IVisItemSet | undefined = (
      this._timeline as unknown as { itemSet?: IVisItemSet }
    ).itemSet;
    if (!itemSet || !itemSet.items) {
      return;
    }
    let rangeItem: IVisInternalItem | undefined;
    for (const id of Object.keys(itemSet.items)) {
      const item: IVisInternalItem = itemSet.items[id];
      if (item && item.data && item.data.type === 'range' && item.dom && item.dom.box) {
        rangeItem = item;
        break;
      }
    }
    if (!rangeItem) {
      return;
    }
    const proto: IVisItemProto = Object.getPrototypeOf(rangeItem) as IVisItemProto;
    if (proto.__tcOverflowPatched || typeof proto.redraw !== 'function') {
      return;
    }
    const originalRedraw: (...args: unknown[]) => unknown = proto.redraw;
    proto.redraw = function (this: IVisInternalItem, ...args: unknown[]): unknown {
      const result: unknown = originalRedraw.apply(this, args);
      try {
        const box: HTMLElement | undefined = this.dom && this.dom.box;
        if (box && this.data && this.data.type === 'range' && box.closest('.tcOverflowStacking')) {
          let labelWidth: number | undefined;
          if (this.__tcLabelFor === this.data.content && typeof this.__tcLabelWidth === 'number') {
            labelWidth = this.__tcLabelWidth;
          } else {
            const content: HTMLElement | null = box.querySelector('.vis-item-content');
            if (content) {
              labelWidth = content.scrollWidth + 8; // small right buffer
              this.__tcLabelFor = this.data.content;
              this.__tcLabelWidth = labelWidth;
            }
          }
          if (
            labelWidth !== undefined &&
            typeof this.width === 'number' &&
            labelWidth > this.width
          ) {
            this.width = labelWidth;
          }
        }
      } catch (error) {
        // never let a measurement error break vis's redraw
        if (!overflowMeasureWarned) {
          overflowMeasureWarned = true;
          logWarn(
            'overflow-stacking',
            `label measurement failed: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
      return result;
    };
    proto.__tcOverflowPatched = true;
  }

  public setOptions(options: VisOptionBag): void {
    if (this._timeline) {
      this._timeline.setOptions(options as unknown as TimelineOptions);
    }
  }

  // Axis pinning is CSS-only (position: sticky) plus vis verticalScroll

  // Attach/detach the fiscal-week axis strip
  public attachFiscalBar(element: HTMLElement | undefined): void {
    this._fiscalBar = element;
    this._renderFiscalBar();
  }

  // Tie state per slot; Slots 0/1 are independent.
  public setTies(
    slot: number,
    column: string | undefined,
    selectedValues: string[],
    colorFor: (value: string) => string,
  ): void {
    if (slot < 0 || slot >= this._tieSlots.length) {
      return;
    }
    const tie: ITieSlotState = { column, selected: newOwnKeyMap<boolean>(), colorFor };
    for (const value of selectedValues) {
      tie.selected[value] = true;
    }
    this._tieSlots[slot] = tie;
    this._renderTieOverlay();
    if (this._timeline) {
      this._timeline.redraw();
    }
  }

  // Spotlight tie values by "(slot)| (value)" keys
  public setTieHighlight(keys: string[]): void {
    const next: { [key: string]: boolean } = newOwnKeyMap<boolean>();
    for (const key of keys) {
      next[key] = true;
    }
    if (
      Object.keys(next).sort().join(',') === Object.keys(this._tieHighlightKeys).sort().join(',')
    ) {
      return;
    }
    this._tieHighlightKeys = next;
    this._applyTieHighlight();
  }

  // Class toggling only - does not rebuild geometry on hover
  private _applyTieHighlight(): void {
    if (!this._timeline) {
      return;
    }
    const root: HTMLElement | undefined = (
      this._timeline as unknown as { dom?: { root?: HTMLElement } }
    ).dom?.root;
    if (!root) {
      return;
    }
    const anyHighlight: boolean = Object.keys(this._tieHighlightKeys).length > 0;
    const paths: NodeListOf<SVGPathElement> = root.querySelectorAll(
      'svg.tcTieOverlay path.tcTieLine',
    );
    for (let index = 0; index < paths.length; index++) {
      const path: SVGPathElement = paths[index];
      path.classList.remove('tcTieLineActive', 'tcTieLineDim');
      if (anyHighlight) {
        path.classList.add(
          this._tieHighlightKeys[path.getAttribute('data-tie-key') || '']
            ? 'tcTieLineActive'
            : 'tcTieLineDim',
        );
      }
    }
  }

  // Defer overlay render to the next frame
  private _renderTieOverlay(): void {
    if (this._tieRenderScheduled) {
      return;
    }
    this._tieRenderScheduled = true;
    window.requestAnimationFrame(() => {
      this._tieRenderScheduled = false;
      this._renderTieOverlayNow();
    });
  }

  // One SVG overlay per active slot; off-screen items are skipped.
  private _renderTieOverlayNow(): void {
    if (!this._timeline) {
      return;
    }
    const root: HTMLElement | undefined = (
      this._timeline as unknown as { dom?: { root?: HTMLElement } }
    ).dom?.root;
    const foreground: HTMLElement | null = root
      ? root.querySelector('.vis-itemset .vis-foreground')
      : null;
    if (!foreground) {
      return;
    }
    const itemSet:
      | { items?: { [id: string]: { displayed?: boolean; dom?: { box?: HTMLElement } } } }
      | undefined = (
      this._timeline as unknown as {
        itemSet?: {
          items?: { [id: string]: { displayed?: boolean; dom?: { box?: HTMLElement } } };
        };
      }
    ).itemSet;
    const foregroundRect: DOMRect = foreground.getBoundingClientRect();

    const allItems: IVisItem[] = this._items.get();
    for (let slot = 0; slot < this._tieSlots.length; slot++) {
      this._renderTieSlot(
        slot,
        foreground,
        foregroundRect,
        itemSet && itemSet.items ? itemSet.items : undefined,
        allItems,
      );
    }
    this._applyTieHighlight();
  }

  private _renderTieSlot(
    slot: number,
    foreground: HTMLElement,
    foregroundRect: DOMRect,
    internals: { [id: string]: { displayed?: boolean; dom?: { box?: HTMLElement } } } | undefined,
    allItems: IVisItem[],
  ): void {
    const SVG_NS: string = 'http://www.w3.org/2000/svg';
    const slotClass: string = `tcTieOverlaySlot${slot + 1}`;
    let svg: SVGSVGElement | null = foreground.querySelector(`svg.${slotClass}`);
    const tie: ITieSlotState = this._tieSlots[slot];
    const selectedValues: string[] = Object.keys(tie.selected);
    if (!tie.column || selectedValues.length === 0 || !internals) {
      if (svg && svg.parentNode) {
        svg.parentNode.removeChild(svg);
      }
      return;
    }
    if (!svg) {
      svg = document.createElementNS(SVG_NS, 'svg') as SVGSVGElement;
      svg.setAttribute('class', `tcTieOverlay ${slotClass}`);
      // First child painted behind the group/item elements that follow.
      foreground.insertBefore(svg, foreground.firstChild);
    }
    svg.setAttribute('width', String(foreground.scrollWidth));
    svg.setAttribute('height', String(foreground.scrollHeight));
    while (svg.firstChild) {
      svg.removeChild(svg.firstChild);
    }

    const byValue: { [value: string]: IVisItem[] } = newOwnKeyMap<IVisItem[]>();
    for (const item of allItems) {
      if (item.type === 'background' || !item.sourceObj) {
        continue;
      }
      const tieValue: string | undefined = item.sourceObj.columns[tie.column];
      if (tieValue === undefined || tieValue === '') {
        continue;
      }
      if (!byValue[tieValue]) {
        byValue[tieValue] = [];
      }
      byValue[tieValue].push(item);
    }

    for (const value of selectedValues) {
      const points: (ITiePoint & { t: number })[] = [];
      for (const item of byValue[value] || []) {
        // Only events currently rendered in view
        const internal = internals[item.id];
        if (!internal || !internal.displayed || !internal.dom || !internal.dom.box) {
          continue;
        }
        const boxElement: HTMLElement = internal.dom.box;
        if (!boxElement.isConnected) {
          continue;
        }
        const box: DOMRect = boxElement.getBoundingClientRect();
        if (box.width === 0 && box.height === 0) {
          continue;
        }
        points.push({
          left: box.left - foregroundRect.left,
          right: box.right - foregroundRect.left,
          y: box.top + box.height / 2 - foregroundRect.top,
          t: item.start.getTime(),
        });
      }
      if (points.length < 2) {
        continue;
      }
      points.sort((a, b) => a.t - b.t || a.left - b.left);
      const path: SVGPathElement = document.createElementNS(SVG_NS, 'path') as SVGPathElement;
      path.setAttribute('class', slot === 0 ? 'tcTieLine' : 'tcTieLine tcTieLine2');
      path.setAttribute('data-tie-key', `${slot}|${value}`);
      path.setAttribute('d', buildTiePathD(points));
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', tie.colorFor ? tie.colorFor(value) : '#0078d4');
      path.setAttribute('stroke-width', '1.5');
      path.setAttribute('stroke-opacity', '0.7');
      path.setAttribute('stroke-linecap', 'round');
      svg.appendChild(path);
    }
  }

  // Coalesce per-frame rebuilds
  private _renderFiscalBar(): void {
    if (document.hidden) {
      this._renderFiscalBarNow();
      return;
    }
    if (this._fiscalRenderScheduled) {
      return;
    }
    this._fiscalRenderScheduled = true;
    window.requestAnimationFrame(() => {
      this._fiscalRenderScheduled = false;
      this._renderFiscalBarNow();
    });
  }

  // One cell per visible week. Built via createElement/textContent.
  private _renderFiscalBarNow(): void {
    if (!this._fiscalBar || !this._timeline) {
      return;
    }
    const root: HTMLElement | undefined = (
      this._timeline as unknown as { dom?: { root?: HTMLElement } }
    ).dom?.root;
    const center: HTMLElement | null = root ? root.querySelector('.vis-panel.vis-center') : null;
    const left: HTMLElement | null = root ? root.querySelector('.vis-panel.vis-left') : null;
    const window: { start: Date; end: Date } = this._timeline.getWindow();
    const cells: IFiscalCell[] = computeFiscalCells(
      window.start,
      window.end,
      left ? left.offsetWidth : 0,
      center ? center.offsetWidth : 0,
    );
    const bar: HTMLElement = this._fiscalBar;
    while (bar.firstChild) {
      bar.removeChild(bar.firstChild);
    }
    for (const cell of cells) {
      const div: HTMLDivElement = document.createElement('div');
      div.className = cell.isWeekOne ? 'tcFiscalCell tcFiscalCellW1' : 'tcFiscalCell';
      div.style.left = `${cell.left}px`;
      div.style.width = `${cell.width}px`;
      div.textContent = cell.label;
      div.title = cell.title;
      bar.appendChild(div);
    }
  }

  public restoreLane(name: string): void {
    delete this._userHidden[name];
    this._setLaneVisible(name, !this._autoHidden[name] && !this._configHidden[name]);
    this._notifyHiddenLanes();
  }

  // Toolbar paging: shift the visible window by one full width.
  public page(direction: -1 | 1): void {
    if (!this._timeline) {
      return;
    }
    const window: { start: Date; end: Date } = this._timeline.getWindow();
    const span: number = window.end.getTime() - window.start.getTime();
    this._timeline.setWindow(
      new Date(window.start.getTime() + direction * span),
      new Date(window.end.getTime() + direction * span),
    );
  }

  public goToToday(): void {
    if (!this._timeline) {
      return;
    }
    const window: { start: Date; end: Date } = this._timeline.getWindow();
    const span: number = window.end.getTime() - window.start.getTime();
    const now: number = Date.now();
    this._timeline.setWindow(new Date(now - span / 4), new Date(now + (3 * span) / 4));
  }

  public redraw(): void {
    if (this._timeline) {
      this._timeline.redraw();
    }
  }

  private _onClick(props: IVisClickProps): void {
    if (props.what === 'group-label' && props.group !== undefined) {
      // Left-click a lane label to hide it
      this._userHidden[String(props.group)] = true;
      this._setLaneVisible(String(props.group), false);
      this._notifyHiddenLanes();
      return;
    }
    if (props.item !== undefined) {
      const item: IVisItem | null = this._items.get(String(props.item));
      if (item && item.sourceObj) {
        this._callbacks.onOpenItem(item.sourceObj);
      }
    }
  }

  private _onContextMenu(props: IVisClickProps): void {
    if (props.what === 'group-label' && props.group !== undefined) {
      // Right-click a lane label to isolate it
      props.event.preventDefault();
      const keep: string = String(props.group);
      delete this._userHidden[keep];
      for (const group of this._groups.get()) {
        if (group.id !== keep) {
          this._userHidden[group.id] = true;
        }
        this._setLaneVisible(group.id, group.id === keep);
      }
      this._notifyHiddenLanes();
    }
  }

  private _setLaneVisible(name: string, visible: boolean): void {
    const group: IVisGroup | null = this._groups.get(name);
    if (group) {
      this._groups.update({ id: name, visible } as IVisGroup);
    }
  }

  private _notifyHiddenLanes(): void {
    this._callbacks.onHiddenLanesChange(Object.keys(this._userHidden));
  }

  // Auto-hide lanes with no visible events in current window
  private _runAutoHide(): void {
    if (!this._timeline) {
      return;
    }
    const updates: IVisGroup[] = [];
    if (!this._autoHideEmptyLanes) {
      if (Object.keys(this._autoHidden).length > 0) {
        for (const name of Object.keys(this._autoHidden)) {
          if (!this._userHidden[name] && !this._configHidden[name] && this._groups.get(name)) {
            updates.push({ id: name, visible: true } as IVisGroup);
          }
        }
        this._autoHidden = newOwnKeyMap<boolean>();
      }
      if (updates.length > 0) {
        this._groups.update(updates);
      }
      return;
    }
    const window: { start: Date; end: Date } = this._timeline.getWindow();
    const occupied: { [groupId: string]: boolean } = newOwnKeyMap<boolean>();
    for (const item of this._items.get()) {
      if (item.type === 'background' || !item.group) {
        continue;
      }
      const endMs: number = (item.end || item.start).getTime();
      if (item.start.getTime() <= window.end.getTime() && endMs >= window.start.getTime()) {
        occupied[item.group] = true;
      }
    }
    for (const group of this._groups.get()) {
      if (this._userHidden[group.id] || this._configHidden[group.id]) {
        continue;
      }
      const shouldShow: boolean = !!occupied[group.id];
      if (shouldShow && this._autoHidden[group.id]) {
        delete this._autoHidden[group.id];
        updates.push({ id: group.id, visible: true } as IVisGroup);
      } else if (!shouldShow && !this._autoHidden[group.id]) {
        this._autoHidden[group.id] = true;
        updates.push({ id: group.id, visible: false } as IVisGroup);
      }
    }
    if (updates.length > 0) {
      this._groups.update(updates);
    }
  }
}
