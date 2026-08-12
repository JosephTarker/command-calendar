import * as React from 'react';
import type { ICalendarEvent } from '../../models/ICalendarEvent';
import { addDays, isSameDay, weeksOfMonth, DAY_HEADER_NAMES } from '../../utils/calendarMath';
import { packWeek, laneCount, CHIP_HEADER_H, CHIP_LANE_H, IPackedChip } from './weekLayout';
import { placeTooltip } from '../../utils/tooltipPosition';

// Month view

export interface IMonthViewProps {
  focusDate: Date;
  events: ICalendarEvent[];
  getCategoryStyle: (event: ICalendarEvent) => React.CSSProperties;
  getTooltipHtml: (event: ICalendarEvent) => string;
  onOpenItem: (event: ICalendarEvent) => void;
}

interface ITooltipState {
  tooltip?: { x: number; y: number; html: string };
}

export class MonthView extends React.Component<IMonthViewProps, ITooltipState> {
  private _tooltipRef: React.RefObject<HTMLDivElement> = React.createRef<HTMLDivElement>();

  public constructor(props: IMonthViewProps) {
    super(props);
    this.state = {};
  }

  public componentDidUpdate(): void {
    if (this.state.tooltip && this._tooltipRef.current) {
      placeTooltip(this._tooltipRef.current, this.state.tooltip.x, this.state.tooltip.y);
    }
  }

  private _moveTooltip = (mouse: React.MouseEvent): void => {
    const tooltip: HTMLDivElement | null = this._tooltipRef.current;
    if (tooltip) {
      placeTooltip(tooltip, mouse.clientX, mouse.clientY);
    }
  };

  // Keyboard parity for the hover tooltip
  private _showTooltipAt(anchor: HTMLElement, event: ICalendarEvent): void {
    const rect: DOMRect = anchor.getBoundingClientRect();
    this.setState({
      tooltip: { x: rect.left, y: rect.bottom, html: this.props.getTooltipHtml(event) },
    });
  }

  public render(): React.ReactElement<IMonthViewProps> {
    const weeks: Date[] = weeksOfMonth(this.props.focusDate);
    return (
      <div className="tcCalMonth">
        <div className="tcCalDayHeaders">
          {DAY_HEADER_NAMES.map((name: string) => (
            <div key={name} className="tcCalDayHeader">
              {name}
            </div>
          ))}
        </div>
        {weeks.map((weekStart: Date) => this._renderWeekRow(weekStart))}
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

  private _renderWeekRow(weekStart: Date): React.ReactElement {
    const chips: IPackedChip[] = packWeek(this.props.events, weekStart);
    const lanes: number = Math.max(laneCount(chips), 1);
    const today: Date = new Date();
    const focusMonth: number = this.props.focusDate.getMonth();
    return (
      <div
        key={weekStart.getTime()}
        className="tcCalWeekRow"
        style={{ position: 'relative', height: CHIP_HEADER_H + lanes * CHIP_LANE_H }}
      >
        {DAY_HEADER_NAMES.map((name: string, column: number) => {
          const day: Date = addDays(weekStart, column);
          const classNames: string[] = ['tcCalDayCell'];
          if (day.getMonth() !== focusMonth) {
            classNames.push('tcCalDayOtherMonth');
          }
          if (isSameDay(day, today)) {
            classNames.push('tcCalDayToday');
          }
          return (
            <div
              key={column}
              className={classNames.join(' ')}
              aria-current={isSameDay(day, today) ? 'date' : undefined}
              style={{
                position: 'absolute',
                left: `${(column / 7) * 100}%`,
                width: `${100 / 7}%`,
                top: 0,
                bottom: 0,
              }}
            >
              <span className="tcCalDayNumber">{day.getDate()}</span>
            </div>
          );
        })}
        {chips.map((chip: IPackedChip) => this._renderChip(chip))}
      </div>
    );
  }

  private _renderChip(chip: IPackedChip): React.ReactElement {
    return (
      <span
        key={chip.event.id}
        className="tcCalChip"
        role="button"
        tabIndex={0}
        style={{
          position: 'absolute',
          left: `${(chip.startCol / 7) * 100}%`,
          width: `${((chip.endCol - chip.startCol + 1) / 7) * 100}%`,
          top: CHIP_HEADER_H + chip.lane * CHIP_LANE_H,
          height: CHIP_LANE_H - 2,
          ...this.props.getCategoryStyle(chip.event),
        }}
        onClick={() => this.props.onOpenItem(chip.event)}
        onKeyDown={(key: React.KeyboardEvent) => {
          if (key.key === 'Enter' || key.key === ' ') {
            key.preventDefault();
            this.props.onOpenItem(chip.event);
          } else if (key.key === 'Escape') {
            this.setState({ tooltip: undefined });
          }
        }}
        onMouseEnter={(mouse: React.MouseEvent) =>
          this.setState({
            tooltip: {
              x: mouse.clientX,
              y: mouse.clientY,
              html: this.props.getTooltipHtml(chip.event),
            },
          })
        }
        onMouseMove={this._moveTooltip}
        onMouseLeave={() => this.setState({ tooltip: undefined })}
        onFocus={(focus: React.FocusEvent<HTMLElement>) =>
          this._showTooltipAt(focus.currentTarget, chip.event)
        }
        onBlur={() => this.setState({ tooltip: undefined })}
        dangerouslySetInnerHTML={{ __html: chip.event.compactContent || chip.event.content }}
      />
    );
  }
}
