import { Link } from 'react-router-dom';
import { useCategories } from '@/context/CategoryContext';

export interface CategoryBadgeProps {
  category: string;
  asLink?: boolean;
  className?: string;
}

/**
 * Standard category pill badge reusing the application's category accent tokens.
 */
export function CategoryBadge({
  category,
  asLink = false,
  className = '',
}: CategoryBadgeProps) {
  const { resolveCategoryMeta } = useCategories();
  const categoryMeta = resolveCategoryMeta(category);
  const accent = categoryMeta.accent;
  const label = categoryMeta.title;
  const style = {
    backgroundColor: `${accent}1f`,
    color: accent,
  };
  const classes = `inline-flex max-w-full items-center gap-2 truncate rounded-full px-2.5 py-1 text-xs font-semibold ${className}`;

  if (asLink) {
    return (
      <Link
        to={`/categories/${category}`}
        className={`${classes} transition-opacity hover:opacity-80`}
        style={style}
      >
        {label}
      </Link>
    );
  }

  return (
    <span className={classes} style={style}>
      {label}
    </span>
  );
}
