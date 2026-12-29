import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  Download,
  HardDrive,
  Layers,
  Palette,
  RotateCcw,
  Trash2,
  Upload,
} from 'lucide-react';
import { PageHeader } from '@/components/ui/PageHeader';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { SecuritySettingsSection } from '@/components/settings/SecuritySettingsSection';
import { DataMigrationSection } from '@/components/settings/DataMigrationSection';
import { SettingCard } from '@/components/settings/SettingCard';
import { PageWatermarkBackground } from '@/components/layout/PageWatermarkBackground';
import { isPhase5MigrationCompleted } from '@/lib/supabase/personalDataService';
import {
  CODE_SIZE_OPTIONS,
  COLOR_SCHEME_OPTIONS,
  FONT_SIZE_OPTIONS,
  READING_WIDTH_OPTIONS,
  THEME_OPTIONS,
  useSettings,
  type CodeSize,
  type ColorScheme,
  type FontSize,
  type ReadingWidth,
  type ThemeMode,
} from '@/context/SettingsContext';
import { useNotes } from '@/context/NotesContext';
import { NeuralActionButton } from '@/components/ui/NeuralActionButton';
import { NoteRevisionActions } from '@/components/notes/hero/NoteRevisionActions';
import { useNeuralCelebration } from '@/hooks/useNeuralCelebration';

const BACKUP_STORAGE_KEYS = [
  'second-brain.settings',
  'second-brain.user-data',
  'second-brain.favorites',
  'second-brain.reading-progress',
  'second-brain.revisions',
  'second-brain.sidebar-expanded-categories',
];

const SCHEME_META: Record<ColorScheme, { name: string; description: string; swatches: string[] }> = {
  classic: {
    name: 'Classic',
    description: 'The original Second Brain look — calm and neutral.',
    swatches: ['rgb(248 248 252)', 'rgb(128 103 245)', 'rgb(23 23 37)'],
  },
  arctic: {
    name: 'Arctic Rebel',
    description: 'Polar white, glacier blue, and a racing-red accent.',
    swatches: ['rgb(241 243 244)', 'rgb(156 198 224)', 'rgb(228 0 43)'],
  },
};

export function SettingsPage() {
  const {
    notes,
    deletedBuiltinNotes,
    loading: notesLoading,
    hasAuthoritativeLoad,
    hasDeletedNotesLoad,
    loadError: notesLoadError,
    deletedNotesError,
    restoreNote,
  } = useNotes();
  const { settings, updateSettings } = useSettings();
  const { triggerNeuralIgnition } = useNeuralCelebration();
  const [previewLearned, setPreviewLearned] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [restoreNotice, setRestoreNotice] = useState<string | null>(null);
  const [resetConfirm, setResetConfirm] = useState(false);

  // Only show built-in notes that have authoritative persisted deletion status.
  // Never infer deletion from missing slugs during loading, offline, or RLS denial.
  const hiddenBuiltinTopics = useMemo(() => {
    if (!hasAuthoritativeLoad || !hasDeletedNotesLoad || notesLoading || notesLoadError || deletedNotesError) {
      return [];
    }
    return deletedBuiltinNotes;
  }, [hasAuthoritativeLoad, hasDeletedNotesLoad, notesLoading, notesLoadError, deletedNotesError, deletedBuiltinNotes]);

  const libraryStats = useMemo(() => {
    let builtinCount = 0;
    let customCount = 0;
    const categories = new Set<string>();

    for (const note of notes) {
      if (note.meta.source === 'user') customCount += 1;
      else builtinCount += 1;
      categories.add(note.meta.category);
    }

    return {
      totalTopics: notes.length,
      builtinCount,
      customCount,
      categoryCount: categories.size,
      isCloudSynced: isPhase5MigrationCompleted(),
    };
  }, [notes]);

  useEffect(() => {
    document.title = 'Settings · The Second Brain';
  }, []);

  const handleExportData = () => {
    const backup: Record<string, unknown> = {
      _app: 'The Second Brain',
      _version: 1,
      _exportedAt: new Date().toISOString(),
      data: {},
    };

    const dataObj: Record<string, unknown> = {};
    for (const key of BACKUP_STORAGE_KEYS) {
      const val = localStorage.getItem(key);
      if (val !== null) {
        try {
          dataObj[key] = JSON.parse(val);
        } catch {
          dataObj[key] = val;
        }
      }
    }
    backup.data = dataObj;

    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `second-brain-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);

    setExportNotice('Library backup downloaded successfully!');
    setTimeout(() => setExportNotice(null), 3500);
  };

  const handleImportData = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const parsed = JSON.parse(event.target?.result as string);
        if (!parsed || typeof parsed !== 'object') {
          throw new Error('Invalid backup file format');
        }
        const data = (parsed.data ?? parsed) as Record<string, unknown>;
        for (const [key, val] of Object.entries(data)) {
          if (BACKUP_STORAGE_KEYS.includes(key)) {
            localStorage.setItem(key, typeof val === 'string' ? val : JSON.stringify(val));
          }
        }
        setExportNotice('Data restored! Reloading library...');
        setTimeout(() => window.location.reload(), 1000);
      } catch (err) {
        alert(err instanceof Error ? err.message : 'Failed to import backup file');
      }
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleResetData = () => {
    if (!resetConfirm) {
      setResetConfirm(true);
      return;
    }
    for (const key of BACKUP_STORAGE_KEYS) {
      localStorage.removeItem(key);
    }
    window.location.reload();
  };

  return (
    <>
      <PageWatermarkBackground variant="settings" />
      <div
        className="mx-auto pb-20 transition-all duration-300 ease-out"
        style={{ maxWidth: 'calc(var(--reading-width, 46rem) + 4rem)' }}
      >
      <PageHeader
        eyebrow="Make it yours"
        title="Settings"
        description="Preferences are stored on this device and applied across the whole library."
      />

      <div className="space-y-8">
        <SettingGroup label="Appearance">
          <SettingCard title="Color scheme" description="Pick the palette used across the whole library.">
            <div className="flex flex-col items-start gap-2 sm:items-end">
              <div className="flex flex-wrap gap-2 sm:justify-end">
                {COLOR_SCHEME_OPTIONS.map((value) => {
                  const isActive = settings.colorScheme === value;
                  const meta = SCHEME_META[value];
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => updateSettings({ colorScheme: value })}
                      aria-pressed={isActive}
                      className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-2 text-sm font-medium transition-all ${
                        isActive
                          ? 'border-accent bg-accent/8 text-ink shadow-soft'
                          : 'border-line bg-surface text-muted hover:border-muted/50 hover:text-ink'
                      }`}
                    >
                      <span className="flex -space-x-1.5">
                        {meta.swatches.map((color) => (
                          <span
                            key={color}
                            className="h-4 w-4 rounded-full border border-canvas"
                            style={{ backgroundColor: color }}
                          />
                        ))}
                      </span>
                      {meta.name}
                      {isActive && <Check className="h-3.5 w-3.5 text-accent" />}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-muted sm:text-right">
                {SCHEME_META[settings.colorScheme].description}
              </p>
            </div>
          </SettingCard>

          <SettingCard title="Appearance" description="Choose light, dark, or follow your system.">
            <SegmentedControl
              label="Theme"
              value={settings.theme}
              onChange={(value: ThemeMode) => updateSettings({ theme: value })}
              options={THEME_OPTIONS.map((value) => ({
                value,
                label: value.charAt(0).toUpperCase() + value.slice(1),
              }))}
            />
          </SettingCard>
        </SettingGroup>

        <SettingGroup label="Reading & Layout">
          <SettingCard title="Text size" description="Scales all reading text across the library.">
            <SegmentedControl
              label="Text size"
              value={settings.fontSize}
              onChange={(value: FontSize) => updateSettings({ fontSize: value })}
              options={FONT_SIZE_OPTIONS.map((value) => ({ value, label: value.charAt(0).toUpperCase() + value.slice(1) }))}
            />
          </SettingCard>

          <SettingCard title="Reading width" description="How wide pages stretch while reading and viewing settings.">
            <SegmentedControl
              label="Reading width"
              value={settings.readingWidth}
              onChange={(value: ReadingWidth) => updateSettings({ readingWidth: value })}
              options={READING_WIDTH_OPTIONS.map((value) => ({ value, label: value.charAt(0).toUpperCase() + value.slice(1) }))}
            />
          </SettingCard>

          <SettingCard title="Code font size" description="Affects code blocks inside notes.">
            <SegmentedControl
              label="Code font size"
              value={settings.codeSize}
              onChange={(value: CodeSize) => updateSettings({ codeSize: value })}
              options={CODE_SIZE_OPTIONS.map((value) => ({ value, label: value.charAt(0).toUpperCase() + value.slice(1) }))}
            />
          </SettingCard>

          <SettingCard title="Sidebar" description="Collapse the left navigation on desktop to focus on reading.">
            <SegmentedControl
              label="Sidebar"
              value={settings.sidebarCollapsed ? 'collapsed' : 'expanded'}
              onChange={(value: 'expanded' | 'collapsed') => updateSettings({ sidebarCollapsed: value === 'collapsed' })}
              options={[
                { value: 'expanded' as const, label: 'Expanded' },
                { value: 'collapsed' as const, label: 'Collapsed' },
              ]}
            />
          </SettingCard>

          <SettingCard
            title="Single-key navigation"
            description="Press D, A, B, F, R, C, or S outside inputs and editors to jump between sections."
          >
            <SegmentedControl
              label="Single-key navigation"
              value={settings.singleKeyNavigation ? 'enabled' : 'disabled'}
              onChange={(value: 'enabled' | 'disabled') =>
                updateSettings({ singleKeyNavigation: value === 'enabled' })
              }
              options={[
                { value: 'enabled' as const, label: 'Enabled' },
                { value: 'disabled' as const, label: 'Disabled' },
              ]}
            />
          </SettingCard>
        </SettingGroup>

        <SettingGroup label="Data & Library">
          <DataMigrationSection />

          <SettingCard
            layout="stacked"
            title="Backup & Data Management"
            description="Export, restore, or reset your local reading progress, revisions, bookmarks, and favorites."
          >
            <div className="space-y-3 border-t border-line pt-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-xs text-muted">
                  Includes local settings, reading progress, revisions, and favorites.
                </span>
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleExportData}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-soft transition hover:border-accent/40 hover:text-accent"
                  >
                    <Download className="h-3.5 w-3.5 text-accent" />
                    <span>Export Backup</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink shadow-soft transition hover:border-accent/40 hover:text-accent"
                  >
                    <Upload className="h-3.5 w-3.5 text-accent" />
                    <span>Restore Backup</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json"
                    onChange={handleImportData}
                    className="hidden"
                  />

                  <button
                    type="button"
                    onClick={handleResetData}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                      resetConfirm
                        ? 'border-red-500 bg-red-500/10 text-red-600 dark:text-red-400'
                        : 'border-line bg-surface text-muted hover:border-red-500/40 hover:text-red-500'
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{resetConfirm ? 'Confirm Clear All?' : 'Reset All Data'}</span>
                  </button>
                </div>
              </div>

              {exportNotice && (
                <div className="flex items-center gap-2 rounded-xl bg-accent/10 px-4 py-2.5 text-xs font-medium text-accent">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{exportNotice}</span>
                </div>
              )}
            </div>
          </SettingCard>

          {(hiddenBuiltinTopics.length > 0 || restoreNotice) && (
            <SettingCard
              layout="stacked"
              title={`Hidden Built-in Notes (${hiddenBuiltinTopics.length})`}
              description="Built-in notes that were deleted or hidden from your library. Restore any note to make it visible again."
            >
              <div className="space-y-3">
                {restoreNotice && (
                  <div className="flex items-center gap-2 rounded-xl bg-accent/10 px-4 py-2.5 text-xs font-medium text-accent">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{restoreNotice}</span>
                  </div>
                )}

                {hiddenBuiltinTopics.length > 0 && (
                  <div className="grid gap-2 sm:grid-cols-2">
                    {hiddenBuiltinTopics.map((topic) => (
                      <div
                        key={topic.meta.slug}
                        className="flex items-center justify-between gap-3 rounded-xl border border-line bg-surface-2/40 px-3.5 py-2"
                      >
                        <span className="text-xs font-medium text-ink truncate">
                          {topic.meta.title}
                        </span>
                        <button
                          type="button"
                          disabled={!hasAuthoritativeLoad || !hasDeletedNotesLoad || notesLoading || Boolean(notesLoadError || deletedNotesError)}
                          onClick={async () => {
                            await restoreNote(topic.id);
                            setRestoreNotice(`Restored "${topic.meta.title}" to your library.`);
                            setTimeout(() => setRestoreNotice(null), 3500);
                          }}
                          className="inline-flex items-center gap-1.5 shrink-0 rounded-lg border border-accent/30 bg-accent/10 px-2.5 py-1 text-xs font-semibold text-accent hover:bg-accent/20 disabled:opacity-50 transition"
                        >
                          <RotateCcw className="h-3 w-3" />
                          Restore
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </SettingCard>
          )}

          <SettingCard
            layout="stacked"
            title="Content"
            description="A live snapshot of the topics, palettes, and storage backing your library."
          >
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-line bg-surface-2/30 p-3.5">
                <div className="flex items-center gap-2 text-muted">
                  <Palette className="h-4 w-4 text-accent" />
                  <span className="text-xs font-medium">Palettes</span>
                </div>
                <p className="mt-1.5 text-lg font-bold text-ink">{COLOR_SCHEME_OPTIONS.length}</p>
                <span className="text-[11px] text-muted">
                  {SCHEME_META[settings.colorScheme].name} active
                </span>
              </div>

              <div className="rounded-xl border border-line bg-surface-2/30 p-3.5">
                <div className="flex items-center gap-2 text-muted">
                  <BookOpen className="h-4 w-4 text-accent" />
                  <span className="text-xs font-medium">Total Topics</span>
                </div>
                <p className="mt-1.5 text-lg font-bold text-ink">{libraryStats.totalTopics}</p>
                <span className="text-[11px] text-muted">
                  Across {libraryStats.categoryCount}{' '}
                  {libraryStats.categoryCount === 1 ? 'category' : 'categories'}
                </span>
              </div>

              <div className="rounded-xl border border-line bg-surface-2/30 p-3.5">
                <div className="flex items-center gap-2 text-muted">
                  <Layers className="h-4 w-4 text-accent" />
                  <span className="text-xs font-medium">Library Mix</span>
                </div>
                <p className="mt-1.5 text-lg font-bold text-ink">{libraryStats.builtinCount}</p>
                <span className="text-[11px] text-muted">
                  Built-in · {libraryStats.customCount} custom
                </span>
              </div>

              <div className="rounded-xl border border-line bg-surface-2/30 p-3.5">
                <div className="flex items-center gap-2 text-muted">
                  <HardDrive className="h-4 w-4 text-accent" />
                  <span className="text-xs font-medium">Source</span>
                </div>
                <p className="mt-1.5 text-sm font-bold text-ink leading-7">
                  {libraryStats.isCloudSynced ? 'MDX + Cloud' : 'Local MDX'}
                </p>
                <span className="text-[11px] text-muted">
                  {libraryStats.isCloudSynced ? 'Synced via Supabase' : 'Stored on device'}
                </span>
              </div>
            </div>
          </SettingCard>
        </SettingGroup>

        <SettingGroup label="Security & Access">
          <SecuritySettingsSection />
        </SettingGroup>

        {import.meta.env.DEV && (
          <SettingGroup label="Developer Preview">
            <SettingCard
              title="Neural Ignition Full Sequence Preview"
              description="Development-only preview of Mark as Learned → Neural Ignition → Learned → Sequential Revision Controls. Does not modify notes, Supabase, or learning activity."
            >
              <div className="flex flex-wrap items-center gap-3">
                <NoteRevisionActions
                  topicSlug="__dev-preview-neural-ignition__"
                  topicTitle="The JavaScript Event Loop"
                  isLearned={previewLearned}
                  isLearningHydrated
                  onMarkLearned={async () => {
                    setPreviewLearned(true);
                    triggerNeuralIgnition({
                      operationId: `preview-${Date.now()}`,
                      slug: '__dev-preview-neural-ignition__',
                      noteTitle: 'The JavaScript Event Loop',
                      isPreview: true,
                    });
                  }}
                  onRevise={async () => undefined}
                  onOpenHistory={() => {}}
                />
                {previewLearned && (
                  <NeuralActionButton
                    variant="neutral"
                    presentation="full"
                    onClick={() => setPreviewLearned(false)}
                    icon={<RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                  >
                    Reset Preview
                  </NeuralActionButton>
                )}
              </div>
            </SettingCard>
          </SettingGroup>
        )}
      </div>
      </div>
    </>
  );
}

function SettingGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-3">
      <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-muted">{label}</h2>
      <div className="space-y-4">{children}</div>
    </div>
  );
}

export function SettingIcon() {
  return <Check className="h-4 w-4" />;
}
