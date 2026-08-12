import type { WebPartContext } from '@microsoft/sp-webpart-base';
import type { ICommandCalendarWebPartProps } from '../models/ICommandCalendarWebPartProps';

export interface ICommandCalendarProps {
  // Web-part instance GUID
  instanceId: string;
  isEditMode: boolean;
  properties: ICommandCalendarWebPartProps;
  context: WebPartContext;
}
