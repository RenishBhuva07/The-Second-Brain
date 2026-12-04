export interface EditorSnapshot {
  content: string;
  selectionStart: number;
  selectionEnd: number;
}

export interface EditorHistoryState {
  past: EditorSnapshot[];
  present: EditorSnapshot;
  future: EditorSnapshot[];
  lastTypingAt: number | null;
}

export interface SelectionRange {
  start: number;
  end: number;
}

export type MarkdownFormatAction =
  | 'h2'
  | 'h3'
  | 'bold'
  | 'italic'
  | 'code'
  | 'codeblock'
  | 'list'
  | 'table';

export const MAX_HISTORY_ENTRIES = 150;
export const TYPING_COALESCE_MS = 600;

/**
 * Creates a fresh editor history state initialized with the note's initial markdown content.
 */
export function createEditorHistory(initialContent: string): EditorHistoryState {
  return {
    past: [],
    present: {
      content: initialContent,
      selectionStart: 0,
      selectionEnd: 0,
    },
    future: [],
    lastTypingAt: null,
  };
}

function shouldCoalesceTyping(
  state: EditorHistoryState,
  next: EditorSnapshot,
  now: number
): boolean {
  if (state.lastTypingAt === null) return false;
  if (now - state.lastTypingAt >= TYPING_COALESCE_MS) return false;

  const prevContent = state.present.content;
  const delta = next.content.length - prevContent.length;
  if (Math.abs(delta) !== 1) return false;
  if (next.selectionStart !== next.selectionEnd) return false;

  // Break burst on newline insertion
  if (delta === 1 && next.content[next.selectionStart - 1] === '\n') {
    return false;
  }

  // Break burst if the cursor jumped away from the previous contiguous typing position
  const expectedCursor = state.present.selectionStart + delta;
  if (Math.abs(next.selectionStart - expectedCursor) > 1) {
    return false;
  }

  // Break burst when starting a new word right after whitespace
  if (delta === 1 && next.selectionStart >= 2) {
    const prevChar = next.content[next.selectionStart - 2];
    const newChar = next.content[next.selectionStart - 1];
    if (/\s/.test(prevChar) && /\S/.test(newChar)) {
      return false;
    }
  }

  return true;
}

/**
 * Records a user typing/input change on the textarea, coalescing continuous keystrokes.
 */
export function recordTypingChange(
  state: EditorHistoryState,
  next: EditorSnapshot,
  now: number = Date.now()
): EditorHistoryState {
  if (next.content === state.present.content) {
    return {
      ...state,
      present: {
        ...state.present,
        selectionStart: next.selectionStart,
        selectionEnd: next.selectionEnd,
      },
    };
  }

  if (shouldCoalesceTyping(state, next, now)) {
    return {
      ...state,
      present: next,
      future: [],
      lastTypingAt: now,
    };
  }

  const nextPast = [...state.past, state.present].slice(-MAX_HISTORY_ENTRIES);
  return {
    past: nextPast,
    present: next,
    future: [],
    lastTypingAt: now,
  };
}

/**
 * Commits a discrete programmatic edit (toolbar format, snippet, link/tab update) as its own undo step.
 */
export function commitEditorChange(
  state: EditorHistoryState,
  next: EditorSnapshot,
  beforeSelection?: SelectionRange
): EditorHistoryState {
  if (next.content === state.present.content) {
    return state;
  }

  const beforeSnapshot: EditorSnapshot = {
    content: state.present.content,
    selectionStart: beforeSelection?.start ?? state.present.selectionStart,
    selectionEnd: beforeSelection?.end ?? state.present.selectionEnd,
  };

  const nextPast = [...state.past, beforeSnapshot].slice(-MAX_HISTORY_ENTRIES);
  return {
    past: nextPast,
    present: next,
    future: [],
    lastTypingAt: null,
  };
}

/**
 * Steps backward one snapshot in history, moving the current state to the redo stack.
 */
export function undoEditorHistory(
  state: EditorHistoryState,
  currentSelection?: SelectionRange
): EditorHistoryState {
  if (state.past.length === 0) {
    return state;
  }

  const previous = state.past[state.past.length - 1];
  const nextPast = state.past.slice(0, -1);
  const redoSnapshot: EditorSnapshot = {
    content: state.present.content,
    selectionStart: currentSelection?.start ?? state.present.selectionStart,
    selectionEnd: currentSelection?.end ?? state.present.selectionEnd,
  };

  return {
    past: nextPast,
    present: previous,
    future: [redoSnapshot, ...state.future].slice(0, MAX_HISTORY_ENTRIES),
    lastTypingAt: null,
  };
}

/**
 * Steps forward one snapshot from the redo stack.
 */
export function redoEditorHistory(
  state: EditorHistoryState,
  currentSelection?: SelectionRange
): EditorHistoryState {
  if (state.future.length === 0) {
    return state;
  }

  const next = state.future[0];
  const nextFuture = state.future.slice(1);
  const undoSnapshot: EditorSnapshot = {
    content: state.present.content,
    selectionStart: currentSelection?.start ?? state.present.selectionStart,
    selectionEnd: currentSelection?.end ?? state.present.selectionEnd,
  };

  return {
    past: [...state.past, undoSnapshot].slice(-MAX_HISTORY_ENTRIES),
    present: next,
    future: nextFuture,
    lastTypingAt: null,
  };
}

/**
 * Inserts a raw snippet at the given selection range and places the caret after it.
 */
export function insertMarkdownSnippet(
  content: string,
  selectionStart: number,
  selectionEnd: number,
  snippet: string
): EditorSnapshot {
  const safeStart = Math.max(0, Math.min(selectionStart, content.length));
  const safeEnd = Math.max(safeStart, Math.min(selectionEnd, content.length));
  const before = content.slice(0, safeStart);
  const after = content.slice(safeEnd);
  const nextPos = safeStart + snippet.length;

  return {
    content: before + snippet + after,
    selectionStart: nextPos,
    selectionEnd: nextPos,
  };
}

/**
 * Applies a toolbar formatting action at the current selection (wrapping selected text when present).
 */
export function applyMarkdownFormat(
  content: string,
  selectionStart: number,
  selectionEnd: number,
  action: MarkdownFormatAction
): EditorSnapshot {
  const safeStart = Math.max(0, Math.min(selectionStart, content.length));
  const safeEnd = Math.max(safeStart, Math.min(selectionEnd, content.length));
  const before = content.slice(0, safeStart);
  const selected = content.slice(safeStart, safeEnd);
  const after = content.slice(safeEnd);

  switch (action) {
    case 'bold': {
      const inner = selected || 'bold text';
      const formatted = `**${inner}**`;
      return {
        content: before + formatted + after,
        selectionStart: safeStart + 2,
        selectionEnd: safeStart + 2 + inner.length,
      };
    }
    case 'italic': {
      const inner = selected || 'italic text';
      const formatted = `*${inner}*`;
      return {
        content: before + formatted + after,
        selectionStart: safeStart + 1,
        selectionEnd: safeStart + 1 + inner.length,
      };
    }
    case 'code': {
      const inner = selected || 'inline code';
      const formatted = `\`${inner}\``;
      return {
        content: before + formatted + after,
        selectionStart: safeStart + 1,
        selectionEnd: safeStart + 1 + inner.length,
      };
    }
    case 'codeblock': {
      const inner = selected || 'function solve() {\n  \n}';
      const needsLeadingNewline = before.length > 0 && !before.endsWith('\n');
      const prefix = needsLeadingNewline ? '\n```ts\n' : '```ts\n';
      const formatted = `${prefix}${inner}\n\`\`\`\n\n`;
      return {
        content: before + formatted + after,
        selectionStart: safeStart + prefix.length,
        selectionEnd: safeStart + prefix.length + inner.length,
      };
    }
    case 'table': {
      const needsLeadingNewline = before.length > 0 && !before.endsWith('\n');
      const prefix = needsLeadingNewline ? '\n\n' : '';
      const tableSnippet = `| Column 1 | Column 2 |\n|---|---|\n|  |  |\n\n`;
      const formatted = prefix + tableSnippet;
      const firstCellOffset = prefix.length + '| Column 1 | Column 2 |\n|---|---|\n| '.length;
      return {
        content: before + formatted + after,
        selectionStart: safeStart + firstCellOffset,
        selectionEnd: safeStart + firstCellOffset,
      };
    }
    case 'h2': {
      const inner = selected || 'Heading Title';
      const formatted = `## ${inner}\n\n`;
      return {
        content: before + formatted + after,
        selectionStart: safeStart + 3,
        selectionEnd: safeStart + 3 + inner.length,
      };
    }
    case 'h3': {
      const inner = selected || 'Subheading';
      const formatted = `### ${inner}\n\n`;
      return {
        content: before + formatted + after,
        selectionStart: safeStart + 4,
        selectionEnd: safeStart + 4 + inner.length,
      };
    }
    case 'list': {
      if (selected) {
        const formatted = selected
          .split('\n')
          .map((line) => (line.trim() === '' || line.startsWith('- ') ? line : `- ${line}`))
          .join('\n');
        return {
          content: before + formatted + after,
          selectionStart: safeStart,
          selectionEnd: safeStart + formatted.length,
        };
      }
      const placeholder = '- List item\n- List item\n';
      return {
        content: before + placeholder + after,
        selectionStart: safeStart + 2,
        selectionEnd: safeStart + 11,
      };
    }
  }
}
