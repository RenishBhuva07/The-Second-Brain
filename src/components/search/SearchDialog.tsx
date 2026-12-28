import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, FileSearch, Search } from 'lucide-react';
import { searchTopics, splitHighlight } from '@/lib/search';
import { findTabMatchForQuery } from '@/lib/neuralTabs';
import { useNotes } from '@/context/NotesContext';
import { getCategory } from '@/data/categories';
import { KeyboardShortcut } from '@/components/ui/KeyboardShortcut';
import type { Topic } from '@/types/content';

const SUGGESTION_COUNT = 5;

interface SearchDialogProps {
  open: boolean;
  onClose: () => void;
}

export function SearchDialog({ open, onClose }: SearchDialogProps) {
  return <AnimatePresence>{open && <SearchPanel onClose={onClose} />}</AnimatePresence>;
}

function SearchPanel({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const { notes } = useNotes();
  const listRef = useRef<HTMLUListElement>(null);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const hasQuery = query.trim().length > 0;

  const results = useMemo(
    () => (hasQuery ? searchTopics(query, notes) : notes.slice(0, SUGGESTION_COUNT)),
    [hasQuery, query, notes],
  );
  const safeIndex = Math.min(activeIndex, Math.max(results.length - 1, 0));

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${safeIndex}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [safeIndex]);

  function openTopic(topic: Topic) {
    const tabMatch = hasQuery ? findTabMatchForQuery(topic, query) : null;
    if (tabMatch) {
      const targetUrl = tabMatch.headingId
        ? `/notes/${topic.meta.slug}#${tabMatch.headingId}`
        : `/notes/${topic.meta.slug}`;
      navigate(targetUrl, { state: { revealTabId: tabMatch.tabId } });
    } else {
      navigate(`/notes/${topic.meta.slug}`);
    }
    onClose();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onClose();
    } else if (event.key === 'ArrowDown' && results.length > 0) {
      event.preventDefault();
      setActiveIndex((safeIndex + 1) % results.length);
    } else if (event.key === 'ArrowUp' && results.length > 0) {
      event.preventDefault();
      setActiveIndex((safeIndex - 1 + results.length) % results.length);
    } else if (event.key === 'Enter' && results[safeIndex]) {
      event.preventDefault();
      openTopic(results[safeIndex]);
    }
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[12vh]"
    >
      <div className="absolute inset-0 bg-ink/40 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />

      <motion.div
        role="dialog"
        aria-modal="true"
        data-global-search-dialog="true"
        aria-label="Search notes"
        initial={{ opacity: 0, y: -14, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: -8, scale: 0.98 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        className="relative flex max-h-[70vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-lift"
      >
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search className="h-5 w-5 shrink-0 text-muted" aria-hidden="true" />
          <input
            autoFocus
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Search topics, tags and notes"
            aria-label="Search topics"
            aria-controls="search-results"
            aria-activedescendant={results[safeIndex] ? `search-option-${safeIndex}` : undefined}
            role="combobox"
            aria-expanded="true"
            autoComplete="off"
            className="h-14 w-full bg-transparent text-base text-ink outline-none placeholder:text-muted"
          />
          <KeyboardShortcut keys={['Esc']} variant="elevated" ariaHidden={false} />
        </div>

        <p className="px-4 pb-1 pt-3 text-xs font-semibold uppercase tracking-[0.14em] text-muted">
          {hasQuery ? `${results.length} ${results.length === 1 ? 'result' : 'results'}` : 'Suggested'}
        </p>

        {results.length > 0 ? (
          <ul ref={listRef} id="search-results" role="listbox" className="scrollbar-thin flex-1 overflow-y-auto px-2 pb-2">
            {results.map((topic, index) => {
              const isActive = index === safeIndex;
              return (
                <li
                  key={topic.meta.slug}
                  id={`search-option-${index}`}
                  role="option"
                  aria-selected={isActive}
                  data-index={index}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => openTopic(topic)}
                  className={`flex cursor-pointer items-center gap-3 rounded-xl px-3 py-3 transition-colors ${isActive ? 'bg-accent/10' : ''}`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink">
                      {splitHighlight(topic.meta.title, query).map((part, partIndex) =>
                        part.match ? (
                          <mark key={partIndex} className="rounded bg-accent/25 px-0.5 text-ink">{part.text}</mark>
                        ) : (
                          <span key={partIndex}>{part.text}</span>
                        ),
                      )}
                    </p>
                    <p className="mt-0.5 truncate text-xs text-muted">
                      {getCategory(topic.meta.category)?.title} · {topic.meta.description}
                    </p>
                  </div>
                  <ArrowRight
                    className={`h-4 w-4 shrink-0 text-accent transition-opacity ${isActive ? 'opacity-100' : 'opacity-0'}`}
                    aria-hidden="true"
                  />
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="flex flex-col items-center px-6 py-12 text-center">
            <div className="mb-4 rounded-2xl bg-accent/10 p-3 text-accent">
              <FileSearch className="h-6 w-6" aria-hidden="true" />
            </div>
            <p className="text-sm font-semibold text-ink">No notes match "{query.trim()}"</p>
            <p className="mt-1 text-sm text-muted">Try a tag such as Hooks or a shorter word.</p>
          </div>
        )}

        <div className="hidden items-center gap-4 border-t border-line bg-surface-2 px-4 py-2.5 text-xs text-muted sm:flex">
          <span className="inline-flex items-center gap-1.5">
            <KeyboardShortcut keys={['↑↓']} variant="elevated" ariaHidden={false} />
            <span>navigate</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <KeyboardShortcut keys={['Enter']} variant="elevated" ariaHidden={false} />
            <span>open</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <KeyboardShortcut keys={['Esc']} variant="elevated" ariaHidden={false} />
            <span>close</span>
          </span>
        </div>
      </motion.div>
    </motion.div>
  );
}

export type { Topic };
