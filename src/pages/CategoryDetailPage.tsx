import { useEffect, useMemo, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { ArrowRight, Layers } from 'lucide-react';
import { Breadcrumbs, EmptyState } from '@/components/ui/PageHeader';
import { TopicCard } from '@/components/notes/TopicCard';
import { getCategory, categories } from '@/data/categories';
import { useNotes } from '@/context/NotesContext';
import { useUserData } from '@/context/UserDataContext';
import { useFavorites } from '@/context/FavoritesContext';
import { CategoryHero } from '@/components/categories/CategoryHero';
import { CategoryArtwork } from '@/components/categories/artwork/CategoryArtwork';
import { buildCategoryTaxonomy, getRelatedCategories } from '@/lib/classification';
import type { Topic } from '@/types/content';

export function CategoryDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { notes, getNotesForCategory } = useNotes();
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>('all');
  const { isBookmarked, toggleBookmark } = useUserData();
  const { isFavorited, toggleFavorite } = useFavorites();
  const category = slug ? getCategory(slug) : undefined;

  // Reset stale subtopic filter when navigating between categories
  useEffect(() => {
    setSelectedSubcategory('all');
  }, [slug]);

  useEffect(() => {
    if (category) {
      document.title = `${category.title} · The Second Brain`;
    }
  }, [category]);

  const topics = useMemo(
    () => (category ? getNotesForCategory(category.slug) : []),
    [category, getNotesForCategory]
  );

  const taxonomy = useMemo(
    () => (category ? buildCategoryTaxonomy(category, topics) : null),
    [category, topics]
  );

  const relatedCategories = useMemo(
    () => (category ? getRelatedCategories(category, categories, notes) : []),
    [category, notes]
  );

  if (!category || !taxonomy) return <Navigate to="/404" replace />;

  const effectiveSelectedSubcategory =
    selectedSubcategory === 'all' || taxonomy.byKey.has(selectedSubcategory)
      ? selectedSubcategory
      : 'all';

  const displayedGroups =
    effectiveSelectedSubcategory === 'all'
      ? taxonomy.focusAreas
      : [taxonomy.byKey.get(effectiveSelectedSubcategory)!];

  return (
    <>
      <CategoryArtwork category={category.slug} variant="page" />
      <div className="relative z-10 mx-auto max-w-6xl">
        <Breadcrumbs items={[{ label: 'Categories', to: '/categories' }, { label: category.title }]} />

      <CategoryHero
        category={category}
        topics={taxonomy.allTopics}
        taxonomy={taxonomy}
        selectedSubcategory={effectiveSelectedSubcategory}
        onSelectSubcategory={setSelectedSubcategory}
      />

      {taxonomy.totalCount === 0 ? (
        <EmptyState
          icon={Layers}
          title="No topics here yet"
          description="Notes for this category have not been added. Create a new note or switch categories to browse your library."
        />
      ) : displayedGroups.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="No matching topics"
          description="Try selecting a different subtopic above or click 'All' to browse all topics."
        />
      ) : (
        <>
          {displayedGroups.map((group) => (
            <TopicGroup
              key={group.key}
              title={group.label}
              topics={group.items}
              isBookmarked={isBookmarked}
              onToggleBookmark={toggleBookmark}
              isFavorited={isFavorited}
              onToggleFavorite={toggleFavorite}
            />
          ))}
        </>
      )}

      <section aria-labelledby="related-categories" className="mt-14">
        <h2 id="related-categories" className="mb-5 text-xl font-bold text-ink">
          Related categories
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {relatedCategories.map((item) => (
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
    </>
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
