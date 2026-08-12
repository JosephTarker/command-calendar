let nextEventId: number = 1;

// client-unique event id; shared across instances.
export function nextId(): string {
  return `tc-${nextEventId++}`;
}
