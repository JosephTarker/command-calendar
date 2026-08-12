import * as React from 'react';
import type { ICalendarEvent } from '../models/ICalendarEvent';
import { distinctColumnValues, hasOwnKey, selectedCount, IFilterSelections } from './filterModel';
import { cloneOwnKeyMap, newOwnKeyMap } from '../utils/ownKeyMap';

// Single multi-select dropdown per declared column

export interface IFilterColumn {
  internalName: string;
  displayName: string;
}

export interface IFilterPaneProps {
  columns: IFilterColumn[];
  // ALL loaded events
  events: ICalendarEvent[];
  selections: IFilterSelections;
  onChange: (column: string, selected: { [value: string]: boolean }) => void;
}

export class FilterPane extends React.Component<IFilterPaneProps> {
  private _root: React.RefObject<HTMLDivElement> = React.createRef<HTMLDivElement>();

  public componentDidMount(): void {
    document.addEventListener('click', this._onDocumentClick);
  }

  public componentWillUnmount(): void {
    document.removeEventListener('click', this._onDocumentClick);
  }

  public render(): React.ReactElement<IFilterPaneProps> {
    return (
      <div
        className="tcFilters"
        ref={this._root}
        onKeyDown={this._onKeyDown}
        onBlur={this._onBlur}
      >
        {this.props.columns.map((column: IFilterColumn) => this._renderColumn(column))}
      </div>
    );
  }

  private _renderColumn(column: IFilterColumn): React.ReactElement {
    const values: string[] = distinctColumnValues(this.props.events, column.internalName);
    const selected: { [value: string]: boolean } = this.props.selections[column.internalName] || {};
    const count: number = selectedCount(this.props.selections, column.internalName);
    return (
      <details key={column.internalName} className="tcFilter">
        <summary className="tcFilterSummary">
          {column.displayName}: {count === 0 ? 'All' : `${count} selected`}
        </summary>
        <div className="tcFilterMenu">
          <div className="tcFilterActions">
            <button type="button" onClick={() => this._selectAll(column.internalName, values)}>
              Select all
            </button>
            <button type="button" onClick={() => this.props.onChange(column.internalName, {})}>
              Clear all
            </button>
          </div>
          {values.map((value: string) => (
            <div key={value} className="tcFilterOption">
              <input
                type="checkbox"
                checked={hasOwnKey(selected, value)}
                onChange={() => this._toggle(column.internalName, value)}
                aria-label={value === '' ? '(blank)' : value}
              />
              <span className="tcFilterOptionText">{value === '' ? '(blank)' : value}</span>
            </div>
          ))}
        </div>
      </details>
    );
  }

  private _toggle(column: string, value: string): void {
    const selected: { [value: string]: boolean } = cloneOwnKeyMap(this.props.selections[column]);
    if (hasOwnKey(selected, value)) {
      delete selected[value];
    } else {
      selected[value] = true;
    }
    this.props.onChange(column, selected);
  }

  private _selectAll(column: string, values: string[]): void {
    const selected: { [value: string]: boolean } = newOwnKeyMap<boolean>();
    for (const value of values) {
      selected[value] = true;
    }
    this.props.onChange(column, selected);
  }

  private _closeAll(): void {
    const root: HTMLDivElement | null = this._root.current;
    if (!root) {
      return;
    }
    const openMenus: NodeListOf<HTMLDetailsElement> = root.querySelectorAll('details[open]');
    for (let index = 0; index < openMenus.length; index++) {
      openMenus[index].removeAttribute('open');
    }
  }

  private _onKeyDown = (key: React.KeyboardEvent): void => {
    if (key.key === 'Escape') {
      this._closeAll();
    }
  };

  private _onBlur = (blur: React.FocusEvent): void => {
    const next: Node | null = blur.relatedTarget as Node | null;
    const root: HTMLDivElement | null = this._root.current;
    if (next && root && !root.contains(next)) {
      this._closeAll();
    }
  };

  private _onDocumentClick = (click: MouseEvent): void => {
    const root: HTMLDivElement | null = this._root.current;
    if (!root) {
      return;
    }
    const openMenus: NodeListOf<HTMLDetailsElement> = root.querySelectorAll('details[open]');
    for (let index = 0; index < openMenus.length; index++) {
      const menu: HTMLDetailsElement = openMenus[index];
      if (!(click.target instanceof Node) || !menu.contains(click.target)) {
        menu.removeAttribute('open');
      }
    }
  };
}
