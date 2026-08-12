export type CalendarEventType = 'range' | 'point' | 'background';

// Normalized event consumed by every renderer.
export interface ICalendarEvent {
  // Client-unique id (distinct from SP)
  id: string;
  spId: number;
  // Main title
  content: string;
  // Month/Week title
  compactContent?: string;
  // Table title
  tableContent?: string;
  start: Date;
  end?: Date;
  // background = holidays/weekends/timing horizons
  type: CalendarEventType;
  // Resolved category name; for legend toggle and color
  category?: string;
  // Swimlane name
  group?: string;
  // Clustering key within a lane
  subgroup?: string;
  // Category + CSS style classes
  className: string;
  // DispForm click-through URL
  encodedAbsUrl?: string;
  // Originating source key (list-row index + list id)
  sourceKey?: string;
  // Referenced column values by internal name
  columns: { [internalName: string]: string };
}
