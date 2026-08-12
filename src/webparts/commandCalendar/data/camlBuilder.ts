// CAML construction + view-query merging.

export function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// ---- tiny XML tree

export interface ICamlNode {
  name: string;
  // Raw attribute text
  attrs: string;
  children: ICamlNode[];
  text: string;
  selfClosing: boolean;
}

export function parseCaml(xml: string): ICamlNode[] {
  const roots: ICamlNode[] = [];
  const stack: ICamlNode[] = [];
  const tokens: RegExpMatchArray | null = xml.match(/<[^>]+>|[^<]+/g);
  if (!tokens) {
    return roots;
  }
  const attach = (node: ICamlNode): void => {
    if (stack.length === 0) {
      roots.push(node);
    } else {
      stack[stack.length - 1].children.push(node);
    }
  };
  for (const token of tokens) {
    if (token.charAt(0) !== '<') {
      if (stack.length > 0 && token.trim() !== '') {
        stack[stack.length - 1].text += token;
      }
      continue;
    }
    if (token.indexOf('</') === 0) {
      stack.pop();
      continue;
    }
    const selfClosing: boolean = /\/>$/.test(token);
    const inner: string = token.replace(/^</, '').replace(/\/?>$/, '');
    const spaceAt: number = inner.search(/[\s/]/);
    const name: string = spaceAt === -1 ? inner : inner.substring(0, spaceAt);
    const attrs: string = spaceAt === -1 ? '' : inner.substring(spaceAt).trim();
    const node: ICamlNode = { name, attrs, children: [], text: '', selfClosing };
    attach(node);
    if (!selfClosing) {
      stack.push(node);
    }
  }
  return roots;
}

export function serializeCaml(nodes: ICamlNode[]): string {
  let out: string = '';
  for (const node of nodes) {
    const attrText: string = node.attrs ? ` ${node.attrs}` : '';
    if (node.selfClosing && node.children.length === 0 && node.text === '') {
      out += `<${node.name}${attrText}/>`;
    } else {
      out += `<${node.name}${attrText}>${node.text}${serializeCaml(node.children)}</${node.name}>`;
    }
  }
  return out;
}

function removeByName(nodes: ICamlNode[], name: string): ICamlNode[] {
  const kept: ICamlNode[] = [];
  for (const node of nodes) {
    if (node.name === name) {
      continue;
    }
    node.children = removeByName(node.children, name);
    kept.push(node);
  }
  return kept;
}

// CAML <And>/<Or> needs two children
function collapseSingles(nodes: ICamlNode[]): ICamlNode[] {
  const result: ICamlNode[] = [];
  for (const node of nodes) {
    node.children = collapseSingles(node.children);
    if ((node.name === 'And' || node.name === 'Or') && node.children.length === 1) {
      result.push(node.children[0]);
    } else if ((node.name === 'And' || node.name === 'Or') && node.children.length === 0) {
      // wrapper emptied entirely - drop it
    } else {
      result.push(node);
    }
  }
  return result;
}

// Remove a view query's <DateRangesOverlap> (replaced by our date logic) and repair the tree
export function stripDateRangesOverlap(whereInner: string): string {
  if (whereInner.indexOf('DateRangesOverlap') === -1) {
    return whereInner;
  }
  return serializeCaml(collapseSingles(removeByName(parseCaml(whereInner), 'DateRangesOverlap')));
}

// Inner clause of the first <Where> in a ViewQuery, or '' when absent
export function extractWhereInner(viewQuery: string): string {
  const nodes: ICamlNode[] = parseCaml(viewQuery);
  const queue: ICamlNode[] = nodes.slice();
  while (queue.length > 0) {
    const node: ICamlNode = queue.shift() as ICamlNode;
    if (node.name === 'Where') {
      return serializeCaml(node.children);
    }
    for (const child of node.children) {
      queue.push(child);
    }
  }
  return '';
}

// AND non-empty clauses into nested pairs
export function andCaml(clauses: string[]): string {
  const nonEmpty: string[] = clauses.filter((clause: string) => clause.trim() !== '');
  if (nonEmpty.length === 0) {
    return '';
  }
  let combined: string = nonEmpty[0];
  for (let index = 1; index < nonEmpty.length; index++) {
    combined = `<And>${combined}${nonEmpty[index]}</And>`;
  }
  return combined;
}

// -----clause builders

// Calendar window: DateRangesOverlap AND Geq(EndDate, min)
export function buildCalendarWhere(minDate: Date): string {
  return (
    `<And>` +
    `<DateRangesOverlap><FieldRef Name='EventDate'/><FieldRef Name='EndDate'/>` +
    `<FieldRef Name='RecurrenceID'/><Value Type='DateTime'><Year/></Value></DateRangesOverlap>` +
    `<Geq><FieldRef Name='EndDate'/><Value Type='DateTime' IncludeTimeValue='TRUE'>${escapeXml(minDate.toISOString())}</Value></Geq>` +
    `</And>`
  );
}

// Non-cal window
export function buildPlainWhere(
  startField: string,
  endField: string | undefined,
  minDate: Date,
  maxDate: Date,
): string {
  const min: string = escapeXml(minDate.toISOString());
  const max: string = escapeXml(maxDate.toISOString());
  const startGeqMin: string = `<Geq><FieldRef Name='${startField}'/><Value Type='DateTime' IncludeTimeValue='TRUE'>${min}</Value></Geq>`;
  let lowerBound: string = startGeqMin;
  if (endField) {
    lowerBound =
      `<Or>` +
      `<Geq><FieldRef Name='${endField}'/><Value Type='DateTime' IncludeTimeValue='TRUE'>${min}</Value></Geq>` +
      `<And><IsNull><FieldRef Name='${endField}'/></IsNull>${startGeqMin}</And>` +
      `</Or>`;
  }
  return (
    `<And>${lowerBound}` +
    `<Leq><FieldRef Name='${startField}'/><Value Type='DateTime' IncludeTimeValue='TRUE'>${max}</Value></Leq>` +
    `</And>`
  );
}

// post-edit refresh
export function buildItemIdWhere(itemId: number): string {
  return `<Eq><FieldRef Name='ID'/><Value Type='Counter'>${itemId}</Value></Eq>`;
}

// Admin camlFilter can be "<Where>...</Where>" or bare clause
export function normalizeExtraFilter(camlFilter: string): string {
  const trimmed: string = (camlFilter || '').trim();
  if (trimmed === '') {
    return '';
  }
  if (trimmed.indexOf('<Where>') === 0 || trimmed.indexOf('<Where ') === 0) {
    return extractWhereInner(trimmed);
  }
  return trimmed;
}

// ----envelope

export function buildViewFieldsXml(fields: string[]): string {
  return fields.map((field: string) => `<FieldRef Name='${field}'/>`).join('');
}

export interface IQueryOptionsSettings {
  // SOAP recurrence expansion flags - calendars only.
  expandRecurrence: boolean;
  dateInUtc: boolean;
  pagingPosition?: string;
}

export function buildQueryOptionsXml(settings: IQueryOptionsSettings): string {
  let options: string = '';
  if (settings.expandRecurrence) {
    options +=
      `<ExpandRecurrence>TRUE</ExpandRecurrence>` +
      `<RecurrencePatternXMLVersion>v3</RecurrencePatternXMLVersion>` +
      `<RecurrenceOrderBy>TRUE</RecurrenceOrderBy>`;
  }
  options += `<DateInUtc>${settings.dateInUtc ? 'TRUE' : 'FALSE'}</DateInUtc>`;
  options += `<ViewAttributes Scope='RecursiveAll'/>`;
  options += `<ViewFieldsOnly>TRUE</ViewFieldsOnly>`;
  if (settings.pagingPosition) {
    options += `<Paging ListItemCollectionPositionNext='${escapeXml(settings.pagingPosition)}'/>`;
  }
  return `<QueryOptions>${options}</QueryOptions>`;
}

export const SOAP_ROW_LIMIT: number = 1000;

export function buildGetListItemsEnvelope(
  listId: string,
  whereInner: string,
  viewFieldsXml: string,
  queryOptionsXml: string,
): string {
  const query: string =
    whereInner === '' ? '<Query/>' : `<Query><Where>${whereInner}</Where></Query>`;
  return (
    `<?xml version="1.0" encoding="utf-8"?>` +
    `<soap:Envelope xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ` +
    `xmlns:xsd="http://www.w3.org/2001/XMLSchema" ` +
    `xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">` +
    `<soap:Body>` +
    `<GetListItems xmlns="http://schemas.microsoft.com/sharepoint/soap/">` +
    `<listName>${escapeXml(listId)}</listName>` +
    `<query>${query}</query>` +
    `<viewFields><ViewFields Properties='TRUE'>${viewFieldsXml}</ViewFields></viewFields>` +
    `<rowLimit>${SOAP_ROW_LIMIT}</rowLimit>` +
    `<queryOptions>${queryOptionsXml}</queryOptions>` +
    `</GetListItems>` +
    `</soap:Body>` +
    `</soap:Envelope>`
  );
}
