import * as React from 'react';
import { logWarn } from '../utils/diagnostics';

// Async-loading for collection-editor cell

export interface IAsyncDropdownOption {
  key: string;
  text: string;
  data?: unknown;
}

export interface IAsyncDropdownProps {
  loadOptions: () => Promise<IAsyncDropdownOption[]>;
  value: string;
  // When empty offer label
  emptyLabel?: string;
  disabled?: boolean;
  ariaLabel?: string;
  onChange: (key: string, option?: IAsyncDropdownOption) => void;
}

interface IAsyncDropdownState {
  options: IAsyncDropdownOption[];
  loading: boolean;
  error: string;
}

export class AsyncDropdown extends React.Component<IAsyncDropdownProps, IAsyncDropdownState> {
  private _mounted: boolean = false;

  public constructor(props: IAsyncDropdownProps) {
    super(props);
    this.state = { options: [], loading: true, error: '' };
  }

  public componentDidMount(): void {
    this._mounted = true;
    void this.props
      .loadOptions()
      .then((options: IAsyncDropdownOption[]) => {
        if (this._mounted) {
          this.setState({ options, loading: false });
        }
      })
      .catch((error: Error) => {
        logWarn('pane-dropdown', `options failed to load: ${error.message}`);
        if (this._mounted) {
          this.setState({ options: [], loading: false, error: error.message });
        }
      });
  }

  public componentWillUnmount(): void {
    this._mounted = false;
  }

  public render(): React.ReactElement<IAsyncDropdownProps> {
    if (this.state.error !== '') {
      return (
        <span className="tcPaneError" title={this.state.error}>
          ! failed to load
        </span>
      );
    }
    return (
      <select
        className="tcPaneDropdown"
        value={this.props.value}
        disabled={this.props.disabled || this.state.loading}
        aria-label={this.props.ariaLabel}
        onChange={this._onChange}
        style={{ width: '100%', minWidth: 120 }}
      >
        {this.state.loading && <option value={this.props.value}>Loading...</option>}
        {!this.state.loading && this.props.emptyLabel !== undefined && (
          <option value="">{this.props.emptyLabel}</option>
        )}
        {!this.state.loading && this._valueMissing() && (
          <option value={this.props.value}>{this.props.value} (not found)</option>
        )}
        {!this.state.loading &&
          this.state.options.map((option: IAsyncDropdownOption) => (
            <option key={option.key} value={option.key}>
              {option.text}
            </option>
          ))}
      </select>
    );
  }

  private _valueMissing(): boolean {
    if (this.props.value === '') {
      return false;
    }
    for (const option of this.state.options) {
      if (option.key === this.props.value) {
        return false;
      }
    }
    return true;
  }

  private _onChange = (change: React.ChangeEvent<HTMLSelectElement>): void => {
    const key: string = change.target.value;
    const matches: IAsyncDropdownOption[] = this.state.options.filter(
      (option: IAsyncDropdownOption) => option.key === key,
    );
    this.props.onChange(key, matches.length > 0 ? matches[0] : undefined);
  };
}
