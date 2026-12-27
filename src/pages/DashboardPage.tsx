import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Compass,
  History,
  Moon,
  Search,
  Shuffle,
  Star,
  Sun,
  SunMedium,
  Sunset,
} from 'lucide-react';
import { KeyboardShortcut } from '@/components/ui/KeyboardShortcut';
import { CategoryBadge } from '@/components/ui/CategoryBadge';
import { TopicCard } from '@/components/notes/TopicCard';
import { useNotes } from '@/context/NotesContext';
import { useUserData } from '@/context/UserDataContext';
import { useFavorites } from '@/context/FavoritesContext';
import { useRevision } from '@/context/RevisionContext';
import { useSearch } from '@/context/SearchContext';
import { RevisionOverview } from '@/components/revision/RevisionOverview';
import { getCategory } from '@/data/categories';
import { NoteReadingProgress } from '@/components/notes/NoteReadingProgress';
import { LearningStatusBadges } from '@/components/ui/LearningStatusBadge';
import {
  DASHBOARD_CARD_SURFACE_CLASSES,
  DASHBOARD_GRID_CLASSES,
} from '@/components/dashboard/DashboardCardPrimitives';
import { formatRelativeTime } from '@/lib/format';
import { toLocalDateKey } from '@/lib/dateUtils';
import { calculateLibraryReadingStats } from '@/lib/readingProgress';
import { useCategoryReadingProgress } from '@/hooks/useCategoryReadingProgress';
import type { Topic } from '@/types/content';
import { MasteryHud } from '@/components/dashboard/MasteryHud';
import { TodaysFocus } from '@/components/dashboard/TodaysFocus';
import { LearningActivity } from '@/components/dashboard/LearningActivity';
import { AccessibleTooltip } from '@/components/dashboard/NeuralChronicle';
import { useLearningActivity } from '@/hooks/useLearningActivity';
import { NeuralKnowledgeGraph } from '@/components/dashboard/NeuralKnowledgeGraph';
import { ResumeHeroCard } from '@/components/dashboard/ResumeHeroCard';
import { RetentionQueue } from '@/components/dashboard/RetentionQueue';
import { CategoryMasteryList } from '@/components/dashboard/CategoryMasteryList';
import { NeuralGoalsDashboardCard } from '@/components/dashboard/NeuralGoalsDashboardCard';
import { NeuralConsciousnessBackground } from '@/components/dashboard/NeuralConsciousnessBackground';
import { NeuralPursuitFooter } from '@/components/dashboard/NeuralPursuitFooter';

interface GreetingFlowInfo {
  greeting: string;
  period: 'morning' | 'afternoon' | 'evening' | 'night';
  prompt: string;
}

function getUserName(): string {
  try {
    const stored = localStorage.getItem('second-brain.user-name');
    if (stored && stored.trim()) return stored.trim();
  } catch {
    // fallback to default
  }
  return 'Renish';
}

function getGreetingFlow(name: string = getUserName()): GreetingFlowInfo {
  const hour = new Date().getHours();
  // Morning: 5:00 AM - 11:59 AM
  if (hour >= 5 && hour < 12) {
    return {
      greeting: `Hi Good Morning, ${name}!`,
      period: 'morning',
      prompt: 'Every concept you understand becomes a part of your personal knowledge library.',
    };
  }
  // Afternoon: 12:00 PM - 4:59 PM
  if (hour >= 12 && hour < 17) {
    return {
      greeting: `Hi Good Afternoon, ${name}!`,
      period: 'afternoon',
      prompt: 'Keep your momentum going. Every concept you understand becomes a part of your personal knowledge library.',
    };
  }
  // Evening: 5:00 PM - 9:59 PM
  if (hour >= 17 && hour < 22) {
    return {
      greeting: `Hi Good Evening, ${name}!`,
      period: 'evening',
      prompt: 'Time to reflect and consolidate. Every concept you understand becomes a part of your personal knowledge library.',
    };
  }
  // Night / Late night: 10:00 PM - 4:59 AM
  return {
    greeting: `Hi Good Night, ${name}!`,
    period: 'night',
    prompt: 'Rest well and let your mind solidify what you learned today.',
  };
}

function todayLabel(): string {
  return new Date().toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
}

export function DashboardPage() {
  const navigate = useNavigate();
  const { notes, getNoteBySlug } = useNotes();
  const {
    bookmarks,
    recent,
    isBookmarked,
    toggleBookmark,
    readingProgress,
    isProgressLoading,
    progressSyncError,
    hasProgressFallback,
    retryProgressSync,
  } = useUserData();
  const { isFavorited, toggleFavorite } = useFavorites();
  const {
    overviewStats,
    dueRevisions,
    retentionMetrics,
    markAsRevised,
    getTopicRevisions,
    isNoteLearned,
  } = useRevision();
  const learningActivity = useLearningActivity();
  const { openSearch } = useSearch();

  const [greetingFlow, setGreetingFlow] = useState<GreetingFlowInfo>(() => getGreetingFlow());
  const [localDateKey, setLocalDateKey] = useState(() => toLocalDateKey(Date.now()));

  useEffect(() => {
    document.title = 'The Second Brain · Personal Knowledge Library';
  }, []);

  useEffect(() => {
    // Keep greeting flow and daily quote key updated across time/day boundaries
    const checkGreeting = () => {
      setGreetingFlow(getGreetingFlow());
      const nextDateKey = toLocalDateKey(Date.now());
      setLocalDateKey((prev) => (prev === nextDateKey ? prev : nextDateKey));
    };
    const interval = setInterval(checkGreeting, 60_000);
    return () => clearInterval(interval);
  }, []);

  const PeriodIcon =
    greetingFlow.period === 'morning'
      ? SunMedium
      : greetingFlow.period === 'afternoon'
        ? Sun
        : greetingFlow.period === 'evening'
          ? Sunset
          : Moon;

  const commaIdx = greetingFlow.greeting.indexOf(',');
  const greetingSalutation =
    commaIdx >= 0 ? greetingFlow.greeting.slice(0, commaIdx + 1) : greetingFlow.greeting;
  const greetingName =
    commaIdx >= 0 ? greetingFlow.greeting.slice(commaIdx + 1).trim() : '';

  // Memoized reading analytics across the library
  const readingStats = useMemo(() => {
    return calculateLibraryReadingStats(notes, readingProgress);
  }, [notes, readingProgress]);

  // Memoized category reading progress
  const categoryProgress = useCategoryReadingProgress();

  // Recent reading entries + any unfinished notes from user_reading_progress
  // so Continue Reading never loses unfinished notes when Recent is capped at 5.
  const continueLearning = useMemo(() => {
    const seenSlugs = new Set<string>();
    const entries: { topic: Topic; viewedAt: number; progress: number }[] = [];

    for (const entry of recent) {
      const topic = getNoteBySlug(entry.slug);
      if (topic) {
        seenSlugs.add(entry.slug);
        entries.push({
          topic,
          viewedAt: entry.viewedAt,
          progress: readingProgress[entry.slug] ?? 0,
        });
      }
    }

    const unfinishedFromProgress = Object.entries(readingProgress)
      .filter(([slug, prog]) => !seenSlugs.has(slug) && prog > 0 && prog < 0.9)
      .map(([slug, prog]) => {
        const topic = getNoteBySlug(slug);
        if (!topic) return null;
        return {
          topic,
          viewedAt: new Date(topic.meta.updatedAt || topic.meta.createdAt || 0).getTime(),
          progress: prog,
        };
      })
      .filter((entry): entry is { topic: Topic; viewedAt: number; progress: number } => entry !== null)
      .sort((a, b) => b.progress - a.progress || b.viewedAt - a.viewedAt);

    return [...entries, ...unfinishedFromProgress];
  }, [recent, readingProgress, getNoteBySlug]);

  // Primary topic for the Resume Hero Card:
  // Prefer the most recent unfinished topic, or simply the most recent topic, or a featured starter topic
  const primaryResumeEntry = useMemo(() => {
    if (continueLearning.length === 0) {
      const featured = notes.find((t) => t.meta.featured) ?? notes[0] ?? null;
      return featured
        ? {
            topic: featured,
            progress: readingProgress[featured.meta.slug] ?? 0,
            viewedAt: undefined,
          }
        : null;
    }

    const unfinished = continueLearning.find((e) => e.progress < 0.9);
    return unfinished ?? continueLearning[0];
  }, [continueLearning, readingProgress, notes]);

  // Secondary items for "Continue Reading" shelf (excluding the primary hero topic)
  const secondaryRecent = useMemo(() => {
    if (!primaryResumeEntry) return [];
    return continueLearning
      .filter((e) => e.topic.meta.slug !== primaryResumeEntry.topic.meta.slug)
      .slice(0, 2);
  }, [continueLearning, primaryResumeEntry]);

  // Recently added topics in the library
  const recentlyAdded = useMemo(() => {
    return [...notes]
      .sort((a, b) => b.meta.createdAt.localeCompare(a.meta.createdAt))
      .slice(0, 4);
  }, [notes]);

  // Pinned bookmarks
  const pinned = useMemo(() => {
    return bookmarks
      .map((slug) => getNoteBySlug(slug))
      .filter((topic): topic is Topic => topic !== undefined)
      .slice(0, 4);
  }, [bookmarks, getNoteBySlug]);

  // Quick random topic picker
  const handleRandomTopic = () => {
    if (notes.length === 0) return;
    const randomIndex = Math.floor(Math.random() * notes.length);
    const chosen = notes[randomIndex];
    navigate(`/notes/${chosen.meta.slug}`);
  };

  return (
    <>
      <NeuralConsciousnessBackground />
      <div className="relative z-10 mx-auto max-w-7xl pb-16">
      {/* Page Header */}
      <header className="mb-7 sm:mb-10">
        <div className="mb-2.5 flex items-center justify-between gap-4">
          <div className="min-w-0 text-xs font-semibold uppercase tracking-[0.16em] text-accent">
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] tracking-[0.12em] sm:inline-flex sm:text-xs sm:tracking-[0.16em]">
              <span className="whitespace-nowrap">{todayLabel()}</span>
              <span className="hidden h-1 w-1 rounded-full bg-accent/60 sm:inline-block" aria-hidden="true" />
              <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap font-semibold uppercase text-accent">
                <PeriodIcon className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
                <span>{greetingFlow.period} flow</span>
              </span>
            </span>
          </div>

          <AccessibleTooltip label="Neural Chronicle">
            <button
              type="button"
              onClick={() => navigate('/chronicle')}
              aria-label="Open Neural Chronicle"
              data-testid="dashboard-chronicle-button"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line bg-surface-2/40 text-muted transition hover:border-accent/40 hover:bg-surface-2 hover:text-ink focus:outline-hidden focus-visible:ring-2 focus-visible:ring-accent/60 sm:h-9 sm:w-9 cursor-pointer"
            >
              <History className="h-4 w-4 stroke-[1.75]" aria-hidden="true" />
            </button>
          </AccessibleTooltip>
        </div>

        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="min-w-0 flex-1 sm:[container-type:inline-size]">

          <h1 className="font-bold tracking-tight text-ink">
            {/* Mobile: preserved Option 4 Accent Signature two-line greeting */}
            <span className="flex flex-col gap-0.5 sm:hidden">
              <span className="font-sans text-[clamp(1.875rem,10.9vw_-_0.306rem,2.625rem)] font-bold leading-[1.1] tracking-tight text-ink">
                {greetingSalutation}
              </span>
              {greetingName && (
                <span className="break-words font-brand text-[clamp(2.375rem,12.73vw_-_0.171rem,3.25rem)] font-normal leading-[1.1] tracking-normal text-accent">
                  {greetingName}
                  {'\u2060'}
                  <span
                    className="ml-1.5 inline-block animate-wave select-none align-baseline font-sans text-[0.75em]"
                    role="img"
                    aria-label="Waving hand"
                  >
                    👋
                  </span>
                </span>
              )}
            </span>

            {/* Tablet, Laptop & Desktop: Cross-device Neural Accent Signature */}
            <span className="hidden sm:block sm:leading-[1.12]">
              <span className="font-sans text-[clamp(2.25rem,1.72rem_+_0.85vw_+_0.6cqi,3.25rem)] font-bold tracking-tight text-ink">
                {greetingSalutation}
              </span>
              {greetingName && (
                <>
                  {' '}
                  <span className="break-words font-brand text-[clamp(2.75rem,2.22rem_+_0.85vw_+_0.6cqi,3.75rem)] font-normal tracking-normal text-accent">
                    {greetingName}
                    {'\u2060'}
                    <span
                      className="ml-2 inline-block animate-wave select-none align-baseline font-sans text-[0.75em]"
                      role="img"
                      aria-label="Waving hand"
                    >
                      👋
                    </span>
                  </span>
                </>
              )}
            </span>
          </h1>

          <div className="mt-2.5 max-w-2xl text-base leading-relaxed text-muted">
            <span className="block space-y-1 text-sm leading-relaxed sm:space-y-0.5 sm:text-base">
              <span className="block font-medium text-ink">
                Your knowledge, beautifully organized.
              </span>
              <span className="block text-muted">
                {greetingFlow.prompt}
              </span>
            </span>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={openSearch}
              className="box-border inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-3.5 text-sm font-medium leading-none text-muted shadow-soft transition hover:border-accent/40 hover:text-ink"
            >
              <Search className="h-4 w-4 shrink-0 text-muted" aria-hidden="true" />
              <span>Search</span>
              <KeyboardShortcut keys={['mod', 'F']} className="hidden sm:inline-flex" />
            </button>

            <button
              type="button"
              onClick={handleRandomTopic}
              title="Jump to a random topic"
              className="box-border inline-flex h-10 items-center justify-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 text-sm font-medium leading-none text-ink shadow-soft transition hover:border-accent/40 hover:text-accent"
            >
              <Shuffle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">Surprise Note</span>
            </button>

            <Link
              to="/notes"
              className="box-border inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-transparent bg-accent px-4 text-sm font-semibold leading-none text-canvas shadow-soft transition hover:opacity-90 active:scale-95"
            >
              <span>Browse All</span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </Link>
          </div>
        </div>
        </div>
      </header>

      {/* Unified HUD Metrics */}
      <MasteryHud
        readingStats={readingStats}
        retentionMetrics={retentionMetrics}
        neuralStreak={learningActivity.neuralStreak}
        isStreakLoading={learningActivity.loading}
        totalBookmarks={bookmarks.length}
        totalRevisions={overviewStats.totalRevisions}
        isProgressLoading={isProgressLoading}
        progressSyncError={progressSyncError}
        hasProgressFallback={hasProgressFallback}
        onRetryProgressSync={() => void retryProgressSync()}
      />

      {/* Phase 1: Today's Focus */}
      <TodaysFocus />

      {/* 2-Column Command Center Layout */}
      <div className="mt-10 grid grid-cols-1 gap-8 lg:grid-cols-12">
        {/* Left / Primary Workstream (8 cols) */}
        <div className="space-y-10 lg:col-span-8">
          {/* 1. Resume Hero Card */}
          <section aria-label="Resume reading focus">
            <ResumeHeroCard
              topic={primaryResumeEntry?.topic ?? null}
              progress={primaryResumeEntry?.progress ?? 0}
              viewedAt={primaryResumeEntry?.viewedAt}
              bookmarked={
                primaryResumeEntry?.topic
                  ? isBookmarked(primaryResumeEntry.topic.meta.slug)
                  : false
              }
              onToggleBookmark={toggleBookmark}
              favorited={
                primaryResumeEntry?.topic
                  ? isFavorited(primaryResumeEntry.topic.meta.slug)
                  : false
              }
              onToggleFavorite={toggleFavorite}
              onMarkRevised={markAsRevised}
            />
          </section>

          {/* 2. Secondary Continue Reading */}
          {secondaryRecent.length > 0 && (
            <section aria-labelledby="continue-reading-heading">
              <div className="mb-5 flex items-center justify-between">
                <h3 id="continue-reading-heading" className="text-lg font-bold text-ink">
                  Continue Reading
                </h3>
                <Link
                  to="/recent"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
                >
                  Reading history
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className={DASHBOARD_GRID_CLASSES}>
                {secondaryRecent.map(({ topic, viewedAt, progress }, index) => {
                  const category = getCategory(topic.meta.category);
                  const isLearned = isNoteLearned(topic.id || topic.meta.slug);
                  const revisionInfo = getTopicRevisions(topic.meta.slug);
                  const rowStart = Math.floor(index / 2) * 2;
                  const rowHasLearned = secondaryRecent
                    .slice(rowStart, rowStart + 2)
                    .some((entry) => isNoteLearned(entry.topic.id || entry.topic.meta.slug));

                  return (
                    <Link
                      key={topic.meta.slug}
                      to={`/notes/${topic.meta.slug}`}
                      className={DASHBOARD_CARD_SURFACE_CLASSES}
                    >
                      <div className="relative z-10 flex-1">
                        <div>
                          <CategoryBadge category={topic.meta.category} />
                        </div>

                        {isLearned ? (
                          <div className="mt-3">
                            <LearningStatusBadges
                              isLearned={isLearned}
                              revisionCount={revisionInfo.revisionCount}
                            />
                          </div>
                        ) : rowHasLearned ? (
                          <div className="mt-3 hidden h-6 sm:block" aria-hidden="true" />
                        ) : null}

                        <h4 className="mt-3.5 text-base font-semibold leading-snug text-ink transition-colors group-hover:text-accent">
                          {topic.meta.title}
                        </h4>
                        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-muted sm:text-sm">
                          {topic.meta.description}
                        </p>
                      </div>

                      <div className="relative z-10 mt-auto pt-4">
                        <NoteReadingProgress
                          progress={progress}
                          accentColor={category?.accent ?? '#8067F5'}
                          className="border-t border-line/70 pt-4"
                        />
                        <p className="mt-2.5 text-[11px] text-muted sm:text-xs">
                          Viewed {formatRelativeTime(viewedAt)}
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </section>
          )}

          {/* 3. Revision Tracker Overview */}
          <section aria-label="Revision mastery overview">
            <RevisionOverview stats={overviewStats} />
          </section>

          {/* Phase 2: Learning Activity Heatmap */}
          <LearningActivity activity={learningActivity} />

          {/* 4. Recently Added Topics */}
          <section aria-labelledby="recently-added-heading">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h3 id="recently-added-heading" className="text-xl font-bold text-ink">
                  Recently Added Notes
                </h3>
                <p className="text-xs text-muted">Latest concepts and technical write-ups</p>
              </div>
              <Link
                to="/notes"
                className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
              >
                All notes
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>

            <div className={DASHBOARD_GRID_CLASSES}>
              {recentlyAdded.map((topic, index) => {
                const rowStart = Math.floor(index / 2) * 2;
                const rowHasLearned = recentlyAdded
                  .slice(rowStart, rowStart + 2)
                  .some((item) => isNoteLearned(item.id || item.meta.slug));

                return (
                  <TopicCard
                    key={topic.meta.slug}
                    topic={topic}
                    index={index}
                    bookmarked={isBookmarked(topic.meta.slug)}
                    onToggleBookmark={toggleBookmark}
                    favorited={isFavorited(topic.meta.slug)}
                    onToggleFavorite={toggleFavorite}
                    dashboardLayout
                    reserveStatusSpace={rowHasLearned}
                  />
                );
              })}
            </div>
          </section>
        </div>

        {/* Right / Secondary Rail (4 cols) */}
        <div className="space-y-8 lg:col-span-4">
          {/* 1. Daily Spaced Repetition Queue */}
          <RetentionQueue dueItems={dueRevisions} onMarkRevised={markAsRevised} />

          {/* 2. Category Progress */}
          <CategoryMasteryList
            categoryProgress={categoryProgress}
            isLoading={isProgressLoading}
            syncError={progressSyncError}
            hasFallback={hasProgressFallback}
            onRetrySync={() => void retryProgressSync()}
          />

          {/* 3. Neural Goals */}
          <NeuralGoalsDashboardCard />

          {/* 3. Pinned / Bookmarked Quick Access */}
          {pinned.length > 0 && (
            <div className="rounded-3xl border border-warning/30 bg-warning/[0.04] p-6 shadow-soft">
              <div className="mb-4 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Star className="h-4 w-4 text-warning" />
                  <h3 className="font-bold text-ink text-sm">Pinned Notes</h3>
                </div>
                <Link
                  to="/bookmarks"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-accent hover:underline"
                >
                  View all
                  <ArrowUpRight className="h-3 w-3" />
                </Link>
              </div>

              <div className="space-y-2.5">
                {pinned.map((topic) => (
                  <Link
                    key={topic.meta.slug}
                    to={`/notes/${topic.meta.slug}`}
                    className="group flex items-center gap-2.5 rounded-xl border border-line bg-surface p-3 transition hover:border-accent/40 hover:shadow-soft"
                  >
                    <Bookmark className="h-4 w-4 shrink-0 text-warning" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-ink group-hover:text-accent transition-colors">
                        {topic.meta.title}
                      </p>
                      <p className="truncate text-[11px] text-muted">{topic.meta.readingTime} min read</p>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {/* 4. Quick Second Brain Explorer Card */}
          <div className="rounded-3xl border border-line bg-surface p-6 shadow-soft text-center">
            <div className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-2xl bg-accent/10 text-accent">
              <Compass className="h-5 w-5" />
            </div>
            <h4 className="font-bold text-sm text-ink">Serendipitous Discovery</h4>
            <p className="mt-1 text-xs text-muted leading-relaxed">
              Strengthen associative thinking by exploring a random concept from the library.
            </p>
            <button
              type="button"
              onClick={handleRandomTopic}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface-2 px-3.5 py-2 text-xs font-semibold text-ink transition hover:border-accent hover:text-accent active:scale-95"
            >
              <Shuffle className="h-3.5 w-3.5" />
              <span>Explore Random Concept</span>
            </button>
          </div>
        </div>
      </div>

      {/* Phase 3: Neural Knowledge Graph Preview */}
      <NeuralKnowledgeGraph />

      {/* Editorial motivational conclusion */}
      <NeuralPursuitFooter dateKey={localDateKey} />
      </div>
    </>
  );
}
