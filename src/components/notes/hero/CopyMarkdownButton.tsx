import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy } from 'lucide-react';
import { NeuralActionButton } from '@/components/ui/NeuralActionButton';

interface CopyMarkdownButtonProps {
  onCopyMarkdown: () => Promise<boolean>;
}

const COPIED_RESET_DELAY_MS = 2000;

export function CopyMarkdownButton({ onCopyMarkdown }: CopyMarkdownButtonProps) {
  const [copied, setCopied] = useState(false);
  const [tooltipOpen, setTooltipOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; ready: boolean }>({
    top: 0,
    left: 0,
    ready: false,
  });

  const buttonRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const resetTimerRef = useRef<number | null>(null);
  const isMountedRef = useRef(true);
  const tooltipId = useId();

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const updatePosition = useCallback(() => {
    if (!buttonRef.current || !tooltipRef.current || typeof window === 'undefined') return;
    const rect = buttonRef.current.getBoundingClientRect();
    const tw = tooltipRef.current.offsetWidth || 96;
    const th = tooltipRef.current.offsetHeight || 28;
    const gap = 8;

    let left = rect.left + rect.width / 2 - tw / 2;
    left = Math.max(8, Math.min(left, window.innerWidth - tw - 8));

    let top = rect.top - th - gap;
    if (top < 8) {
      top = Math.min(window.innerHeight - th - 8, rect.bottom + gap);
    }

    setPos({ top, left, ready: true });
  }, []);

  useLayoutEffect(() => {
    if (!tooltipOpen) {
      setPos((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    updatePosition();
  }, [tooltipOpen, copied, updatePosition]);

  useEffect(() => {
    if (!tooltipOpen) return;
    const close = () => setTooltipOpen(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTooltipOpen(false);
    };
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [tooltipOpen]);

  const handleClick = async () => {
    const succeeded = await onCopyMarkdown();
    if (!succeeded || !isMountedRef.current) return;

    setCopied(true);
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }
    resetTimerRef.current = window.setTimeout(() => {
      if (isMountedRef.current) {
        setCopied(false);
      }
      resetTimerRef.current = null;
    }, COPIED_RESET_DELAY_MS);
  };

  const tooltipLabel = copied ? 'Markdown copied!' : 'Copy Markdown';

  return (
    <>
      <NeuralActionButton
        ref={buttonRef}
        variant="neutral"
        presentation="full"
        onClick={() => void handleClick()}
        onMouseEnter={() => setTooltipOpen(true)}
        onMouseLeave={() => setTooltipOpen(false)}
        onFocus={() => setTooltipOpen(true)}
        onBlur={() => setTooltipOpen(false)}
        aria-label={tooltipLabel}
        aria-describedby={tooltipOpen ? tooltipId : undefined}
        data-testid="copy-markdown-button"
        data-copied={copied ? 'true' : 'false'}
        icon={
          copied ? (
            <Check
              className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
          ) : (
            <Copy className="h-4 w-4" aria-hidden="true" />
          )
        }
        className="!w-9 !px-0"
      />

      {tooltipOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={tooltipRef}
            id={tooltipId}
            role="tooltip"
            data-testid="copy-markdown-tooltip"
            style={{
              position: 'fixed',
              top: pos.top,
              left: pos.left,
              opacity: pos.ready ? 1 : 0,
              visibility: pos.ready ? 'visible' : 'hidden',
            }}
            className="pointer-events-none z-[120] whitespace-nowrap rounded-lg border border-line bg-surface/95 px-2.5 py-1 text-xs font-medium text-ink shadow-lift backdrop-blur-md transition-opacity duration-150 motion-reduce:transition-none"
          >
            {tooltipLabel}
          </div>,
          document.body
        )}
    </>
  );
}
