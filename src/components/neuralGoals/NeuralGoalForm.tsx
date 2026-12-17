import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Compass,
  Flame,
  Lock,
  Plus,
  Rocket,
  Sparkles,
  Target,
  Wand2,
} from 'lucide-react';
import { NeuralActionButton } from '@/components/ui/NeuralActionButton';
import { NeuralConfirmDialog } from '@/components/ui/NeuralConfirmDialog';
import { NeuralDropdown, type NeuralDropdownOption } from '@/components/ui/NeuralDropdown';
import { NeuralReferencesEditor } from '@/components/neuralGoals/NeuralReferencesEditor';
import {
  CATEGORY_ICON_OPTIONS,
  findNearIdenticalAccent,
  getAvailableAccentPresets,
  getCategoryIconLabel,
  isAccentColorTaken,
  normalizeCategoryAccentStrict,
  pickFirstAvailableAccent,
  resolveCategoryIcon,
  resolveCategoryIconForName,
} from '@/lib/categoryIcons';
import { normalizeCategorySlug, validateCategorySlug } from '@/lib/categoryRegistry';
import type {
  CreateNeuralGoalInput,
  GoalPriority,
  GoalTimeline,
  NeuralReference,
  UpdateUserCategoryInput,
  UserCategoryRecord,
} from '@/types/category';

const PRIORITY_OPTIONS: readonly NeuralDropdownOption<GoalPriority>[] = [
  { value: 'high', label: 'High Priority', icon: Flame, accent: '#F59E0B' },
  { value: 'medium', label: 'Medium Priority', icon: Target, accent: '#3B7DDD' },
  { value: 'low', label: 'Low Priority', icon: Sparkles },
];

const TIMELINE_OPTIONS: readonly NeuralDropdownOption<GoalTimeline>[] = [
  { value: 'next', label: 'Next', icon: Rocket, accent: '#20A779' },
  { value: 'later', label: 'Later', icon: Compass, accent: '#8067F5' },
  { value: 'exploring', label: 'Exploring', icon: Sparkles },
];

export interface NeuralGoalFormProps {
  existingRecords: UserCategoryRecord[];
  editingGoal?: UserCategoryRecord | null;
  onCreate?: (input: CreateNeuralGoalInput) => Promise<UserCategoryRecord>;
  onUpdate?: (id: string, patch: UpdateUserCategoryInput) => Promise<UserCategoryRecord>;
  onSuccess: (record: UserCategoryRecord) => void;
  onCancel: () => void;
}

export function NeuralGoalForm({
  existingRecords,
  editingGoal,
  onCreate,
  onUpdate,
  onSuccess,
  onCancel,
}: NeuralGoalFormProps) {
  const nameInputRef = useRef<HTMLInputElement>(null);
  const iconPopoverRef = useRef<HTMLDivElement>(null);
  const colorPopoverRef = useRef<HTMLDivElement>(null);

  const isEditing = Boolean(editingGoal);
  const isActivatedOrArchived = Boolean(editingGoal && editingGoal.status !== 'planned');

  const initialAccent = useMemo(
    () =>
      editingGoal
        ? editingGoal.accentColor
        : pickFirstAvailableAccent(existingRecords),
    [editingGoal, existingRecords]
  );

  const [name, setName] = useState(editingGoal?.name ?? '');
  const [slug, setSlug] = useState(editingGoal?.slug ?? '');
  const [slugTouched, setSlugTouched] = useState(Boolean(editingGoal));
  const [icon, setIcon] = useState(
    editingGoal?.icon ?? resolveCategoryIconForName(editingGoal?.name ?? '')
  );
  const [iconManual, setIconManual] = useState(Boolean(editingGoal));
  const [accentColor, setAccentColor] = useState(initialAccent);
  const [customColorsAdded, setCustomColorsAdded] = useState<string[]>([]);
  const [priority, setPriority] = useState<GoalPriority>(editingGoal?.priority ?? 'medium');
  const [learningTimeline, setLearningTimeline] = useState<GoalTimeline>(
    editingGoal?.learningTimeline ?? 'next'
  );
  const [targetStartAt, setTargetStartAt] = useState(editingGoal?.targetStartAt ?? '');
  const [references, setReferences] = useState<NeuralReference[]>(
    editingGoal?.references ?? []
  );

  const [iconPickerOpen, setIconPickerOpen] = useState(false);
  const [colorPickerOpen, setColorPickerOpen] = useState(false);
  const [customHexInput, setCustomHexInput] = useState('#0284C7');
  const [customHexError, setCustomHexError] = useState<string | null>(null);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);

  const isDirty = useMemo(() => {
    if (!editingGoal) {
      return Boolean(
        name.trim() ||
          slug.trim() ||
          targetStartAt ||
          references.length > 0 ||
          iconManual ||
          accentColor !== initialAccent ||
          priority !== 'medium' ||
          learningTimeline !== 'next'
      );
    }
    return (
      name.trim() !== editingGoal.name ||
      slug !== editingGoal.slug ||
      icon !== editingGoal.icon ||
      accentColor.toUpperCase() !== editingGoal.accentColor.toUpperCase() ||
      priority !== editingGoal.priority ||
      learningTimeline !== editingGoal.learningTimeline ||
      (targetStartAt || null) !== (editingGoal.targetStartAt || null) ||
      JSON.stringify(references) !== JSON.stringify(editingGoal.references)
    );
  }, [
    editingGoal,
    name,
    slug,
    icon,
    iconManual,
    accentColor,
    initialAccent,
    priority,
    learningTimeline,
    targetStartAt,
    references,
  ]);

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isDirty]);

  useEffect(() => {
    if (!iconPickerOpen && !colorPickerOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        iconPickerOpen &&
        iconPopoverRef.current &&
        !iconPopoverRef.current.contains(target)
      ) {
        setIconPickerOpen(false);
      }
      if (
        colorPickerOpen &&
        colorPopoverRef.current &&
        !colorPopoverRef.current.contains(target)
      ) {
        setColorPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [iconPickerOpen, colorPickerOpen]);

  const handleNameChange = (nextName: string) => {
    setName(nextName);
    if (!slugTouched && !isActivatedOrArchived) {
      setSlug(normalizeCategorySlug(nextName));
    }
    if (!iconManual) {
      setIcon(resolveCategoryIconForName(nextName));
    }
    if (errorMessage) setErrorMessage(null);
  };

  const availablePresets = useMemo(
    () => getAvailableAccentPresets(existingRecords, editingGoal?.id),
    [existingRecords, editingGoal?.id]
  );

  // Build visible swatches: current goal color (if editing & not in presets) + unused presets + any custom added in this session
  const colorSwatches = useMemo(() => {
    const map = new Map<string, string>();
    if (editingGoal) {
      const norm = normalizeCategoryAccentStrict(editingGoal.accentColor);
      if (norm) map.set(norm, 'Current');
    }
    for (const preset of availablePresets) {
      map.set(preset.hex.toUpperCase(), preset.label);
    }
    for (const custom of customColorsAdded) {
      const norm = normalizeCategoryAccentStrict(custom);
      if (norm && !map.has(norm) && !isAccentColorTaken(norm, existingRecords, editingGoal?.id)) {
        map.set(norm, norm);
      }
    }
    return Array.from(map.entries()).map(([hex, label]) => ({ hex, label }));
  }, [editingGoal, availablePresets, customColorsAdded, existingRecords]);

  const nearIdenticalWarning = useMemo(
    () => findNearIdenticalAccent(accentColor, existingRecords, editingGoal?.id),
    [accentColor, existingRecords, editingGoal?.id]
  );

  const customHexNearWarning = useMemo(() => {
    const trimmed = customHexInput.trim();
    const candidate = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
    return findNearIdenticalAccent(candidate, existingRecords, editingGoal?.id);
  }, [customHexInput, existingRecords, editingGoal?.id]);

  const handleAddCustomColor = () => {
    const trimmed = customHexInput.trim();
    if (trimmed.toLowerCase() === 'transparent') {
      setCustomHexError('Transparent colors are not supported.');
      return;
    }
    const candidate = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
    const normalized = normalizeCategoryAccentStrict(candidate);
    if (!normalized) {
      setCustomHexError('Enter a valid 6-digit HEX color (e.g., #0284C7).');
      return;
    }
    if (isAccentColorTaken(normalized, existingRecords, editingGoal?.id)) {
      setCustomHexError(`${normalized} is already assigned to another category or goal.`);
      return;
    }
    setCustomColorsAdded((prev) =>
      prev.includes(normalized) ? prev : [...prev, normalized]
    );
    setAccentColor(normalized);
    setCustomHexError(null);
    setColorPickerOpen(false);
  };

  const handleAttemptCancel = () => {
    if (isDirty) {
      setDiscardDialogOpen(true);
    } else {
      onCancel();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const trimmedName = name.trim();
    if (!trimmedName) {
      setErrorMessage('Goal name is required.');
      nameInputRef.current?.focus();
      return;
    }

    const nameDuplicate = existingRecords.find(
      (r) =>
        r.id !== editingGoal?.id &&
        r.name.trim().toLowerCase() === trimmedName.toLowerCase()
    );
    if (nameDuplicate) {
      setErrorMessage(`A category or goal named "${trimmedName}" already exists.`);
      return;
    }

    if (!isActivatedOrArchived) {
      const candidateSlug = slug.trim() || normalizeCategorySlug(trimmedName);
      const slugCheck = validateCategorySlug(candidateSlug, existingRecords, editingGoal?.id);
      if (!slugCheck.valid) {
        setErrorMessage(slugCheck.error || 'Please enter a valid, unique slug.');
        return;
      }
    }

    const strictColor = normalizeCategoryAccentStrict(accentColor);
    if (!strictColor) {
      setErrorMessage('Please select a valid 6-digit HEX accent color.');
      return;
    }
    if (isAccentColorTaken(strictColor, existingRecords, editingGoal?.id)) {
      setErrorMessage(`Accent color ${strictColor} is already reserved by another category.`);
      return;
    }

    setSaving(true);
    setErrorMessage(null);

    try {
      let result: UserCategoryRecord;
      if (editingGoal && onUpdate) {
        result = await onUpdate(editingGoal.id, {
          name: trimmedName,
          ...(isActivatedOrArchived ? {} : { slug: normalizeCategorySlug(slug || trimmedName) }),
          icon,
          accentColor: strictColor,
          priority,
          learningTimeline,
          targetStartAt: targetStartAt || null,
          references,
        });
      } else if (onCreate) {
        result = await onCreate({
          name: trimmedName,
          slug: normalizeCategorySlug(slug || trimmedName),
          icon,
          accentColor: strictColor,
          priority,
          learningTimeline,
          targetStartAt: targetStartAt || null,
          references,
        });
      } else {
        throw new Error('Save handler unavailable.');
      }
      onSuccess(result);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save Neural Goal.');
    } finally {
      setSaving(false);
    }
  };

  const PreviewIcon = useMemo(() => resolveCategoryIcon(icon), [icon]);
  const previewSlug = slug || normalizeCategorySlug(name) || 'category-slug';

  return (
    <>
      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Compact Live Identity Preview */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-5 shadow-soft">
          <div className="flex min-w-0 items-center gap-3.5">
            <span
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-line/60 transition-colors"
              style={{
                backgroundColor: `${accentColor}1f`,
                color: accentColor,
              }}
            >
              <PreviewIcon className="h-6 w-6" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-lg font-bold text-ink">
                {name.trim() || 'Untitled Neural Goal'}
              </p>
              <p className="truncate font-mono text-xs text-muted">
                /categories/{previewSlug}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleAttemptCancel}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface-2/60 px-3 py-1.5 text-xs font-semibold text-muted transition hover:text-ink"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            Back to Neural Goals
          </button>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-medium text-rose-600 dark:text-rose-400"
          >
            {errorMessage}
          </div>
        )}

        {/* Core Configuration */}
        <section className="rounded-2xl border border-line bg-surface p-6 shadow-soft space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="ng-name" className="mb-1.5 block text-xs font-semibold text-ink">
                Goal Name <span className="text-rose-500">*</span>
              </label>
              <input
                ref={nameInputRef}
                id="ng-name"
                type="text"
                value={name}
                onChange={(e) => handleNameChange(e.target.value)}
                placeholder="e.g., Artificial Intelligence, PostgreSQL"
                maxLength={80}
                required
                className="w-full rounded-xl border border-line bg-surface-2/60 px-3.5 py-2.5 text-sm text-ink placeholder:text-muted/70 focus:border-accent focus:bg-surface focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <label htmlFor="ng-slug" className="text-xs font-semibold text-ink">
                  Category Slug
                </label>
                {isActivatedOrArchived && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    Locked
                  </span>
                )}
              </div>
              <input
                id="ng-slug"
                type="text"
                value={slug}
                disabled={isActivatedOrArchived}
                onChange={(e) => {
                  setSlugTouched(true);
                  setSlug(normalizeCategorySlug(e.target.value));
                  if (errorMessage) setErrorMessage(null);
                }}
                placeholder="artificial-intelligence"
                maxLength={80}
                className="w-full rounded-xl border border-line bg-surface-2/60 px-3.5 py-2.5 text-xs font-mono text-ink placeholder:text-muted/70 focus:border-accent focus:bg-surface focus:outline-none focus:ring-2 focus:ring-accent/20 disabled:cursor-not-allowed disabled:opacity-60"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="ng-priority" className="mb-1.5 block text-xs font-semibold text-ink">
                Priority
              </label>
              <NeuralDropdown<GoalPriority>
                id="ng-priority"
                ariaLabel="Priority"
                value={priority}
                onChange={setPriority}
                options={PRIORITY_OPTIONS}
                variant="field"
              />
            </div>

            <div>
              <label htmlFor="ng-timeline" className="mb-1.5 block text-xs font-semibold text-ink">
                Learning Timeline
              </label>
              <NeuralDropdown<GoalTimeline>
                id="ng-timeline"
                ariaLabel="Learning Timeline"
                value={learningTimeline}
                onChange={setLearningTimeline}
                options={TIMELINE_OPTIONS}
                variant="field"
              />
            </div>

            <div>
              <label htmlFor="ng-target-date" className="mb-1.5 block text-xs font-semibold text-ink">
                Target Start Date <span className="font-normal text-muted">(optional)</span>
              </label>
              <input
                id="ng-target-date"
                type="date"
                value={targetStartAt}
                onChange={(e) => setTargetStartAt(e.target.value)}
                className="w-full rounded-xl border border-line bg-surface-2/60 px-3.5 py-2 text-sm text-ink focus:border-accent focus:bg-surface focus:outline-none focus:ring-2 focus:ring-accent/20"
              />
            </div>
          </div>

          {/* Icon & Accent Color */}
          <div className="grid gap-5 border-t border-line/70 pt-5 sm:grid-cols-2">
            {/* Compact Icon Selector */}
            <div className="relative" ref={iconPopoverRef}>
              <span className="mb-1.5 block text-xs font-semibold text-ink">Category Icon</span>
              <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/40 px-3 py-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                    style={{
                      backgroundColor: `${accentColor}1f`,
                      color: accentColor,
                    }}
                  >
                    <PreviewIcon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-ink">
                      {getCategoryIconLabel(icon)}
                    </p>
                    <p className="text-[11px] text-muted">
                      {iconManual ? 'Manual' : 'Auto-suggested'}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  {iconManual && (
                    <button
                      type="button"
                      onClick={() => {
                        setIconManual(false);
                        setIcon(resolveCategoryIconForName(name));
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-line bg-surface px-2 py-1 text-[11px] font-medium text-muted transition hover:text-accent"
                    >
                      <Wand2 className="h-3 w-3" aria-hidden="true" />
                      Auto
                    </button>
                  )}
                  <button
                    type="button"
                    aria-expanded={iconPickerOpen}
                    onClick={() => setIconPickerOpen((prev) => !prev)}
                    className="rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink transition hover:border-accent/40"
                  >
                    Change
                  </button>
                </div>
              </div>

              {iconPickerOpen && (
                <div className="absolute left-0 top-full z-30 mt-2 w-full min-w-[280px] rounded-2xl border border-line bg-surface p-3 shadow-lift">
                  <div className="grid grid-cols-7 gap-1.5">
                    {CATEGORY_ICON_OPTIONS.map((opt) => {
                      const IconComp = opt.icon;
                      const selected = icon === opt.key;
                      return (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => {
                            setIcon(opt.key);
                            setIconManual(true);
                            setIconPickerOpen(false);
                          }}
                          aria-label={opt.label}
                          title={opt.label}
                          className={`flex h-9 items-center justify-center rounded-xl border transition ${
                            selected
                              ? 'border-accent bg-accent/15 text-accent shadow-soft'
                              : 'border-line/70 bg-surface-2/40 text-muted hover:border-line hover:text-ink'
                          }`}
                        >
                          <IconComp className="h-4 w-4" aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Unique Accent Color Selector */}
            <div className="relative" ref={colorPopoverRef}>
              <span className="mb-1.5 block text-xs font-semibold text-ink">Accent Color</span>
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-surface-2/40 px-3 py-2.5">
                {colorSwatches.map((opt) => {
                  const selected = accentColor.toUpperCase() === opt.hex.toUpperCase();
                  return (
                    <button
                      key={opt.hex}
                      type="button"
                      onClick={() => setAccentColor(opt.hex)}
                      aria-label={opt.label}
                      title={`${opt.label} (${opt.hex})`}
                      className={`flex h-7 w-7 items-center justify-center rounded-full border-2 transition-transform ${
                        selected
                          ? 'scale-110 border-ink ring-2 ring-accent/30'
                          : 'border-transparent hover:scale-105'
                      }`}
                      style={{ backgroundColor: opt.hex }}
                    >
                      {selected && <Check className="h-3.5 w-3.5 text-white drop-shadow" aria-hidden="true" />}
                    </button>
                  );
                })}

                <button
                  type="button"
                  aria-label="Add custom accent color"
                  title="Add custom accent color"
                  aria-expanded={colorPickerOpen}
                  onClick={() => {
                    setCustomHexInput(accentColor);
                    setCustomHexError(null);
                    setColorPickerOpen((prev) => !prev);
                  }}
                  className="flex h-7 w-7 items-center justify-center rounded-full border border-dashed border-line bg-surface text-muted transition hover:border-accent hover:text-accent"
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              {nearIdenticalWarning && (
                <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Visually close to {nearIdenticalWarning.name} ({nearIdenticalWarning.accentColor}).
                  </span>
                </p>
              )}

              {colorPickerOpen && (
                <div className="absolute right-0 top-full z-30 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-2xl border border-line bg-surface p-4 shadow-lift space-y-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-ink">Custom Accent Color</p>
                    <span className="font-mono text-[11px] font-medium text-muted">
                      {normalizeCategoryAccentStrict(
                        customHexInput.trim().startsWith('#')
                          ? customHexInput.trim()
                          : `#${customHexInput.trim()}`
                      ) ?? 'Invalid'}
                    </span>
                  </div>

                  {/* Live Category Identity Preview */}
                  {(() => {
                    const previewCandidateColor =
                      normalizeCategoryAccentStrict(
                        customHexInput.trim().startsWith('#')
                          ? customHexInput.trim()
                          : `#${customHexInput.trim()}`
                      ) ?? accentColor;
                    return (
                      <div className="flex items-center gap-2.5 rounded-xl border border-line bg-surface-2/50 px-3 py-2">
                        <span
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors"
                          style={{
                            backgroundColor: `${previewCandidateColor}1f`,
                            color: previewCandidateColor,
                          }}
                        >
                          <PreviewIcon className="h-4 w-4" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-ink">
                            {name.trim() || 'Category Preview'}
                          </p>
                          <p className="truncate font-mono text-[10px] text-muted">
                            {previewCandidateColor}
                          </p>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="flex items-center gap-2.5">
                    <label
                      className="relative flex h-9 w-11 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-line shadow-soft"
                      title="Open color picker"
                    >
                      <input
                        type="color"
                        aria-label="Pick custom color"
                        value={
                          normalizeCategoryAccentStrict(
                            customHexInput.trim().startsWith('#')
                              ? customHexInput.trim()
                              : `#${customHexInput.trim()}`
                          ) ?? '#0284C7'
                        }
                        onChange={(e) => {
                          setCustomHexInput(e.target.value.toUpperCase());
                          setCustomHexError(null);
                        }}
                        className="h-12 w-14 cursor-pointer border-0 bg-transparent p-0"
                      />
                    </label>
                    <input
                      type="text"
                      aria-label="Custom HEX color"
                      value={customHexInput}
                      onChange={(e) => {
                        setCustomHexInput(e.target.value);
                        setCustomHexError(null);
                      }}
                      placeholder="#0284C7"
                      maxLength={15}
                      className="min-w-0 flex-1 rounded-lg border border-line bg-surface-2/60 px-2.5 py-2 font-mono text-xs uppercase text-ink focus:border-accent focus:bg-surface focus:outline-none focus:ring-2 focus:ring-accent/20"
                    />
                  </div>

                  {customHexError && (
                    <p role="alert" className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                      {customHexError}
                    </p>
                  )}

                  {!customHexError && customHexNearWarning && (
                    <p className="flex items-center gap-1.5 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        Similar to {customHexNearWarning.name} ({customHexNearWarning.accentColor}).
                      </span>
                    </p>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <NeuralActionButton
                      type="button"
                      variant="neutral"
                      presentation="full"
                      onClick={() => setColorPickerOpen(false)}
                    >
                      Cancel
                    </NeuralActionButton>
                    <NeuralActionButton
                      type="button"
                      variant="primary"
                      presentation="full"
                      icon={<Plus className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={handleAddCustomColor}
                    >
                      Add Color
                    </NeuralActionButton>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Neural References */}
        <section className="rounded-2xl border border-line bg-surface p-6 shadow-soft space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-ink">
              Neural References <span className="font-normal text-muted">(optional)</span>
            </h2>
            {references.length > 0 && (
              <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs font-semibold tabular-nums text-muted">
                {references.length}
              </span>
            )}
          </div>
          <NeuralReferencesEditor
            references={references}
            onChange={setReferences}
          />
        </section>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-end gap-3">
          <NeuralActionButton
            type="button"
            variant="neutral"
            presentation="full"
            disabled={saving}
            onClick={handleAttemptCancel}
          >
            Cancel
          </NeuralActionButton>

          <NeuralActionButton
            type="submit"
            variant="primary"
            presentation="full"
            loading={saving}
            icon={<Sparkles className="h-4 w-4" aria-hidden="true" />}
          >
            {isEditing ? 'Save Changes' : 'Create Goal'}
          </NeuralActionButton>
        </div>
      </form>

      <NeuralConfirmDialog
        open={discardDialogOpen}
        onClose={() => setDiscardDialogOpen(false)}
        onConfirm={() => {
          setDiscardDialogOpen(false);
          onCancel();
        }}
        title="Discard unsaved changes?"
        subtitle="You have unsaved edits in this Neural Goal"
        description={<p>Your unsaved changes will be lost if you leave this page.</p>}
        confirmLabel="Discard Changes"
      />
    </>
  );
}
