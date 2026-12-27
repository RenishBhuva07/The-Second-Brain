import { useId, useMemo } from 'react';
import { scopeSvgIds } from '../../lib/themedIllustrationRegistry.ts';
import {
  bundledIllustrations,
  lookupIllustration,
} from '../../lib/themedIllustrationAssets.ts';

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function applyAccessibleSvgAttributes(svg: string, alt?: string): string {
  if (alt === '') {
    // Intentionally decorative: strip role="img" from root <svg> so it is not announced
    return svg.replace(/^(<svg\b[^>]*?)\s+role=(["'])img\2/i, '$1');
  }
  const trimmedAlt = typeof alt === 'string' ? alt.trim() : '';
  if (!trimmedAlt) {
    return svg;
  }
  const escaped = escapeHtmlAttr(trimmedAlt);
  return svg.replace(/^<svg\b([^>]*)>/i, (_, attrs: string) => {
    const withoutAriaLabel = attrs.replace(/\s+aria-label=(["'])[^"']*\1/gi, '');
    const hasRole = /\brole=(["'])img\1/i.test(withoutAriaLabel);
    const roleAttr = hasRole ? '' : ' role="img"';
    return `<svg${withoutAriaLabel}${roleAttr} aria-label="${escaped}">`;
  });
}

export interface ThemedIllustrationProps {
  src: string;
  alt?: string;
  inline?: boolean;
  registry?: ReadonlyMap<string, string>;
}

export function ThemedIllustration({
  src,
  alt,
  inline = false,
  registry = bundledIllustrations,
}: ThemedIllustrationProps) {
  const instanceId = useId();
  const rawSvg = lookupIllustration(src, registry);

  const renderedSvg = useMemo(() => {
    if (!rawSvg) return null;
    const scoped = scopeSvgIds(rawSvg, `ill-${instanceId}`);
    return applyAccessibleSvgAttributes(scoped, alt);
  }, [rawSvg, instanceId, alt]);

  if (!renderedSvg) return null;

  const isDecorative = alt === '';

  return (
    <span
      className={
        inline
          ? 'inline-block w-full max-w-[640px] align-middle [&>svg]:block [&>svg]:w-full [&>svg]:h-auto'
          : 'block w-full max-w-[640px] mx-auto [&>svg]:block [&>svg]:w-full [&>svg]:h-auto'
      }
      aria-hidden={isDecorative ? true : undefined}
      dangerouslySetInnerHTML={{ __html: renderedSvg }}
    />
  );
}
