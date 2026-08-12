import * as React from 'react';

// Bottom "hidden groups" bar

export interface IHiddenGroupsBarProps {
  hiddenLanes: string[];
  onRestore: (name: string) => void;
}

export class HiddenGroupsBar extends React.Component<IHiddenGroupsBarProps> {
  public render(): React.ReactElement<IHiddenGroupsBarProps> | null {
    if (this.props.hiddenLanes.length === 0) {
      return null;
    }
    return (
      <div className="tcHiddenGroups">
        <span className="tcHiddenGroupsLabel">Hidden rows:</span>
        {this.props.hiddenLanes.map((name: string) => (
          <button
            key={name}
            type="button"
            className="tcHiddenGroupChip"
            onClick={() => this.props.onRestore(name)}
            title="Restore this row"
          >
            {name} x
          </button>
        ))}
      </div>
    );
  }
}
