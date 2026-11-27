export interface ImageBlockProps {
  src: string;
  alt?: string;
  caption?: string;
  source?: string;
}

export function ImageBlock({ src, alt = '', caption, source }: ImageBlockProps) {
  return (
    <figure className="my-8">
      <div className="overflow-hidden rounded-2xl border border-line bg-surface-2 shadow-soft">
        <img src={src} alt={alt} loading="lazy" className="h-auto w-full object-cover" />
      </div>
      {(caption || source) && (
        <figcaption className="mt-3 text-center text-sm leading-relaxed text-muted">
          {caption && <span>{caption}</span>}
          {source && <span className="mt-1 block text-xs">Source: {source}</span>}
        </figcaption>
      )}
    </figure>
  );
}
