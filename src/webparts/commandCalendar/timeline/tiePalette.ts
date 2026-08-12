// Tie colors

import { newOwnKeyMap } from '../utils/ownKeyMap';

export const TIE_PALETTE: string[] = [
  '#e3008c',
  '#0078d4',
  '#107c10',
  '#d83b01',
  '#5c2d91',
  '#008575',
  '#6b5600',
  '#e74856',
  '#00636b',
  '#8764b8',
  '#3a6a04',
  '#7d5a00',
];

export class TieColorMap {
  private _assigned: { [value: string]: string } = newOwnKeyMap<string>();
  private _next: number = 0;

  public colorFor(value: string): string {
    if (this._assigned[value] === undefined) {
      this._assigned[value] = TIE_PALETTE[this._next % TIE_PALETTE.length];
      this._next++;
    }
    return this._assigned[value];
  }
}
