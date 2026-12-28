import { useEffect, useMemo, useRef, useState, type ClipboardEvent } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Bold,
  Brain,
  ChevronDown,
  ChevronRight,
  Code,
  ExternalLink,
  Eye,
  FileCode2,
  FileText,
  GitCompareArrows,
  Italic,
  List,
  Pencil,
  Plus,
  Table,
  Trash2,
} from 'lucide-react';
import { LeetCodeIcon } from '@/components/icons/LeetCodeIcon';
import { SegmentedControl, type SegmentOption } from '@/components/ui/SegmentedControl';
import { NeuralIQMarkdown } from '@/components/notes/NeuralIQModal';
import {
  NeuralDiffEditorSurface,
  NeuralDiffToolbar,
  NeuralDiffView,
  type ScrollToLineRequest,
} from '@/components/neuralDiff';
import { useNeuralDiff } from '@/hooks/useNeuralDiff';
import { computeNeuralDiff } from '@/lib/neuralDiff';
import { applyMarkdownFormat, type MarkdownFormatAction } from '@/lib/editorHistory';
import {
  createEmptyChallengeDraft,
  hasNeuralIQContent,
  NEURAL_IQ_TEMPLATE,
  normalizeNeuralIQ,
  parseLeetCodeUrl,
  type NeuralChallengeDraft,
  type NeuralChallengeDraftError,
} from '@/lib/neuralChallenges';
import type { NeuralChallenge, NeuralChallengeDifficulty } from '@/types/content';

export interface NeuralChallengesEditorProps {
  drafts: NeuralChallengeDraft[];
  onChange: (nextDrafts: NeuralChallengeDraft[]) => void;
  errorsById: Record<string, NeuralChallengeDraftError>;
  showValidationErrors: boolean;
  baselineChallenges?: NeuralChallenge[];
  baselineResetNonce?: number;
}

const NEURAL_IQ_PLACEHOLDER =
  'Capture your solution decision points, algorithm selection, operation steps, complexity analysis and reusable problem-solving patterns...';

const DIFFICULTY_SEGMENT_OPTIONS: SegmentOption<NeuralChallengeDifficulty>[] = [
  {
    value: 'easy',
    label: 'Easy',
    activeClassName:
      'border border-emerald-500/45 bg-emerald-500/15 shadow-sm dark:border-emerald-400/45 dark:bg-emerald-500/20',
    activeTextClassName:
      'text-emerald-700 dark:text-emerald-300 font-semibold',
  },
  {
    value: 'medium',
    label: 'Medium',
    activeClassName:
      'border border-amber-500/45 bg-amber-500/15 shadow-sm dark:border-amber-400/45 dark:bg-amber-500/20',
    activeTextClassName:
      'text-amber-700 dark:text-amber-300 font-semibold',
  },
  {
    value: 'hard',
    label: 'Hard',
    activeClassName:
      'border border-rose-500/45 bg-rose-500/15 shadow-sm dark:border-rose-400/45 dark:bg-rose-500/20',
    activeTextClassName:
      'text-rose-700 dark:text-rose-300 font-semibold',
  },
];

function ChallengeNeuralIQSubsection({
  challengeId,
  challengeIndex,
  value,
  baselineValue,
  onChangeValue,
}: {
  challengeId: string;
  challengeIndex: number;
  value: string;
  baselineValue: string | null;
  onChangeValue: (nextValue: string) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [mode, setMode] = useState<'edit' | 'preview' | 'changes'>('edit');
  const [showTemplateConfirm, setShowTemplateConfirm] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [scrollToLineRequest, setScrollToLineRequest] = useState<ScrollToLineRequest | null>(null);
  const [changesScrollNonce, setChangesScrollNonce] = useState(0);

  const hasContent = hasNeuralIQContent(value);
  const hasBaseline = baselineValue !== null && hasNeuralIQContent(baselineValue);
  const normalizedPreview = useMemo(() => normalizeNeuralIQ(value) ?? '', [value]);

  const neuralDiff = useNeuralDiff({
    initialBaseline: baselineValue,
    draft: value,
    hasBaseline,
    sessionKey: challengeId,
  });

  const previewDiffContext = useMemo(() => {
    if (!neuralDiff.isHighlightingActive) return undefined;
    const previewDiff =
      normalizedPreview === value
        ? neuralDiff.diff
        : computeNeuralDiff(neuralDiff.baseline, normalizedPreview, {
            hasBaseline: neuralDiff.hasBaseline,
          });
    if (!previewDiff.summary.hasChanges) return undefined;
    return {
      enabled: true,
      diff: previewDiff,
    };
  }, [
    neuralDiff.isHighlightingActive,
    neuralDiff.diff,
    neuralDiff.baseline,
    neuralDiff.hasBaseline,
    normalizedPreview,
    value,
  ]);

  const navigateChange = (dir: 'prev' | 'next') => {
    const group =
      dir === 'prev' ? neuralDiff.goToPreviousChange() : neuralDiff.goToNextChange();
    if (!group) return;
    setScrollToLineRequest((prev) => ({
      lineIndex: group.startDraftLine,
      changeGroupId: group.id,
      nonce: (prev?.nonce ?? 0) + 1,
    }));
    setChangesScrollNonce((n) => n + 1);
  };

  const applyFormat = (action: MarkdownFormatAction) => {
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? value.length;
    const end = textarea?.selectionEnd ?? value.length;
    const snapshot = applyMarkdownFormat(value, start, end, action);
    onChangeValue(snapshot.content);

    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (!el) return;
        el.focus({ preventScroll: true });
        el.setSelectionRange(snapshot.selectionStart, snapshot.selectionEnd);
      });
    }
  };

  const applyTemplate = (strategy: 'replace' | 'append') => {
    const nextValue =
      strategy === 'append' && value.trim().length > 0
        ? `${value.trimEnd()}\n\n${NEURAL_IQ_TEMPLATE}`
        : NEURAL_IQ_TEMPLATE;
    onChangeValue(nextValue);
    setShowTemplateConfirm(false);
    setMode('edit');
    setExpanded(true);

    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        textareaRef.current?.focus({ preventScroll: true });
      });
    }
  };

  const handleTemplateClick = () => {
    if (hasContent) {
      setShowTemplateConfirm((prev) => !prev);
      return;
    }
    applyTemplate('replace');
  };

  return (
    <div
      data-testid={`challenge-neural-iq-editor-${challengeIndex}`}
      className="mt-3 rounded-xl border border-line/80 bg-surface/65 p-3"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex cursor-pointer items-center gap-1.5 text-left"
            aria-expanded={expanded}
          >
            <Brain
              className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400"
              aria-hidden="true"
            />
            <span className="text-xs font-semibold tracking-tight text-ink">
              Neural IQ
            </span>
            {hasContent && (
              <span className="rounded-full bg-amber-500/12 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                Saved
              </span>
            )}
            {expanded ? (
              <ChevronDown className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
            )}
          </button>
          <p className="mt-0.5 text-[11px] text-muted">
            Capture the thinking behind your solution.
          </p>
        </div>

        {expanded && (
          <div
            role="tablist"
            aria-label={`Challenge ${challengeIndex + 1} Neural IQ editor mode`}
            className="inline-flex shrink-0 items-center rounded-lg border border-line bg-canvas p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'edit'}
              onClick={() => setMode('edit')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                mode === 'edit'
                  ? 'bg-surface text-ink shadow-sm'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <Pencil className="h-3 w-3" aria-hidden="true" />
              Edit
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'preview'}
              onClick={() => setMode('preview')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                mode === 'preview'
                  ? 'bg-surface text-ink shadow-sm'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <Eye className="h-3 w-3" aria-hidden="true" />
              Preview
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'changes'}
              onClick={() => setMode('changes')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium transition ${
                mode === 'changes'
                  ? 'bg-surface text-ink shadow-sm'
                  : 'text-muted hover:text-ink'
              }`}
            >
              <GitCompareArrows className="h-3 w-3" aria-hidden="true" />
              Changes
              {neuralDiff.hasBaseline && neuralDiff.summary.totalChangeGroups > 0 && (
                <span className="rounded-full bg-accent/15 px-1 font-mono text-[9px] font-bold text-accent">
                  {neuralDiff.summary.totalChangeGroups}
                </span>
              )}
            </button>
          </div>
        )}
      </div>

      {expanded && (
        <div className="mt-3 border-t border-line/60 pt-3">
          {neuralDiff.hasBaseline && mode !== 'changes' && (
            <NeuralDiffToolbar
              hasBaseline={neuralDiff.hasBaseline}
              summary={neuralDiff.summary}
              highlightEnabled={neuralDiff.highlightEnabled}
              onToggleHighlight={neuralDiff.toggleHighlight}
              activeChangeIndex={neuralDiff.activeChangeIndex}
              onPreviousChange={() => navigateChange('prev')}
              onNextChange={() => navigateChange('next')}
              onOpenChangesView={() => setMode('changes')}
              compact
              className="mb-2.5 rounded-lg border"
            />
          )}

          {mode === 'edit' ? (
            <>
              {/* Compact Markdown Formatting Toolbar */}
              <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyFormat('h2')}
                    title="Insert H2 heading"
                    aria-label="Heading 2"
                    className="rounded-md border border-line bg-surface px-1.5 py-1 font-mono text-[11px] text-muted transition hover:text-ink"
                  >
                    H2
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyFormat('h3')}
                    title="Insert H3 heading"
                    aria-label="Heading 3"
                    className="rounded-md border border-line bg-surface px-1.5 py-1 font-mono text-[11px] text-muted transition hover:text-ink"
                  >
                    H3
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyFormat('bold')}
                    title="Bold"
                    aria-label="Bold"
                    className="rounded-md border border-line bg-surface p-1 text-muted transition hover:text-ink"
                  >
                    <Bold className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyFormat('italic')}
                    title="Italic"
                    aria-label="Italic"
                    className="rounded-md border border-line bg-surface p-1 text-muted transition hover:text-ink"
                  >
                    <Italic className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyFormat('list')}
                    title="List"
                    aria-label="List"
                    className="rounded-md border border-line bg-surface p-1 text-muted transition hover:text-ink"
                  >
                    <List className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyFormat('table')}
                    title="Insert Markdown table"
                    aria-label="Table"
                    className="rounded-md border border-line bg-surface p-1 text-muted transition hover:text-ink"
                  >
                    <Table className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyFormat('code')}
                    title="Inline code"
                    aria-label="Inline code"
                    className="rounded-md border border-line bg-surface p-1 text-muted transition hover:text-ink"
                  >
                    <Code className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyFormat('codeblock')}
                    title="Code block"
                    aria-label="Code block"
                    className="rounded-md border border-line bg-surface p-1 text-muted transition hover:text-ink"
                  >
                    <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleTemplateClick}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-500/30 bg-amber-500/[0.08] px-2 py-1 text-[11px] font-medium text-amber-700 transition hover:bg-amber-500/15 dark:text-amber-400"
                >
                  <FileText className="h-3 w-3" aria-hidden="true" />
                  Insert Template
                </button>
              </div>

              {/* Safe confirmation guard when existing content is present */}
              {showTemplateConfirm && (
                <div
                  role="alert"
                  className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-2 text-[11px] text-ink"
                >
                  <span className="font-medium">
                    Existing content detected. Append template or replace?
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => applyTemplate('append')}
                      className="rounded-md border border-line bg-surface px-2 py-1 font-medium text-ink transition hover:bg-surface-2"
                    >
                      Append
                    </button>
                    <button
                      type="button"
                      onClick={() => applyTemplate('replace')}
                      className="rounded-md bg-amber-600 px-2 py-1 font-medium text-white transition hover:bg-amber-500"
                    >
                      Replace
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowTemplateConfirm(false)}
                      className="rounded-md px-2 py-1 font-medium text-muted transition hover:text-ink"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <NeuralDiffEditorSurface
                textareaRef={textareaRef}
                rows={9}
                value={value}
                onChange={(nextValue) => {
                  onChangeValue(nextValue);
                  if (showTemplateConfirm) setShowTemplateConfirm(false);
                }}
                diff={neuralDiff.diff}
                highlightEnabled={neuralDiff.highlightEnabled}
                activeChangeGroupId={
                  neuralDiff.changeGroups[neuralDiff.activeChangeIndex]?.id ?? null
                }
                scrollToLineRequest={scrollToLineRequest}
                placeholder={NEURAL_IQ_PLACEHOLDER}
                ariaLabel={`Challenge ${challengeIndex + 1} Neural IQ Markdown`}
                minHeightClass="min-h-[210px]"
                paddingClass="py-3 pr-3"
                inactivePaddingClass="p-3"
                dataTestId={`challenge-neural-iq-surface-${challengeIndex}`}
              />
            </>
          ) : mode === 'preview' ? (
            <div
              data-testid={`challenge-neural-iq-preview-${challengeIndex}`}
              className="scrollbar-thin scrollbar-dark max-h-[340px] overflow-y-auto rounded-xl border border-[#FFA116]/25 bg-[#202020] p-4 text-[#F5F5F5]"
            >
              {normalizedPreview ? (
                <NeuralIQMarkdown content={normalizedPreview} previewDiff={previewDiffContext} />
              ) : (
                <p className="py-6 text-center text-xs text-[#A3A3A3]">
                  Nothing to preview yet. Switch to Edit to write or paste Markdown.
                </p>
              )}
            </div>
          ) : (
            <div className="max-h-[360px] overflow-hidden">
              <NeuralDiffView
                diff={neuralDiff.diff}
                activeChangeIndex={neuralDiff.activeChangeIndex}
                onPreviousChange={() => navigateChange('prev')}
                onNextChange={() => navigateChange('next')}
                scrollNonce={changesScrollNonce}
                originalLabel="Saved Neural IQ"
                updatedLabel="Updated Neural IQ"
                className="max-h-[360px]"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function NeuralChallengesEditor({
  drafts,
  onChange,
  errorsById,
  showValidationErrors,
  baselineChallenges = [],
  baselineResetNonce = 0,
}: NeuralChallengesEditorProps) {
  const [expanded, setExpanded] = useState(drafts.length > 0);
  const [touchedIds, setTouchedIds] = useState<Record<string, boolean>>({});
  const urlInputRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const pendingFocusIdRef = useRef<string | null>(null);

  useEffect(() => {
    const targetId = pendingFocusIdRef.current;
    if (!targetId) return;
    const input = urlInputRefs.current[targetId];
    if (!input) return;
    pendingFocusIdRef.current = null;

    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    requestAnimationFrame(() => {
      input.focus({ preventScroll: true });
      input.scrollIntoView({
        block: 'center',
        behavior: prefersReduced ? 'auto' : 'smooth',
      });
    });
  }, [drafts]);

  const baselineByUrl = useMemo(() => {
    const map = new Map<string, string>();
    for (const ch of baselineChallenges) {
      map.set(ch.url, ch.neuralIQ ?? '');
    }
    return map;
  }, [baselineChallenges]);

  // Compute live duplicate normalized URLs across drafts for immediate feedback
  const duplicateNormalizedUrls = useMemo(() => {
    const counts = new Map<string, number>();
    for (const draft of drafts) {
      const parsed = parseLeetCodeUrl(draft.url);
      if (parsed.valid) {
        counts.set(parsed.normalizedUrl, (counts.get(parsed.normalizedUrl) ?? 0) + 1);
      }
    }
    const dupes = new Set<string>();
    for (const [url, count] of counts.entries()) {
      if (count > 1) dupes.add(url);
    }
    return dupes;
  }, [drafts]);

  const handleAddChallenge = () => {
    const newDraft = createEmptyChallengeDraft();
    pendingFocusIdRef.current = newDraft.id;
    setExpanded(true);
    onChange([...drafts, newDraft]);
  };

  const updateDraft = (id: string, patch: Partial<NeuralChallengeDraft>) => {
    onChange(drafts.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  const handleUrlChange = (draft: NeuralChallengeDraft, rawUrl: string) => {
    const parsed = parseLeetCodeUrl(rawUrl);
    const shouldAutoFillTitle =
      parsed.valid && (!draft.titleManuallyEdited || draft.title.trim() === '');

    updateDraft(draft.id, {
      url: rawUrl,
      ...(shouldAutoFillTitle ? { title: parsed.generatedTitle, titleManuallyEdited: false } : {}),
    });
  };

  const handleUrlPaste = (draft: NeuralChallengeDraft, e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData('text');
    if (!pasted) return;
    const input = e.currentTarget;
    const isFullReplace =
      input.selectionStart === 0 && input.selectionEnd === input.value.length;
    if (!draft.url.trim() || isFullReplace) {
      const parsed = parseLeetCodeUrl(pasted);
      if (parsed.valid) {
        e.preventDefault();
        const shouldAutoFillTitle = !draft.titleManuallyEdited || draft.title.trim() === '';
        updateDraft(draft.id, {
          url: parsed.normalizedUrl,
          ...(shouldAutoFillTitle
            ? { title: parsed.generatedTitle, titleManuallyEdited: false }
            : {}),
        });
      }
    }
  };

  const handleUrlBlur = (draft: NeuralChallengeDraft) => {
    setTouchedIds((prev) => ({ ...prev, [draft.id]: true }));
    const parsed = parseLeetCodeUrl(draft.url);
    if (parsed.valid && draft.url !== parsed.normalizedUrl) {
      const shouldAutoFillTitle = !draft.titleManuallyEdited || draft.title.trim() === '';
      updateDraft(draft.id, {
        url: parsed.normalizedUrl,
        ...(shouldAutoFillTitle ? { title: parsed.generatedTitle, titleManuallyEdited: false } : {}),
      });
    }
  };

  const handleTitleChange = (draft: NeuralChallengeDraft, nextTitle: string) => {
    updateDraft(draft.id, {
      title: nextTitle,
      titleManuallyEdited: true,
    });
  };

  const handleRemove = (id: string) => {
    onChange(drafts.filter((d) => d.id !== id));
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= drafts.length) return;
    const next = [...drafts];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    onChange(next);
  };

  return (
    <section
      aria-label="Neural Challenges editor"
      data-testid="neural-challenges-editor"
      className="mt-2 shrink-0 border-t-2 border-line bg-amber-500/[0.04] px-4 sm:px-5 py-5 dark:bg-amber-500/[0.05]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <button
            type="button"
            onClick={() => drafts.length > 0 && setExpanded((prev) => !prev)}
            className={`inline-flex items-center gap-2 text-left ${
              drafts.length > 0 ? 'cursor-pointer' : 'cursor-default'
            }`}
            aria-expanded={drafts.length > 0 ? expanded : undefined}
          >
            <LeetCodeIcon className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span className="text-sm font-semibold tracking-tight text-ink">
              Neural Challenges
            </span>
            {drafts.length > 0 && (
              <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                {drafts.length}
              </span>
            )}
            {drafts.length > 0 &&
              (expanded ? (
                <ChevronDown className="h-3.5 w-3.5 text-muted" />
              ) : (
                <ChevronRight className="h-3.5 w-3.5 text-muted" />
              ))}
          </button>
          <p className="mt-1 text-xs text-muted">
            Related LeetCode practice problems.
          </p>
        </div>
      </div>

      {drafts.length > 0 && expanded && (
        <div className="mt-4 divide-y divide-line border-t border-amber-500/20">
          {drafts.map((draft, index) => {
            const parsed = parseLeetCodeUrl(draft.url);
            const isDuplicate = parsed.valid && duplicateNormalizedUrls.has(parsed.normalizedUrl);
            const submittedErrors = showValidationErrors ? errorsById[draft.id] : undefined;
            const touched = Boolean(touchedIds[draft.id]);

            const urlError =
              submittedErrors?.url ||
              (isDuplicate ? 'Duplicate LeetCode problem URL in this note.' : undefined) ||
              (touched && draft.url.trim() && !parsed.valid ? parsed.error : undefined);

            const numberError = submittedErrors?.problemNumber;
            const titleError = submittedErrors?.title;
            const difficultyError = submittedErrors?.difficulty;

            return (
              <div key={draft.id} className="py-4 first:pt-3.5 last:pb-0">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-muted">
                    Challenge #{index + 1}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleMove(index, -1)}
                      disabled={index === 0}
                      className="rounded p-1 text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent"
                      title="Move up"
                      aria-label={`Move challenge ${index + 1} up`}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMove(index, 1)}
                      disabled={index === drafts.length - 1}
                      className="rounded p-1 text-muted transition hover:bg-surface-2 hover:text-ink disabled:opacity-35 disabled:hover:bg-transparent"
                      title="Move down"
                      aria-label={`Move challenge ${index + 1} down`}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemove(draft.id)}
                      className="rounded p-1 text-muted transition hover:bg-danger/10 hover:text-danger"
                      title="Remove challenge"
                      aria-label={`Remove challenge ${index + 1}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {/* First row: Full-width LeetCode URL */}
                  <div>
                    <div className="relative">
                      <input
                        ref={(el) => {
                          urlInputRefs.current[draft.id] = el;
                        }}
                        type="url"
                        value={draft.url}
                        onChange={(e) => handleUrlChange(draft, e.target.value)}
                        onPaste={(e) => handleUrlPaste(draft, e)}
                        onBlur={() => handleUrlBlur(draft)}
                        placeholder="https://leetcode.com/problems/sort-an-array/"
                        aria-label={`Challenge ${index + 1} LeetCode URL`}
                        className={`h-9 w-full rounded-lg border bg-surface px-3 font-mono text-xs text-ink outline-none transition focus:border-accent ${
                          parsed.valid ? 'pr-8' : ''
                        } ${urlError ? 'border-danger' : 'border-line'}`}
                      />
                      {parsed.valid && (
                        <a
                          href={parsed.normalizedUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          tabIndex={-1}
                          title="Open problem on LeetCode"
                          aria-label={`Open challenge ${index + 1} on LeetCode`}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted transition hover:text-amber-600 dark:hover:text-amber-400"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      )}
                    </div>
                    {urlError && (
                      <p className="mt-1 text-[11px] text-danger">{urlError}</p>
                    )}
                  </div>

                  {/* Second row: Compact Problem Number + Flexible Problem Title */}
                  <div className="flex items-start gap-2.5">
                    <div className="w-20 shrink-0">
                      <input
                        type="number"
                        min={1}
                        step={1}
                        inputMode="numeric"
                        value={draft.problemNumber}
                        onChange={(e) => updateDraft(draft.id, { problemNumber: e.target.value })}
                        placeholder="#"
                        aria-label={`Challenge ${index + 1} Problem Number`}
                        className={`h-9 w-full rounded-lg border bg-surface px-2.5 font-mono text-xs text-ink outline-none transition focus:border-accent [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none ${
                          numberError ? 'border-danger' : 'border-line'
                        }`}
                      />
                      {numberError && (
                        <p className="mt-1 text-[11px] text-danger">{numberError}</p>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <input
                        type="text"
                        value={draft.title}
                        onChange={(e) => handleTitleChange(draft, e.target.value)}
                        placeholder="Problem Title (auto-generated from URL)"
                        aria-label={`Challenge ${index + 1} Problem Title`}
                        className={`h-9 w-full rounded-lg border bg-surface px-3 text-xs text-ink outline-none transition focus:border-accent ${
                          titleError ? 'border-danger' : 'border-line'
                        }`}
                      />
                      {titleError && (
                        <p className="mt-1 text-[11px] text-danger">{titleError}</p>
                      )}
                    </div>
                  </div>

                  {/* Third row: Shared SegmentedControl for Difficulty */}
                  <div>
                    <div
                      className={
                        difficultyError ? 'rounded-xl ring-1 ring-danger/60 p-0.5' : ''
                      }
                    >
                      <SegmentedControl<NeuralChallengeDifficulty>
                        label={`Challenge ${index + 1} Difficulty`}
                        options={DIFFICULTY_SEGMENT_OPTIONS}
                        value={
                          draft.difficulty === 'easy' ||
                          draft.difficulty === 'medium' ||
                          draft.difficulty === 'hard'
                            ? draft.difficulty
                            : 'easy'
                        }
                        onChange={(nextDifficulty) =>
                          updateDraft(draft.id, { difficulty: nextDifficulty })
                        }
                        fullWidth
                      />
                    </div>
                    {difficultyError && (
                      <p className="mt-1 text-[11px] text-danger">{difficultyError}</p>
                    )}
                  </div>

                  {/* Fourth row: Collapsible Neural IQ Markdown editor */}
                  <ChallengeNeuralIQSubsection
                    challengeId={`${draft.id}-${baselineResetNonce}`}
                    challengeIndex={index}
                    value={draft.neuralIQ ?? ''}
                    baselineValue={
                      parsed.valid && baselineByUrl.has(parsed.normalizedUrl)
                        ? (baselineByUrl.get(parsed.normalizedUrl) ?? '')
                        : baselineChallenges[index]?.neuralIQ !== undefined &&
                            draft.id.startsWith('existing-')
                          ? (baselineChallenges[index]?.neuralIQ ?? '')
                          : null
                    }
                    onChangeValue={(nextValue) =>
                      updateDraft(draft.id, { neuralIQ: nextValue })
                    }
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full-width dashed Add Challenge box (always accessible after last challenge or when empty) */}
      {(drafts.length === 0 || expanded) && (
        <button
          type="button"
          onClick={handleAddChallenge}
          data-testid="neural-challenges-add-box"
          className={`${
            drafts.length > 0 ? 'mt-4' : 'mt-3'
          } flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-amber-500/45 bg-amber-500/[0.06] px-4 py-3 text-xs font-semibold text-amber-700 transition hover:border-amber-500/75 hover:bg-amber-500/[0.11] active:scale-[0.995] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:border-amber-400/40 dark:bg-amber-500/[0.08] dark:text-amber-400 dark:hover:border-amber-400/70 dark:hover:bg-amber-500/[0.14]`}
        >
          <Plus className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Add Challenge</span>
        </button>
      )}
    </section>
  );
}
