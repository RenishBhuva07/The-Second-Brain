import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  BookOpen,
  Clock,
  Code2,
  Bookmark,
  Sparkles,
  Star,
  ArrowRight,
  Shuffle,
  CheckCircle2,
} from 'lucide-react';
import type { Category, Topic } from '@/types/content';
import { useUserData } from '@/context/UserDataContext';
import { useFavorites } from '@/context/FavoritesContext';
import {
  buildCategoryTaxonomy,
  computeCategoryMetrics,
  type CategoryTaxonomy,
} from '@/lib/classification';
import { CategoryVisualDispatcher } from './visuals/CategoryVisualDispatcher';
import { CategoryArtwork } from './artwork/CategoryArtwork';

interface CategoryHeroProps {
  category: Category;
  topics: Topic[];
  taxonomy?: CategoryTaxonomy;
  selectedSubcategory: string;
  onSelectSubcategory: (subcategory: string) => void;
}

export function CategoryHero({
  category,
  topics,
  taxonomy: providedTaxonomy,
  selectedSubcategory,
  onSelectSubcategory,
}: CategoryHeroProps) {
  const { recent, isBookmarked } = useUserData();
  const { isFavorited } = useFavorites();

  const taxonomy = useMemo(
    () => providedTaxonomy ?? buildCategoryTaxonomy(category, topics),
    [providedTaxonomy, category, topics]
  );

  const activeTopics = taxonomy.allTopics;
  const stats = useMemo(() => computeCategoryMetrics(activeTopics), [activeTopics]);

  // Calculate viewed / explored topics
  const viewedCount = useMemo(() => {
    return activeTopics.filter((t) => recent.some((r) => r.slug === t.meta.slug)).length;
  }, [activeTopics, recent]);

  // Calculate bookmarked topics in this category
  const bookmarkedCount = useMemo(() => {
    return activeTopics.filter((t) => isBookmarked(t.meta.slug)).length;
  }, [activeTopics, isBookmarked]);

  // Calculate favorited topics in this category
  const favoritedCount = useMemo(() => {
    return activeTopics.filter((t) => isFavorited(t.meta.slug)).length;
  }, [activeTopics, isFavorited]);

  const progressPercent =
    activeTopics.length > 0 ? Math.round((viewedCount / activeTopics.length) * 100) : 0;

  // Next topic to read: first unviewed topic, or first topic
  const nextTopic = useMemo(() => {
    if (activeTopics.length === 0) return undefined;
    const unviewed = activeTopics.find((t) => !recent.some((r) => r.slug === t.meta.slug));
    return unviewed ?? activeTopics[0];
  }, [activeTopics, recent]);

  // Random topic for shuffle
  const randomTopic = useMemo(() => {
    if (activeTopics.length === 0) return undefined;
    const randomIndex = Math.floor(Math.random() * activeTopics.length);
    return activeTopics[randomIndex];
  }, [activeTopics]);

  return (
    <header className="relative mb-12 overflow-hidden rounded-3xl border border-line bg-surface p-6 shadow-soft transition-all duration-300 sm:p-8">
      {/* Ambient background glow & technical grid pattern */}
      <div
        className="pointer-events-none absolute -top-32 -left-32 h-96 w-96 rounded-full blur-3xl opacity-20"
        style={{ backgroundColor: category.accent }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full blur-3xl opacity-15"
        style={{ backgroundColor: category.accent }}
        aria-hidden="true"
      />
      <CategoryArtwork category={category.slug} variant="hero" accent={category.accent} />

      <div className="relative z-10 grid gap-8 lg:grid-cols-12 lg:items-stretch">
        {/* Left Column: Editorial & Telemetry (7 columns) */}
        <div className="flex flex-col justify-between lg:col-span-7">
          <div>
            {/* Top Identity Badge */}
            <div className="flex items-center gap-3">
              <span
                className="inline-flex shrink-0 rounded-2xl p-3.5 shadow-xs"
                style={{ backgroundColor: `${category.accent}1f`, color: category.accent }}
              >
                <category.icon className="h-7 w-7" aria-hidden="true" />
              </span>
              <div>
                <span className="font-mono text-xs font-semibold uppercase tracking-wider text-muted">
                  Knowledge Domain
                </span>
                <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-ink">
                  {category.title}
                </h1>
              </div>
            </div>

            {/* Description */}
            <p className="mt-4 max-w-xl text-base leading-relaxed text-muted">
              {category.description}
            </p>

            {/* Telemetry Metric Badges */}
            <div className="mt-5 flex flex-wrap items-center gap-2.5 text-xs text-muted">
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-2/60 px-2.5 py-1 font-medium text-ink">
                <BookOpen className="h-3.5 w-3.5" style={{ color: category.accent }} />
                {activeTopics.length} {activeTopics.length === 1 ? 'topic' : 'topics'}
              </span>

              {stats.totalReadingTime > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-2/60 px-2.5 py-1 font-medium text-ink">
                  <Clock className="h-3.5 w-3.5 text-muted" />
                  ~{stats.totalReadingTime} min read
                </span>
              )}

              {stats.codeExamples > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-2/60 px-2.5 py-1 font-medium text-ink">
                  <Code2 className="h-3.5 w-3.5 text-muted" />
                  {stats.codeExamples} code {stats.codeExamples === 1 ? 'example' : 'examples'}
                </span>
              )}

              {favoritedCount > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-2/60 px-2.5 py-1 font-medium text-amber-500">
                  <Star className="h-3.5 w-3.5 fill-current" />
                  {favoritedCount} favorited
                </span>
              )}

              {bookmarkedCount > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface-2/60 px-2.5 py-1 font-medium text-accent">
                  <Bookmark className="h-3.5 w-3.5 fill-current" />
                  {bookmarkedCount} saved
                </span>
              )}
            </div>

            {/* Learning Progress Bar */}
            {activeTopics.length > 0 && (
              <div className="mt-5 max-w-md">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-muted flex items-center gap-1">
                    <CheckCircle2 className="h-3.5 w-3.5" style={{ color: category.accent }} />
                    Explored {viewedCount} of {activeTopics.length} topics
                  </span>
                  <span className="font-semibold text-ink">{progressPercent}%</span>
                </div>
                <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-surface-2">
                  <motion.div
                    initial={{ width: 0 }}
                    animate={{ width: `${progressPercent}%` }}
                    transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
                    className="h-full rounded-full"
                    style={{ backgroundColor: category.accent }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Subcategories Filter Chips */}
          <div className="mt-6 pt-5 border-t border-line">
            <div className="flex items-center gap-2 mb-2.5">
              <Sparkles className="h-3.5 w-3.5 text-muted" />
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-muted">
                Subtopics & Focus Areas
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onSelectSubcategory('all')}
                className={`rounded-lg px-3 py-1 font-mono text-xs font-medium transition ${
                  selectedSubcategory === 'all'
                    ? 'bg-ink text-canvas shadow-xs font-semibold'
                    : 'border border-line bg-surface hover:bg-surface-2 text-muted hover:text-ink'
                }`}
              >
                All ({taxonomy.totalCount})
              </button>
              {taxonomy.focusAreas.map((area) => {
                const isSelected = selectedSubcategory === area.key;
                return (
                  <button
                    key={area.key}
                    type="button"
                    onClick={() => onSelectSubcategory(area.key)}
                    className={`rounded-lg px-3 py-1 font-mono text-xs font-medium transition ${
                      isSelected
                        ? 'text-white shadow-xs font-semibold'
                        : 'border border-line bg-surface hover:bg-surface-2 text-muted hover:text-ink'
                    }`}
                    style={{
                      backgroundColor: isSelected ? category.accent : undefined,
                    }}
                  >
                    {area.label} ({area.count})
                  </button>
                );
              })}
            </div>

            {/* Quick Action CTAs */}
            {activeTopics.length > 0 && (
              <div className="mt-6 flex flex-wrap items-center gap-3">
                {nextTopic && (
                  <Link
                    to={`/notes/${nextTopic.meta.slug}`}
                    className="inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-soft transition hover:opacity-90 active:scale-98"
                    style={{ backgroundColor: category.accent }}
                  >
                    <span>{viewedCount === 0 ? 'Start Learning' : 'Continue Reading'}</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                )}

                {randomTopic && (
                  <Link
                    to={`/notes/${randomTopic.meta.slug}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-medium text-ink transition hover:bg-surface-2 active:scale-98"
                  >
                    <Shuffle className="h-3.5 w-3.5 text-muted" />
                    <span>Surprise Me</span>
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Bespoke Visual Canvas (5 columns) */}
        <div className="mt-6 min-h-[280px] lg:mt-0 lg:col-span-5 flex flex-col">
          <CategoryVisualDispatcher slug={category.slug} accent={category.accent} />
        </div>
      </div>
    </header>
  );
}
