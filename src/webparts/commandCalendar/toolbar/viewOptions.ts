import type { IToolbarViewOption } from './Toolbar';
import type {
  ICommandCalendarWebPartProps,
  ViewMode,
} from '../models/ICommandCalendarWebPartProps';

// Canonical view catalog plus the per-view admin overrides

interface IViewDefinition {
  key: ViewMode;
  defaultLabel: string;
  show: (props: ICommandCalendarWebPartProps) => boolean | undefined;
  name: (props: ICommandCalendarWebPartProps) => string | undefined;
}

const VIEW_DEFINITIONS: IViewDefinition[] = [
  {
    key: 'timeline',
    defaultLabel: 'Timeline',
    show: (p) => p.showTimelineView,
    name: (p) => p.timelineViewName,
  },
  {
    key: 'month',
    defaultLabel: 'Month',
    show: (p) => p.showMonthView,
    name: (p) => p.monthViewName,
  },
  { key: 'week', defaultLabel: 'Week', show: (p) => p.showWeekView, name: (p) => p.weekViewName },
  {
    key: 'table',
    defaultLabel: 'Table',
    show: (p) => p.showTableView,
    name: (p) => p.tableViewName,
  },
];

function toOption(
  definition: IViewDefinition,
  props: ICommandCalendarWebPartProps,
): IToolbarViewOption {
  const override: string = (definition.name(props) || '').trim();
  return { key: definition.key, label: override || definition.defaultLabel };
}

// The toolbar's view buttons: hidden views removed, name overrides applied
export function buildViewOptions(props: ICommandCalendarWebPartProps): IToolbarViewOption[] {
  const visible: IToolbarViewOption[] = VIEW_DEFINITIONS.filter(
    (definition) => definition.show(props) !== false,
  ).map((definition) => toOption(definition, props));
  return visible.length > 0 ? visible : [toOption(VIEW_DEFINITIONS[0], props)];
}

// The requested view when it is visible, else the first visible view.
export function resolveView(requested: ViewMode, options: IToolbarViewOption[]): ViewMode {
  return options.some((option) => option.key === requested) ? requested : options[0].key;
}
