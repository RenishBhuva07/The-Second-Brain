import { formatShortcutKeys, isMacPlatform, type ShortcutToken } from '@/lib/keyboardShortcuts';

export type KeyboardShortcutVariant = 'default' | 'elevated' | 'onAccent' | 'onPanel';

export interface KeyboardShortcutProps {
  keys: readonly ShortcutToken[];
  variant?: KeyboardShortcutVariant;
  fixedWidth?: boolean;
  ariaHidden?: boolean;
  className?: string;
}

const VARIANT_CLASSES: Record<KeyboardShortcutVariant, string> = {
  default: 'border-line bg-surface-2/85 text-muted',
  elevated: 'border-line bg-surface text-muted',
  onAccent: 'border-white/25 bg-black/15 text-white/90 group-hover:bg-black/25',
  onPanel: 'border-white/15 bg-white/[0.07] text-white/70 group-hover:border-white/25 group-hover:text-white/90',
};

/**
 * Standardized keyboard shortcut badge using semantic <kbd> markup.
 * Preserves consistent typography, sizing, alignment, and theme contrast across the app.
 */
export function KeyboardShortcut({
  keys,
  variant = 'default',
  fixedWidth = false,
  ariaHidden = true,
  className = '',
}: KeyboardShortcutProps) {
  const mac = isMacPlatform();
  const label = formatShortcutKeys(keys, mac);

  return (
    <kbd
      aria-hidden={ariaHidden || undefined}
      className={`inline-flex h-[18px] shrink-0 items-center justify-center rounded-[5px] border font-mono text-[10px] font-medium leading-none tracking-tight select-none transition-colors ${
        fixedWidth ? 'w-5 px-0' : 'min-w-[18px] px-1.5'
      } ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {label}
    </kbd>
  );
}
