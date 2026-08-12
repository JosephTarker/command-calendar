import type { IFieldOption } from '../data/spMetadataClient';
import { newOwnKeyMap } from '../utils/ownKeyMap';

// Shared field list

export interface ISharedFieldOption {
  key: string;
  text: string;
}

export function labelFieldOptions(
  fields: { internalName: string; title: string }[],
): ISharedFieldOption[] {
  const titleCounts: { [title: string]: number } = newOwnKeyMap<number>();
  for (const field of fields) {
    titleCounts[field.title] = (titleCounts[field.title] || 0) + 1;
  }
  return fields.map((field) => ({
    key: field.internalName,
    text: titleCounts[field.title] > 1 ? `${field.title} (${field.internalName})` : field.title,
  }));
}

export function buildSharedFieldOptions(fieldSets: IFieldOption[][]): ISharedFieldOption[] {
  const seen: { [internalName: string]: boolean } = newOwnKeyMap<boolean>();
  const union: IFieldOption[] = [];
  for (const fields of fieldSets) {
    for (const field of fields) {
      if (seen[field.internalName]) {
        continue;
      }
      seen[field.internalName] = true;
      union.push(field);
    }
  }
  const options: ISharedFieldOption[] = labelFieldOptions(union);
  options.sort((a: ISharedFieldOption, b: ISharedFieldOption) => {
    if (a.text < b.text) {
      return -1;
    }
    return a.text > b.text ? 1 : 0;
  });
  return options;
}
