# Architecture Audit & CRUD Readiness Report

---

## Executive Summary

The Second Brain is currently architected as a **static, read-only developer knowledge base** compiled at build time via Vite and `@mdx-js/rollup`. Content consists of **27 `.mdx` notes** organized across 8 categories under `src/content/`.

To support full **Create, Read, Update, and Delete (CRUD)** while preserving every existing MDX file and custom component—and laying a clean foundation for future Supabase integration—the architecture requires a transition from **static compile-time aggregation** to a **hybrid repository pattern with reactive state management**.

This audit details the current implementation, identifies existing constraints, proposes an extensible data model and repository architecture, and outlines a step-by-step implementation plan.

---

## 1. Current Architecture Overview

### 1.1 Tech Stack & Build Pipeline
- **Core Framework:** React 18.3.1, TypeScript 5.5.3, Vite 7.3.7.
- **Styling & Design System:** Tailwind CSS 3.4.1 using CSS variable tokens (`var(--surface)`, `var(--ink)`, `var(--accent)`, `var(--line)`) with dynamic theme switching across 6 palettes.
- **Routing:** React Router DOM 7.18.5 (`/`, `/notes`, `/notes/:slug`, `/categories`, `/categories/:slug`, `/bookmarks`, `/favorites`, `/recent`, `/settings`).
- **MDX Compilation:** `@mdx-js/rollup` configured in `vite.config.ts`. MDX files are parsed at Vite build/dev time into standard React component modules exporting `{ default: ComponentType, meta: TopicMeta }`.

### 1.2 Note Discovery & In-Memory Registry (`src/lib/contentRegistry.ts`)
- Notes are discovered via Vite glob imports:
  ```ts
  const topicModules = import.meta.glob<TopicModule>('/src/content/**/*.mdx', { eager: true });
  const topicSources = import.meta.glob<string | { default: string }>('/src/content/**/*.mdx', {
    eager: true,
    query: '?raw',
    import: 'default',
  });
  ```
- `loadedTopics` parses `meta`, strips JSX/MDX formatting for `plainText`, calculates `codeExamples`, and extracts `toc` (Table of Contents) using regex on raw source.
- Exported as a static array `libraryTopics: Topic[]`, alongside helper utilities: `getTopic(slug)`, `getTopicsForCategory(categorySlug)`, `getAdjacentTopics(slug)`, `getRecentlyAddedTopics(limit)`, and `libraryStats`.

### 1.3 Routing & Note Display
- Route `/notes/:slug` activates `TopicPage.tsx`.
- Note lookup is synchronous via `getTopic(slug)`. If not found, redirects to `/404`.
- Note rendering uses `@mdx-js/react` `<MDXProvider components={mdxComponents}>` wrapping `<topic.Content />`.

### 1.4 State Management & Local Persistence
| Domain | Context / Service | Storage Key | Data Format | Lookup Key |
|---|---|---|---|---|
| **Bookmarks & Recents** | `UserDataContext.tsx` | `second-brain.user-data` | `{ bookmarks: string[], recent: RecentView[] }` | `slug` |
| **Favorites** | `FavoritesContext.tsx` / `favorites.ts` | `second-brain.favorites` | `string[]` (array of slugs) | `slug` |
| **Reading Progress** | `readingProgress.ts` / `useReadingProgress.tsx` | `second-brain.reading-progress` | `Record<string, number>` (0.0 to 1.0) | `slug` |
| **Revisions & Spaced Repetition** | `RevisionContext.tsx` / `revisionService.ts` | `second-brain.revisions` | `Record<string, RevisionRecord[]>` | `slug` |
| **Settings & UI State** | `SettingsContext.tsx` | `second-brain.settings` | App settings (theme, font, sidebar collapse) | N/A |
| **Search Index** | `search.ts` (Fuse.js) | In-memory only | Initialized once with static `libraryTopics` | In-memory |

---

## 2. Existing MDX Content Architecture

### 2.1 File Organization & Categories
The repository contains 27 MDX notes structured across 8 directories defined in `src/data/categories.ts`:
- `src/content/javascript/` (8 notes)
- `src/content/react/` (5 notes)
- `src/content/react-native/` (3 notes)
- `src/content/nodejs/` (3 notes)
- `src/content/dsa/` (2 notes)
- `src/content/system-design/` (2 notes)
- `src/content/typescript/` (2 notes)
- `src/content/web-development/` (2 notes)

### 2.2 Metadata Schema (`TopicMeta`)
Every `.mdx` file exports a static `meta` object conforming to `src/types/content.ts`:
```ts
export interface TopicMeta {
  slug: string;          // Globally unique kebab-case string (e.g., 'javascript-closures')
  title: string;         // Human-readable title
  category: string;      // Category slug matching src/data/categories.ts
  subcategory?: string;  // Matches category.subcategories
  description: string;   // Note summary (1-2 sentences)
  tags: string[];        // Array of search keywords
  readingTime: number;   // Estimated minutes
  createdAt: string;     // ISO date string ('YYYY-MM-DD')
  updatedAt: string;     // ISO date string ('YYYY-MM-DD')
  featured?: boolean;    // Optional pin for hero cards
  order?: number;        // Explicit sort order in category
  related?: string[];    // Slugs of related topics
}
```

### 2.3 Custom MDX Components (`src/components/content/MdxComponents.tsx`)
The MDX provider injects 15 rich custom components and overrides standard HTML elements:
1. `CodeBlock`: PrismJS code highlighting with line numbers, highlighted lines, and per-line annotations.
2. `Callout`: Alert cards (`info`, `success`, `warning`, `danger`, `insight`, `important`, `remember`).
3. `FlowDiagram`: Mermaid.js renderer for architecture diagrams, sequence diagrams, and flowcharts.
4. `FormulaBlock`: KaTeX mathematical LaTeX expressions (inline or display block).
5. `ChartBlock`: Recharts visualization (line, bar, area, pie, scatter).
6. `ComparisonTable`: Feature-by-feature matrix.
7. `BeforeAfter`: Side-by-side code/syntax comparison.
8. `ConceptCard`: Core concept definition card with syntax samples.
9. `DataTable`: Data table with alignment and row highlight options.
10. `StepList`: Ordered visual step progression.
11. `KeyTakeaways` & `QuoteBlock`: Summaries and attributed quotes.
12. `Annotation`: Dotted-underline inline text with hover tooltip.
13. `HighlightText`: Inline badge text with status tones.
14. `ImageBlock`: Image display with caption and source credit.
15. HTML overrides: `h2`, `h3` (anchor link `#`), `pre` (auto-redirects mermaid to `FlowDiagram` and code to `CodeBlock`), `table`, `a`, `img`.

---

## 3. Proposed Note Data Model

To support CRUD while remaining 100% backward-compatible with existing features and ready for future Supabase storage:

### 3.1 Unified `Note` Type Definition

```ts
// src/types/note.ts (or extension of src/types/content.ts)

export type NoteSource = 'builtin' | 'user';

export interface NoteMeta extends TopicMeta {
  id: string;              // Primary Key: UUID (v4)
  source: NoteSource;      // 'builtin' for filesystem notes, 'user' for CRUD notes
  userId?: string | null;  // Ready for Supabase auth.users.id (null for anonymous/local)
  isArchived?: boolean;    // Soft-delete / archive flag
  version?: number;        // Revision counter for sync conflict resolution
}

export interface Note {
  id: string;
  meta: NoteMeta;
  plainText: string;
  codeExamples: number;
  toc: TocHeading[];
  
  // Content representation:
  // For builtin notes: precompiled React component from Vite @mdx-js/rollup
  Content?: ComponentType;
  
  // For user-created notes or edited raw source:
  content?: string;
}

// Backward-compatibility alias
export type Topic = Note;
```

### 3.2 Key Design Highlights
1. **ID vs. Slug:**
   - `id`: Internal UUID primary key (essential for Supabase, reliable references, and renaming notes without breaking relationships).
   - `slug`: Human-readable unique URL identifier for routing (`/notes/:slug`).
2. **Dual Content Support:**
   - Built-in MDX notes retain their precompiled `Content: ComponentType` for zero-overhead, instant rendering.
   - User-created or modified notes store raw `content: string` (Markdown / MDX syntax) and are rendered using a dynamic renderer that maps to the exact same `mdxComponents`.
3. **Supabase-Ready Schema Alignment:**
   - Table `notes`: `id (uuid, pk)`, `slug (text, unique)`, `title (text)`, `category (text)`, `subcategory (text)`, `description (text)`, `content (text)`, `tags (text[])`, `reading_time (int)`, `created_at (timestamptz)`, `updated_at (timestamptz)`, `user_id (uuid, fk)`, `is_archived (boolean)`.

---

## 4. Proposed Repository Architecture

To decouple the UI from storage engines (local storage today, Supabase tomorrow), a Repository Pattern is proposed:

```
┌────────────────────────────────────────────────────────┐
│                   React UI Layer                       │
│    (TopicPage, AllNotesPage, Dashboard, Sidebar, etc.) │
└───────────────────────────▲────────────────────────────┘
                            │ useNotes()
┌───────────────────────────┴────────────────────────────┐
│                    NotesProvider                       │
│       (Reactive Context, Cache, Search Re-indexing)    │
└───────────────────────────▲────────────────────────────┘
                            │ INoteRepository
┌───────────────────────────┴────────────────────────────┐
│               CompositeNoteRepository                  │
│       (Merges Built-in Notes + User CRUD Notes)        │
└───────────────▲────────────────────────▲───────────────┘
                │                        │
┌───────────────┴────────┐      ┌────────┴───────────────┐
│ BuiltinNoteRepository  │      │   LocalNoteRepository  │
│ (Reads contentRegistry)│      │  (IndexedDB / Storage) │
└────────────────────────┘      └────────────────────────┘
                                         │ (Future Phase)
                                ┌────────┴───────────────┐
                                │  SupabaseNoteRepository│
                                │ (Remote PostgreSQL)    │
                                └────────────────────────┘
```

### 4.1 Interface Contract (`INoteRepository`)

```ts
export interface CreateNoteInput {
  title: string;
  slug?: string; // Auto-generated from title if omitted
  category: string;
  subcategory?: string;
  description: string;
  content: string;
  tags: string[];
  readingTime?: number; // Auto-calculated if omitted
}

export interface UpdateNoteInput {
  title?: string;
  slug?: string;
  category?: string;
  subcategory?: string;
  description?: string;
  content?: string;
  tags?: string[];
  readingTime?: number;
  featured?: boolean;
}

export interface INoteRepository {
  getAllNotes(): Promise<Note[]>;
  getNoteBySlug(slug: string): Promise<Note | null>;
  getNoteById(id: string): Promise<Note | null>;
  createNote(input: CreateNoteInput): Promise<Note>;
  updateNote(idOrSlug: string, input: UpdateNoteInput): Promise<Note>;
  deleteNote(idOrSlug: string): Promise<boolean>;
}
```

### 4.2 Handling Built-in Note Operations
- **Create:** Saved directly to user storage as `source: 'user'`.
- **Delete:**
  - If `source === 'user'`: permanently removed from user storage.
  - If `source === 'builtin'`: recorded as a tombstone (`tombstones: string[]` in storage) so it is hidden from the user without altering the static filesystem.
- **Update:**
  - If `source === 'user'`: updated in user storage.
  - If `source === 'builtin'`: creates a copy-on-write (COW) user override in user storage with `source: 'user'`.

---

## 5. Required Changes for CRUD

### 5.1 Elimination of Static Module-Level Maps
Currently, several critical components compute lookup maps at module evaluation time:
- `src/components/layout/Sidebar.tsx`:
  `const topicsByCategory = new Map(...)`
- `src/pages/DashboardPage.tsx`:
  `const allTopicsBySlug = new Map(...)`
- `src/components/dashboard/RetentionQueue.tsx`:
  `const topicsMap = new Map(...)`
- `src/components/revision/RevisionOverview.tsx`:
  `const topicsMap = new Map(...)`

**Required Change:** Move these lookups inside components wrapped in `useMemo` consuming notes from `useNotes()`. This ensures that creating, updating, or deleting a note immediately updates the Sidebar, Dashboard, Retention Queue, and Mastery HUD.

### 5.2 Dynamic Markdown/MDX Rendering for User Notes
- Built-in notes use precompiled React components (`topic.Content`).
- User notes need runtime Markdown rendering that injects all 15 custom components from `mdxComponents`.
- A unified `<NoteBody note={note} />` component will:
  - Render `<note.Content />` if `note.source === 'builtin'` and `note.Content` exists.
  - Render the user Markdown content through a component-aware renderer if `note.source === 'user'`.

### 5.3 Dynamic Search Re-indexing (`src/lib/search.ts`)
- Currently: `const fuse = new Fuse(libraryTopics, ...)` runs once at app launch.
- **Required Change:** Provide `updateSearchIndex(notes: Note[])` so when notes are added, edited, or deleted, Fuse.js re-indexes the collection.

### 5.4 Cascade Deletion Handlers
When a note is deleted, its slug/ID must be purged from related stores:
1. `UserDataContext`: Remove from `bookmarks` and `recent`.
2. `FavoritesContext`: Remove from `favorites`.
3. `readingProgress.ts`: Remove from `second-brain.reading-progress`.
4. `revisionService.ts`: Remove revision history from `second-brain.revisions`.

---

## 6. Risks & Backward-Compatibility Considerations

| Risk Area | Potential Issue | Mitigation Strategy |
|---|---|---|
| **Filesystem Integrity** | User creates or edits note, expecting `.mdx` file on disk to change. | The app runs entirely client-side in the browser. Clarify in UI that modifications are saved in local storage / workspace until exported or synced. |
| **Slug Collisions** | User creates a note with a title generating an existing slug. | Implement automatic collision resolution (e.g., `javascript-closures-1`). |
| **Local Storage Limits** | `localStorage` has a ~5MB quota limit. Large markdown notes could exceed this. | Store note metadata and user notes in `IndexedDB` (using native `idb` or a simple key-value store wrapper), keeping `localStorage` for light preferences. |
| **Custom Component Syntax** | User types invalid syntax in a custom component (e.g., malformed Mermaid diagram). | `FlowDiagram` already includes error fallback. Ensure the runtime renderer gracefully handles syntax errors with informative warning cards rather than crashing the page. |
| **URL Stability** | Renaming a note's title could change its slug and break existing bookmarks or browser history. | Allow explicit slug configuration or maintain slug aliases / internal UUID mapping. |

---

## 7. Step-by-Step Implementation Plan

### Phase 1: Data Model & Repository Core
1. Extend `src/types/content.ts` with `Note`, `NoteMeta`, `NoteSource`, and CRUD DTOs.
2. Implement `BuiltinNoteRepository` wrapping `contentRegistry.ts` (ensuring existing 27 notes are loaded with UUIDs and `source: 'builtin'`).
3. Implement `LocalNoteRepository` for client-side storage of user notes and tombstones.
4. Implement `CompositeNoteRepository` uniting built-in and user notes.

### Phase 2: Reactive State & Search Integration
1. Create `NotesContext` and `NotesProvider` wrapping the app in `src/App.tsx`.
2. Update `src/lib/search.ts` to support dynamic re-indexing.
3. Migrate `Sidebar.tsx`, `DashboardPage.tsx`, `AllNotesPage.tsx`, `RetentionQueue.tsx`, and `RevisionOverview.tsx` from static `libraryTopics` to `useNotes()`.

### Phase 3: Dynamic Note Content Renderer
1. Create `<NoteBody note={note} />` supporting both precompiled MDX components and runtime user markdown content.
2. Update `TopicPage.tsx` to use `<NoteBody />`.

### Phase 4: CRUD UI Workflows (Non-invasive)
1. Add "Create Note" button in `Sidebar.tsx` / `AllNotesPage.tsx`.
2. Add note editor modal/page with category/subcategory selector, tag input, and preview.
3. Add "Edit Note" and "Delete Note" actions with confirmation dialog to `TopicPage.tsx`.
4. Implement cascade cleanup in `UserDataContext`, `FavoritesContext`, and `RevisionContext`.

### Phase 5: Verification & Tests
1. Unit tests for repository operations (Create, Read, Update, Delete, Tombstones, Slug collisions).
2. Integration tests for cascade deletion (verifying bookmark, favorite, and revision removal).
3. Typecheck and build verification.
