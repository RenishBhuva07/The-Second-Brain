import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { ArrowUpDown, FileSearch, Plus, Search, Sparkles } from 'lucide-react';
import { PageHeader, EmptyState } from '@/components/ui/PageHeader';
import { TopicCard, TopicRow } from '@/components/notes/TopicCard';
import { LearningStatusFilter } from '@/components/notes/LearningStatusFilter';
import { useLearningStatusFilter } from '@/hooks/useLearningStatusFilter';
import { getLearningStatusEmptyState } from '@/lib/learningStatus';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { CategoryDropdown } from '@/components/ui/CategoryDropdown';
import { useCategories } from '@/context/CategoryContext';
import { useNotes } from '@/context/NotesContext';
import { searchTopics } from '@/lib/search';
import { useUserData } from '@/context/UserDataContext';
import { useFavorites } from '@/context/FavoritesContext';
import { NoteEditorModal } from '@/components/notes/NoteEditorModal';
import { PageWatermarkBackground } from '@/components/layout/PageWatermarkBackground';

type Layout = 'grid' | 'list';
type SortKey = 'alpha' | 'recent';

const LAYOUT_OPTIONS = [
  { value: 'grid' as Layout, label: 'Grid' },
  { value: 'list' as Layout, label: 'List' },
];

const SORT_OPTIONS = [
  { value: 'alpha' as SortKey, label: 'A-Z' },
  { value: 'recent' as SortKey, label: 'Recent' },
];

export function AllNotesPage() {
  const { activeCategories } = useCategories();
  const { notes } = useNotes();
  const { isBookmarked, toggleBookmark } = useUserData();
  const { isFavorited, toggleFavorite } = useFavorites();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [layout, setLayout] = useState<Layout>('grid');
  const [sort, setSort] = useState<SortKey>('alpha');
  const [createModalOpen, setCreateModalOpen] = useState(false);

  useEffect(() => {
    document.title = 'All Notes · The Second Brain';
  }, []);

  const activeNotes = useMemo(() => notes.filter((n) => !n.meta.isArchived), [notes]);

  const filteredBeforeStatus = useMemo(() => {
    const trimmed = query.trim();
    const baseList = trimmed ? searchTopics(trimmed, activeNotes) : activeNotes;
    const matches = baseList.filter((topic) => {
      return category === 'all' || topic.meta.category === category;
    });
    return [...matches].sort((a, b) =>
      sort === 'alpha'
        ? a.meta.title.localeCompare(b.meta.title)
        : b.meta.createdAt.localeCompare(a.meta.createdAt),
    );
  }, [query, category, sort, activeNotes]);

  const {
    filterValue: learningStatus,
    setFilterValue: setLearningStatus,
    clearFilter: clearLearningStatus,
    options: learningStatusOptions,
    filteredTopics: filtered,
  } = useLearningStatusFilter(filteredBeforeStatus);

  return (
    <>
      <PageWatermarkBackground variant="library" />
      <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="The library"
        title="All Notes"
        description="Every topic in your knowledge library, searchable and filterable."
        actions={
          <motion.button
            type="button"
            onClick={() => setCreateModalOpen(true)}
            whileHover={{ scale: 1.04, y: -1 }}
            whileTap={{ scale: 0.96 }}
            className="group relative inline-flex items-center gap-2 overflow-hidden rounded-xl bg-gradient-to-r from-accent via-accent to-accent-2/90 px-4 py-2 text-xs font-semibold text-white shadow-soft ring-1 ring-white/20 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          >
            <div className="pointer-events-none absolute inset-0 rounded-xl shadow-[inset_0_1px_1px_rgba(255,255,255,0.4)]" />
            <Plus className="h-4 w-4 transition-transform duration-300 group-hover:rotate-90" />
            <span>Create Note</span>
            <Sparkles className="h-3 w-3 text-white/80 transition-transform duration-300 group-hover:scale-125" />
          </motion.button>
        }
      />

      <div className="mb-8 flex flex-col gap-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter by title, description or tag"
            aria-label="Filter notes"
            className="w-full rounded-xl border border-line bg-surface py-2.5 pl-10 pr-4 text-sm text-ink shadow-soft outline-none transition placeholder:text-muted focus:border-accent/50"
          />
        </div>
        <CategoryDropdown
          value={category}
          onChange={setCategory}
          categories={activeCategories}
          topics={notes}
        />
        <LearningStatusFilter
          value={learningStatus}
          options={learningStatusOptions}
          onChange={setLearningStatus}
        />
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1.5 text-xs text-muted" aria-hidden="true">
            <ArrowUpDown className="h-3.5 w-3.5" />
            Sort
          </span>
          <SegmentedControl label="Sort notes" options={SORT_OPTIONS} value={sort} onChange={setSort} />
          <SegmentedControl
            label="Layout"
            options={LAYOUT_OPTIONS}
            value={layout}
            onChange={setLayout}
          />
        </div>
      </div>

      <p className="mb-6 text-sm text-muted" aria-live="polite">
        {filtered.length} of {activeNotes.length} {activeNotes.length === 1 ? 'topic' : 'topics'}
      </p>

      {filtered.length === 0 ? (
        (() => {
          const hasOtherFilters = Boolean(query.trim()) || category !== 'all';
          const emptyCopy =
            learningStatus !== 'all'
              ? getLearningStatusEmptyState(learningStatus, hasOtherFilters)
              : {
                  title: 'No notes found',
                  description:
                    'Nothing matches this search and category combination. Try a different term or clear the filters.',
                };
          return (
            <EmptyState
              icon={FileSearch}
              title={emptyCopy.title}
              description={emptyCopy.description}
              action={
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {learningStatus !== 'all' && hasOtherFilters && (
                    <button
                      type="button"
                      onClick={clearLearningStatus}
                      className="rounded-xl border border-line bg-surface px-4 py-2 text-sm font-medium text-ink transition hover:bg-surface-2"
                    >
                      Clear status filter
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setCategory('all');
                      clearLearningStatus();
                    }}
                    className="rounded-xl bg-accent px-4 py-2 text-sm font-medium text-canvas transition hover:opacity-90"
                  >
                    {learningStatus !== 'all' && !hasOtherFilters ? 'Clear filter' : 'Clear filters'}
                  </button>
                </div>
              }
            />
          );
        })()
      ) : layout === 'grid' ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((topic, index) => (
            <TopicCard
              key={topic.meta.slug}
              topic={topic}
              index={index}
              bookmarked={isBookmarked(topic.meta.slug)}
              onToggleBookmark={toggleBookmark}
              favorited={isFavorited(topic.meta.slug)}
              onToggleFavorite={toggleFavorite}
              showReadingProgress
            />
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((topic) => (
            <TopicRow
              key={topic.meta.slug}
              topic={topic}
              bookmarked={isBookmarked(topic.meta.slug)}
              onToggleBookmark={toggleBookmark}
              favorited={isFavorited(topic.meta.slug)}
              onToggleFavorite={toggleFavorite}
            />
          ))}
        </div>
      )}

      <NoteEditorModal
        open={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
      />
      </div>
    </>
  );
}
