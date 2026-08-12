export function newOwnKeyMap<T>(): { [key: string]: T } {
  return Object.create(null) as { [key: string]: T };
}

export function cloneOwnKeyMap<T>(source?: { [key: string]: T }): { [key: string]: T } {
  const clone: { [key: string]: T } = newOwnKeyMap<T>();
  if (source) {
    for (const key of Object.keys(source)) {
      clone[key] = source[key];
    }
  }
  return clone;
}
