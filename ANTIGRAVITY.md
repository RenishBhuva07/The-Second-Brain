# ANTIGRAVITY.md — Adding and Updating The Second Brain Content

The Second Brain is a personal developer knowledge library. Real content lives in MDX files under
`src/content/`. Everything else (pages, navigation, theming, search) is application code
that adapts to the content automatically — the registry, category pages, search index,
statistics and dashboard all derive from what exists in `src/content/`.

**Golden rule:** Whenever new learning material is provided, preserve the user's original
explanation and intent. Do not automatically rewrite it into generic AI-generated
documentation. Organize and format it using the existing component library.

Content changes should touch ONLY:

- `src/content/<category>/<topic>.mdx` (new or edited notes)
- `src/data/categories.ts` (only when adding a brand-new category)
- `ANTIGRAVITY.md` (only to document a new component)

Never modify during routine content additions: anything in `src/app`, `src/components`,
`src/context`, `src/hooks`, `src/lib`, `src/pages`, `vite.config.ts`, `tailwind.config.js`,
`package.json`. If a change seems to require touching these, stop and re-read the
component list below — the existing library already covers it.

---

## 1. Architecture overview

- React 18 + TypeScript + Vite. No backend, no database — the site is fully static.
- Tailwind CSS with the design tokens defined via CSS variables in `src/index.css`
  (light and dark palettes; both must always be respected).
- MDX is compiled by `@mdx-js/rollup` (configured in `vite.config.ts`). Every `.mdx`
  file under `src/content/**` is discovered automatically by `src/lib/contentRegistry.ts`
  using `import.meta.glob`. There is no manual registration of topics anywhere.
- Content components are pre-mapped in `src/components/content/MdxComponents.tsx`, so
  MDX files can use them **without importing anything**.
- Search (Fuse.js), bookmarks, reading progress, recents and settings all read from the
  registry or localStorage — none need updates when content changes.

## 2. Where new MDX files belong

Category folder names are fixed by `src/data/categories.ts`:

| Category | Folder |
|---|---|
| JavaScript | `src/content/javascript/` |
| React.js | `src/content/react/` |
| React Native | `src/content/react-native/` |
| Node.js | `src/content/nodejs/` |
| Data Structures & Algorithms | `src/content/dsa/` |
| System Design | `src/content/system-design/` |
| TypeScript | `src/content/typescript/` |
| Web Development | `src/content/web-development/` |

## 3. Creating a new topic

Create `src/content/<category>/<kebab-case-name>.mdx`:

```mdx
export const meta = {
  slug: 'javascript-event-loop',
  title: 'The JavaScript Event Loop',
  category: 'javascript', // must match a slug in src/data/categories.ts
  subcategory: 'Event Loop', // must match one of that category's subcategories
  description: 'One or two sentences describing the note. This feeds cards and search.',
  tags: ['JavaScript', 'Async', 'Event Loop'],
  readingTime: 9, // minutes, your honest estimate
  createdAt: '2026-11-18', // ISO date, set to today
  updatedAt: '2026-11-18',
  featured: true, // optional, pins the note in "Recently added"
  order: 2, // optional, sorts topics inside a category
  related: ['javascript-promises'], // optional, slugs of related topics
};

## First section

Prose and components here. Everything below just works — no imports.
```

Rules:

- `slug` must be unique across the whole library and kebab-case.
- `category` must be an existing category slug; `subcategory` should match one of that
  category's `subcategories` array in `src/data/categories.ts`.
- The `meta` export is validated at build time; an unknown category skips the note with a
  console warning. Fix the category rather than adding a new one silently.
- Start the body with an `##` section. H2 and H3 headings automatically become the table
  of contents on the topic page (their text is the anchor id).

## 4. Updating an existing topic

- Open the MDX file, edit only what is needed, and bump `meta.updatedAt` to today.
- Keep the user's wording. Fix facts if they are wrong, but do not restyle working prose.
- Preserve every component call exactly; adjust props only when the content changes.

## 5. Creating a new category (rare)

1. Add an entry to `src/data/categories.ts` with `slug`, `title`, `description`, a
   `lucide-react` icon, an `accent` hex color, and a `subcategories` array.
2. Create the matching folder under `src/content/`.
3. The dashboard, categories page and counts update automatically.

Do not do this for one off notes; prefer existing categories.

## 6. Using the content components

All of these are available in MDX **without imports**. Props are validated by TypeScript
at build time.

### CodeBlock

Important: pass code with the `code` prop (a template literal), not as JSX children —
MDX parses children as JSX and braces in real code will break the build.

```mdx
<CodeBlock
  language="typescript"
  title="closure.ts"
  showLineNumbers
  highlightLines={[2, 5]}
  annotations={{ 5: 'name is captured from the outer scope' }}
  code={`function outer() {
  const name = "Renish";

  return function inner() {
    console.log(name);
  };
}`}
/>
```

Props: `code` (required string), `language`, `title`, `showLineNumbers` (default true),
`highlightLines` (array of 1-based line numbers), `annotations` (object keyed by line
number, rendered under the block).

For short fenced snippets with no annotations, plain markdown fences are fine:

````mdx
```javascript
console.log('hello');
```
````

(```mermaid` fences render as FlowDiagram automatically.)

### Callout

```mdx
<Callout type="warning" title="Watch out">
Watch out: <code>var</code> in a loop is shared across iterations.
</Callout>
```

`type` is one of `info | success | warning | danger | insight | important | remember`.
`title` is optional (a sensible default per type is used).

### DataTable

```mdx
<DataTable
  headers={['Method', 'Returns']}
  rows={[
    ['find', 'The matching item or undefined'],
    ['some', 'true if any item matches'],
  ]}
  align={['left', 'left']}
  highlightRows={[0]}
  caption="Optional caption under the table."
/>
```

`rows` cells accept strings or nested `<code>` elements. `align` is per column:
`left | center | right`.

### ComparisonTable

```mdx
<ComparisonTable
  title="Bridge vs new architecture"
  columns={['Old (bridge)', 'New (JSI)']}
  rows={[{ label: 'Communication', values: ['Async JSON batches', 'Synchronous direct calls'] }]}
/>
```

`columns` is the header list; `rows` is an array of `{ label, values }` where `values[i]`
aligns with `columns[i]`.

### ChartBlock (Recharts)

```mdx
<ChartBlock
  type="line" // bar | line | area | pie | scatter
  title="Operations as input grows"
  description="Comparing complexity classes."
  xKey="n"
  series={[{ key: 'linear', label: 'O(n)' }, { key: 'quadratic', label: 'O(n²)' }]}
  data={[
    { n: 10, linear: 10, quadratic: 100 },
    { n: 50, linear: 50, quadratic: 2500 },
  ]}
  xLabel="Input size (n)"
  yLabel="Operations"
  note="Optional footnote under the chart."
/>
```

Every key in `series[].key` must exist in each data row. Colors are automatic; pass
`color` on a series only to override. Never invent statistics — label illustrative
numbers as such in `note`.

### FlowDiagram (Mermaid)

```mdx
<FlowDiagram
  title="One turn of the event loop"
  chart={`
flowchart TD
    A["Run the task"] --> B{"Stack empty?"}
    B -- "Yes" --> C["Drain microtasks"]
`}
  caption="Optional caption."
/>
```

`chart` must be valid Mermaid. Supported: `flowchart`, `sequenceDiagram`,
`stateDiagram-v2`, `classDiagram`, `erDiagram`. Invalid syntax renders a visible error
panel instead of crashing, but validate before committing. Quote node labels that contain
brackets or special characters.

### StepList

```mdx
<StepList
  steps={[
    { title: 'Drain the microtask queue', description: 'Promise callbacks run to completion.' },
    { title: 'Take one macrotask', description: 'A timer or event callback runs next.' },
  ]}
/>
```

### HighlightText

```mdx
<HighlightText tone="warning">captured variables, not values</HighlightText>
```

`tone` is `accent | success | warning | danger` (default `accent`).

### Annotation

```mdx
<Annotation note="The scope chain walks outward from the innermost block.">
the engine resolves names by walking the scope chain
</Annotation>
```

Inline, dotted-underline text with a hover/focus tooltip. Use sparingly.

### FormulaBlock (KaTeX)

```mdx
<FormulaBlock tex="O(2n + 10) = O(n)" caption="Constants drop out of Big O." />
```

`inline` (boolean) renders inline instead of a centered block. `tex` uses standard
LaTeX; escape backslashes carefully inside MDX strings.

### ImageBlock

```mdx
<ImageBlock src="https://..." alt="Describe the image" caption="Optional." source="Optional credit." />
```

Use only real, hot-linkable image URLs (e.g. from Pexels search). Never guess URLs.

### BeforeAfter

```mdx
<BeforeAfter
  language="javascript"
  beforeLabel="Broken — var shares one binding"
  afterLabel="Fixed — let gives each iteration its own"
  before={`for (var i = 0; i < 3; i++) {\n  setTimeout(() => console.log(i));\n}\n// logs: 3, 3, 3`}
  after={`for (let i = 0; i < 3; i++) {\n  setTimeout(() => console.log(i));\n}\n// logs: 0, 1, 2`}
/>
```

Both sides are required; pass code as template-literal props.

### KeyTakeaways

```mdx
<KeyTakeaways
  items={[
    'A closure is a function plus the environment where it was defined.',
    'Captured variables stay alive as long as any function can reach them.',
  ]}
/>
```

Use once near the end of a note, or once per major section.

### QuoteBlock

```mdx
<QuoteBlock author="Kyle Simpson" source="You Don't Know JS">
Closure is when a function remembers its lexical scope.
</QuoteBlock>
```

### ConceptCard

```mdx
<ConceptCard term="The three states" example="pending → fulfilled | rejected">
Every promise is pending first, then settles exactly once.
</ConceptCard>
```

`example` is optional and renders as a small code line.

## 7. Standard note structure

A good note mixes formats rather than stacking text:

1. `##` opening definition (2-4 sentences, in the owner's voice).
2. A code example, table or diagram early — show, then tell.
3. `Callout` for pitfalls and insights as they arise.
4. `ComparisonTable` / `BeforeAfter` when two approaches compete.
5. `KeyTakeaways` at the end.

Do not force every component into one note. Empty lines between blocks; keep one blank
line around component blocks so markdown parses cleanly.

## 8. Metadata updates

- Editing content: bump `updatedAt`.
- Only set `createdAt` on first creation; never rewrite history.
- `featured: true` surfaces the note in "Recently added" emphasis; use sparingly.
- `order` controls position within a category; omit for alphabetical fallback.

## 9. Verifying the build

After any content change, from the project root:

```
npm run typecheck   # catches component prop and meta type errors
npm run build       # catches MDX syntax errors and produces dist/
```

Both must pass. Common MDX breakers, all avoidable:

- Real code passed as JSX children of `<CodeBlock>` — always use the `code` prop.
- Unescaped `<` or `{` in prose (write `&lt;`, or wrap in `<code>`).
- Template literal code that itself contains backticks — escape them (`\``).
- An unknown `meta.category`.

## 10. Files that must never be touched for content work

`src/App.tsx`, everything under `src/components`, `src/context`, `src/hooks`, `src/lib`,
`src/pages`, plus `vite.config.ts`, `tailwind.config.js`, `postcss.config.js`,
`tsconfig*.json`, `package.json`, `index.html`. The only sanctioned edits are new MDX
files under `src/content/`, entries in `src/data/categories.ts` for new categories, and
this document.
