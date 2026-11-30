import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, FolderTree, Layers } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { categories } from '@/data/categories';
import { useNotes } from '@/context/NotesContext';

export function CategoriesPage() {
  const { getNotesForCategory } = useNotes();
  useEffect(() => {
    document.title = 'Categories · The Second Brain';
  }, []);
  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="Browse"
        title="Categories"
        description="Your knowledge library is organized by technology. Pick a category to see its topics."
      />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {categories.map((category) => {
          const topics = getNotesForCategory(category.slug);
          return (
            <Link
              key={category.slug}
              to={`/categories/${category.slug}`}
              className="group rounded-2xl border border-line bg-surface p-6 shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift"
            >
              <div className="flex items-start justify-between">
                <span
                  className="inline-flex rounded-xl p-3"
                  style={{ backgroundColor: `${category.accent}1f`, color: category.accent }}
                >
                  <category.icon className="h-6 w-6" aria-hidden="true" />
                </span>
                <ArrowRight
                  className="h-5 w-5 text-muted transition group-hover:translate-x-1 group-hover:text-accent"
                  aria-hidden="true"
                />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-ink transition-colors group-hover:text-accent">{category.title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{category.description}</p>
              <p className="mt-4 inline-flex items-center gap-1.5 text-xs font-medium text-muted">
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                {topics.length} {topics.length === 1 ? 'topic' : 'topics'}
                {category.subcategories.length > 0 && (
                  <>
                    <span aria-hidden="true">·</span>
                    <FolderTree className="h-3.5 w-3.5" aria-hidden="true" />
                    {category.subcategories.length} subcategories
                  </>
                )}
              </p>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
