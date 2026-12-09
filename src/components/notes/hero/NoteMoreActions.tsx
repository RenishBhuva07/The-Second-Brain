import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal, Pencil, RotateCcw, Trash2 } from 'lucide-react';
import { NeuralActionButton } from '@/components/ui/NeuralActionButton';

interface NoteMoreActionsProps {
  onEdit: () => void;
  onDelete: () => void;
  onRestorePreviousVersion?: () => void;
  deleteTitle?: string;
}

export function NoteMoreActions({
  onEdit,
  onDelete,
  onRestorePreviousVersion,
  deleteTitle = 'Delete note',
}: NoteMoreActionsProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; alignRight: boolean } | null>(
    null
  );
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!isOpen || !triggerRef.current) return;

    const updatePosition = () => {
      if (!triggerRef.current) return;
      const rect = triggerRef.current.getBoundingClientRect();
      const menuWidth = 184;
      const spaceRight = window.innerWidth - rect.left;
      const alignRight = spaceRight < menuWidth + 16;

      setCoords({
        top: rect.bottom + 8,
        left: alignRight ? Math.max(12, rect.right - menuWidth) : rect.left,
        alignRight,
      });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (
        menuRef.current &&
        !menuRef.current.contains(target) &&
        triggerRef.current &&
        !triggerRef.current.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div className="relative inline-flex">
      <NeuralActionButton
        ref={triggerRef}
        variant="neutral"
        presentation="full"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        aria-label="More note actions"
        title="More actions"
        icon={<MoreHorizontal className="h-4 w-4" aria-hidden="true" />}
        className="!w-9 !px-0"
      />

      {isOpen &&
        coords &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            aria-label="Note actions"
            style={{ top: coords.top, left: coords.left }}
            className={[
              'fixed z-[95] w-[184px] rounded-[14px] border p-1.5',
              'border-slate-300/95 bg-gradient-to-b from-slate-100 via-slate-200/95 to-slate-300/95',
              'dark:border-slate-600/80 dark:from-slate-800 dark:via-slate-800/95 dark:to-slate-900',
              'shadow-[0_12px_28px_-6px_rgba(15,23,42,0.22),inset_0_1px_0.5px_rgba(255,255,255,0.85)]',
              'dark:shadow-[0_14px_32px_-6px_rgba(0,0,0,0.6),inset_0_1px_0.5px_rgba(255,255,255,0.12)]',
            ].join(' ')}
          >
            {/* Subtle connecting pointer */}
            <span
              aria-hidden="true"
              className={`absolute -top-1.5 h-3 w-3 rotate-45 border-l border-t border-slate-300/95 bg-slate-100 dark:border-slate-600/80 dark:bg-slate-800 ${
                coords.alignRight ? 'right-3.5' : 'left-3.5'
              }`}
            />

            <div className="relative z-10 space-y-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsOpen(false);
                  onEdit();
                }}
                className="flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13px] font-semibold text-slate-800 transition-colors hover:bg-white/70 hover:text-slate-950 focus-visible:bg-white/70 focus-visible:outline-none dark:text-slate-200 dark:hover:bg-slate-700/70 dark:hover:text-white dark:focus-visible:bg-slate-700/70"
              >
                <Pencil className="h-4 w-4 shrink-0 text-slate-600 dark:text-slate-300" aria-hidden="true" />
                <span>Edit Note</span>
              </button>

              {onRestorePreviousVersion && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsOpen(false);
                    onRestorePreviousVersion();
                  }}
                  className="flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13px] font-semibold text-slate-800 transition-colors hover:bg-white/70 hover:text-slate-950 focus-visible:bg-white/70 focus-visible:outline-none dark:text-slate-200 dark:hover:bg-slate-700/70 dark:hover:text-white dark:focus-visible:bg-slate-700/70"
                >
                  <RotateCcw className="h-4 w-4 shrink-0 text-slate-600 dark:text-slate-300" aria-hidden="true" />
                  <span>Restore Previous Version</span>
                </button>
              )}

              <div className="my-1 h-px bg-slate-300/75 dark:bg-slate-700/80" role="separator" />

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsOpen(false);
                  onDelete();
                }}
                title={deleteTitle}
                className="flex w-full items-center gap-2.5 rounded-[10px] px-2.5 py-2 text-left text-[13px] font-semibold text-rose-600 transition-colors hover:bg-rose-500/12 hover:text-rose-700 focus-visible:bg-rose-500/12 focus-visible:outline-none dark:text-rose-400 dark:hover:bg-rose-500/15 dark:hover:text-rose-300 dark:focus-visible:bg-rose-500/15"
              >
                <Trash2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Delete Note</span>
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
