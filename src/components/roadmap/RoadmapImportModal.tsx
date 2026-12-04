import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Circle,
  Columns,
  Eye,
  FileCode2,
  FileUp,
  Layers,
  ListChecks,
  Upload,
  X,
} from 'lucide-react';
import {
  formatRoadmapSectionNumber,
  insertSectionsAtAnchor,
  insertTopicsAtAnchor,
  mergeRoadmapSections,
  parseRoadmapMarkdown,
} from '@/lib/roadmap';
import type { Category } from '@/types/content';
import type {
  RoadmapAnchorPosition,
  RoadmapImportStrategy,
  RoadmapRequiredAnchor,
  RoadmapSection,
} from '@/types/roadmap';

export interface RoadmapImportModalProps {
  open: boolean;
  onClose: () => void;
  category: Category;
  existingSections: RoadmapSection[];
  /** When opened from a specific section's "Import Topics" action */
  initialDestinationSectionId?: string | null;
  onConfirmImport: (
    nextSections: RoadmapSection[],
    options?: { requiredAnchor?: RoadmapRequiredAnchor | null }
  ) => Promise<{
    ok: boolean;
    errorMessage: string | null;
    conflictDetected?: boolean;
  }>;
}

const PLACEHOLDER_MARKDOWN = `## Array Operations and Manipulation

- [ ] Array Reversal
- [ ] Left Rotation by One Element
- [ ] Right Rotation by One Element

Or paste checklist items directly without a heading:
- [ ] Juggling Algorithm
- [ ] Block Swap Algorithm`;

function parseAnchorValue(value: string): RoadmapAnchorPosition {
  if (value === '__start__') return { type: 'start' };
  if (value === '__end__') return { type: 'end' };
  if (value.startsWith('after:')) {
    return { type: 'after', anchorId: value.slice('after:'.length) };
  }
  return { type: 'end' };
}

export function RoadmapImportModal({
  open,
  onClose,
  category,
  existingSections,
  initialDestinationSectionId,
  onConfirmImport,
}: RoadmapImportModalProps) {
  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <RoadmapImportModalContent
          onClose={onClose}
          category={category}
          existingSections={existingSections}
          initialDestinationSectionId={initialDestinationSectionId}
          onConfirmImport={onConfirmImport}
        />
      )}
    </AnimatePresence>,
    document.body
  );
}

function RoadmapImportModalContent({
  onClose,
  category,
  existingSections,
  initialDestinationSectionId,
  onConfirmImport,
}: Omit<RoadmapImportModalProps, 'open'>) {
  const hasExisting = existingSections.length > 0;
  const [markdownInput, setMarkdownInput] = useState('');
  const [viewMode, setViewMode] = useState<'split' | 'input' | 'preview'>('split');
  const [strategy, setStrategy] = useState<RoadmapImportStrategy>(
    hasExisting ? 'merge' : 'replace'
  );
  const [sectionAnchorValue, setSectionAnchorValue] = useState<string>('__end__');
  const [destinationSectionId, setDestinationSectionId] = useState<string>(
    () =>
      initialDestinationSectionId &&
      existingSections.some((s) => s.id === initialDestinationSectionId)
        ? initialDestinationSectionId
        : (existingSections[0]?.id ?? '')
  );
  const [topicAnchorValue, setTopicAnchorValue] = useState<string>('__end__');
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      textareaRef.current?.focus();
    }, 40);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (
      initialDestinationSectionId &&
      existingSections.some((s) => s.id === initialDestinationSectionId)
    ) {
      setDestinationSectionId(initialDestinationSectionId);
    } else if (
      !existingSections.some((s) => s.id === destinationSectionId) &&
      existingSections[0]
    ) {
      setDestinationSectionId(existingSections[0].id);
    }
  }, [initialDestinationSectionId, existingSections, destinationSectionId]);

  useEffect(() => {
    // Reset topic anchor if destination section changes
    setTopicAnchorValue('__end__');
  }, [destinationSectionId]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isImporting) {
        e.preventDefault();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isImporting, onClose]);

  const parsed = useMemo(() => parseRoadmapMarkdown(markdownInput), [markdownInput]);

  // Topic-only import mode activates when parsed Markdown has no headings AND at least one existing section exists
  const isTopicOnlyImport = hasExisting && parsed.isTopicOnly;

  const destinationSection = useMemo(
    () => existingSections.find((s) => s.id === destinationSectionId) ?? existingSections[0],
    [existingSections, destinationSectionId]
  );

  const sectionAnchor = useMemo(
    () => parseAnchorValue(sectionAnchorValue),
    [sectionAnchorValue]
  );
  const topicAnchor = useMemo(
    () => parseAnchorValue(topicAnchorValue),
    [topicAnchorValue]
  );

  // Compute resulting structure preview
  const importOutcome = useMemo(() => {
    if (!parsed.isValid) return null;

    if (isTopicOnlyImport && destinationSection) {
      const res = insertTopicsAtAnchor(
        existingSections,
        destinationSection.id,
        parsed.topicOnlyItems,
        topicAnchor
      );
      return {
        kind: 'topics' as const,
        sections: res.sections,
        insertedTopicIds: new Set(res.insertedTopics.map((t) => t.id)),
        insertedSectionIds: new Set<string>(),
        skippedDuplicates: res.skippedDuplicates,
        duplicateSectionWarnings: [] as string[],
        missingAnchor: res.missingAnchor,
        addedSections: 0,
        addedTopics: res.insertedTopics.length,
        updatedTopics: 0,
        matchedTopics: res.skippedDuplicates.length,
      };
    }

    if (strategy === 'insert' && hasExisting) {
      const res = insertSectionsAtAnchor(existingSections, parsed.sections, sectionAnchor);
      return {
        kind: 'sections' as const,
        sections: res.sections,
        insertedSectionIds: new Set(parsed.sections.map((s) => s.id)),
        insertedTopicIds: new Set<string>(),
        skippedDuplicates: [] as string[],
        duplicateSectionWarnings: res.duplicateSectionWarnings,
        missingAnchor: res.missingAnchor,
        addedSections: res.insertedCount,
        addedTopics: res.insertedTopicCount,
        updatedTopics: 0,
        matchedTopics: 0,
      };
    }

    const merged = mergeRoadmapSections(existingSections, parsed.sections, strategy);
    const existingIds = new Set(existingSections.map((s) => s.id));
    return {
      kind: 'sections' as const,
      sections: merged.sections,
      insertedSectionIds: new Set(
        merged.sections.filter((s) => !existingIds.has(s.id)).map((s) => s.id)
      ),
      insertedTopicIds: new Set<string>(),
      skippedDuplicates: [] as string[],
      duplicateSectionWarnings: [] as string[],
      missingAnchor: false,
      addedSections: merged.addedSections,
      addedTopics: merged.addedTopics,
      updatedTopics: merged.updatedTopics,
      matchedTopics: merged.skippedDuplicates,
    };
  }, [
    parsed,
    isTopicOnlyImport,
    destinationSection,
    existingSections,
    topicAnchor,
    strategy,
    hasExisting,
    sectionAnchor,
  ]);

  const handleFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setMarkdownInput(reader.result);
        setSubmitError(null);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleConfirm = async () => {
    if (!parsed.isValid || !importOutcome || isImporting) return;
    if (!isTopicOnlyImport && hasExisting && strategy === 'replace' && !replaceConfirmed) return;
    if (importOutcome.missingAnchor) {
      setSubmitError('The selected insertion anchor is no longer available. Choose another destination.');
      return;
    }

    let requiredAnchor: RoadmapRequiredAnchor | null = null;
    if (isTopicOnlyImport && destinationSection) {
      if (topicAnchor.type === 'after') {
        const anchorTopic = destinationSection.topics.find((t) => t.id === topicAnchor.anchorId);
        requiredAnchor = {
          kind: 'topic',
          id: topicAnchor.anchorId,
          sectionId: destinationSection.id,
          label: anchorTopic?.title,
        };
      } else {
        requiredAnchor = {
          kind: 'section',
          id: destinationSection.id,
          label: destinationSection.title,
        };
      }
    } else if (strategy === 'insert' && sectionAnchor.type === 'after') {
      const anchorSec = existingSections.find((s) => s.id === sectionAnchor.anchorId);
      requiredAnchor = {
        kind: 'section',
        id: sectionAnchor.anchorId,
        label: anchorSec?.title,
      };
    }

    setIsImporting(true);
    setSubmitError(null);
    try {
      const res = await onConfirmImport(importOutcome.sections, { requiredAnchor });
      if (res.ok) {
        onClose();
      } else {
        setSubmitError(res.errorMessage || 'Failed to import roadmap.');
      }
    } catch (err) {
      setSubmitError(
        err instanceof Error ? err.message : 'An unexpected error occurred during import.'
      );
    } finally {
      setIsImporting(false);
    }
  };

  const canConfirm =
    parsed.isValid &&
    Boolean(importOutcome) &&
    !importOutcome?.missingAnchor &&
    !(isTopicOnlyImport && importOutcome?.addedTopics === 0) &&
    !isImporting &&
    (isTopicOnlyImport || !hasExisting || strategy !== 'replace' || replaceConfirmed);

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-ink/60 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="roadmap-import-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isImporting) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.97, y: 8 }}
        transition={{ duration: 0.16 }}
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-lift"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3.5 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
              style={{ backgroundColor: `${category.accent}1f`, color: category.accent }}
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="roadmap-import-modal-title"
                className="truncate text-sm font-bold text-ink sm:text-base"
              >
                {initialDestinationSectionId && destinationSection
                  ? `Import Topics into "${destinationSection.title}"`
                  : `Import Markdown Roadmap · ${category.title}`}
              </h2>
              <p className="truncate text-xs text-muted">
                Paste sections or standalone checklist items from ChatGPT, or upload a .md file.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* View Mode Switcher */}
            <div
              role="tablist"
              aria-label="Import view mode"
              className="flex items-center rounded-lg border border-line bg-canvas p-0.5 text-xs font-medium"
            >
              {(
                [
                  { mode: 'input', label: 'Markdown', Icon: FileCode2 },
                  { mode: 'split', label: 'Split', Icon: Columns, hideMobile: true },
                  { mode: 'preview', label: 'Preview', Icon: Eye },
                ] as const
              ).map((item) => {
                const isSelected = viewMode === item.mode;
                return (
                  <button
                    key={item.mode}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setViewMode(item.mode)}
                    className={`${'hideMobile' in item && item.hideMobile ? 'hidden md:inline-flex' : 'inline-flex'} items-center gap-1.5 rounded-md px-2.5 py-1 transition ${
                      isSelected
                        ? 'bg-surface text-ink shadow-xs font-semibold'
                        : 'text-muted hover:text-ink'
                    }`}
                  >
                    <item.Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={onClose}
              disabled={isImporting}
              className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
              aria-label="Close import modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Detection Summary Strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-canvas/50 px-4 py-2.5 text-xs sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            {isTopicOnlyImport ? (
              <span
                className="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-semibold"
                style={{
                  borderColor: `${category.accent}40`,
                  backgroundColor: `${category.accent}12`,
                  color: category.accent,
                }}
              >
                <ListChecks className="h-3.5 w-3.5" aria-hidden="true" />
                Topic-only list detected
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 font-medium text-ink">
                <Layers className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                <span className="tabular-nums">{parsed.stats.sectionCount}</span>{' '}
                {parsed.stats.sectionCount === 1 ? 'section' : 'sections'}
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 font-medium text-ink">
              <ListChecks className="h-3.5 w-3.5" style={{ color: category.accent }} aria-hidden="true" />
              <span className="tabular-nums">{parsed.stats.topicCount}</span>{' '}
              {parsed.stats.topicCount === 1 ? 'topic' : 'topics'}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 font-medium text-ink">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
              <span className="tabular-nums">{parsed.stats.completedCount}</span> completed
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 font-medium text-ink">
              <Circle className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
              <span className="tabular-nums">{parsed.stats.remainingCount}</span> incomplete
            </span>
            {parsed.warnings.length > 0 && (
              <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 font-medium text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                {parsed.warnings.length} {parsed.warnings.length === 1 ? 'warning' : 'warnings'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".md,.markdown,.txt"
              onChange={handleFileUpload}
              className="hidden"
              aria-label="Upload Markdown file"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink transition hover:bg-surface-2"
            >
              <FileUp className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
              Upload .md
            </button>
          </div>
        </div>

        {/* Main Split / Tabbed Body */}
        <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden md:grid-cols-2">
          {/* Input Pane */}
          <div
            className={`flex min-h-0 flex-col border-line ${
              viewMode === 'preview'
                ? 'hidden'
                : viewMode === 'input'
                  ? 'md:col-span-2'
                  : 'md:border-r'
            }`}
          >
            <div className="flex items-center justify-between border-b border-line/70 bg-surface-2/30 px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
              <span>Markdown Checklist Input</span>
              {markdownInput.trim() && (
                <button
                  type="button"
                  onClick={() => setMarkdownInput('')}
                  className="text-[11px] font-medium normal-case text-muted hover:text-ink"
                >
                  Clear
                </button>
              )}
            </div>
            <textarea
              ref={textareaRef}
              value={markdownInput}
              onChange={(e) => {
                setMarkdownInput(e.target.value);
                setSubmitError(null);
              }}
              placeholder={PLACEHOLDER_MARKDOWN}
              aria-label="Markdown roadmap input"
              spellCheck={false}
              className="scrollbar-thin min-h-[240px] flex-1 resize-none bg-surface p-4 font-mono text-xs leading-relaxed text-ink outline-none placeholder:text-muted/50 sm:text-[13px]"
            />
          </div>

          {/* Preview & Validation Pane */}
          <div
            className={`flex min-h-0 flex-col bg-canvas/30 ${
              viewMode === 'input'
                ? 'hidden'
                : viewMode === 'preview'
                  ? 'md:col-span-2'
                  : ''
            }`}
          >
            <div className="flex items-center justify-between border-b border-line/70 bg-surface-2/30 px-4 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
              <span>Import &amp; Resulting Order Preview</span>
              {importOutcome && hasExisting && (
                <span className="normal-case font-medium text-muted">
                  {isTopicOnlyImport
                    ? `+${importOutcome.addedTopics} topics into "${destinationSection?.title}"`
                    : strategy === 'replace'
                      ? `Replaces with ${parsed.stats.sectionCount} sections`
                      : strategy === 'insert'
                        ? `+${importOutcome.addedSections} sections inserted`
                        : `+${importOutcome.addedSections} sections · +${importOutcome.addedTopics} topics`}
                </span>
              )}
            </div>

            <div className="scrollbar-thin flex-1 space-y-4 overflow-y-auto p-4">
              {/* Errors */}
              {markdownInput.trim().length > 0 && parsed.errors.length > 0 && (
                <div className="rounded-xl border border-danger/30 bg-danger/10 p-3 text-xs text-danger">
                  <p className="font-semibold">Unable to parse roadmap</p>
                  <ul className="mt-1.5 list-disc space-y-1 pl-4">
                    {parsed.errors.map((err, i) => (
                      <li key={i}>{err.message}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Validation & Duplicate Warnings */}
              {(parsed.warnings.length > 0 ||
                (importOutcome &&
                  (importOutcome.skippedDuplicates.length > 0 ||
                    importOutcome.duplicateSectionWarnings.length > 0))) && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    Validation &amp; Duplicate Notes
                  </p>
                  <ul className="mt-1.5 max-h-32 list-disc space-y-1 overflow-y-auto pl-4">
                    {parsed.warnings.map((w, i) => (
                      <li key={`w-${i}`}>{w.message}</li>
                    ))}
                    {importOutcome?.duplicateSectionWarnings.map((msg, i) => (
                      <li key={`ds-${i}`}>{msg}</li>
                    ))}
                    {importOutcome && importOutcome.skippedDuplicates.length > 0 && (
                      <li>
                        Skipped {importOutcome.skippedDuplicates.length} duplicate{' '}
                        {importOutcome.skippedDuplicates.length === 1 ? 'topic' : 'topics'} already
                        in &ldquo;{destinationSection?.title}&rdquo;:{' '}
                        {importOutcome.skippedDuplicates.slice(0, 5).join(', ')}
                        {importOutcome.skippedDuplicates.length > 5 ? '…' : ''}
                      </li>
                    )}
                  </ul>
                </div>
              )}

              {/* Empty Preview Prompt */}
              {!markdownInput.trim() ? (
                <div className="flex h-full min-h-[200px] flex-col items-center justify-center rounded-xl border border-dashed border-line bg-surface/60 p-6 text-center">
                  <ListChecks className="mb-2.5 h-7 w-7 text-muted/60" aria-hidden="true" />
                  <p className="text-sm font-semibold text-ink">Live preview appears here</p>
                  <p className="mt-1 max-w-xs text-xs text-muted">
                    Paste headings (<code className="rounded bg-surface-2 px-1">## Section</code>)
                    for full sections, or paste checklist items directly (
                    <code className="rounded bg-surface-2 px-1">- [ ] Topic</code>) to insert into an
                    existing section.
                  </p>
                </div>
              ) : importOutcome && hasExisting && isTopicOnlyImport && destinationSection ? (
                /* Resulting Topic Order Preview inside Destination Section */
                <div className="rounded-xl border border-line bg-surface p-3.5">
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold text-ink sm:text-sm">
                      Resulting Order in &ldquo;{destinationSection.title}&rdquo;
                    </h4>
                    <span className="font-mono text-[11px] text-muted">
                      +
                      {importOutcome.addedTopics} new
                    </span>
                  </div>
                  {(() => {
                    const updatedDest = importOutcome.sections.find(
                      (s) => s.id === destinationSection.id
                    );
                    if (!updatedDest) return null;
                    return (
                      <ul className="space-y-1.5">
                        {updatedDest.topics.map((topic, idx) => {
                          const isNew = importOutcome.insertedTopicIds.has(topic.id);
                          return (
                            <li
                              key={topic.id}
                              className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-xs ${
                                isNew ? 'font-semibold text-ink' : 'text-muted'
                              }`}
                              style={
                                isNew ? { backgroundColor: `${category.accent}14` } : undefined
                              }
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <span className="font-mono text-[10px] text-muted tabular-nums">
                                  {formatRoadmapSectionNumber(idx + 1)}.
                                </span>
                                {topic.completed ? (
                                  <CheckCircle2
                                    className="h-3.5 w-3.5 shrink-0 text-emerald-500"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <Circle
                                    className="h-3.5 w-3.5 shrink-0 text-muted"
                                    aria-hidden="true"
                                  />
                                )}
                                <span className="truncate">{topic.title}</span>
                              </span>
                              {isNew && (
                                <span
                                  className="shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase"
                                  style={{
                                    backgroundColor: `${category.accent}24`,
                                    color: category.accent,
                                  }}
                                >
                                  New
                                </span>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    );
                  })()}
                </div>
              ) : importOutcome && hasExisting && strategy === 'insert' ? (
                /* Resulting Section Sequence Preview for Insert at Position */
                <div className="space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                    Resulting Section Sequence ({importOutcome.sections.length} total)
                  </p>
                  <div className="space-y-1.5">
                    {importOutcome.sections.map((sec, idx) => {
                      const isNew = importOutcome.insertedSectionIds.has(sec.id);
                      return (
                        <div
                          key={sec.id}
                          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
                            isNew
                              ? 'border-accent/50 bg-surface font-semibold text-ink shadow-xs'
                              : 'border-line bg-surface/70 text-muted'
                          }`}
                          style={
                            isNew
                              ? {
                                  borderColor: category.accent,
                                  backgroundColor: `${category.accent}10`,
                                }
                              : undefined
                          }
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <span
                              className="font-mono text-xs font-bold tabular-nums"
                              style={isNew ? { color: category.accent } : undefined}
                            >
                              {formatRoadmapSectionNumber(idx + 1)}.
                            </span>
                            <span className="truncate text-ink">{sec.title}</span>
                          </span>
                          <span className="flex shrink-0 items-center gap-2">
                            <span className="font-mono text-[11px] text-muted">
                              {sec.topics.length} {sec.topics.length === 1 ? 'topic' : 'topics'}
                            </span>
                            {isNew && (
                              <span
                                className="rounded-full px-1.5 py-0.5 font-mono text-[10px] font-bold uppercase"
                                style={{
                                  backgroundColor: `${category.accent}24`,
                                  color: category.accent,
                                }}
                              >
                                New
                              </span>
                            )}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                /* Standard Parsed Sections Preview */
                <div className="space-y-3">
                  {parsed.sections.map((section, sIdx) => (
                    <div
                      key={section.id}
                      className="rounded-xl border border-line bg-surface p-3.5"
                    >
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <h4 className="text-xs font-bold text-ink sm:text-sm">
                          <span className="mr-1.5 font-mono text-muted">
                            {formatRoadmapSectionNumber(sIdx + 1)}.
                          </span>
                          {section.title}
                        </h4>
                        <span className="rounded-full bg-surface-2 px-2 py-0.5 font-mono text-[11px] font-medium text-muted">
                          {section.topics.length}{' '}
                          {section.topics.length === 1 ? 'topic' : 'topics'}
                        </span>
                      </div>
                      {section.topics.length === 0 ? (
                        <p className="text-xs italic text-muted">No topics in this section.</p>
                      ) : (
                        <ul className="space-y-1.5">
                          {section.topics.map((topic) => (
                            <li
                              key={topic.id}
                              className="flex items-start gap-2 text-xs text-ink"
                            >
                              {topic.completed ? (
                                <CheckCircle2
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Circle
                                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted"
                                  aria-hidden="true"
                                />
                              )}
                              <span className={topic.completed ? 'text-muted' : 'text-ink'}>
                                {topic.title}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Strategy / Destination Controls & Footer */}
        <div className="space-y-3 border-t border-line bg-canvas/40 px-4 py-3.5 sm:px-6">
          {hasExisting && isTopicOnlyImport && destinationSection && (
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="topic-import-section"
                  className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted"
                >
                  Destination section
                </label>
                <select
                  id="topic-import-section"
                  value={destinationSection.id}
                  onChange={(e) => setDestinationSectionId(e.target.value)}
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink outline-none focus:border-accent"
                >
                  {existingSections.map((sec, idx) => (
                    <option key={sec.id} value={sec.id}>
                      {formatRoadmapSectionNumber(idx + 1)}. {sec.title} ({sec.topics.length})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label
                  htmlFor="topic-import-anchor"
                  className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-muted"
                >
                  Insert position
                </label>
                <select
                  id="topic-import-anchor"
                  value={topicAnchorValue}
                  onChange={(e) => setTopicAnchorValue(e.target.value)}
                  className="w-full rounded-xl border border-line bg-surface px-3 py-2 text-xs font-medium text-ink outline-none focus:border-accent"
                >
                  <option value="__start__">Beginning of section</option>
                  {destinationSection.topics.map((t, idx) => (
                    <option key={t.id} value={`after:${t.id}`}>
                      After {formatRoadmapSectionNumber(idx + 1)}. {t.title}
                    </option>
                  ))}
                  <option value="__end__">End of section</option>
                </select>
              </div>
            </div>
          )}

          {hasExisting && !isTopicOnlyImport && (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-ink">Import strategy:</span>
                {(
                  [
                    {
                      id: 'append',
                      label: 'Append to End',
                      desc: 'Keeps existing topics untouched, adds new items at the end',
                    },
                    {
                      id: 'merge',
                      label: 'Merge with Existing Roadmap',
                      desc: 'Matches sections & topics, preserves note links and progress',
                    },
                    {
                      id: 'insert',
                      label: 'Insert at Position',
                      desc: 'Inserts new sections at an exact anchor position',
                    },
                    {
                      id: 'replace',
                      label: 'Replace Entire Roadmap',
                      desc: 'Overwrites current roadmap structure',
                    },
                  ] as const
                ).map((opt) => {
                  const active = strategy === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setStrategy(opt.id);
                        if (opt.id !== 'replace') setReplaceConfirmed(false);
                      }}
                      title={opt.desc}
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                        active
                          ? opt.id === 'replace'
                            ? 'border-danger bg-danger/10 text-danger font-semibold'
                            : 'text-white font-semibold'
                          : 'border-line bg-surface text-muted hover:text-ink'
                      }`}
                      style={
                        active && opt.id !== 'replace'
                          ? { backgroundColor: category.accent, borderColor: category.accent }
                          : undefined
                      }
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              {strategy === 'insert' && (
                <div className="flex flex-wrap items-center gap-2.5">
                  <label
                    htmlFor="section-import-anchor"
                    className="flex items-center gap-1.5 text-xs font-semibold text-ink"
                  >
                    <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                    <span>Insert after:</span>
                  </label>
                  <select
                    id="section-import-anchor"
                    value={sectionAnchorValue}
                    onChange={(e) => setSectionAnchorValue(e.target.value)}
                    className="min-w-[240px] flex-1 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-medium text-ink outline-none focus:border-accent sm:max-w-md"
                  >
                    <option value="__start__">Beginning of Roadmap</option>
                    {existingSections.map((sec, idx) => (
                      <option key={sec.id} value={`after:${sec.id}`}>
                        {formatRoadmapSectionNumber(idx + 1)}. {sec.title}
                      </option>
                    ))}
                    <option value="__end__">End of Roadmap</option>
                  </select>
                </div>
              )}

              {strategy === 'replace' && (
                <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-danger/30 bg-danger/5 p-2.5 text-xs text-ink">
                  <input
                    type="checkbox"
                    checked={replaceConfirmed}
                    onChange={(e) => setReplaceConfirmed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded border-line accent-rose-600"
                  />
                  <span>
                    Confirm replacing the existing roadmap for <strong>{category.title}</strong>.
                    Existing roadmap sections and completion history will be replaced (actual notes remain untouched).
                  </span>
                </label>
              )}
            </div>
          )}

          {submitError && (
            <div
              role="alert"
              className="rounded-xl border border-danger/30 bg-danger/10 px-3 py-2 text-xs text-danger"
            >
              {submitError}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-muted">
              Supports <code className="rounded bg-surface-2 px-1">- [ ]</code>,{' '}
              <code className="rounded bg-surface-2 px-1">- [x]</code>, and{' '}
              <code className="rounded bg-surface-2 px-1">- [X]</code> checklist syntax.
            </p>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                disabled={isImporting}
                className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-muted transition hover:bg-surface-2 hover:text-ink"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirm}
                disabled={!canConfirm}
                className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold text-white shadow-soft transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
                style={{ backgroundColor: category.accent }}
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {isImporting ? 'Importing…' : 'Confirm Import'}
              </button>
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
