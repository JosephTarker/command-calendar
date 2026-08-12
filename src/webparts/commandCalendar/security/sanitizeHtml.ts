import { escapeAttrValue, FilterXSS, getDefaultWhiteList } from 'xss';

// Chokepoint for sanitization. Each string passing thru
// innerHTML must pass sanitizeHtml()

// Re-emitted on every whitelisted tag; values escaped/CSS-filtered by xss.
const GLOBAL_ATTRIBUTES: string[] = ['id', 'class', 'style', 'title'];

// User-content ids namespaced.
const USER_ID_PREFIX: string = 'tcu-';

// Inline-style property allowlist. Formatting only.
const SAFE_CSS_PROPERTIES: string[] = [
  'color',
  'background-color',
  'font',
  'font-family',
  'font-size',
  'font-style',
  'font-weight',
  'font-variant',
  'font-stretch',
  'text-align',
  'text-decoration',
  'text-decoration-line',
  'text-decoration-style',
  'text-decoration-color',
  'text-transform',
  'text-shadow',
  'letter-spacing',
  'word-spacing',
  'line-height',
  'white-space',
  'vertical-align',
  'opacity',
  'direction',
];

function buildCssWhiteList(): { [property: string]: boolean } {
  const whiteList: { [property: string]: boolean } = {};
  for (const property of SAFE_CSS_PROPERTIES) {
    whiteList[property] = true;
  }
  return whiteList;
}

// Reject declarations carrying url()/expression().
function rejectHazardousCssValue(name: string, value: string): string | undefined {
  return /url\s*\(|expression\s*\(/i.test(value) ? '' : undefined;
}

// SVG shape/gradient/text tags
const SVG_WHITELIST: { [tag: string]: string[] } = {
  svg: ['viewBox', 'xmlns', 'width', 'height', 'preserveAspectRatio', 'fill', 'stroke'],
  g: ['fill', 'stroke', 'transform', 'opacity'],
  defs: [],
  circle: ['cx', 'cy', 'r', 'fill', 'stroke', 'stroke-width', 'opacity', 'transform'],
  ellipse: ['cx', 'cy', 'rx', 'ry', 'fill', 'stroke', 'stroke-width', 'opacity', 'transform'],
  rect: [
    'x',
    'y',
    'width',
    'height',
    'rx',
    'ry',
    'fill',
    'stroke',
    'stroke-width',
    'opacity',
    'transform',
  ],
  line: [
    'x1',
    'y1',
    'x2',
    'y2',
    'stroke',
    'stroke-width',
    'stroke-dasharray',
    'stroke-linecap',
    'opacity',
    'transform',
  ],
  path: [
    'd',
    'fill',
    'stroke',
    'stroke-width',
    'stroke-dasharray',
    'stroke-linecap',
    'stroke-linejoin',
    'fill-rule',
    'opacity',
    'transform',
  ],
  polygon: ['points', 'fill', 'stroke', 'stroke-width', 'opacity', 'transform'],
  polyline: ['points', 'fill', 'stroke', 'stroke-width', 'opacity', 'transform'],
  text: [
    'x',
    'y',
    'dx',
    'dy',
    'text-anchor',
    'font-size',
    'font-family',
    'font-weight',
    'fill',
    'transform',
  ],
  tspan: ['x', 'y', 'dx', 'dy', 'fill'],
  linearGradient: ['x1', 'y1', 'x2', 'y2', 'gradientUnits', 'gradientTransform'],
  radialGradient: ['cx', 'cy', 'r', 'fx', 'fy', 'gradientUnits', 'gradientTransform'],
  stop: ['offset', 'stop-color', 'stop-opacity'],
};

function buildWhiteList(): XSS.IWhiteList {
  const whiteList: XSS.IWhiteList = getDefaultWhiteList();
  for (const tag of Object.keys(SVG_WHITELIST)) {
    whiteList[tag] = SVG_WHITELIST[tag].slice();
  }
  for (const tag of Object.keys(whiteList)) {
    const attrs: string[] = whiteList[tag] || [];
    for (const attr of GLOBAL_ATTRIBUTES) {
      if (attrs.indexOf(attr) === -1) {
        attrs.push(attr);
      }
    }
    whiteList[tag] = attrs;
  }
  return whiteList;
}

// "javascript:" literal, or any char as a decimal/hex entity, or optional inter-char whitespace/control chars.
function characterAlternatives(char: string): string {
  const code: number = char.charCodeAt(0);
  return `(?:${char}|&#0*${code};?|&#[xX]0*${code.toString(16)};?)`;
}

// Build case insensitive regex to match disguised javascript so that stripJavascriptProtocol can remove
// eslint-disable-next-line @rushstack/security/no-unsafe-regexp
const JAVASCRIPT_PROTOCOL: RegExp = new RegExp(
  'javascript'
    .split('')
    .map((char: string) => `${characterAlternatives(char)}[\\s\\u0000-\\u0020]*`)
    .join('') + characterAlternatives(':'),
  'gi',
);

// Remove every javascript: spelling, repeating until stable.
export function stripJavascriptProtocol(value: string): string {
  let result: string = value;
  for (let pass = 0; pass < 10; pass++) {
    const next: string = result.replace(JAVASCRIPT_PROTOCOL, '');
    if (next === result) {
      break;
    }
    result = next;
  }
  return result;
}

const htmlFilter: FilterXSS = new FilterXSS({
  whiteList: buildWhiteList(),
  stripIgnoreTagBody: ['script', 'iframe'],
  // Style filtered to the property allowlist; values also rejected on url()/expression()
  css: { whiteList: buildCssWhiteList(), onAttr: rejectHazardousCssValue },
  onTagAttr: (
    tag: string,
    name: string,
    value: string,
    isWhiteAttr: boolean,
  ): string | undefined => {
    if (/^on/i.test(name)) {
      return ''; // never emit event handlers
    }
    if (isWhiteAttr && name === 'id') {
      return `id="${escapeAttrValue(USER_ID_PREFIX + value)}"`;
    }
    if (isWhiteAttr && (name === 'fill' || name === 'stroke') && /url\(\s*#/i.test(value)) {
      // Keep gradient/pattern refs pointing at the namespaced ids above.
      const rewritten: string = value.replace(/url\(\s*#/gi, `url(#${USER_ID_PREFIX}`);
      return `${name}="${escapeAttrValue(rewritten)}"`;
    }
    return undefined; // library default: safeAttrValue for whitelisted attrs, drop rest
  },
});

// Sanitize a string destined for innerHTML. Null/undefined collapse to ''.
export function sanitizeHtml(input: string | undefined): string {
  if (input === undefined || input === null || input === '') {
    return '';
  }
  const stripped: string = stripJavascriptProtocol(String(input));
  return htmlFilter.process(stripped).replace(/\[removed\]/g, '');
}

function decodeCssEscapes(css: string): string {
  let result: string = css;
  for (let pass = 0; pass < 10; pass++) {
    const next: string = result
      .replace(/\\([0-9a-fA-F]{1,6})[ \t\r\n\f]?/g, (match: string, hex: string) => {
        const code: number = parseInt(hex, 16);
        return code > 0xffff ? '' : String.fromCharCode(code);
      })
      .replace(/\\([^0-9a-fA-F])/g, '$1');
    if (next === result) {
      break;
    }
    result = next;
  }
  return result;
}

// Sanitize admin CSS for the per-instance <style>.
export function sanitizeCss(input: string | undefined, allowExternalUrls: boolean = false): string {
  if (input === undefined || input === null || input === '') {
    return '';
  }
  let css: string = stripJavascriptProtocol(decodeCssEscapes(String(input)));
  css = css.replace(/@import\b[^;]*;?/gi, '');
  css = css.replace(/expression\s*\([^)]*\)?/gi, '');
  if (!allowExternalUrls) {
    css = css.replace(/url\s*\([^)]*\)?/gi, '');
  }
  css = css.replace(/</g, '');
  return css;
}
