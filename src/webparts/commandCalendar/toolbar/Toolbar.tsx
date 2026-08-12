import * as React from 'react';
import type { ViewMode } from '../models/ICommandCalendarWebPartProps';
import { isSafeImageUrl } from '../security/urlGuards';

// Toolbar strip

export interface IToolbarViewOption {
  key: ViewMode;
  label: string;
}

export interface IToolbarProps {
  logoUrl: string;
  views: IToolbarViewOption[];
  activeView: ViewMode;
  onViewChange: (view: ViewMode) => void;
  // timeline = vis paging; calendar = Month/Week focus nav with label; none = Table.
  navMode: 'none' | 'timeline' | 'calendar';
  calendarLabel?: string;
  onPrev: () => void;
  onToday: () => void;
  onNext: () => void;
  // Print appears only in the non-vis views - Month/Week/Table.
  showPrint: boolean;
  onPrint: () => void;
}

export class Toolbar extends React.Component<IToolbarProps> {
  public render(): React.ReactElement<IToolbarProps> {
    return (
      <div className="tcToolbar">
        {isSafeImageUrl(this.props.logoUrl) && (
          <img className="tcToolbarLogo" src={this.props.logoUrl} alt="" />
        )}
        <div className="tcViewToggle" role="group" aria-label="Calendar view">
          {this.props.views.map((view: IToolbarViewOption) => (
            <button
              key={view.key}
              type="button"
              aria-pressed={view.key === this.props.activeView}
              className={
                view.key === this.props.activeView
                  ? 'tcViewButton tcViewButtonActive'
                  : 'tcViewButton'
              }
              onClick={() => this.props.onViewChange(view.key)}
            >
              {view.label}
            </button>
          ))}
        </div>
        {this.props.showPrint && (
          <button type="button" className="tcNavButton tcPrintButton" onClick={this.props.onPrint}>
            Print
          </button>
        )}
        {this.props.navMode !== 'none' && (
          <div className="tcTimelineNav">
            <button
              type="button"
              className="tcNavButton"
              onClick={this.props.onPrev}
              aria-label="Previous period"
            >
              {'<'}
            </button>
            <button type="button" className="tcNavButton" onClick={this.props.onToday}>
              Today
            </button>
            <button
              type="button"
              className="tcNavButton"
              onClick={this.props.onNext}
              aria-label="Next period"
            >
              {'>'}
            </button>
            {this.props.navMode === 'calendar' && this.props.calendarLabel && (
              <span className="tcCalNavLabel">{this.props.calendarLabel}</span>
            )}
          </div>
        )}
        {this.props.children}
      </div>
    );
  }
}
