/**
 * Pure, build-time-compatible SVG illustration registry, path normalization,
 * and structural XML/SVG safety validator for The Second Brain.
 *
 * Only static project-owned SVGs imported from `src/assets/illustrations/**`
 * should ever be registered here.
 */

const ALLOWED_SVG_ELEMENTS = new Set([
  'svg',
  'title',
  'desc',
  'defs',
  'g',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'path',
  'text',
  'tspan',
  'lineargradient',
  'radialgradient',
  'stop',
  'clippath',
  'mask',
  'pattern',
  'marker',
]);

const FORBIDDEN_URL_SCHEME_RE = /^(?:javascript|data|vbscript|file|blob):/i;
const EXTERNAL_URL_RE = /^(?:https?:)?\/\//i;
const UNSAFE_STYLE_RE = /expression\s*\(|javascript:|vbscript:|@import|url\s*\(\s*['"]?\s*(?:https?:|\/\/|data:|javascript:|vbscript:)/i;
const UNSAFE_ATTR_URL_RE = /(?:javascript:|vbscript:|data:|file:|blob:|https?:|\/\/)/i;

/**
 * Normalizes a local illustration reference into a canonical `/illustrations/...svg` key.
 * Preserves query strings and fragments by stripping them only for lookup.
 * Rejects traversal paths (`..`), backslashes, and explicit protocol schemes.
 */
export function normalizeIllustrationPath(src: string): string | null {
  if (typeof src !== 'string') return null;

  // Strip ASCII control characters and outer whitespace
  // eslint-disable-next-line no-control-regex
  const trimmed = src.replace(/[\x00-\x1f\x7f-\x9f]/g, '').trim();
  if (!trimmed || trimmed.includes('\\')) return null;

  // Strip query string / hash fragment for lookup without mutating caller's src
  const withoutQueryOrHash = trimmed.split(/[?#]/, 1)[0] ?? '';
  if (!withoutQueryOrHash) return null;

  // Reject any explicit URI scheme (http:, https:, javascript:, data:, file:, etc.)
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(withoutQueryOrHash)) {
    return null;
  }

  // Reject protocol-relative URLs
  if (withoutQueryOrHash.startsWith('//')) {
    return null;
  }

  // Normalize leading ./ or missing leading /
  let normalized = withoutQueryOrHash.replace(/^\.\//, '');
  if (!normalized.startsWith('/')) {
    normalized = `/${normalized}`;
  }
  normalized = normalized.replace(/\/{2,}/g, '/');

  // Reject any path traversal segments
  const segments = normalized.split('/').filter(Boolean);
  if (segments.some((seg) => seg === '.' || seg === '..')) {
    return null;
  }

  if (!normalized.startsWith('/illustrations/') || !normalized.toLowerCase().endsWith('.svg')) {
    return null;
  }

  return normalized;
}

/**
 * Normalizes a Vite `import.meta.glob` key (e.g. `../../assets/illustrations/dsa/stack/stack-lifo.svg`)
 * into a canonical `/illustrations/...svg` key.
 */
export function normalizeGlobAssetKey(assetKey: string): string | null {
  if (typeof assetKey !== 'string') return null;
  const normalizedSlashes = assetKey.replace(/\\/g, '/').trim();
  const match = normalizedSlashes.match(/(?:^|\/)assets(\/illustrations\/.+\.svg)$/i);
  if (!match) return null;
  return normalizeIllustrationPath(match[1]);
}

interface ParsedTag {
  tagName: string;
  isClosing: boolean;
  isSelfClosing: boolean;
  attributes: Array<{ name: string; value: string; quote: '"' | "'" }>;
  rawEndIndex: number;
}

function parseTagAt(input: string, startIndex: number): ParsedTag | null {
  let i = startIndex + 1;
  const len = input.length;
  if (i >= len) return null;

  const isClosing = input[i] === '/';
  if (isClosing) i++;

  const nameStart = i;
  while (i < len && /[a-zA-Z0-9_:-]/.test(input[i])) {
    i++;
  }
  const tagName = input.slice(nameStart, i);
  if (!tagName) return null;

  const attributes: Array<{ name: string; value: string; quote: '"' | "'" }> = [];

  while (i < len) {
    while (i < len && /\s/.test(input[i])) i++;
    if (i >= len) return null;

    if (input[i] === '/' && input[i + 1] === '>') {
      return { tagName, isClosing, isSelfClosing: true, attributes, rawEndIndex: i + 2 };
    }
    if (input[i] === '>') {
      return { tagName, isClosing, isSelfClosing: false, attributes, rawEndIndex: i + 1 };
    }

    const attrNameStart = i;
    while (i < len && /[a-zA-Z0-9_:-]/.test(input[i])) {
      i++;
    }
    const attrName = input.slice(attrNameStart, i);
    if (!attrName) return null;

    while (i < len && /\s/.test(input[i])) i++;

    let attrValue = '';
    let quote: '"' | "'" = '"';
    if (input[i] === '=') {
      i++;
      while (i < len && /\s/.test(input[i])) i++;
      if (input[i] === '"' || input[i] === "'") {
        quote = input[i] as '"' | "'";
        i++;
        const valStart = i;
        while (i < len && input[i] !== quote) i++;
        if (i >= len) return null;
        attrValue = input.slice(valStart, i);
        i++;
      } else {
        const valStart = i;
        while (i < len && !/[\s>]/.test(input[i])) i++;
        attrValue = input.slice(valStart, i);
      }
    }

    attributes.push({ name: attrName, value: attrValue, quote });
  }

  return null;
}

export type SvgValidationResult =
  | { ok: true; svg: string }
  | { ok: false; reason: string };

/**
 * Validates and sanitizes a static SVG asset using a structural XML tag/attribute
 * parser and strict element/attribute allowlists.
 */
export function validateAndSanitizeSvg(rawSvg: string): SvgValidationResult {
  if (typeof rawSvg !== 'string' || !rawSvg.trim()) {
    return { ok: false, reason: 'Empty SVG content' };
  }

  // Strip optional XML declaration and leading/trailing whitespace
  const cleaned = rawSvg
    .replace(/^\uFEFF/, '')
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .trim();

  if (!cleaned.startsWith('<svg') && !cleaned.startsWith('<SVG')) {
    return { ok: false, reason: 'SVG must start with an <svg> root element' };
  }

  const stack: string[] = [];
  let rootCount = 0;
  let i = 0;
  const len = cleaned.length;

  while (i < len) {
    const lt = cleaned.indexOf('<', i);
    if (lt === -1) {
      if (cleaned.slice(i).trim()) {
        return { ok: false, reason: 'Unexpected trailing text outside <svg>' };
      }
      break;
    }

    if (stack.length === 0 && cleaned.slice(i, lt).trim()) {
      return { ok: false, reason: 'Unexpected text outside <svg> root' };
    }

    if (cleaned.startsWith('<!--', lt)) {
      const commentEnd = cleaned.indexOf('-->', lt + 4);
      if (commentEnd === -1) {
        return { ok: false, reason: 'Unclosed XML comment' };
      }
      i = commentEnd + 3;
      continue;
    }

    if (cleaned.startsWith('<![CDATA[', lt) || cleaned.startsWith('<!DOCTYPE', lt) || cleaned.startsWith('<!ENTITY', lt)) {
      return { ok: false, reason: 'Disallowed XML declaration or CDATA block' };
    }

    const parsed = parseTagAt(cleaned, lt);
    if (!parsed) {
      return { ok: false, reason: 'Malformed XML tag in SVG' };
    }

    const lowerTag = parsed.tagName.toLowerCase();
    if (!ALLOWED_SVG_ELEMENTS.has(lowerTag)) {
      return { ok: false, reason: `Disallowed SVG element <${parsed.tagName}>` };
    }

    if (parsed.isClosing) {
      const expected = stack.pop();
      if (expected !== lowerTag) {
        return { ok: false, reason: `Mismatched closing tag </${parsed.tagName}>` };
      }
    } else {
      if (stack.length === 0) {
        if (lowerTag !== 'svg') {
          return { ok: false, reason: 'Root element must be <svg>' };
        }
        rootCount++;
        if (rootCount > 1) {
          return { ok: false, reason: 'Multiple root <svg> elements are not allowed' };
        }
      }

      for (const attr of parsed.attributes) {
        const lowerAttr = attr.name.toLowerCase();
        if (lowerAttr.startsWith('on')) {
          return { ok: false, reason: `Disallowed event handler attribute "${attr.name}"` };
        }

        const val = attr.value.trim();
        if (lowerAttr === 'style' && UNSAFE_STYLE_RE.test(val)) {
          return { ok: false, reason: 'Unsafe CSS expression or external URL in style attribute' };
        }

        if (
          (lowerAttr === 'href' ||
            lowerAttr === 'xlink:href' ||
            lowerAttr === 'src' ||
            lowerAttr === 'action' ||
            lowerAttr === 'formaction') &&
          (FORBIDDEN_URL_SCHEME_RE.test(val) || EXTERNAL_URL_RE.test(val) || !val.startsWith('#'))
        ) {
          return { ok: false, reason: `Unsafe or external reference in "${attr.name}"` };
        }

        if (
          (lowerAttr === 'fill' ||
            lowerAttr === 'stroke' ||
            lowerAttr === 'clip-path' ||
            lowerAttr === 'mask' ||
            lowerAttr === 'filter' ||
            lowerAttr.startsWith('marker')) &&
          UNSAFE_ATTR_URL_RE.test(val)
        ) {
          return { ok: false, reason: `Unsafe URL reference in "${attr.name}"` };
        }
      }

      if (!parsed.isSelfClosing) {
        stack.push(lowerTag);
      }
    }

    i = parsed.rawEndIndex;
  }

  if (rootCount !== 1 || stack.length !== 0) {
    return { ok: false, reason: 'Unclosed <svg> element structure' };
  }

  return { ok: true, svg: cleaned };
}

/**
 * Rewrites internal SVG `id`, `url(#id)`, and `href="#id"` references with a per-instance
 * prefix so multiple illustrations on the same page never suffer ID collisions.
 */
export function scopeSvgIds(svg: string, instancePrefix: string): string {
  const safePrefix = instancePrefix.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!safePrefix) return svg;

  const ids = new Set<string>();
  const idAttrRe = /\bid=(["'])([^"']+)\1/g;
  let match: RegExpExecArray | null;
  while ((match = idAttrRe.exec(svg)) !== null) {
    if (match[2]) ids.add(match[2]);
  }

  if (ids.size === 0) return svg;

  let result = svg;
  for (const id of ids) {
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const scoped = `${safePrefix}-${id}`;
    result = result
      .replace(new RegExp(`\\bid=(["'])${escaped}\\1`, 'g'), `id=$1${scoped}$1`)
      .replace(new RegExp(`url\\(#${escaped}\\)`, 'g'), `url(#${scoped})`)
      .replace(new RegExp(`(href=["'])#${escaped}(["'])`, 'g'), `$1#${scoped}$2`);
  }
  return result;
}

/**
 * Builds a validated illustration registry from raw asset map entries.
 */
export function createIllustrationRegistry(modules: Record<string, string>): Map<string, string> {
  const registry = new Map<string, string>();
  for (const [assetKey, rawSvg] of Object.entries(modules)) {
    const logicalPath = normalizeGlobAssetKey(assetKey);
    if (!logicalPath) continue;

    const validated = validateAndSanitizeSvg(rawSvg);
    if (!validated.ok) {
      continue;
    }

    registry.set(logicalPath, validated.svg);
  }
  return registry;
}

export function parseMarkdownImageTarget(rawTarget: string): { url: string; title?: string } {
  const trimmed = rawTarget.trim();
  if (!trimmed) return { url: '' };

  if (trimmed.startsWith('<')) {
    const closeAngle = trimmed.indexOf('>');
    if (closeAngle !== -1) {
      const url = trimmed.slice(1, closeAngle).trim();
      const rest = trimmed.slice(closeAngle + 1).trim();
      const titleMatch = rest.match(/^(?:"([^"]*)"|'([^']*)')$/);
      return { url, title: titleMatch ? (titleMatch[1] ?? titleMatch[2]) : undefined };
    }
  }

  const withTitleMatch = trimmed.match(/^(\S+)\s+(?:"([^"]*)"|'([^']*)')$/);
  if (withTitleMatch) {
    return {
      url: withTitleMatch[1],
      title: withTitleMatch[2] ?? withTitleMatch[3],
    };
  }

  return { url: trimmed };
}

export function parseStandaloneMarkdownImage(
  line: string
): { alt: string; url: string; title?: string } | null {
  const trimmed = line.trim();
  const match = trimmed.match(/^!\[([^\]]*)\]\(([^)\n]+)\)$/);
  if (!match) return null;
  const parsed = parseMarkdownImageTarget(match[2]);
  if (!parsed.url) return null;
  return {
    alt: match[1],
    url: parsed.url,
    title: parsed.title,
  };
}
