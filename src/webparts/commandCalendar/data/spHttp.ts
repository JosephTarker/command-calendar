import { SPHttpClient, SPHttpClientResponse } from '@microsoft/sp-http';
import type { WebPartContext } from '@microsoft/sp-webpart-base';

// Failure carrying the HTTP status
export interface IRequestFailure extends Error {
  status?: number;
}

// Shared REST GET: current-user context, nometadata JSON.
export async function getJson<T>(context: WebPartContext, url: string): Promise<T> {
  const response: SPHttpClientResponse = await context.spHttpClient.get(
    url,
    SPHttpClient.configurations.v1,
    {
      headers: { Accept: 'application/json;odata=nometadata' },
    },
  );
  if (!response.ok) {
    const failure: IRequestFailure = new Error(
      `SharePoint request failed with status ${response.status}`,
    );
    failure.status = response.status;
    throw failure;
  }
  return (await response.json()) as T;
}
