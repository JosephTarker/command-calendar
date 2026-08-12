import * as Handlebars from 'handlebars';
import type { ICalendarEvent } from '../models/ICalendarEvent';
import { sanitizeHtml } from '../security/sanitizeHtml';
import { formatTableDate } from '../utils/dateFormat';

// Admin Handlebars tooltip templates

const runtimeOptions: Handlebars.RuntimeOptions = {
  allowProtoPropertiesByDefault: false,
  allowProtoMethodsByDefault: false,
};

function createEnvironment(): typeof Handlebars {
  const env: typeof Handlebars = Handlebars.create();
  env.registerHelper('formatDate', (value: unknown): string => {
    if (value instanceof Date) {
      return formatTableDate(value);
    }
    const parsed: Date = new Date(String(value ?? ''));
    return isNaN(parsed.getTime()) ? String(value ?? '') : formatTableDate(parsed);
  });
  env.registerHelper('limit', (value: unknown, length: unknown): string => {
    const text: string = String(value ?? '');
    const max: number = typeof length === 'number' ? length : parseInt(String(length), 10) || 100;
    return text.length > max ? `${text.substring(0, max)}...` : text;
  });
  env.registerHelper('yesNo', (value: unknown): string => {
    const text: string = String(value ?? '').toLowerCase();
    return text === '' || text === '0' || text === 'false' || text === 'no' ? 'No' : 'Yes';
  });
  env.registerHelper('helperMissing', (...args: unknown[]): string => {
    const options: { name?: string } = (args[args.length - 1] || {}) as { name?: string };
    return `[unknown helper: ${options.name || '?'}]`;
  });
  return env;
}

export type TooltipRenderer = (event: ICalendarEvent) => string;

// Compile once per template string
export function compileTooltipTemplate(template: string): TooltipRenderer {
  const env: typeof Handlebars = createEnvironment();
  const compiled: Handlebars.TemplateDelegate = env.compile(template);
  return (event: ICalendarEvent): string => {
    const context: { [key: string]: unknown } = {
      ...event.columns,
      content: event.content,
      title: event.content,
      start: event.start,
      end: event.end,
      spId: event.spId,
      category: event.category || '',
      group: event.group || '',
    };
    return sanitizeHtml(compiled(context, runtimeOptions));
  };
}

const HELPER_NAMES: string[] = ['formatDate', 'limit', 'yesNo'];
const BLOCK_KEYWORDS: string[] = ['if', 'unless', 'each', 'with', 'else', 'this'];
const BUILTIN_CONTEXT: string[] = ['content', 'title', 'start', 'end', 'spId', 'category', 'group'];

// Column internal names referenced by tokens
export function extractTooltipColumns(template: string): string[] {
  const columns: string[] = [];
  if (!template) {
    return columns;
  }
  const mustaches: RegExpMatchArray | null = template.match(/\{\{\{?[^{}]+\}?\}\}/g);
  if (!mustaches) {
    return columns;
  }
  for (const mustache of mustaches) {
    const identifiers: RegExpMatchArray | null = mustache.match(/[A-Za-z_][A-Za-z0-9_]*/g);
    if (!identifiers) {
      continue;
    }
    for (const identifier of identifiers) {
      if (
        HELPER_NAMES.indexOf(identifier) === -1 &&
        BLOCK_KEYWORDS.indexOf(identifier) === -1 &&
        BUILTIN_CONTEXT.indexOf(identifier) === -1 &&
        columns.indexOf(identifier) === -1
      ) {
        columns.push(identifier);
      }
    }
  }
  return columns;
}
