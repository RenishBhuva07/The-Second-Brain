import { sanitizeUrl } from '../../lib/propParser.ts';
import { isThemedIllustration } from '../../lib/themedIllustrationAssets.ts';
import { ThemedIllustration } from './ThemedIllustration.tsx';

export interface ImageBlockProps {
  src: string;
  alt?: string;
  caption?: string;
  source?: string;
  title?: string;
  inline?: boolean;
}

export function ImageBlock({
  src,
  alt = '',
  caption,
  source,
  title,
  inline = false,
}: ImageBlockProps) {
  const safeSrc = sanitizeUrl(src);
  if (!safeSrc || safeSrc === '#') return null;

  const isThemed = isThemedIllustration(safeSrc);

  if (inline) {
    if (isThemed) {
      return <ThemedIllustration src={safeSrc} alt={alt} inline />;
    }
    return (
      <img
        src={safeSrc}
        alt={alt}
        title={title}
        loading="lazy"
        className="inline-block max-h-96 max-w-full rounded-xl border border-line bg-surface-2 align-middle object-contain"
      />
    );
  }

  return (
    <figure className="my-8">
      {isThemed ? (
        <ThemedIllustration src={safeSrc} alt={alt} />
      ) : (
        <div className="overflow-hidden rounded-2xl border border-line bg-surface-2 shadow-soft">
          <img
            src={safeSrc}
            alt={alt}
            title={title}
            loading="lazy"
            className="h-auto w-full object-cover"
          />
        </div>
      )}
      {(caption || source) && (
        <figcaption className="mt-3 text-center text-sm leading-relaxed text-muted">
          {caption && <span>{caption}</span>}
          {source && <span className="mt-1 block text-xs">Source: {source}</span>}
        </figcaption>
      )}
    </figure>
  );
}
