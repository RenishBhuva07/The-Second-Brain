import { Link } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import type { Crumb } from '@/components/ui/PageHeader';

interface NoteBreadcrumbsProps {
  items: Crumb[];
}

export function NoteBreadcrumbs({ items }: NoteBreadcrumbsProps) {
  return (
    <nav aria-label="Breadcrumb" className="min-w-0">
      <ol className="flex min-w-0 flex-wrap items-center gap-1.5 text-sm leading-5 text-muted">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li
              key={`${item.label}-${index}`}
              className={`flex min-w-0 items-center gap-1.5 ${isLast ? 'max-w-full' : 'max-w-[14rem] sm:max-w-[18rem]'}`}
            >
              {index > 0 && (
                <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted/70" aria-hidden="true" />
              )}
              {item.to ? (
                <Link
                  to={item.to}
                  title={item.label}
                  className="truncate transition-colors hover:text-ink focus:outline-none focus-visible:underline"
                >
                  {item.label}
                </Link>
              ) : (
                <span
                  aria-current="page"
                  title={item.label}
                  className="truncate font-medium text-ink"
                >
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
