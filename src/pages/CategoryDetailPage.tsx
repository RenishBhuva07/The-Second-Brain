import { useCallback, useContext, useEffect, useId, useMemo, useState } from 'react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowRight, Layers, Map as MapIcon, Plus } from 'lucide-react';
import { Breadcrumbs, EmptyState } from '@/components/ui/PageHeader';
import { NeuralActionButton } from '@/components/ui/NeuralActionButton';
import { NoteEditorModal } from '@/components/notes/NoteEditorModal';
import { TopicCard } from '@/components/notes/TopicCard';
import { useCategories } from '@/context/CategoryContext';
import { useNotes } from '@/context/NotesContext';
import { useUserData } from '@/context/UserDataContext';
import { useFavorites } from '@/context/FavoritesContext';
import { RoadmapContext } from '@/context/RoadmapContext';
import { CategoryHero } from '@/components/categories/CategoryHero';
import { CategoryPageTabs, type CategoryPageTabId } from '@/components/categories/CategoryPageTabs';
import { LearningStatusFilter } from '@/components/notes/LearningStatusFilter';
import { useLearningStatusFilter } from '@/hooks/useLearningStatusFilter';
import { getLearningStatusEmptyState } from '@/lib/learningStatus';
import { CategoryArtwork } from '@/components/categories/artwork/CategoryArtwork';
import { NeuralRoadmapView } from '@/components/roadmap/NeuralRoadmapView';
import { NeuralReferencesEditor } from '@/components/neuralGoals/NeuralReferencesEditor';
import { calculateRoadmapStats } from '@/lib/roadmap';
import { buildCategoryTaxonomy, getRelatedCategories } from '@/lib/classification';
import type { Topic } from '@/types/content';

export function CategoryDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const baseId = useId();
  const { notes, getNotesForCategory } = useNotes();
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>('all');
  const [roadmapOrganizeDirty, setRoadmapOrganizeDirty] = useState(false);
  const [pendingTabSwitch, setPendingTabSwitch] = useState<CategoryPageTabId | null>(null);
  const { isBookmarked, toggleBookmark } = useUserData();
  const { isFavorited, toggleFavorite } = useFavorites();
  const roadmapCtx = useContext(RoadmapContext);
  const {
    activeCategories,
    isLoading: isCategoriesLoading,
    isHydrated: isCategoriesHydrated,
    getCategoryBySlug,
    getCategoryRecordBySlug,
    updateCategoryReferences,
  } = useCategories();
  const [createNoteOpen, setCreateNoteOpen] = useState(false);
  const category = slug ? getCategoryBySlug(slug) : undefined;
  const categoryRecord = slug ? getCategoryRecordBySlug(slug) : undefined;

  const rawTab = searchParams.get('tab');
  const activeTab: CategoryPageTabId =
    rawTab === 'roadmap' ? 'roadmap' : rawTab === 'references' ? 'references' : 'notes';

  const applyTabSwitch = useCallback(
    (nextTab: CategoryPageTabId) => {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (nextTab === 'roadmap' || nextTab === 'references') {
            next.set('tab', nextTab);
          } else {
            next.delete('tab');
          }
          return next;
        },
        { replace: false }
      );
    },
    [setSearchParams]
  );

  const handleSelectTab = useCallback(
    (nextTab: CategoryPageTabId) => {
      if (nextTab === activeTab) return;
      if (activeTab === 'roadmap' && roadmapOrganizeDirty) {
        setPendingTabSwitch(nextTab);
        return;
      }
      setPendingTabSwitch(null);
      applyTabSwitch(nextTab);
    },
    [activeTab, roadmapOrganizeDirty, applyTabSwitch]
  );

  const handleSelectSubcategory = useCallback(
    (subcategoryKey: string) => {
      setSelectedSubcategory(subcategoryKey);
      if (activeTab !== 'notes') {
        handleSelectTab('notes');
      }
    },
    [activeTab, handleSelectTab]
  );

  // Reset stale subtopic filter and organize warning when navigating between categories
  useEffect(() => {
    setSelectedSubcategory('all');
    setRoadmapOrganizeDirty(false);
    setPendingTabSwitch(null);
  }, [slug]);

  useEffect(() => {
    if (category) {
      document.title =
        activeTab === 'roadmap'
          ? `${category.title} · Neural Roadmap · The Second Brain`
          : activeTab === 'references'
          ? `${category.title} · Neural References · The Second Brain`
          : `${category.title} · The Second Brain`;
    }
  }, [category, activeTab]);

  const topics = useMemo(
    () => (category ? getNotesForCategory(category.slug) : []),
    [category, getNotesForCategory]
  );

  const taxonomy = useMemo(
    () => (category ? buildCategoryTaxonomy(category, topics) : null),
    [category, topics]
  );

  const effectiveSelectedSubcategory =
    selectedSubcategory === 'all' || (taxonomy && taxonomy.byKey.has(selectedSubcategory))
      ? selectedSubcategory
      : 'all';

  const baseTopicsForStatusFilter =
    effectiveSelectedSubcategory === 'all' || !taxonomy
      ? taxonomy?.allTopics ?? []
      : taxonomy.byKey.get(effectiveSelectedSubcategory)?.items ?? [];

  const {
    filterValue: learningStatus,
    setFilterValue: setLearningStatus,
    clearFilter: clearLearningStatus,
    options: learningStatusOptions,
    filteredTopics: learningFilteredTopics,
  } = useLearningStatusFilter(baseTopicsForStatusFilter);

  const relatedCategories = useMemo(
    () => (category ? getRelatedCategories(category, activeCategories, notes) : []),
    [category, activeCategories, notes]
  );

  const roadmap = category ? (roadmapCtx?.getRoadmap(category.slug) ?? null) : null;
  const roadmapTopicCount = useMemo(
    () => (roadmap ? calculateRoadmapStats(roadmap.sections).totalTopics : undefined),
    [roadmap]
  );

  if (!category && !categoryRecord && (isCategoriesLoading || !isCategoriesHydrated)) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center">
        <div className="h-6 w-6 animate-spin rounded-full border-2 border-accent border-t-transparent" />
      </div>
    );
  }

  if (categoryRecord && categoryRecord.status !== 'active') {
    return <Navigate to={`/neural-goals/${categoryRecord.id}`} replace />;
  }

  if (!category || !taxonomy) return <Navigate to="/404" replace />;

  const tabIds = {
    notes: `${baseId}-tab-notes`,
    roadmap: `${baseId}-tab-roadmap`,
    references: `${baseId}-tab-references`,
  };
  const panelIds = {
    notes: `${baseId}-panel-notes`,
    roadmap: `${baseId}-panel-roadmap`,
    references: `${baseId}-panel-references`,
  };

  const baseGroups =
    effectiveSelectedSubcategory === 'all'
      ? taxonomy.focusAreas
      : [taxonomy.byKey.get(effectiveSelectedSubcategory)!];

  const allowedSlugs =
    learningStatus === 'all'
      ? null
      : new Set(learningFilteredTopics.map((t) => t.meta.slug));

  const displayedGroups = !allowedSlugs
    ? baseGroups
    : baseGroups
        .map((group) => ({
          ...group,
          items: group.items.filter((item) => allowedSlugs.has(item.meta.slug)),
        }))
        .filter((group) => group.items.length > 0);

  return (
    <>
      <CategoryArtwork category={category.slug} variant="page" />
      <div className="relative z-10 mx-auto max-w-6xl pb-[calc(7rem+env(safe-area-inset-bottom))] sm:pb-[calc(8rem+env(safe-area-inset-bottom))]">
        <Breadcrumbs items={[{ label: 'Categories', to: '/categories' }, { label: category.title }]} />

      <CategoryHero
        category={category}
        topics={taxonomy.allTopics}
        taxonomy={taxonomy}
        selectedSubcategory={effectiveSelectedSubcategory}
        onSelectSubcategory={handleSelectSubcategory}
        onSelectStatusFilter={(status) => {
          setLearningStatus(status);
          if (activeTab !== 'notes') {
            handleSelectTab('notes');
          }
        }}
      />

      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <CategoryPageTabs
          activeTab={activeTab}
          onSelectTab={handleSelectTab}
          accent={category.accent}
          notesCount={taxonomy.totalCount}
          roadmapTopicCount={roadmapTopicCount}
          referencesCount={categoryRecord?.references.length ?? category.references.length}
          tabIds={tabIds}
          panelIds={panelIds}
        />
        {activeTab === 'notes' && taxonomy.totalCount > 0 && (
          <LearningStatusFilter
            value={learningStatus}
            options={learningStatusOptions}
            onChange={setLearningStatus}
          />
        )}
      </div>

      {pendingTabSwitch && activeTab === 'roadmap' && roadmapOrganizeDirty && (
        <div
          role="alertdialog"
          aria-label="Unsaved Organize Mode changes"
          className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-ink"
        >
          <span>
            You have unsaved structural changes in Organize Mode. Discard them and switch to All Notes?
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPendingTabSwitch(null)}
              className="rounded-lg border border-line bg-surface px-3 py-1 font-semibold text-ink hover:bg-surface-2"
            >
              Stay in Organize Mode
            </button>
            <button
              type="button"
              onClick={() => {
                const target = pendingTabSwitch;
                setPendingTabSwitch(null);
                setRoadmapOrganizeDirty(false);
                applyTabSwitch(target);
              }}
              className="rounded-lg bg-danger px-3 py-1 font-semibold text-white"
            >
              Discard &amp; Switch
            </button>
          </div>
        </div>
      )}

      {activeTab === 'notes' ? (
        <div
          id={panelIds.notes}
          role="tabpanel"
          aria-labelledby={tabIds.notes}
          tabIndex={0}
          className="focus-visible:outline-none"
        >
          {taxonomy.totalCount === 0 ? (
            <EmptyState
              icon={Layers}
              title="No topics here yet"
              description={`Start building your ${category.title} knowledge base by creating your first note or setting up a Neural Roadmap.`}
              action={
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <NeuralActionButton
                    variant="primary"
                    presentation="full"
                    icon={<Plus className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => setCreateNoteOpen(true)}
                  >
                    Create Note
                  </NeuralActionButton>
                  <NeuralActionButton
                    variant="neutral"
                    presentation="full"
                    icon={<MapIcon className="h-4 w-4" aria-hidden="true" />}
                    onClick={() => handleSelectTab('roadmap')}
                  >
                    Set Up Neural Roadmap
                  </NeuralActionButton>
                </div>
              }
            />
          ) : displayedGroups.length === 0 ? (
            (() => {
              const emptyCopy =
                learningStatus !== 'all'
                  ? getLearningStatusEmptyState(
                      learningStatus,
                      effectiveSelectedSubcategory !== 'all'
                    )
                  : {
                      title: 'No matching topics',
                      description: 'Try selecting a different subtopic or clearing the filter.',
                    };
              return (
                <EmptyState
                  icon={Layers}
                  title={emptyCopy.title}
                  description={emptyCopy.description}
                  action={
                    learningStatus !== 'all' ? (
                      <button
                        type="button"
                        onClick={clearLearningStatus}
                        className="rounded-xl bg-accent px-4 py-2 text-sm font-medium text-canvas transition hover:opacity-90"
                      >
                        Clear filter
                      </button>
                    ) : undefined
                  }
                />
              );
            })()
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

          {relatedCategories.length > 0 && (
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
          )}
        </div>
      ) : activeTab === 'roadmap' ? (
        <div
          id={panelIds.roadmap}
          role="tabpanel"
          aria-labelledby={tabIds.roadmap}
          tabIndex={0}
          className="focus-visible:outline-none"
        >
          <NeuralRoadmapView
            key={category.slug}
            category={category}
            onOrganizeDirtyChange={setRoadmapOrganizeDirty}
          />
        </div>
      ) : (
        <div
          id={panelIds.references}
          role="tabpanel"
          aria-labelledby={tabIds.references}
          tabIndex={0}
          className="focus-visible:outline-none"
        >
          <div className="rounded-2xl border border-line bg-surface p-5 shadow-soft sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-ink">Neural References</h2>
                <p className="mt-0.5 text-xs text-muted">
                  Curated external documentation, playlists, repositories, and courses for {category.title}.
                </p>
              </div>
            </div>
            <NeuralReferencesEditor
              references={categoryRecord?.references ?? category.references}
              onChange={async (nextRefs) => {
                if (categoryRecord) {
                  await updateCategoryReferences(categoryRecord.id, nextRefs);
                }
              }}
            />
          </div>
        </div>
      )}
      </div>
      <NoteEditorModal
        open={createNoteOpen}
        onClose={() => setCreateNoteOpen(false)}
        initialValues={{ category: category.slug }}
      />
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
            showReadingProgress
          />
        ))}
      </div>
    </section>
  );
}
