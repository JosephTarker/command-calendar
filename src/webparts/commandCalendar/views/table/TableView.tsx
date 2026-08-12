import * as React from 'react';
import type { ICalendarEvent } from '../../models/ICalendarEvent';
import { formatTableDate } from '../../utils/dateFormat';
import { horizonLabel } from '../../utils/fiscalWeek';
import { placeTooltip } from '../../utils/tooltipPosition';
import {
  buildTableModel,
  presentHorizonOffsets,
  IHorizonWindow,
  ITableColumnSpec,
  ITableWeekGroup,
} from './tableModel';

// Table view. Titles are sanitized HTML.

export interface ITableViewProps {
  events: ICalendarEvent[];
  today: Date;
  columns: ITableColumnSpec[];
  // Border-accent color for an event's category, or undefined.
  getCategoryColor: (event: ICalendarEvent) => string | undefined;
  onOpenItem: (event: ICalendarEvent) => void;
}

interface ITableViewState {
  window: IHorizonWindow;
  tooltip?: { x: number; y: number; html: string };
}

const OPEN_START: string = 'earliest';
const OPEN_END: string = 'latest';

export class TableView extends React.Component<ITableViewProps, ITableViewState> {
  private _tooltipRef: React.RefObject<HTMLDivElement> = React.createRef<HTMLDivElement>();
  private _wrapRef: React.RefObject<HTMLDivElement> = React.createRef<HTMLDivElement>();

  public constructor(props: ITableViewProps) {
    super(props);
    this.state = { window: { from: 0, to: 7 } };
  }

  public componentDidMount(): void {
    window.addEventListener('resize', this._syncScrollClass);
    this._syncScrollClass();
  }

  public componentWillUnmount(): void {
    window.removeEventListener('resize', this._syncScrollClass);
  }

  public componentDidUpdate(): void {
    this._syncScrollClass();
    if (this.state.tooltip && this._tooltipRef.current) {
      placeTooltip(this._tooltipRef.current, this.state.tooltip.x, this.state.tooltip.y);
    }
  }

  private _syncScrollClass = (): void => {
    const wrap: HTMLDivElement | null = this._wrapRef.current;
    if (wrap) {
      wrap.classList.toggle('tcTableWrapScroll', wrap.scrollWidth > wrap.clientWidth + 1);
    }
  };

  public render(): React.ReactElement<ITableViewProps> {
    const groups: ITableWeekGroup[] = buildTableModel(
      this.props.events,
      this.props.today,
      this.state.window,
    );
    return (
      <div className="tcTableWrap" ref={this._wrapRef}>
        {this._renderHorizonControls()}
        {groups.length === 0 ? (
          <div className="tcTableEmpty">No events in the selected period.</div>
        ) : (
          <table className="tcTable">
            <thead className="tcTableHead">
              <tr>
                <th>Period</th>
                {this.props.columns.map((column: ITableColumnSpec, index: number) => (
                  <th key={`${column.kind}-${column.internalName || ''}-${index}`}>
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            {groups.map((group: ITableWeekGroup) => this._renderWeek(group))}
          </table>
        )}
        {this.state.tooltip && (
          <div
            className="tcTooltip"
            ref={this._tooltipRef}
            style={{
              position: 'fixed',
              left: this.state.tooltip.x + 12,
              top: this.state.tooltip.y + 12,
              pointerEvents: 'none',
            }}
            dangerouslySetInnerHTML={{ __html: this.state.tooltip.html }}
          />
        )}
      </div>
    );
  }

  private _renderHorizonControls(): React.ReactElement {
    const offsets: number[] = presentHorizonOffsets(this.props.events, this.props.today);
    const { from, to } = this.state.window;
    for (const bound of [from, to]) {
      if (bound !== undefined && offsets.indexOf(bound) === -1) {
        offsets.push(bound);
      }
    }
    offsets.sort((a: number, b: number) => a - b);
    return (
      <div className="tcHorizonControls">
        <span>Period:</span>
        <select
          value={from === undefined ? OPEN_START : String(from)}
          onChange={this._onFromChange}
          aria-label="Period from"
        >
          <option value={OPEN_START}>Earliest</option>
          {offsets.map((offset: number) => (
            <option key={offset} value={String(offset)}>
              {horizonLabel(offset)}
            </option>
          ))}
        </select>
        <span>{'->'}</span>
        <select
          value={to === undefined ? OPEN_END : String(to)}
          onChange={this._onToChange}
          aria-label="Period to"
        >
          {offsets.map((offset: number) => (
            <option key={offset} value={String(offset)}>
              {horizonLabel(offset)}
            </option>
          ))}
          <option value={OPEN_END}>Latest</option>
        </select>
      </div>
    );
  }

  private _renderWeek(group: ITableWeekGroup): React.ReactElement {
    const rowClass: string = group.isCurrent ? 'tcTableRow tcTableCurrentWeek' : 'tcTableRow';
    return (
      <tbody key={group.weekStartMs} className="tcTableWeek">
        {group.rows.map((event: ICalendarEvent, index: number) => (
          <tr key={event.id} className={rowClass}>
            {index === 0 && (
              <td
                className={
                  group.isCurrent ? 'tcTablePeriodCell tcTableCurrentWeek' : 'tcTablePeriodCell'
                }
                rowSpan={group.rows.length}
              >
                <div className="tcTableHorizonLabel">{group.horizonLabel}</div>
                <div className="tcTableFiscalLabel">{group.fiscalLabel}</div>
              </td>
            )}
            {this.props.columns.map((column: ITableColumnSpec, columnIndex: number) =>
              this._renderCell(event, column, columnIndex),
            )}
          </tr>
        ))}
      </tbody>
    );
  }

  private _renderCell(
    event: ICalendarEvent,
    column: ITableColumnSpec,
    columnIndex: number,
  ): React.ReactElement {
    const key: string = `${column.kind}-${column.internalName || ''}-${columnIndex}`;
    if (column.kind === 'start' || column.kind === 'end') {
      return (
        <td key={key} className="tcTableDateCell">
          {formatTableDate(column.kind === 'start' ? event.start : event.end)}
        </td>
      );
    }
    if (column.kind === 'title') {
      return (
        <td
          key={key}
          className="tcTableTitleCell"
          style={{ borderLeftColor: this.props.getCategoryColor(event) }}
          role="button"
          tabIndex={0}
          onClick={() => this.props.onOpenItem(event)}
          onKeyDown={(keyEvent: React.KeyboardEvent) => this._onTitleKeyDown(keyEvent, event)}
          onMouseEnter={(mouse: React.MouseEvent) => this._showTooltip(event, mouse)}
          onMouseMove={this._moveTooltip}
          onMouseLeave={this._hideTooltip}
          onFocus={(focus: React.FocusEvent<HTMLElement>) =>
            this._showTooltipAt(event, focus.currentTarget)
          }
          onBlur={this._hideTooltip}
          dangerouslySetInnerHTML={{ __html: event.tableContent || event.content }}
        />
      );
    }
    // Values render as React text (escaped)
    return (
      <td key={key} className="tcTableExtraCell">
        {(column.internalName && event.columns[column.internalName]) || ''}
      </td>
    );
  }

  // Enter/Space to open item
  private _onTitleKeyDown(key: React.KeyboardEvent, event: ICalendarEvent): void {
    if (key.key === 'Enter' || key.key === ' ') {
      key.preventDefault();
      this.props.onOpenItem(event);
    } else if (key.key === 'Escape') {
      this._hideTooltip();
    }
  }

  // Sanitized title + plain formatted dates
  private _tooltipHtml(event: ICalendarEvent): string {
    const dates: string = `${formatTableDate(event.start)}${event.end ? ` - ${formatTableDate(event.end)}` : ''}`;
    return `<div>${event.tableContent || event.content}</div><div>${dates}</div>`;
  }

  private _showTooltip(event: ICalendarEvent, mouse: React.MouseEvent): void {
    this.setState({
      tooltip: { x: mouse.clientX, y: mouse.clientY, html: this._tooltipHtml(event) },
    });
  }

  // Keyboard parity for the hover tooltip
  private _showTooltipAt(event: ICalendarEvent, anchor: HTMLElement): void {
    const rect: DOMRect = anchor.getBoundingClientRect();
    this.setState({ tooltip: { x: rect.left, y: rect.bottom, html: this._tooltipHtml(event) } });
  }

  // Position-only tracking writes the DOM directly 
  private _moveTooltip = (mouse: React.MouseEvent): void => {
    const tooltip: HTMLDivElement | null = this._tooltipRef.current;
    if (tooltip) {
      placeTooltip(tooltip, mouse.clientX, mouse.clientY);
    }
  };

  private _hideTooltip = (): void => {
    this.setState({ tooltip: undefined });
  };

  private _onFromChange = (change: React.ChangeEvent<HTMLSelectElement>): void => {
    const value: string = change.target.value;
    const from: number | undefined = value === OPEN_START ? undefined : parseInt(value, 10);
    this.setState((state: ITableViewState) => {
      let to: number | undefined = state.window.to;
      if (from !== undefined && to !== undefined && from > to) {
        to = from; // enforce From <= To
      }
      return { window: { from, to } };
    });
  };

  private _onToChange = (change: React.ChangeEvent<HTMLSelectElement>): void => {
    const value: string = change.target.value;
    const to: number | undefined = value === OPEN_END ? undefined : parseInt(value, 10);
    this.setState((state: ITableViewState) => {
      let from: number | undefined = state.window.from;
      if (to !== undefined && from !== undefined && to < from) {
        from = to;
      }
      return { window: { from, to } };
    });
  };
}
