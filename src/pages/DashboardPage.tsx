import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, BookOpen, Bookmark, FolderTree, Library, Sparkles, Star } from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { TopicCard } from '@/components/notes/TopicCard';
import { categories } from '@/data/categories';
import { getTopicsForCategory, getRecentlyAddedTopics, libraryStats, libraryTopics } from '@/lib/contentRegistry';
import { useUserData } from '@/context/UserDataContext';
import { useRevision } from '@/context/RevisionContext';
import { useSearch } from '@/context/SearchContext';
import { RevisionOverview } from '@/components/revision/RevisionOverview';
import { formatRelativeTime } from '@/lib/format';
import { getReadingProgress } from '@/lib/readingProgress';
import type { Topic } from '@/types/content';

const allTopicsBySlug = new Map(libraryTopics.map((topic) => [topic.meta.slug, topic]));

const QUICK_LINKS = [
  { to: '/notes', label: 'Browse all notes', icon: Library },
  { to: '/categories', label: 'Explore categories', icon: FolderTree },
  { to: '/bookmarks', label: 'View bookmarks', icon: Bookmark },
];

function todayLabel(): string {
  return new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
}

export function DashboardPage() {
  const { bookmarks, recent, isBookmarked, toggleBookmark } = useUserData();
  const { overviewStats } = useRevision();
  const { openSearch } = useSearch();

  const stats = [
    { label: 'Topics', value: libraryStats.topics, icon: BookOpen },
    { label: 'Categories', value: libraryStats.categories, icon: FolderTree },
    { label: 'Code examples', value: libraryStats.codeExamples, icon: Sparkles },
    { label: 'Bookmarked', value: bookmarks.length, icon: Bookmark },
  ];

  const continueLearning = recent
    .map((entry) => {
      const topic = allTopicsBySlug.get(entry.slug);
      return topic ? { topic, viewedAt: entry.viewedAt, progress: getReadingProgress()[entry.slug] ?? 0 } : null;
    })
    .filter((entry): entry is { topic: Topic; viewedAt: number; progress: number } => entry !== null)
    .slice(0, 3);

  const recentlyAdded = getRecentlyAddedTopics(4);
  const pinned = bookmarks
    .map((slug) => allTopicsBySlug.get(slug))
    .filter((topic): topic is Topic => topic !== undefined)
    .slice(0, 3);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow={todayLabel()}
        title="Your knowledge, beautifully organized."
        description="Every concept you understand becomes a part of your personal knowledge library."
        actions={
          <>
            <button
              type="button"
              onClick={openSearch}
              className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm font-medium text-muted shadow-soft transition hover:border-accent/40 hover:text-ink"
            >
              Search the library
            </button>
            <Link
              to="/notes"
              className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-medium text-canvas shadow-soft transition hover:opacity-90"
            >
              All notes
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </>
        }
      />

      <section aria-label="Library statistics" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-2xl border border-line bg-surface p-5 shadow-soft">
            <stat.icon className="mb-3 h-5 w-5 text-accent" aria-hidden="true" />
            <p className="text-3xl font-bold tracking-tight text-ink">{stat.value}</p>
            <p className="mt-1 text-sm text-muted">{stat.label}</p>
          </div>
        ))}
      </section>

      {continueLearning.length > 0 && (
        <section aria-labelledby="continue-learning" className="mt-12">
          <div className="mb-5 flex items-center justify-between">
            <h2 id="continue-learning" className="text-xl font-bold text-ink">
              Continue learning
            </h2>
            <Link to="/recent" className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline">
              View history
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {continueLearning.map(({ topic, viewedAt, progress }) => (
              <Link
                key={topic.meta.slug}
                to={`/notes/${topic.meta.slug}`}
                className="group rounded-2xl border border-line bg-surface p-5 shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">
                  {categories.find((category) => category.slug === topic.meta.category)?.title}
                </p>
                <p className="mt-2 font-semibold text-ink transition-colors group-hover:text-accent">{topic.meta.title}</p>
                <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted">{topic.meta.description}</p>
                <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-surface-2">
                  <div className="h-full rounded-full bg-accent" style={{ width: `${Math.round(progress * 100)}%` }} />
                </div>
                <p className="mt-2 text-xs text-muted">
                  {Math.round(progress * 100)}% read · Last viewed {formatRelativeTime(viewedAt)}
                </p>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Revision Tracker Overview */}
      <RevisionOverview stats={overviewStats} />

      <section aria-labelledby="technology-categories" className="mt-12">
        <div className="mb-5 flex items-center justify-between">
          <h2 id="technology-categories" className="text-xl font-bold text-ink">
            Technology categories
          </h2>
          <Link to="/categories" className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline">
            All categories
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {categories.map((category) => {
            const count = getTopicsForCategory(category.slug).length;
            return (
              <Link
                key={category.slug}
                to={`/categories/${category.slug}`}
                className="group rounded-2xl border border-line bg-surface p-5 shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift"
              >
                <span
                  className="mb-4 inline-flex rounded-xl p-2.5"
                  style={{ backgroundColor: `${category.accent}1f`, color: category.accent }}
                >
                  <category.icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <p className="font-semibold text-ink transition-colors group-hover:text-accent">{category.title}</p>
                <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted">{category.description}</p>
                <p className="mt-3 text-xs font-medium text-muted">
                  {count} {count === 1 ? 'topic' : 'topics'}
                </p>
              </Link>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="recently-added" className="mt-12">
        <h2 id="recently-added" className="mb-5 text-xl font-bold text-ink">
          Recently added
        </h2>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {recentlyAdded.map((topic, index) => (
            <TopicCard
              key={topic.meta.slug}
              topic={topic}
              index={index}
              bookmarked={isBookmarked(topic.meta.slug)}
              onToggleBookmark={toggleBookmark}
            />
          ))}
        </div>
      </section>

      {pinned.length > 0 && (
        <section aria-labelledby="pinned-knowledge" className="mt-12 mb-4">
          <div className="mb-5 flex items-center justify-between">
            <h2 id="pinned-knowledge" className="flex items-center gap-2 text-xl font-bold text-ink">
              <Star className="h-5 w-5 text-warning" aria-hidden="true" />
              Pinned knowledge
            </h2>
            <Link to="/bookmarks" className="inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline">
              All bookmarks
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {pinned.map((topic) => (
              <Link
                key={topic.meta.slug}
                to={`/notes/${topic.meta.slug}`}
                className="group rounded-2xl border border-warning/30 bg-warning/[0.06] p-5 shadow-soft transition hover:-translate-y-0.5 hover:shadow-lift"
              >
                <Bookmark className="mb-3 h-4 w-4 text-warning" aria-hidden="true" />
                <p className="font-semibold text-ink transition-colors group-hover:text-accent">{topic.meta.title}</p>
                <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted">{topic.meta.description}</p>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

