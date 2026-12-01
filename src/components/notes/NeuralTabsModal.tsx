import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  PanelTop,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { resolveUniqueTabId } from '@/lib/neuralTabs';

export interface ConfigurableTabItem {
  id: string;
  label: string;
  rawBody: string;
  hasContent?: boolean;
}

export interface NeuralTabsModalProps {
  open: boolean;
  onClose: () => void;
  mode?: 'insert' | 'edit';
  initialTabs?: ConfigurableTabItem[];
  onConfirm: (tabs: ConfigurableTabItem[]) => void;
}

function createDefaultTabs(): ConfigurableTabItem[] {
  return [
    {
      id: 'tab-1',
      label: 'Tab 1',
      rawBody: 'Write content for Tab 1 here.',
      hasContent: false,
    },
    {
      id: 'tab-2',
      label: 'Tab 2',
      rawBody: 'Write content for Tab 2 here.',
      hasContent: false,
    },
  ];
}

export function NeuralTabsModal({
  open,
  onClose,
  mode = 'insert',
  initialTabs,
  onConfirm,
}: NeuralTabsModalProps) {
  const [tabs, setTabs] = useState<ConfigurableTabItem[]>(() => createDefaultTabs());
  const [pendingRemoveIndex, setPendingRemoveIndex] = useState<number | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (!open) return;
    setPendingRemoveIndex(null);
    setValidationError(null);

    if (mode === 'edit' && initialTabs && initialTabs.length > 0) {
      setTabs(initialTabs.map((t) => ({ ...t })));
    } else {
      setTabs(createDefaultTabs());
    }

    const timer = window.setTimeout(() => {
      inputRefs.current[0]?.focus();
      inputRefs.current[0]?.select();
    }, 30);
    return () => window.clearTimeout(timer);
  }, [open, mode, initialTabs]);

  // Capture Escape so closing this modal does not dismiss parent editor modal
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (pendingRemoveIndex !== null) {
          setPendingRemoveIndex(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, pendingRemoveIndex, onClose]);

  const handleRenameTab = (index: number, label: string) => {
    setValidationError(null);
    setTabs((prev) =>
      prev.map((tab, idx) => (idx === index ? { ...tab, label } : tab))
    );
  };

  const handleMoveTab = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= tabs.length) return;
    setPendingRemoveIndex(null);
    setTabs((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(targetIndex, 0, moved);
      return next;
    });
  };

  const handleAddTab = () => {
    setPendingRemoveIndex(null);
    setValidationError(null);
    const nextIndex = tabs.length;
    const defaultLabel = `Tab ${nextIndex + 1}`;
    const usedIds = new Set(tabs.map((t) => t.id));
    const newId = resolveUniqueTabId(`tab-${nextIndex + 1}`, defaultLabel, nextIndex, usedIds);
    const newTab: ConfigurableTabItem = {
      id: newId,
      label: defaultLabel,
      rawBody: `Write content for ${defaultLabel} here.`,
      hasContent: false,
    };
    setTabs((prev) => [...prev, newTab]);
    window.setTimeout(() => {
      const input = inputRefs.current[nextIndex];
      input?.focus();
      input?.select();
    }, 20);
  };

  const handleRequestRemove = (index: number) => {
    if (tabs.length <= 2) return;
    const target = tabs[index];
    if (!target) return;

    if (target.hasContent && target.rawBody.trim().length > 0) {
      setPendingRemoveIndex(index);
      return;
    }

    setTabs((prev) => prev.filter((_, idx) => idx !== index));
    setPendingRemoveIndex(null);
  };

  const handleConfirmRemove = () => {
    if (pendingRemoveIndex === null || tabs.length <= 2) return;
    setTabs((prev) => prev.filter((_, idx) => idx !== pendingRemoveIndex));
    setPendingRemoveIndex(null);
  };

  const handleSubmit = () => {
    if (tabs.length < 2) {
      setValidationError('Please configure at least 2 tabs.');
      return;
    }

    const emptyIdx = tabs.findIndex((t) => !t.label.trim());
    if (emptyIdx !== -1) {
      setValidationError(`Tab ${emptyIdx + 1} needs a label.`);
      inputRefs.current[emptyIdx]?.focus();
      return;
    }

    const cleaned = tabs.map((t) => ({
      ...t,
      label: t.label.trim(),
    }));

    onConfirm(cleaned);
    onClose();
  };

  const pendingTab = pendingRemoveIndex !== null ? tabs[pendingRemoveIndex] : null;

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center bg-ink/60 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="neural-tabs-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            transition={{ duration: 0.16 }}
            className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-lift"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-line px-5 py-4">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-accent/12 text-accent">
                  <PanelTop className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <h3 id="neural-tabs-modal-title" className="text-sm font-bold text-ink sm:text-base">
                    {mode === 'edit' ? 'Configure Neural Tabs' : 'Insert Neural Tabs'}
                  </h3>
                  <p className="text-xs text-muted">
                    Group related implementations, approaches, or sections into switchable tabs.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
                aria-label="Close Neural Tabs configurator"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Tab List */}
            <div className="scrollbar-thin flex-1 space-y-2.5 overflow-y-auto p-5">
              {tabs.map((tab, idx) => (
                <div
                  key={tab.id}
                  className="flex items-center gap-2 rounded-xl border border-line bg-canvas/50 p-2.5 transition focus-within:border-accent"
                >
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-[11px] font-semibold text-muted">
                    {idx + 1}
                  </span>

                  <div className="min-w-0 flex-1">
                    <input
                      ref={(el) => {
                        inputRefs.current[idx] = el;
                      }}
                      type="text"
                      value={tab.label}
                      onChange={(e) => handleRenameTab(idx, e.target.value)}
                      placeholder={`Tab ${idx + 1} label`}
                      aria-label={`Tab ${idx + 1} label`}
                      className="w-full bg-transparent text-xs font-medium text-ink outline-none placeholder:text-muted sm:text-sm"
                    />
                    {mode === 'edit' && tab.hasContent && (
                      <p className="mt-0.5 truncate text-[10px] text-muted">
                        Contains existing content (preserved)
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleMoveTab(idx, -1)}
                      disabled={idx === 0}
                      className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-30"
                      title="Move tab up"
                      aria-label={`Move "${tab.label || `Tab ${idx + 1}`}" up`}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveTab(idx, 1)}
                      disabled={idx === tabs.length - 1}
                      className="rounded-lg p-1.5 text-muted transition hover:bg-surface-2 hover:text-ink disabled:cursor-not-allowed disabled:opacity-30"
                      title="Move tab down"
                      aria-label={`Move "${tab.label || `Tab ${idx + 1}`}" down`}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRequestRemove(idx)}
                      disabled={tabs.length <= 2}
                      className="rounded-lg p-1.5 text-muted transition hover:bg-danger/10 hover:text-danger disabled:cursor-not-allowed disabled:opacity-30"
                      title={tabs.length <= 2 ? 'At least 2 tabs are required' : 'Remove tab'}
                      aria-label={`Remove "${tab.label || `Tab ${idx + 1}`}"`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}

              <button
                type="button"
                onClick={handleAddTab}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-line py-2.5 text-xs font-semibold text-muted transition hover:border-accent/50 hover:bg-accent/[0.04] hover:text-accent"
              >
                <Plus className="h-3.5 w-3.5" />
                Add Tab
              </button>

              {/* Inline destructive removal confirmation when removing a tab with content */}
              {pendingTab && (
                <div
                  role="alert"
                  className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-xs"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-ink">
                        Remove &ldquo;{pendingTab.label}&rdquo;?
                      </p>
                      <p className="mt-0.5 text-muted">
                        This tab contains content that will be removed from this tab group.
                      </p>
                      <div className="mt-2.5 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setPendingRemoveIndex(null)}
                          className="rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink transition hover:bg-surface-2"
                        >
                          Keep Tab
                        </button>
                        <button
                          type="button"
                          onClick={handleConfirmRemove}
                          className="rounded-lg bg-danger px-2.5 py-1 text-[11px] font-semibold text-white transition hover:opacity-90"
                        >
                          Remove Tab
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {validationError && (
                <p className="text-xs font-medium text-danger" role="alert">
                  {validationError}
                </p>
              )}
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between border-t border-line bg-canvas/40 px-5 py-3.5">
              <span className="text-[11px] text-muted">
                {tabs.length} tabs configured (min 2)
              </span>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-line px-4 py-2 text-xs font-semibold text-muted transition hover:bg-surface-2 hover:text-ink"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSubmit}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white shadow-soft transition hover:opacity-90"
                >
                  <Check className="h-3.5 w-3.5" />
                  {mode === 'edit' ? 'Update Tabs' : 'Insert Neural Tabs'}
                </button>
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
