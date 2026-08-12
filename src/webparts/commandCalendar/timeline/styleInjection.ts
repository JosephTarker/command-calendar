import type {
  ICommandCalendarWebPartProps,
  ICategoryConfig,
} from '../models/ICommandCalendarWebPartProps';
import { sanitizeClassToken } from '../security/sanitizeClass';
import { sanitizeCss } from '../security/sanitizeHtml';

// Per-instance CSS

// Colors accept only real color forms: hex, rgb/rgba/hsl/hsla or keyword
export function safeColor(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  const trimmed: string = value.trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(trimmed)) {
    return trimmed;
  }
  if (/^(?:rgb|rgba|hsl|hsla)\(\s*[0-9.,%\s/]+\)$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^[a-zA-Z]+$/.test(trimmed)) {
    return trimmed;
  }
  return undefined;
}

export function buildCategoryCss(
  instanceId: string,
  categories: ICategoryConfig[],
  allowExternalUrls: boolean = false,
): string {
  const rules: string[] = [];
  for (const category of categories) {
    const token: string = sanitizeClassToken(category.name);
    if (token === '') {
      continue;
    }
    const declarations: string[] = [];
    const border: string | undefined = safeColor(category.borderColor);
    const background: string | undefined = safeColor(category.backgroundColor);
    const text: string | undefined = safeColor(category.textColor);
    if (border) {
      declarations.push(`border-color: ${border};`);
    }
    if (background) {
      declarations.push(`background-color: ${background};`);
    }
    if (text) {
      declarations.push(`color: ${text};`);
    }
    const advanced: string = sanitizeCss(category.advancedStyles, allowExternalUrls);
    if (advanced) {
      declarations.push(advanced);
    }
    if (declarations.length === 0) {
      continue;
    }
    rules.push(
      `.container-${instanceId} .vis-item.${token}, #legend-${instanceId} .vis-item.${token} { ${declarations.join(' ')} }`,
    );
  }
  return rules.join('\n');
}

export function buildModeCss(instanceId: string, properties: ICommandCalendarWebPartProps): string {
  const rules: string[] = [];
  if (properties.hideItemBoxBorder) {
    // Thin-line mode: range items become transparent boxes with a thick bottom border.
    rules.push(
      `.container-${instanceId} .vis-item.vis-range { background-color: transparent; border-width: 0 0 4px 0; border-radius: 0; }`,
    );
  }
  if (properties.overflowText) {
    // Titles overflow past the box's right edge
    const c: string = `.container-${instanceId}`;
    rules.push(
      `${c} .vis-item .vis-item-overflow { overflow: visible; }\n` +
        `${c} .vis-item .vis-item-content {\n` +
        `  white-space: nowrap; text-align: left;\n` +
        `  position: relative; left: 0 !important; transform: none !important;\n` +
        `}`,
    );
  }
  if (properties.fullWidth) {
    // Unset the page canvas max-width (full page webapp)
    const scope: string = `:has(.container-${instanceId})`;
    rules.push(
      `#spPageCanvasContent .CanvasZone${scope}, #workbenchPageContent .CanvasZone${scope}, ` +
        `#spPageCanvasContent [class^="canvasWrapper"]${scope}, ` +
        `.CanvasComponent .CanvasZone${scope} { max-width: none !important; }`,
    );
  }
  return rules.join('\n');
}

// Full instance stylesheet
export function buildInstanceCss(
  instanceId: string,
  properties: ICommandCalendarWebPartProps,
): string {
  const allowExternalUrls: boolean = properties.allowCssExternalUrls === true;
  const parts: string[] = [
    buildCategoryCss(instanceId, properties.categories, allowExternalUrls),
    buildModeCss(instanceId, properties),
    sanitizeCss(properties.cssOverrides, allowExternalUrls),
  ];
  return parts.filter((part: string) => part !== '').join('\n');
}

export function injectInstanceStyles(instanceId: string, cssText: string): void {
  const styleId: string = `tcStyles-${instanceId}`;
  let element: HTMLStyleElement | null = document.getElementById(
    styleId,
  ) as HTMLStyleElement | null;
  if (!element) {
    element = document.createElement('style');
    element.id = styleId;
    document.head.appendChild(element);
  }
  element.textContent = cssText;
}

export function removeInstanceStyles(instanceId: string): void {
  const element: HTMLElement | null = document.getElementById(`tcStyles-${instanceId}`);
  if (element && element.parentNode) {
    element.parentNode.removeChild(element);
  }
}
