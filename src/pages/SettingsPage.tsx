import { Check, Monitor, Moon, Sun } from 'lucide-react';import { PageHeader } from '@/components/ui/PageHeader';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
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
import { libraryTopics } from '@/lib/contentRegistry';
import type { LucideIcon } from 'lucide-react';

const THEME_ICONS: Record<ThemeMode, LucideIcon> = { light: Sun, dark: Moon, system: Monitor };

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
  const { settings, updateSettings } = useSettings();
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        eyebrow="Make it yours"
        title="Settings"
        description="Preferences are stored on this device and applied across the whole library."
      />

      <div className="space-y-6">
        <SettingCard title="Color scheme" description="Pick the palette used across the whole library.">
          <div className="flex flex-wrap justify-end gap-2">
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
        </SettingCard>

        <SettingCard title="Appearance" description="Choose light, dark, or follow your system.">
          <SegmentedControl
            label="Theme"
            value={settings.theme}
            onChange={(value: ThemeMode) => updateSettings({ theme: value })}
            options={THEME_OPTIONS.map((value) => ({
              value,
              label: THEME_ICONS[value].displayName ?? value.charAt(0).toUpperCase() + value.slice(1),
            }))}
          />
        </SettingCard>

        <SettingCard title="Text size" description="Scales all reading text across the library.">
          <SegmentedControl
            label="Text size"
            value={settings.fontSize}
            onChange={(value: FontSize) => updateSettings({ fontSize: value })}
            options={FONT_SIZE_OPTIONS.map((value) => ({ value, label: value.charAt(0).toUpperCase() + value.slice(1) }))}
          />
        </SettingCard>

        <SettingCard title="Reading width" description="How wide topic pages stretch while reading.">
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

        <SettingCard title="Content" description="A snapshot of the current library.">
          <p className="text-sm text-muted">
            {COLOR_SCHEME_OPTIONS.length} palettes · {libraryTopics.length}{' '}
            {libraryTopics.length === 1 ? 'topic' : 'topics'} across all categories, served entirely from local
            MDX files.
          </p>
        </SettingCard>
      </div>
    </div>
  );
}

function SettingCard({ title, description, children }: { title: string; description: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4 rounded-2xl border border-line bg-surface p-6 shadow-soft sm:flex-row sm:items-center sm:justify-between">
      <div className="max-w-sm">
        <h2 className="font-semibold text-ink">{title}</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">{description}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </section>
  );
}

export function SettingIcon() {
  return <Check className="h-4 w-4" />;
}
