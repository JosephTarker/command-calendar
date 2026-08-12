import * as React from 'react';
import { hasOwnKey } from './filterModel';
import { cloneOwnKeyMap, newOwnKeyMap } from '../utils/ownKeyMap';

// Tie filter and legend

export interface ITiePaneProps {
  // Configured combobox name
  label: string;
  values: string[];
  selected: { [value: string]: boolean };
  colorFor: (value: string) => string;
  onChange: (selected: { [value: string]: boolean }) => void;
  // Hovering a legend item spotlights that value's connector
  onHover: (value: string | undefined) => void;
}

export class TiePane extends React.Component<ITiePaneProps> {
  private _root: React.RefObject<HTMLDivElement> = React.createRef<HTMLDivElement>();

  public componentDidMount(): void {
    document.addEventListener('click', this._onDocumentClick);
  }

  public componentWillUnmount(): void {
    document.removeEventListener('click', this._onDocumentClick);
  }

  public render(): React.ReactElement<ITiePaneProps> {
    const selectedValues: string[] = this.props.values.filter((value: string) =>
      hasOwnKey(this.props.selected, value),
    );
    return (
      <div className="tcTies" ref={this._root} onKeyDown={this._onKeyDown} onBlur={this._onBlur}>
        <details className="tcFilter">
          <summary className="tcFilterSummary">
            {this.props.label}:{' '}
            {selectedValues.length === 0 ? 'none' : `${selectedValues.length} shown`}
          </summary>
          <div className="tcFilterMenu">
            <div className="tcFilterActions">
              <button type="button" onClick={this._selectAll}>
                Select all
              </button>
              <button type="button" onClick={() => this.props.onChange({})}>
                Clear all
              </button>
            </div>
            {this.props.values.map((value: string) => (
              <div key={value} className="tcFilterOption">
                <input
                  type="checkbox"
                  checked={hasOwnKey(this.props.selected, value)}
                  onChange={() => this._toggle(value)}
                  aria-label={value}
                />
                <span
                  className="tcTieSwatch"
                  style={{ backgroundColor: this.props.colorFor(value) }}
                />
                <span className="tcFilterOptionText">{value}</span>
              </div>
            ))}
          </div>
        </details>
        {selectedValues.map((value: string) => (
          // Keyboard parity: focusing a legend item spotlights its connector like hover.
          <span
            key={value}
            className="tcTieChip"
            tabIndex={0}
            onMouseEnter={() => this.props.onHover(value)}
            onMouseLeave={() => this.props.onHover(undefined)}
            onFocus={() => this.props.onHover(value)}
            onBlur={() => this.props.onHover(undefined)}
          >
            <span className="tcTieSwatch" style={{ backgroundColor: this.props.colorFor(value) }} />
            {value}
          </span>
        ))}
      </div>
    );
  }

  private _toggle(value: string): void {
    const selected: { [value: string]: boolean } = cloneOwnKeyMap(this.props.selected);
    if (hasOwnKey(selected, value)) {
      delete selected[value];
    } else {
      selected[value] = true;
    }
    this.props.onChange(selected);
  }

  private _selectAll = (): void => {
    const selected: { [value: string]: boolean } = newOwnKeyMap<boolean>();
    for (const value of this.props.values) {
      selected[value] = true;
    }
    this.props.onChange(selected);
  };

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
