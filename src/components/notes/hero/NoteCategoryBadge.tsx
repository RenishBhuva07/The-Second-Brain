import { Link } from 'react-router-dom';

interface NoteCategoryBadgeProps {
  categorySlug: string;
  categoryTitle: string;
  subcategory?: string;
  accent?: string;
}

export function NoteCategoryBadge({
  categorySlug,
  categoryTitle,
  subcategory,
  accent = '#8067F5',
}: NoteCategoryBadgeProps) {
  const fullLabel = subcategory ? `${categoryTitle} · ${subcategory}` : categoryTitle;

  return (
    <div className="flex min-w-0 items-center">
      <Link
        to={`/categories/${categorySlug}`}
        title={fullLabel}
        className="inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold leading-4 transition-opacity hover:opacity-85 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
        style={{ backgroundColor: `${accent}1f`, color: accent }}
      >
        <span className="truncate">{categoryTitle}</span>
        {subcategory && (
          <>
            <span aria-hidden="true" className="shrink-0 opacity-60">
              ·
            </span>
            <span className="truncate">{subcategory}</span>
          </>
        )}
      </Link>
    </div>
  );
}
