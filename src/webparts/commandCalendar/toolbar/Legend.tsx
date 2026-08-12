import * as React from 'react';
import type { ICategoryConfig } from '../models/ICommandCalendarWebPartProps';
import { hasOwnKey } from './filterModel';

// Clickable category legend: click toggles the category, right-click isolates it. Labels are always text

export interface ILegendProps {
  categories: ICategoryConfig[];
  hiddenCategories: { [name: string]: boolean };
  onToggle: (name: string) => void;
  onIsolate: (name: string) => void;
}

export class Legend extends React.Component<ILegendProps> {
  public render(): React.ReactElement<ILegendProps> | null {
    const visible: ICategoryConfig[] = this.props.categories.filter(
      (category: ICategoryConfig) => category.visible !== false && category.name !== '',
    );
    if (visible.length === 0) {
      return null;
    }
    return (
      <div className="tcLegend">
        {visible.map((category: ICategoryConfig) => {
          const hidden: boolean = hasOwnKey(this.props.hiddenCategories, category.name);
          return (
            <button
              key={category.name}
              type="button"
              className={hidden ? 'tcLegendItem tcLegendItemHidden' : 'tcLegendItem'}
              onClick={() => this.props.onToggle(category.name)}
              onContextMenu={(mouse: React.MouseEvent) => {
                mouse.preventDefault();
                this.props.onIsolate(category.name);
              }}
              aria-pressed={!hidden}
              title="Click to toggle; right-click to isolate"
            >
              <span
                className="tcLegendSwatch"
                style={{
                  backgroundColor: category.backgroundColor || undefined,
                  borderColor: category.borderColor || undefined,
                }}
              />
              {category.name}
            </button>
          );
        })}
      </div>
    );
  }
}
