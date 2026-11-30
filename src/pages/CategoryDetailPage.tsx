import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ArrowRight, Layers } from 'lucide-react';
import { Breadcrumbs, EmptyState } from '@/components/ui/PageHeader';
import { TopicCard } from '@/components/notes/TopicCard';
import { getCategory, categories } from '@/data/categories';
import { useNotes } from '@/context/NotesContext';
import { useUserData } from '@/context/UserDataContext';
import { useFavorites } from '@/context/FavoritesContext';
import { CategoryHero } from '@/components/categories/CategoryHero';
import type { Topic } from '@/types/content';

export function CategoryDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { getNotesForCategory } = useNotes();
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>('all');
  const { isBookmarked, toggleBookmark } = useUserData();
  const { isFavorited, toggleFavorite } = useFavorites();
  const category = slug ? getCategory(slug) : undefined;

  useEffect(() => {
    if (category) {
      document.title = `${category.title} · The Second Brain`;
    }
  }, [category]);

  if (!category) return <Navigate to="/404" replace />;

  const topics = getNotesForCategory(category.slug);
  const grouped = category.subcategories
    .map((subcategory) => ({ subcategory, items: topics.filter((topic) => topic.meta.subcategory === subcategory) }))
    .filter((group) => group.items.length > 0);
  const ungrouped = topics.filter(
    (topic) => !topic.meta.subcategory || !category.subcategories.includes(topic.meta.subcategory),
  );

  const displayedGroups = selectedSubcategory === 'all'
    ? grouped
    : grouped.filter((group) => group.subcategory === selectedSubcategory);

  const showUngrouped = selectedSubcategory === 'all' && ungrouped.length > 0;

  const related = categories
    .filter((item) => item.slug !== category.slug)
    .filter((item) => item.subcategories.some((subcategory) => category.subcategories.includes(subcategory)))
    .slice(0, 3);
  const relatedFallback = categories.filter((item) => item.slug !== category.slug).slice(0, 3);

  return (
    <div className="mx-auto max-w-6xl">
      <Breadcrumbs items={[{ label: 'Categories', to: '/categories' }, { label: category.title }]} />

      <CategoryHero
        category={category}
        topics={topics}
        selectedSubcategory={selectedSubcategory}
        onSelectSubcategory={setSelectedSubcategory}
      />

      {topics.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="No topics here yet"
          description="Notes for this category have not been added. New notes can be dropped into the content folder and they will appear here automatically."
        />
      ) : displayedGroups.length === 0 && !showUngrouped ? (
        <EmptyState
          icon={Layers}
          title={`No topics in "${selectedSubcategory}"`}
          description="Try selecting a different subtopic above or click 'All' to browse all topics."
        />
      ) : (
        <>
          {displayedGroups.map((group) => (
            <TopicGroup
              key={group.subcategory}
              title={group.subcategory}
              topics={group.items}
              isBookmarked={isBookmarked}
              onToggleBookmark={toggleBookmark}
              isFavorited={isFavorited}
              onToggleFavorite={toggleFavorite}
            />
          ))}
          {showUngrouped && (
            <TopicGroup
              title={grouped.length > 0 ? 'More topics' : 'Topics'}
              topics={ungrouped}
              isBookmarked={isBookmarked}
              onToggleBookmark={toggleBookmark}
              isFavorited={isFavorited}
              onToggleFavorite={toggleFavorite}
            />
          )}
        </>
      )}

      <section aria-labelledby="related-categories" className="mt-14">
        <h2 id="related-categories" className="mb-5 text-xl font-bold text-ink">
          Related categories
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {(related.length > 0 ? related : relatedFallback).map((item) => (
            <Link
              key={item.slug}
              to={`/categories/${item.slug}`}
              className="group flex items-center gap-4 rounded-2xl border border-line bg-surface p-4 shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift"
            >
              <span className="shrink-0 rounded-xl p-2.5" style={{ backgroundColor: `${item.accent}1f`, color: item.accent }}>
                <item.icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold text-ink transition-colors group-hover:text-accent">{item.title}</span>
                <span className="block text-xs text-muted">{getNotesForCategory(item.slug).length} topics</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-muted transition group-hover:translate-x-0.5 group-hover:text-accent" aria-hidden="true" />
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}

interface TopicGroupProps {
  title: string;
  topics: Topic[];
  isBookmarked: (slug: string) => boolean;
  onToggleBookmark: (slug: string) => void;
  isFavorited: (slug: string) => boolean;
  onToggleFavorite: (slug: string) => void;
}

function TopicGroup({
  title,
  topics,
  isBookmarked,
  onToggleBookmark,
  isFavorited,
  onToggleFavorite,
}: TopicGroupProps) {
  return (
    <section aria-label={title} className="mb-12">
      <h2 className="mb-5 flex items-center gap-3 text-xl font-bold text-ink">
        {title}
        <span className="rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-semibold text-muted">{topics.length}</span>
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {topics.map((topic, index) => (
          <TopicCard
            key={topic.meta.slug}
            topic={topic}
            index={index}
            bookmarked={isBookmarked(topic.meta.slug)}
            onToggleBookmark={onToggleBookmark}
            favorited={isFavorited(topic.meta.slug)}
            onToggleFavorite={onToggleFavorite}
          />
        ))}
      </div>
    </section>
  );
}
