import * as React from 'react';
import type { ICalendarEvent } from '../../models/ICalendarEvent';
import { addDays, dayHeaderLabel, isSameDay, weekSundayLocal } from '../../utils/calendarMath';
import { packWeek, laneCount, CHIP_HEADER_H, CHIP_LANE_H, IPackedChip } from './weekLayout';
import { placeTooltip } from '../../utils/tooltipPosition';

// Week view

const MIN_BODY_HEIGHT: number = 400;

export interface IWeekViewProps {
  focusDate: Date;
  events: ICalendarEvent[];
  getCategoryStyle: (event: ICalendarEvent) => React.CSSProperties;
  getTooltipHtml: (event: ICalendarEvent) => string;
  onOpenItem: (event: ICalendarEvent) => void;
}

interface ITooltipState {
  tooltip?: { x: number; y: number; html: string };
}

export class WeekView extends React.Component<IWeekViewProps, ITooltipState> {
  private _tooltipRef: React.RefObject<HTMLDivElement> = React.createRef<HTMLDivElement>();

  public constructor(props: IWeekViewProps) {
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

  public render(): React.ReactElement<IWeekViewProps> {
    const weekStart: Date = weekSundayLocal(this.props.focusDate);
    const chips: IPackedChip[] = packWeek(this.props.events, weekStart);
    const lanes: number = Math.max(laneCount(chips), 1);
    const bodyHeight: number = Math.max(MIN_BODY_HEIGHT, CHIP_HEADER_H + lanes * CHIP_LANE_H);
    const today: Date = new Date();

    return (
      <div className="tcCalWeek">
        <div className="tcCalDayHeaders">
          {[0, 1, 2, 3, 4, 5, 6].map((column: number) => (
            <div key={column} className="tcCalDayHeader">
              {dayHeaderLabel(addDays(weekStart, column))}
            </div>
          ))}
        </div>
        <div className="tcCalWeekBody" style={{ position: 'relative', height: bodyHeight }}>
          {[0, 1, 2, 3, 4, 5, 6].map((column: number) => {
            const day: Date = addDays(weekStart, column);
            return (
              <div
                key={column}
                className={isSameDay(day, today) ? 'tcCalDayCell tcCalDayToday' : 'tcCalDayCell'}
                aria-current={isSameDay(day, today) ? 'date' : undefined}
                style={{
                  position: 'absolute',
                  left: `${(column / 7) * 100}%`,
                  width: `${100 / 7}%`,
                  top: 0,
                  bottom: 0,
                }}
              />
            );
          })}
          {chips.map((chip: IPackedChip) => (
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
          ))}
        </div>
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
}
