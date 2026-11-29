import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Compass, Home, Library } from 'lucide-react';
import { EmptyState } from '@/components/ui/PageHeader';

export function NotFoundPage() {
  useEffect(() => {
    document.title = 'Page Not Found · The Second Brain';
  }, []);

  return (
    <div className="mx-auto flex min-h-[60vh] max-w-2xl flex-col items-center justify-center">
      <EmptyState
        icon={Compass}
        title="Page not found"
        description="This page does not exist in your knowledge library. It may have been moved, renamed, or never created."
        action={
          <div className="flex flex-wrap justify-center gap-3">
            <Link
              to="/"
              className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-canvas transition hover:opacity-90"
            >
              <Home className="h-4 w-4" aria-hidden="true" />
              Back to dashboard
            </Link>
            <Link
              to="/notes"
              className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-medium text-ink shadow-soft transition hover:border-accent/40"
            >
              <Library className="h-4 w-4" aria-hidden="true" />
              Browse all notes
            </Link>
          </div>
        }
      />
    </div>
  );
}
