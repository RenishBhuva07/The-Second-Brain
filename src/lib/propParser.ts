/**
 * Normalizes JS object/array syntax to valid JSON string without using eval.
 */
export function jsToJson(js: string): string {
  // Quote unquoted object keys: { label: 'val' } -> { "label": 'val' }
  let res = js.replace(/([{,]\s*)([a-zA-Z0-9_$]+)\s*:/g, '$1"$2":');
  // Replace single-quoted strings with double-quoted strings
  res = res.replace(/'((?:\\.|[^'\\])*)'/g, (_, c) => '"' + c.replace(/"/g, '\\"') + '"');
  // Remove trailing commas before } or ]
  res = res.replace(/,\s*([}\]])/g, '$1');
  return res;
}

/**
 * Validates and sanitizes URLs to prevent XSS (rejects javascript:, data:, vbscript:, etc.).
 * Allows only safe web protocols: http, https, mailto, tel, and relative URLs.
 */
export function sanitizeUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();

  // Normalize control chars and whitespace
  // eslint-disable-next-line no-control-regex -- explicitly strip ASCII control characters used in protocol obfuscation attacks
  const lower = trimmed.toLowerCase().replace(/[\x00-\x1f\x7f-\x9f\s]+/g, '');

  if (
    lower.startsWith('javascript:') ||
    lower.startsWith('data:') ||
    lower.startsWith('vbscript:') ||
    lower.startsWith('file:')
  ) {
    return '#';
  }

  // Allow standard web protocols or relative paths
  if (
    lower.startsWith('http://') ||
    lower.startsWith('https://') ||
    lower.startsWith('mailto:') ||
    lower.startsWith('tel:') ||
    lower.startsWith('/') ||
    lower.startsWith('#') ||
    lower.startsWith('./') ||
    lower.startsWith('../')
  ) {
    return trimmed;
  }

  // If no scheme was specified and it has no colon, allow as relative path
  if (!lower.includes(':')) {
    return trimmed;
  }

  return '#';
}

/**
 * Safely unescapes standard JavaScript string and template-literal escape sequences without using eval.
 * Preserves intentional escape sequences (e.g. \\n in regex), indentation, blank lines, tabs, quotes, and unicode.
 */
export function unescapeJsString(str: string): string {
  return str.replace(
    /\\([\\'"nrtbfv0`$]|u[0-9a-fA-F]{4}|x[0-9a-fA-F]{2})/g,
    (match, p1) => {
      switch (p1[0]) {
        case 'n': return '\n';
        case 'r': return '\r';
        case 't': return '\t';
        case 'b': return '\b';
        case 'f': return '\f';
        case 'v': return '\v';
        case '0': return '\0';
        case '\\': return '\\';
        case '"': return '"';
        case "'": return "'";
        case '`': return '`';
        case '$': return '$';
        case 'u': return String.fromCharCode(parseInt(p1.slice(1), 16));
        case 'x': return String.fromCharCode(parseInt(p1.slice(1), 16));
        default: return match;
      }
    }
  );
}

/**
 * Safely unescapes standard template-literal escape sequences without using eval.
 */
function unescapeTemplateLiteral(str: string): string {
  return unescapeJsString(str);
}

/**
 * Safely parses a prop value string into JavaScript primitive, array, or object without using eval.
 */
export function parsePropValue(raw: string): unknown {
  if (typeof raw !== 'string') return raw;
  const trimmed = raw.trim();

  // If wrapped in JSX expression braces {...}, unwrap first
  let val = trimmed;
  if (val.startsWith('{') && val.endsWith('}')) {
    val = val.slice(1, -1).trim();
  }

  if (val === 'true') return true;
  if (val === 'false') return false;
  if (val === 'null') return null;
  if (val === 'undefined') return undefined;

  // Numeric value
  if (!Number.isNaN(Number(val)) && val !== '') {
    return Number(val);
  }

  // Template literal with newline escape sequences
  if (val.startsWith('`') && val.endsWith('`')) {
    return unescapeTemplateLiteral(val.slice(1, -1));
  }

  // Quoted string
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    return unescapeJsString(val.slice(1, -1));
  }

  // Array or Object literal
  if ((val.startsWith('[') && val.endsWith(']')) || (val.startsWith('{') && val.endsWith('}'))) {
    try {
      return JSON.parse(val);
    } catch {
      try {
        return JSON.parse(jsToJson(val));
      } catch {
        return val;
      }
    }
  }

  return val;
}

/**
 * Scans a JSX-style tag attributes string and returns a dictionary of parsed props without using eval.
 */
export function parsePropsString(str: string): Record<string, unknown> {
  const props: Record<string, unknown> = {};
  let i = 0;

  while (i < str.length) {
    while (i < str.length && /\s/.test(str[i])) i++;
    if (i >= str.length) break;

    // Read prop name
    const nameStart = i;
    while (i < str.length && /[a-zA-Z0-9_-]/.test(str[i])) i++;
    const name = str.slice(nameStart, i);
    if (!name) break;

    while (i < str.length && /\s/.test(str[i])) i++;

    if (i < str.length && str[i] === '=') {
      i++; // skip '='
      while (i < str.length && /\s/.test(str[i])) i++;
      if (i >= str.length) break;

      const quote = str[i];
      if (quote === '"' || quote === "'" || quote === '`') {
        i++;
        const valStart = i;
        while (i < str.length && str[i] !== quote) {
          if (str[i] === '\\') i++;
          i++;
        }
        props[name] = parsePropValue(str.slice(valStart, i));
        if (i < str.length) i++; // skip closing quote
      } else if (quote === '{') {
        let depth = 0;
        let inString: string | null = null;
        const valStart = i;
        while (i < str.length) {
          const ch = str[i];
          if (inString) {
            if (ch === '\\') i++;
            else if (ch === inString) inString = null;
          } else {
            if (ch === '"' || ch === "'" || ch === '`') {
              inString = ch;
            } else if (ch === '{') {
              depth++;
            } else if (ch === '}') {
              depth--;
              if (depth === 0) {
                i++;
                break;
              }
            }
          }
          i++;
        }
        props[name] = parsePropValue(str.slice(valStart, i));
      } else {
        const valStart = i;
        while (i < str.length && !/\s/.test(str[i]) && str[i] !== '>' && str[i] !== '/') i++;
        props[name] = parsePropValue(str.slice(valStart, i));
      }
    } else {
      props[name] = true;
    }
  }

  return props;
}

export interface ExtractedJsxElement {
  raw: string;
  propsString: string;
  children: string;
  isSelfClosing: boolean;
  startIndex: number;
  endIndex: number;
}

/**
 * Extracts a JSX element tag from arbitrary text, correctly tracking quotes
 * and curly brace depth so strings containing `/>` (e.g. `code={"<Comp />"}`)
 * do not prematurely close the outer tag.
 */
export function extractJsxElement(text: string, tagName: string): ExtractedJsxElement | null {
  const tagStartRegex = new RegExp(`<${tagName}\\b`);
  const match = tagStartRegex.exec(text);
  if (!match) return null;

  const startIndex = match.index;
  let i = startIndex + match[0].length;
  let inDouble = false;
  let inSingle = false;
  let inBacktick = false;
  let braceDepth = 0;
  let propsEnd = -1;
  let isSelfClosing = false;

  while (i < text.length) {
    const ch = text[i];
    const prev = text[i - 1];

    if (inDouble) {
      if (ch === '"' && prev !== '\\') inDouble = false;
    } else if (inSingle) {
      if (ch === "'" && prev !== '\\') inSingle = false;
    } else if (inBacktick) {
      if (ch === '`' && prev !== '\\') inBacktick = false;
    } else {
      if (ch === '"') inDouble = true;
      else if (ch === "'") inSingle = true;
      else if (ch === '`') inBacktick = true;
      else if (ch === '{') braceDepth++;
      else if (ch === '}') {
        if (braceDepth > 0) braceDepth--;
      } else if (braceDepth === 0) {
        if (ch === '/' && text[i + 1] === '>') {
          propsEnd = i;
          isSelfClosing = true;
          i += 2;
          break;
        } else if (ch === '>') {
          propsEnd = i;
          i++;
          break;
        }
      }
    }
    i++;
  }

  if (propsEnd === -1) return null;
  const propsString = text.slice(startIndex + match[0].length, propsEnd);
  let children = '';
  let endIndex = i;

  if (!isSelfClosing) {
    const closingTag = `</${tagName}>`;
    const closeIdx = text.indexOf(closingTag, i);
    if (closeIdx !== -1) {
      children = text.slice(i, closeIdx);
      endIndex = closeIdx + closingTag.length;
    }
  }

  return {
    raw: text.slice(startIndex, endIndex),
    propsString,
    children,
    isSelfClosing,
    startIndex,
    endIndex,
  };
}
