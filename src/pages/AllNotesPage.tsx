import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowUpDown, FileSearch, LayoutGrid, List, Library, Search } from 'lucide-react';
import { PageHeader, EmptyState } from '@/components/ui/PageHeader';
import { TopicCard, TopicRow } from '@/components/notes/TopicCard';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { categories } from '@/data/categories';
import { libraryTopics } from '@/lib/contentRegistry';
import { useUserData } from '@/context/UserDataContext';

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
  const { isBookmarked, toggleBookmark } = useUserData();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [layout, setLayout] = useState<Layout>('grid');
  const [sort, setSort] = useState<SortKey>('alpha');

  const filtered = useMemo(() => {
    const lowerQuery = query.trim().toLowerCase();
    const matches = libraryTopics.filter((topic) => {
      const matchesCategory = category === 'all' || topic.meta.category === category;
      if (!matchesCategory) return false;
      if (!lowerQuery) return true;
      const haystack = [topic.meta.title, topic.meta.description, ...topic.meta.tags].join(' ').toLowerCase();
      return haystack.includes(lowerQuery);
    });
    return matches.sort((a, b) =>
      sort === 'alpha'
        ? a.meta.title.localeCompare(b.meta.title)
        : b.meta.createdAt.localeCompare(a.meta.createdAt),
    );
  }, [query, category, sort]);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        eyebrow="The library"
        title="All Notes"
        description="Every topic in your knowledge library, searchable and filterable."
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
        <select
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          aria-label="Filter by category"
          className="rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm font-medium text-ink shadow-soft outline-none transition focus:border-accent/50"
        >
          <option value="all">All categories</option>
          {categories.map((item) => (
            <option key={item.slug} value={item.slug}>
              {item.title}
            </option>
          ))}
        </select>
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
        {filtered.length} of {libraryTopics.length} {libraryTopics.length === 1 ? 'topic' : 'topics'}
      </p>

      {filtered.length === 0 ? (
        <EmptyState
          icon={FileSearch}
          title="No notes found"
          description="Nothing matches this search and category combination. Try a different term or clear the filters."
          action={
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setCategory('all');
              }}
              className="rounded-xl bg-accent px-4 py-2 text-sm font-medium text-canvas transition hover:opacity-90"
            >
              Clear filters
            </button>
          }
        />
      ) : layout === 'grid' ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((topic, index) => (
            <TopicCard
              key={topic.meta.slug}
              topic={topic}
              index={index}
              bookmarked={isBookmarked(topic.meta.slug)}
              onToggleBookmark={toggleBookmark}
            />
          ))}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((topic) => (
            <TopicRow key={topic.meta.slug} topic={topic} bookmarked={isBookmarked(topic.meta.slug)} onToggleBookmark={toggleBookmark} />
          ))}
        </div>
      )}
    </div>
  );
}
