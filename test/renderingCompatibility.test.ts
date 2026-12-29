import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  convertMdxToStructuredNote,
  parseMarkdownToStructuredBlocks,
  structuredBlocksToMarkdown,
} from "../src/lib/mdxConverter.ts";
import { ComparisonTable } from "../src/components/content/ComparisonTable.tsx";
import { NoteBody } from "../src/components/content/NoteBody.tsx";
import { NeuralIdentityPanel } from "../src/components/layout/sidebar/NeuralIdentityPanel.tsx";
import { NeuralCommandBar } from "../src/components/layout/sidebar/NeuralCommandBar.tsx";
import { StructuredContentRenderer } from "../src/components/content/StructuredContentRenderer.tsx";
import { DynamicMarkdown } from "../src/lib/dynamicMarkdown.tsx";
import {
  NotesContext,
  type NotesContextValue,
} from "../src/context/NotesContext.tsx";
import { UserDataProvider } from "../src/context/UserDataContext.tsx";
import {
  RoadmapContext,
  type RoadmapContextValue,
} from "../src/context/RoadmapContext.tsx";
import { FavoritesProvider } from "../src/context/FavoritesContext.tsx";
import { RevisionProvider } from "../src/context/RevisionContext.tsx";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { TopicPage } from "../src/pages/TopicPage.tsx";
import { NeuralChallengesSection } from "../src/components/notes/NeuralChallengesSection.tsx";
import { NeuralIQModalContent } from "../src/components/notes/NeuralIQModal.tsx";
import { NeuralChallengesEditor } from "../src/components/notes/NeuralChallengesEditor.tsx";
import { TableOfContents } from "../src/components/notes/TableOfContents.tsx";
import { buildTopicTocItems, resolveActiveHeadingId } from "../src/lib/toc.ts";
import { extractHeadings } from "../src/lib/noteUtils.ts";
import { CategoryMasteryList } from "../src/components/dashboard/CategoryMasteryList.tsx";
import { CategoryHero } from "../src/components/categories/CategoryHero.tsx";
import { MasteryHud } from "../src/components/dashboard/MasteryHud.tsx";
import { RevisionOverview } from "../src/components/revision/RevisionOverview.tsx";
import { CategoriesPage } from "../src/pages/CategoriesPage.tsx";
import { CategoryDetailPage } from "../src/pages/CategoryDetailPage.tsx";
import {
  BookmarkActionButton,
  FavoriteActionButton,
  NeuralActionButton,
} from "../src/components/ui/NeuralActionButton.tsx";
import { CategoryArtwork } from "../src/components/categories/artwork/CategoryArtwork.tsx";
import {
  CATEGORY_ARTWORK_REGISTRY,
  resolveCategoryArtwork,
} from "../src/components/categories/artwork/artworkRegistry.ts";
import { SubcategoryCombobox } from "../src/components/notes/SubcategoryCombobox.tsx";
import { getCategory } from "../src/data/categories.ts";
import { getSubcategorySuggestions } from "../src/lib/classification.ts";
import { BookmarksPage } from "../src/pages/BookmarksPage.tsx";
import { FavoritesPage } from "../src/pages/FavoritesPage.tsx";
import { AllNotesPage } from "../src/pages/AllNotesPage.tsx";
import { DashboardPage } from "../src/pages/DashboardPage.tsx";
import { NeuralConsciousnessBackground } from "../src/components/dashboard/NeuralConsciousnessBackground.tsx";
import { PageWatermarkBackground } from "../src/components/layout/PageWatermarkBackground.tsx";
import {
  DEFAULT_SETTINGS,
  SettingsContext,
} from "../src/context/SettingsContext.tsx";
import { SearchProvider } from "../src/context/SearchContext.tsx";
import { TopicCard } from "../src/components/notes/TopicCard.tsx";
import { categories } from "../src/data/categories.ts";
import {
  getCategoryReadingProgress,
  resetReadingProgressCache,
} from "../src/lib/readingProgress.ts";
import { NoteRenderContext } from "../src/components/content/NoteRenderContext.tsx";
import { computeNeuralDiff } from "../src/lib/neuralDiff/diffEngine.ts";
import {
  NeuralDiffEditorSurface,
  NeuralDiffToolbar,
  NeuralDiffView,
} from "../src/components/neuralDiff/index.ts";
import { NoteEditorModal } from "../src/components/notes/NoteEditorModal.tsx";
import { RoadmapEditorModal } from "../src/components/roadmap/RoadmapEditorModal.tsx";
import { NeuralInterviewSection } from "../src/components/notes/NeuralInterviewSection.tsx";
import { NeuralInterviewModal } from "../src/components/notes/NeuralInterviewModal.tsx";
import { QuestionActionButtons } from "../src/components/neuralInterview/QuestionActionButtons.tsx";
import { SegmentedControl } from "../src/components/ui/SegmentedControl.tsx";
import { ActiveRecallView } from "../src/components/neuralInterview/ActiveRecallView.tsx";
import { MockInterviewView } from "../src/components/neuralInterview/MockInterviewView.tsx";
import { InterviewDifficultyBadge } from "../src/components/neuralInterview/InterviewDifficultyBadge.tsx";
import { NeuralEloquenceArtwork } from "../src/components/neuralInterview/NeuralEloquenceArtwork.tsx";
import { ThemedIllustration } from "../src/components/content/ThemedIllustration.tsx";
import { ImageBlock } from "../src/components/content/ImageBlock.tsx";
import { createIllustrationRegistry } from "../src/lib/themedIllustrationRegistry.ts";
import { NeuralCelebrationProvider } from "../src/components/celebrations/NeuralCelebrationProvider.tsx";
import { NeuralCelebrationContext } from "../src/hooks/useNeuralCelebration.ts";
import { NeuralIgnition } from "../src/components/celebrations/NeuralIgnition.tsx";
import { NoteMetadata } from "../src/components/notes/hero/NoteMetadata.tsx";
import { NoteRevisionActions } from "../src/components/notes/hero/NoteRevisionActions.tsx";
import type { ContentBlock } from "../src/types/structuredContent.ts";
import type { Note } from "../src/types/content.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, "..");
const contentDir = path.join(rootDir, "src/content");

function walk(dir: string): string[] {
  let results: string[] = [];
  const list = fs.readdirSync(dir);
  for (const file of list) {
    const full = path.join(dir, file);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) {
      results = results.concat(walk(full));
    } else if (full.endsWith(".mdx")) {
      results.push(full);
    }
  }
  return results;
}

test("1. Rendering Compatibility: Formula blocks render valid KaTeX markup", () => {
  const formulaBlock: ContentBlock = {
    type: "formula",
    formula: "T(n) = O(n \\log n)",
    displayMode: "block",
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: [formulaBlock] }),
  );

  assert.ok(html.length > 0, "HTML output should not be empty");
  assert.ok(
    html.includes("katex") || html.includes("math"),
    "Should render KaTeX markup",
  );
  assert.ok(
    html.includes("figure"),
    "Display mode formula should be wrapped in figure",
  );
});

test("2. Rendering Compatibility: Callouts render appropriate tone and title", () => {
  const calloutBlock: ContentBlock = {
    type: "callout",
    variant: "warning",
    title: "Watch out for loops",
    content: "An unbounded loop can cause **catastrophic** thread blocking.",
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: [calloutBlock] }),
  );

  assert.ok(html.includes("Watch out for loops"), "Title must be present");
  assert.ok(html.includes("catastrophic"), "Content must be present");
  assert.ok(html.includes('role="note"'), 'Callout must have role="note"');
  assert.ok(
    html.includes("border-warning"),
    "Must apply warning variant styling",
  );
});

test("3. Rendering Compatibility: Comparison tables and Data tables render valid table markup", () => {
  const dataTableBlock: ContentBlock = {
    type: "data_table",
    headers: ["Algorithm", "Time", "Space"],
    rows: [
      ["Quick Sort", "O(n log n)", "O(log n)"],
      ["Merge Sort", "O(n log n)", "O(n)"],
    ],
    caption: "Sorting Complexities",
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, {
      blocks: [dataTableBlock],
    }),
  );

  assert.ok(html.includes("<table"), "Table tag must be present");
  assert.ok(html.includes("Quick Sort"), "Table data row must be present");
  assert.ok(html.includes("O(n log n)"), "Cell data must be present");
  assert.ok(html.includes("Sorting Complexities"), "Caption must be present");
});

test("4. Rendering Compatibility: Code blocks highlight syntax and render titles", () => {
  const codeBlock: ContentBlock = {
    type: "code_block",
    language: "typescript",
    code: "function hello(name: string): string {\n  return `Hello, ${name}`;\n}",
    filename: "example.ts",
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: [codeBlock] }),
  );

  assert.ok(html.includes("example.ts"), "Filename title must be present");
  assert.ok(html.includes("function"), "Code content must be present");
  assert.ok(
    html.includes("language-typescript") || html.includes("code"),
    "Code tag or class must be present",
  );
});

test("5. Rendering Compatibility: Mermaid blocks render figure container", () => {
  const mermaidBlock: ContentBlock = {
    type: "mermaid",
    diagram: "graph TD;\n  A-->B;\n  B-->C;",
    caption: "Architecture Flow",
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: [mermaidBlock] }),
  );

  assert.ok(html.includes("<figure"), "Mermaid block should render a figure");
  assert.ok(
    html.includes("Drawing diagram") || html.includes("svg"),
    "Should include diagram drawing state",
  );
});

test("6. Rendering Compatibility: Key takeaways and Step guides render structured lists", () => {
  const takeawaysBlock: ContentBlock = {
    type: "key_takeaways",
    items: [
      "Always measure before optimizing",
      "Hermes bytecode speeds up cold start",
    ],
  };

  const stepBlock: ContentBlock = {
    type: "step_guide",
    steps: [
      { title: "Step 1: Install", description: "Run npm install" },
      { title: "Step 2: Build", description: "Run npm run build" },
    ],
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, {
      blocks: [takeawaysBlock, stepBlock],
    }),
  );

  assert.ok(
    html.includes("Always measure before optimizing"),
    "Takeaway item must be present",
  );
  assert.ok(html.includes("Step 1: Install"), "Step title must be present");
  assert.ok(
    html.includes("Run npm install"),
    "Step description must be present",
  );
});

test("7. Rendering Compatibility: Annotations, Concept cards and Before/After blocks render smoothly", () => {
  const annotationBlock: ContentBlock = {
    type: "annotation_block",
    term: "Reconciliation",
    note: "The algorithm React uses to diff one tree with another.",
  };

  const beforeAfterBlock: ContentBlock = {
    type: "before_after",
    before: { code: "const a = 1;", label: "Bad" },
    after: { code: "const a: number = 1;", label: "Good" },
  };

  const conceptBlock: ContentBlock = {
    type: "concept_card",
    title: "Pure Functions",
    content: "Functions that return the same output given the same input.",
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, {
      blocks: [annotationBlock, beforeAfterBlock, conceptBlock],
    }),
  );

  assert.ok(html.includes("Reconciliation"), "Annotation term present");
  assert.ok(
    html.includes("diff one tree with another"),
    "Annotation note present",
  );
  assert.ok(html.includes("Pure Functions"), "Concept title present");
  assert.ok(
    html.includes("Bad") && html.includes("Good"),
    "BeforeAfter labels present",
  );
});

test("8. End-to-End Rendering Compatibility across all 27 Canonical Notes without MDX compilation", () => {
  const mdxFiles = walk(contentDir).sort();
  assert.equal(mdxFiles.length, 27, "Must have exactly 27 canonical MDX files");

  let renderedCount = 0;
  let totalBlocksRendered = 0;

  for (const file of mdxFiles) {
    const raw = fs.readFileSync(file, "utf8");
    const note = convertMdxToStructuredNote(raw, file);

    const html = renderToStaticMarkup(
      React.createElement(StructuredContentRenderer, {
        blocks: note.document.blocks,
      }),
    );

    assert.ok(
      html.length > 100,
      `Rendered HTML for ${note.slug} should be substantial`,
    );
    renderedCount++;
    totalBlocksRendered += note.document.blocks.length;
  }

  assert.equal(renderedCount, 27, "All 27 notes rendered successfully");
  assert.equal(
    totalBlocksRendered,
    377,
    "All 377 structured blocks rendered successfully",
  );
});

test("9. Regression: Inline HTML tags are formatted rather than displayed as literal text", () => {
  const paragraphBlock: ContentBlock = {
    type: "paragraph",
    text: "Check <code>var</code>, <code>===</code>, <code>null === undefined</code>, <em>variables</em>, and <em>join</em>.",
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, {
      blocks: [paragraphBlock],
    }),
  );

  assert.ok(
    !html.includes("&lt;code&gt;var&lt;/code&gt;"),
    "Must not display <code> as literal text",
  );
  assert.ok(
    !html.includes("&lt;em&gt;variables&lt;/em&gt;"),
    "Must not display <em> as literal text",
  );
  assert.ok(html.includes("<code"), "Must render real <code> HTML tag");
  assert.ok(html.includes("<em"), "Must render real <em> HTML tag");
  assert.ok(
    html.includes("null === undefined"),
    "Inline code content must match",
  );
});

test("10. Regression: Multiline code blocks preserve newlines, blank lines, and indentation", () => {
  const code =
    "function makeCounter() {\n  let count = 0;\n\n  return function increment() {\n    count += 1;\n    return count;\n  };\n}";
  const codeBlock: ContentBlock = {
    type: "code_block",
    language: "javascript",
    filename: "counter.js",
    code,
    highlightLines: [2],
    annotations: { 2: "count lives in the outer scope" },
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: [codeBlock] }),
  );

  // Line numbers should be rendered for each line (8 lines in total)
  assert.ok(html.includes(">1</span>"), "Line 1 must be numbered");
  assert.ok(html.includes(">2</span>"), "Line 2 must be numbered");
  assert.ok(html.includes(">8</span>"), "Line 8 must be numbered");
  assert.ok(
    html.includes("counter.js"),
    "Filename must be displayed in header",
  );
  assert.ok(html.includes("Line 2"), "Line annotation 2 must be rendered");
  assert.ok(
    html.includes("count lives in the outer scope"),
    "Annotation note must be rendered",
  );
  assert.ok(
    !html.includes("\\n"),
    "Literal \\n characters must not appear in rendered code",
  );
});

test("11. Regression: Intentional escape sequences and regular expressions are preserved", () => {
  const rawJsxCode = 'const regex = /\\n/;\nconst message = "hello\\nworld";';
  const codeBlock: ContentBlock = {
    type: "code_block",
    language: "javascript",
    filename: "escapes.js",
    code: rawJsxCode,
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: [codeBlock] }),
  );

  assert.ok(html.includes("regex"), "Must contain regex");
  assert.ok(html.includes("escapes.js"), "Must contain filename");
});

test("12. Regression: Nested code blocks inside annotations are parsed and rendered", () => {
  const annotationBlock: ContentBlock = {
    type: "annotation_block",
    term: 'Sometimes you want a remount.\n\n<CodeBlock language="jsx" title="ResetOnUser.tsx" showLineNumbers code={"<UserProfile key={userId} userId={userId} />"} />',
    note: "A key change is the cleanest way to force a full reset of a subtree.",
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, {
      blocks: [annotationBlock],
    }),
  );

  assert.ok(
    html.includes("Sometimes you want a remount."),
    "Annotated text must be rendered",
  );
  assert.ok(
    html.includes(
      "A key change is the cleanest way to force a full reset of a subtree.",
    ),
    "Tooltip note must be present",
  );
  assert.ok(
    !html.includes("&lt;CodeBlock"),
    "Must NOT display raw <CodeBlock> tag text",
  );
  assert.ok(
    html.includes("ResetOnUser.tsx"),
    "Nested code block title must be rendered",
  );
  assert.ok(
    html.includes("UserProfile"),
    "Nested code block code must be rendered",
  );
  assert.ok(
    html.includes("/>"),
    "JSX closing tag in code block must not be truncated",
  );
});

test("13. Regression: Side-by-side BeforeAfter comparison blocks have proper horizontal padding and responsive layout", () => {
  const beforeAfterBlock: ContentBlock = {
    type: "before_after",
    before: "const a = 1;",
    after: "const a = 2;",
    beforeLabel: "Sequential",
    afterLabel: "Parallel",
    language: "javascript",
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, {
      blocks: [beforeAfterBlock],
    }),
  );

  assert.ok(
    html.includes("Sequential") && html.includes("Parallel"),
    "Labels must be rendered",
  );
  assert.ok(
    html.includes("px-4 sm:px-5"),
    "Code span without line numbers must have horizontal padding",
  );
  assert.ok(html.includes("lg:grid-cols-2"), "Grid must be responsive");
});

test("14. Regression: Safe HTML entities, JSX curly escaping, and unknown tag handling", () => {
  const paragraphBlock: ContentBlock = {
    type: "paragraph",
    text: "Compare <code>{a: 1} === {a: 1}</code>, generic Box<T>, &lt;div&gt; to &lt;section&gt;, and &gt;= comparator.",
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, {
      blocks: [paragraphBlock],
    }),
  );

  assert.ok(
    html.includes("{a: 1} === {a: 1}"),
    "Curlys inside code must be rendered",
  );
  assert.ok(
    html.includes("Box&lt;T&gt;") || html.includes("Box<T>"),
    "Generics Box<T> must not be stripped or dropped",
  );
  assert.ok(html.includes("&gt;="), "Entity &gt;= must be decoded to >=");
});

test("15. Regression: Syntax highlighting graceful fallback for unknown language", () => {
  const codeBlock: ContentBlock = {
    type: "code_block",
    language: "unknown_obscure_lang",
    code: "foo bar baz <custom_tag>",
    filename: "test.unknown",
  };

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: [codeBlock] }),
  );

  assert.ok(html.includes("test.unknown"), "Filename title must be displayed");
  assert.ok(
    html.includes("foo bar baz &lt;custom_tag&gt;"),
    "Code must be escaped and safely rendered",
  );
});

test("16. Neural Links: NoteLink block renders connected card dynamically and handles unavailable or self links", () => {
  const targetNote: Note = {
    id: "22222222-2222-4222-8222-222222222222",
    meta: {
      id: "22222222-2222-4222-8222-222222222222",
      source: "user",
      slug: "bubble-sort-complete-guide",
      title: "Bubble Sort",
      category: "dsa",
      description: "Implementation, dry run, optimization, and complexity.",
      tags: ["Sorting"],
      readingTime: 5,
      createdAt: "2026-12-01",
      updatedAt: "2026-12-01",
    },
    plainText: "",
    codeExamples: 0,
    toc: [],
  };

  const mockNotesCtx = {
    notes: [targetNote],
    loading: false,
    getNoteBySlug: (slug: string) =>
      slug === targetNote.meta.slug ? targetNote : undefined,
    getNoteById: (id: string) =>
      id === targetNote.id ? targetNote : undefined,
    getNotesForCategory: () => [targetNote],
    getAdjacentNotes: () => ({}),
    getBacklinks: () => [],
  } as unknown as NotesContextValue;

  const blocks: ContentBlock[] = [
    {
      type: "noteLink",
      targetNoteId: targetNote.id,
      label: "Bubble Sort — Complete Guide",
    },
    {
      type: "noteLink",
      targetNoteId: "99999999-9999-4999-8999-999999999999",
      label: "Deleted Note",
    },
    {
      type: "noteLink",
      targetNoteId: "11111111-1111-4111-8111-111111111111",
    },
  ];

  const html = renderToStaticMarkup(
    React.createElement(
      NotesContext.Provider,
      { value: mockNotesCtx },
      React.createElement(
        NoteRenderContext.Provider,
        {
          value: {
            currentNoteId: "11111111-1111-4111-8111-111111111111",
            isPreview: false,
          },
        },
        React.createElement(StructuredContentRenderer, { blocks }),
      ),
    ),
  );

  assert.ok(
    html.includes("Bubble Sort — Complete Guide"),
    "Custom label must render",
  );
  assert.ok(
    html.includes("Implementation, dry run, optimization, and complexity."),
    "Target note description must render dynamically",
  );
  assert.ok(
    html.includes("/notes/bubble-sort-complete-guide"),
    "Link href must resolve dynamically to target note slug",
  );
  assert.ok(
    html.includes("Neural Link · Unavailable"),
    "Unavailable target must render graceful fallback",
  );
  assert.ok(
    html.includes("Self-reference ignored"),
    "Self-link must be guarded gracefully",
  );
});

test("17. Neural Tabs: StructuredContentRenderer and DynamicMarkdown render NeuralTabs with ARIA semantics and nested content", () => {
  const targetNote: Note = {
    id: "22222222-2222-4222-8222-222222222222",
    meta: {
      id: "22222222-2222-4222-8222-222222222222",
      source: "user",
      slug: "big-o-guide",
      title: "Big-O Guide",
      category: "dsa",
      description: "Time and space complexity.",
      tags: ["Complexity"],
      readingTime: 5,
      createdAt: "2026-12-01",
      updatedAt: "2026-12-01",
    },
    plainText: "",
    codeExamples: 0,
    toc: [],
  };

  const mockNotesCtx = {
    notes: [targetNote],
    loading: false,
    getNoteBySlug: (slug: string) =>
      slug === targetNote.meta.slug ? targetNote : undefined,
    getNoteById: (id: string) =>
      id === targetNote.id ? targetNote : undefined,
    getNotesForCategory: () => [targetNote],
    getAdjacentNotes: () => ({}),
    getBacklinks: () => [],
  } as unknown as NotesContextValue;

  const blocks: ContentBlock[] = [
    { type: "heading", level: 2, id: "definition", text: "Definition" },
    {
      type: "paragraph",
      text: "Bubble Sort repeatedly swaps adjacent out-of-order elements.",
    },
    {
      type: "neuralTabs",
      items: [
        {
          id: "basic",
          label: "Basic Approach",
          contentBlocks: [
            {
              type: "heading",
              level: 2,
              id: "configuration",
              text: "Configuration",
            },
            {
              type: "paragraph",
              text: "Standard Bubble Sort without early termination.",
            },
            {
              type: "code_block",
              language: "javascript",
              code: "function bubbleSort(arr) { return arr; }",
            },
            {
              type: "callout",
              variant: "tip",
              title: "Complexity",
              content: "Always O(n²).",
            },
            {
              type: "noteLink",
              targetNoteId: targetNote.id,
              label: "Big-O Guide",
            },
          ],
        },
        {
          id: "optimized",
          label: "Optimized Approach",
          contentBlocks: [
            { type: "paragraph", text: "Bubble Sort with swapped flag." },
          ],
        },
      ],
    },
    { type: "heading", level: 2, id: "conclusion", text: "Conclusion" },
    { type: "paragraph", text: "Use built-in sorting in production." },
  ];

  const html = renderToStaticMarkup(
    React.createElement(
      NotesContext.Provider,
      { value: mockNotesCtx },
      React.createElement(
        NoteRenderContext.Provider,
        {
          value: {
            currentNoteId: "11111111-1111-4111-8111-111111111111",
            isPreview: false,
          },
        },
        React.createElement(StructuredContentRenderer, { blocks }),
      ),
    ),
  );

  assert.ok(html.includes('role="tablist"'), "Must render ARIA tablist");
  assert.ok(html.includes('role="tab"'), "Must render ARIA tabs");
  assert.ok(html.includes('role="tabpanel"'), "Must render ARIA tabpanel");
  assert.ok(
    html.includes('aria-selected="true"'),
    "First tab must be selected by default",
  );
  assert.ok(
    html.includes("Basic Approach") && html.includes("Optimized Approach"),
    "All tab labels must render",
  );
  assert.ok(
    html.includes(
      "Bubble Sort repeatedly swaps adjacent out-of-order elements.",
    ),
    "Common content above tabs must render",
  );
  assert.ok(
    html.includes("Use built-in sorting in production."),
    "Common content below tabs must render",
  );
  assert.ok(
    html.includes("Standard Bubble Sort without early termination."),
    "Default tab paragraph must render",
  );
  assert.ok(html.includes("bubbleSort"), "Default tab code block must render");
  assert.ok(html.includes("Always O(n²)."), "Default tab callout must render");
  assert.ok(
    html.includes("/notes/big-o-guide"),
    "Default tab Neural Link must render",
  );
  assert.ok(
    !html.includes("Bubble Sort with swapped flag."),
    "Inactive tab content must not render concurrently",
  );

  // Verify borderless full-width section-level navigation (no boxed card / pill styles / reduced spacing)
  assert.ok(
    html.includes('class="neural-tabs my-8 w-full min-w-0"'),
    "NeuralTabs wrapper must be borderless and full-width",
  );
  assert.ok(
    !html.includes("neural-tabs my-8 overflow-hidden rounded-2xl"),
    "NeuralTabs wrapper must not use boxed card styles",
  );
  assert.ok(
    !html.includes("space-y-5"),
    "Tab content must use standard space-y-6 spacing, not reduced space-y-5",
  );
  assert.ok(
    html.includes('class="brain-prose space-y-6"'),
    "Tab content must render with standard brain-prose space-y-6",
  );
  assert.ok(
    html.includes("overflow-x-auto"),
    "Tablist must support horizontal scrolling when needed",
  );

  // Verify DynamicMarkdown live preview rendering + malformed incomplete tab resilience
  const previewMd = [
    "<NeuralTabs>",
    '<TabItem id="t1" label="Preview Tab 1">',
    "Preview body with `inline`.",
    "</TabItem>",
    '<TabItem id="t2" label="Preview Tab 2">',
    "Second preview body.",
    "</TabItem>",
    "</NeuralTabs>",
    "",
    "<NeuralTabs>",
    '<TabItem label="Unclosed While Typing">',
    "Still typing...",
  ].join("\n");

  const previewHtml = renderToStaticMarkup(
    React.createElement(
      NotesContext.Provider,
      { value: mockNotesCtx },
      React.createElement(
        NoteRenderContext.Provider,
        {
          value: {
            currentNoteId: "11111111-1111-4111-8111-111111111111",
            isPreview: true,
          },
        },
        React.createElement(DynamicMarkdown, { content: previewMd }),
      ),
    ),
  );

  assert.ok(
    previewHtml.includes("Preview Tab 1") &&
      previewHtml.includes("Preview Tab 2"),
  );
  assert.ok(previewHtml.includes("Preview body with"));
  assert.ok(previewHtml.includes("Unclosed While Typing"));
  assert.ok(previewHtml.includes("Still typing..."));
});

test("14. Category Cards: CategoryMasteryList & CategoriesPage render watermarks, single-line link, and identical progress", () => {
  const storage = new Map<string, string>();
  const prevWindow = (globalThis as unknown as { window?: unknown }).window;
  (globalThis as unknown as { window: unknown }).window = {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
      removeItem: (key: string) => {
        storage.delete(key);
      },
      clear: () => {
        storage.clear();
      },
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  try {
    const sampleNotes: Note[] = [
      ...Array.from({ length: 8 }, (_, idx) => ({
        id: `js-${idx + 1}`,
        meta: {
          id: `js-${idx + 1}`,
          slug: `js-topic-${idx + 1}`,
          title: `JS Topic ${idx + 1}`,
          category: "javascript",
          description: "JS desc",
          tags: ["javascript"],
          readingTime: 5,
          createdAt: "2026-01-01",
          updatedAt: "2026-01-01",
          source: "builtin" as const,
        },
        plainText: "JS content",
        codeExamples: 0,
        toc: [],
      })),
    ];

    const progressMap: Record<string, number> = {
      "js-topic-1": 1,
      "js-topic-2": 0.92,
      "js-topic-3": 0.4,
    };
    resetReadingProgressCache();
    storage.set("second-brain.reading-progress", JSON.stringify(progressMap));
    // Populate ALL 8 JS topics into recent views to prove CategoryHero no longer inflates to 100%
    storage.set(
      "second-brain.user-data",
      JSON.stringify({
        bookmarks: [],
        recent: sampleNotes
          .filter((n) => n.meta.category === "javascript")
          .map((n, idx) => ({ slug: n.meta.slug, viewedAt: 1000 + idx })),
      }),
    );

    const categoryProgress = categories.map((cat) =>
      getCategoryReadingProgress(cat, sampleNotes, progressMap),
    );

    const mockNotesCtx: NotesContextValue = {
      notes: sampleNotes,
      loading: false,
      getNoteBySlug: (slug) => sampleNotes.find((n) => n.meta.slug === slug),
      getNoteById: (id) => sampleNotes.find((n) => n.id === id),
      getNotesForCategory: (categorySlug) =>
        sampleNotes.filter((n) => n.meta.category === categorySlug),
      getAdjacentNotes: () => ({}),
      getBacklinks: () => [],
      createNote: async () => {
        throw new Error("Not implemented");
      },
      updateNote: async () => {
        throw new Error("Not implemented");
      },
      deleteNote: async () => false,
      restoreNote: async () => false,
      resetNote: async () => false,
      refreshNotes: async () => {},
      repository: {} as NotesContextValue["repository"],
    };

    const masteryHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(CategoryMasteryList, { categoryProgress }),
      ),
    );

    assert.ok(
      masteryHtml.includes('href="/categories"'),
      "All categories link must point to /categories",
    );
    assert.ok(
      masteryHtml.includes("whitespace-nowrap"),
      "All categories link must prevent wrapping",
    );
    assert.ok(
      masteryHtml.includes("shrink-0"),
      "All categories link must prevent flex shrinking",
    );
    assert.ok(
      masteryHtml.includes('title="Data Structures &amp; Algorithms"'),
      "Long category title must expose tooltip",
    );
    assert.ok(
      masteryHtml.includes("Category Progress"),
      "Dashboard card must be renamed to Category Progress",
    );
    assert.ok(
      !masteryHtml.includes("Category Mastery"),
      "Dashboard card must no longer display Category Mastery",
    );
    assert.ok(
      masteryHtml.includes("25%"),
      "Category Progress must show 25% for 2 of 8 completed",
    );
    assert.ok(
      masteryHtml.includes("Read") && masteryHtml.includes("Learn") && masteryHtml.includes("Revise"),
      "Category Progress must show Read, Learn, and Revise bars",
    );
    assert.ok(
      masteryHtml.includes("h-[76px] w-[76px]"),
      "Category Mastery cards must render compact watermark",
    );
    assert.ok(
      masteryHtml.includes("inset-y-0 -right-2"),
      "Category Mastery watermark must be center-right positioned",
    );
    assert.ok(
      masteryHtml.includes("h-4 w-4"),
      "Category Mastery cards must preserve foreground icon",
    );

    const browseHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          NotesContext.Provider,
          { value: mockNotesCtx },
          React.createElement(
            UserDataProvider,
            null,
            React.createElement(CategoriesPage),
          ),
        ),
      ),
    );

    assert.ok(
      browseHtml.includes("Reading") && browseHtml.includes("Learning") && browseHtml.includes("Revision"),
      "Browse Categories cards must render Reading, Learning, and Revision labels",
    );
    assert.ok(
      browseHtml.includes("25%"),
      "Browse Categories must show identical 25% for JavaScript",
    );
    assert.ok(
      browseHtml.includes("8 topics"),
      "Browse Categories must show 8 topics",
    );
    assert.ok(
      browseHtml.includes("0 topics"),
      "Browse Categories must safely render empty categories",
    );
    assert.ok(
      browseHtml.includes("h-[152px] w-[152px] sm:h-[168px] sm:w-[168px]"),
      "Browse Categories cards must render oversized center-right watermark",
    );
    assert.ok(
      browseHtml.includes("inset-y-0 -right-4"),
      "Browse Categories watermark must be center-right positioned",
    );
    assert.ok(
      browseHtml.includes("opacity-[0.13] dark:opacity-[0.16]"),
      "Watermark must use refined light/dark opacity",
    );
    assert.ok(
      browseHtml.includes("h-6 w-6"),
      "Browse Categories cards must preserve foreground icon",
    );
    assert.ok(
      browseHtml.includes("pointer-events-none") &&
        browseHtml.includes('aria-hidden="true"'),
    );

    const jsCategoryObj = getCategory("javascript")!;
    const jsNotes = sampleNotes.filter((n) => n.meta.category === "javascript");
    const heroHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          NotesContext.Provider,
          { value: mockNotesCtx },
          React.createElement(
            UserDataProvider,
            null,
            React.createElement(
              FavoritesProvider,
              null,
              React.createElement(CategoryHero, {
                category: jsCategoryObj,
                topics: jsNotes,
                selectedSubcategory: "all",
                onSelectSubcategory: () => {},
              }),
            ),
          ),
        ),
      ),
    );

    assert.ok(
      heroHtml.includes(">25%<"),
      "CategoryHero must show identical 25% completion even when all 8 topics are in recent views",
    );
    assert.ok(
      heroHtml.includes("2 of 8 topics completed"),
      'CategoryHero must display "2 of 8 topics completed"',
    );
    assert.ok(
      heroHtml.includes("1 in progress"),
      "CategoryHero should show unobtrusive in-progress count",
    );
    assert.ok(
      !heroHtml.includes("Explored "),
      'CategoryHero must not display legacy "Explored X of Y" metric',
    );
    assert.ok(
      !heroHtml.includes(">100%<"),
      "CategoryHero must not report 100% when only 2 of 8 notes are completed",
    );

    const loadingMasteryHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(CategoryMasteryList, {
          categoryProgress,
          isLoading: true,
        }),
      ),
    );
    assert.ok(
      !loadingMasteryHtml.includes(">0%<") &&
        loadingMasteryHtml.includes("—") &&
        loadingMasteryHtml.includes("animate-pulse"),
      "Loading state must avoid showing misleading 0%",
    );

    const errorNoCacheHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(CategoryMasteryList, {
          categoryProgress,
          isLoading: false,
          syncError: "Network error",
          hasFallback: false,
          onRetrySync: () => {},
        }),
      ),
    );
    assert.ok(
      !errorNoCacheHtml.includes(">0%<") && errorNoCacheHtml.includes("—"),
      "Sync failure without cache must not fabricate 0%",
    );
    assert.ok(
      errorNoCacheHtml.includes("Retry"),
      "Sync failure must expose Retry action",
    );

    const errorWithFallbackHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(CategoryMasteryList, {
          categoryProgress,
          isLoading: false,
          syncError: "Network error",
          hasFallback: true,
          onRetrySync: () => {},
        }),
      ),
    );
    assert.ok(
      errorWithFallbackHtml.includes("25%"),
      "Sync failure with cache must preserve last synced progress",
    );
    assert.ok(
      errorWithFallbackHtml.includes("Showing last synced progress"),
      "Must indicate cached fallback",
    );
  } finally {
    resetReadingProgressCache();
    if (prevWindow === undefined) {
      delete (globalThis as unknown as { window?: unknown }).window;
    } else {
      (globalThis as unknown as { window: unknown }).window = prevWindow;
    }
  }
});

test("14. Rendering Compatibility: Dashboard MasteryHud renders metric watermarks with theme accents and preserves foreground content", () => {
  const html = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(MasteryHud, {
        readingStats: {
          overallPercent: 42,
          completedTopics: 11,
          inProgressTopics: 4,
          unstartedTopics: 12,
          totalTopics: 27,
        },
        retentionMetrics: {
          retentionHealthScore: 94,
          masteredCount: 3,
          inProgressCount: 2,
          dueTodayCount: 1,
          overdueCount: 0,
          totalUniqueRevised: 5,
          streakDays: 11,
        },
        neuralStreak: {
          currentStreak: 11,
          longestStreak: 11,
          activeToday: true,
          status: "active_today",
          totalActiveDays: 11,
          lastActiveDate: "2026-12-25",
          todayKey: "2026-12-25",
          currentWeekDays: [
            { date: "2026-12-21", weekdayIndex: 0, shortLabel: "Mo", active: true, isToday: false, isFuture: false },
            { date: "2026-12-22", weekdayIndex: 1, shortLabel: "Tu", active: true, isToday: false, isFuture: false },
            { date: "2026-12-23", weekdayIndex: 2, shortLabel: "We", active: true, isToday: false, isFuture: false },
            { date: "2026-12-24", weekdayIndex: 3, shortLabel: "Th", active: true, isToday: false, isFuture: false },
            { date: "2026-12-25", weekdayIndex: 4, shortLabel: "Fr", active: true, isToday: true, isFuture: false },
            { date: "2026-12-26", weekdayIndex: 5, shortLabel: "Sa", active: false, isToday: false, isFuture: true },
            { date: "2026-12-27", weekdayIndex: 6, shortLabel: "Su", active: false, isToday: false, isFuture: true },
          ],
        },
        totalBookmarks: 8,
        totalRevisions: 19,
      }),
    ),
  );

  // Foreground metrics & Neural Streak preserved
  assert.ok(html.includes("Library Coverage"));
  assert.ok(html.includes("42%"));
  assert.ok(html.includes("11 of 27 notes completed"));
  assert.ok(html.includes("Library Learning"));
  assert.ok(html.includes("Schedule Adherence"));
  assert.ok(html.includes("N/A"));
  assert.ok(html.includes("Neural Streak"));
  assert.ok(html.includes("11"));
  assert.ok(html.includes("days streak"));
  assert.ok(html.includes("Active today"));
  assert.ok(html.includes("Personal best"));
  assert.ok(html.includes("11 days"));
  for (const label of ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]) {
    assert.ok(html.includes(label), `Missing weekday label ${label}`);
  }
  assert.ok(html.includes("fill-amber-500"));
  assert.ok(html.includes("text-muted/35"));
  assert.ok(!html.includes("19 revisions"));
  assert.ok(!html.includes("8 pinned"));
  assert.ok(!html.includes('href="/bookmarks"'));

  // Watermark accents & geometry
  assert.ok(
    html.includes("text-accent"),
    "Library Coverage watermark uses theme accent token",
  );
  assert.ok(
    html.includes("text-purple-500"),
    "Schedule Adherence watermark uses purple accent token",
  );
  assert.ok(
    html.includes("text-amber-500"),
    "Study Streak watermark uses amber accent token",
  );
  assert.ok(
    html.includes("text-purple-500"),
    "Saved Notes watermark uses purple accent token",
  );
  assert.ok(
    html.includes("h-[90px] w-[90px] sm:h-[108px] sm:w-[108px]"),
    "Metric watermarks use proportional 90-108px sizing",
  );
  assert.ok(
    html.includes("inset-y-0 -right-1.5 sm:-right-2 flex items-center"),
    "Metric watermarks are vertically center-right aligned",
  );
  assert.ok(
    html.includes("opacity-[0.13] dark:opacity-[0.17]"),
    "Metric watermarks use light/dark opacity range",
  );
  assert.ok(
    html.includes("pointer-events-none absolute z-0 select-none"),
    "Metric watermarks are non-interactive and layered at z-0",
  );
  assert.ok(
    html.includes("relative z-10"),
    "Foreground card content sits above z-0 watermark",
  );
});

test("15. Rendering Compatibility: Most Revised Topics renders dynamic RankWatermark tiers and preserves foreground badges", () => {
  const sampleNotes: Note[] = [
    {
      id: "id-closures",
      meta: {
        id: "id-closures",
        slug: "closures",
        title: "Closures in JavaScript",
        category: "javascript",
        description: "Lexical scope and captured bindings.",
        tags: ["javascript"],
        readingTime: 8,
        createdAt: "2026-01-01",
        updatedAt: "2026-01-01",
        source: "builtin",
      },
      plainText: "Closures",
      codeExamples: 1,
      toc: [],
    },
    {
      id: "id-hooks",
      meta: {
        id: "id-hooks",
        slug: "hooks",
        title: "React Hooks Deep Dive",
        category: "react",
        description: "Rules of hooks and fiber cell storage.",
        tags: ["react"],
        readingTime: 10,
        createdAt: "2026-01-01",
        updatedAt: "2026-01-01",
        source: "builtin",
      },
      plainText: "Hooks",
      codeExamples: 1,
      toc: [],
    },
    {
      id: "id-caching",
      meta: {
        id: "id-caching",
        slug: "caching",
        title: "Distributed Caching",
        category: "system-design",
        description: "Write-through, write-back and eviction.",
        tags: ["system-design"],
        readingTime: 12,
        createdAt: "2026-01-01",
        updatedAt: "2026-01-01",
        source: "builtin",
      },
      plainText: "Caching",
      codeExamples: 0,
      toc: [],
    },
  ];

  const mockNotesCtx: NotesContextValue = {
    notes: sampleNotes,
    loading: false,
    getNoteBySlug: (slug) => sampleNotes.find((n) => n.meta.slug === slug),
    getNoteById: (id) => sampleNotes.find((n) => n.id === id),
    getNotesForCategory: (categorySlug) =>
      sampleNotes.filter((n) => n.meta.category === categorySlug),
    getAdjacentNotes: () => ({}),
    getBacklinks: () => [],
    createNote: async () => {
      throw new Error("Not implemented");
    },
    updateNote: async () => {
      throw new Error("Not implemented");
    },
    deleteNote: async () => false,
    restoreNote: async () => false,
    resetNote: async () => false,
    refreshNotes: async () => {},
    repository: {} as NotesContextValue["repository"],
  };

  const renderOverview = (
    mostRevised: Array<{
      slug: string;
      count: number;
      lastRevisedAt: number | null;
    }>,
  ) =>
    renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          NotesContext.Provider,
          { value: mockNotesCtx },
          React.createElement(RevisionOverview, {
            stats: {
              totalRevisions: mostRevised.reduce((sum, r) => sum + r.count, 0),
              uniqueTopicsRevised: mostRevised.length,
              revisionsToday: 2,
              revisionsThisWeek: 5,
              mostRevised,
            },
          }),
        ),
      ),
    );

  // Full 3-rank scenario
  const now = Date.now();
  const threeRankHtml = renderOverview([
    { slug: "closures", count: 6, lastRevisedAt: now - 3600_000 },
    { slug: "hooks", count: 4, lastRevisedAt: now - 7200_000 },
    { slug: "caching", count: 2, lastRevisedAt: now - 10800_000 },
  ]);

  assert.ok(threeRankHtml.includes("Top revised concepts"));
  assert.ok(threeRankHtml.includes("Rank #1 Master"));
  assert.ok(threeRankHtml.includes("Rank #2 Expert"));
  assert.ok(threeRankHtml.includes("Rank #3"));
  assert.ok(
    threeRankHtml.includes(">01<") &&
      threeRankHtml.includes("text-yellow-600 dark:text-yellow-400"),
    "Rank 1 displays gold 01 watermark",
  );
  assert.ok(
    threeRankHtml.includes(">02<") &&
      threeRankHtml.includes("text-slate-500 dark:text-slate-300"),
    "Rank 2 displays silver 02 watermark",
  );
  assert.ok(
    threeRankHtml.includes(">03<") &&
      threeRankHtml.includes("text-orange-700 dark:text-orange-400"),
    "Rank 3 displays bronze 03 watermark",
  );
  assert.ok(
    threeRankHtml.includes("overflow-hidden"),
    "Ranked cards clip watermark cleanly",
  );
  assert.ok(threeRankHtml.includes("Closures in JavaScript"));
  assert.ok(threeRankHtml.includes("8 min read"));

  // Dynamic reordering: hooks rises to Rank #1
  const reorderedHtml = renderOverview([
    { slug: "hooks", count: 9, lastRevisedAt: now - 1000 },
    { slug: "closures", count: 6, lastRevisedAt: now - 3600_000 },
  ]);
  const hooksIdx = reorderedHtml.indexOf("React Hooks Deep Dive");
  const closuresIdx = reorderedHtml.indexOf("Closures in JavaScript");
  const rank01Idx = reorderedHtml.indexOf(">01<");
  const rank02Idx = reorderedHtml.indexOf(">02<");
  assert.ok(
    rank01Idx > -1 && rank01Idx < hooksIdx,
    "01 watermark belongs to the new Rank #1 card",
  );
  assert.ok(
    rank02Idx > hooksIdx && rank02Idx < closuresIdx,
    "02 watermark belongs to the new Rank #2 card",
  );
  assert.equal(
    reorderedHtml.includes(">03<"),
    false,
    "No placeholder Rank #3 card is rendered when only 2 notes are ranked",
  );

  // Single ranked note: only 01 rendered
  const singleHtml = renderOverview([
    { slug: "caching", count: 1, lastRevisedAt: now - 1000 },
  ]);
  assert.ok(singleHtml.includes(">01<"));
  assert.equal(singleHtml.includes(">02<"), false);
  assert.equal(singleHtml.includes(">03<"), false);
});

test("16. Rendering Compatibility: BookmarksPage & FavoritesPage render context-specific watermarks while TopicCard defaults stay unchanged", () => {
  const storage = new Map<string, string>();
  const prevWindow = (globalThis as unknown as { window?: unknown }).window;
  (globalThis as unknown as { window: unknown }).window = {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
      removeItem: (key: string) => {
        storage.delete(key);
      },
      clear: () => {
        storage.clear();
      },
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  try {
    const sampleNote: Note = {
      id: "id-event-loop",
      meta: {
        id: "id-event-loop",
        slug: "event-loop",
        title: "JavaScript Event Loop",
        category: "javascript",
        description: "Call stack, microtask queue, and macrotask scheduling.",
        tags: ["javascript", "async", "runtime"],
        readingTime: 9,
        createdAt: "2026-01-01",
        updatedAt: "2026-01-15",
        source: "builtin",
      },
      plainText: "Event loop explanation",
      codeExamples: 2,
      toc: [],
    };

    // Note belongs to BOTH bookmarks and favorites simultaneously
    storage.set(
      "second-brain.user-data",
      JSON.stringify({ bookmarks: ["event-loop"], recent: [] }),
    );
    storage.set("second-brain.favorites", JSON.stringify(["event-loop"]));

    const mockNotesCtx: NotesContextValue = {
      notes: [sampleNote],
      loading: false,
      getNoteBySlug: (slug) => (slug === "event-loop" ? sampleNote : undefined),
      getNoteById: (id) => (id === "id-event-loop" ? sampleNote : undefined),
      getNotesForCategory: (categorySlug) =>
        categorySlug === "javascript" ? [sampleNote] : [],
      getAdjacentNotes: () => ({}),
      getBacklinks: () => [],
      createNote: async () => {
        throw new Error("Not implemented");
      },
      updateNote: async () => {
        throw new Error("Not implemented");
      },
      deleteNote: async () => false,
      restoreNote: async () => false,
      resetNote: async () => false,
      refreshNotes: async () => {},
      repository: {} as NotesContextValue["repository"],
    };

    const wrapProviders = (element: React.ReactElement) =>
      renderToStaticMarkup(
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(
            NotesContext.Provider,
            { value: mockNotesCtx },
            React.createElement(
              UserDataProvider,
              null,
              React.createElement(
                FavoritesProvider,
                null,
                React.createElement(RevisionProvider, null, element),
              ),
            ),
          ),
        ),
      );

    // 1. Default TopicCard (no watermark prop) even when bookmarked & favorited
    const defaultCardHtml = wrapProviders(
      React.createElement(TopicCard, {
        topic: sampleNote,
        bookmarked: true,
        onToggleBookmark: () => {},
        favorited: true,
        onToggleFavorite: () => {},
      }),
    );
    assert.equal(
      defaultCardHtml.includes("h-[144px] w-[144px]"),
      false,
      "Default TopicCard must not render any background watermark",
    );
    assert.equal(
      defaultCardHtml.includes("pointer-events-none absolute z-0 select-none"),
      false,
      "Default TopicCard must not render CardWatermark span",
    );

    // 2. BookmarksPage renders bookmark watermark ONLY (never star watermark)
    const bookmarksHtml = wrapProviders(React.createElement(BookmarksPage));
    assert.ok(bookmarksHtml.includes("JavaScript Event Loop"));
    assert.ok(
      bookmarksHtml.includes("pointer-events-none absolute z-0 select-none"),
      "Bookmarks card renders non-interactive z-0 watermark wrapper",
    );
    assert.ok(
      bookmarksHtml.includes('aria-hidden="true"'),
      "Bookmarks watermark is hidden from assistive technology",
    );
    assert.ok(
      bookmarksHtml.includes("h-[144px] w-[144px] sm:h-[160px] sm:w-[160px]"),
      "Bookmarks watermark uses 144-160px responsive dimensions",
    );
    assert.ok(
      bookmarksHtml.includes(
        "inset-y-0 -right-3 sm:-right-4 flex items-center",
      ),
      "Bookmarks watermark is vertically center-right positioned",
    );
    assert.ok(
      bookmarksHtml.includes("text-accent"),
      "Bookmarks watermark uses theme accent token",
    );
    assert.equal(
      bookmarksHtml.includes("fill-amber-400/20"),
      false,
      "Bookmarks card must never render the Favorites star watermark simultaneously",
    );
    assert.ok(
      bookmarksHtml.includes("relative z-10"),
      "Bookmarks foreground card content sits above z-0 watermark",
    );
    assert.ok(
      bookmarksHtml.includes("overflow-hidden"),
      "Card clips watermark cleanly",
    );
    assert.ok(
      bookmarksHtml.includes("9 min read") &&
        bookmarksHtml.includes("2 examples"),
    );

    // 3. FavoritesPage renders star watermark ONLY (never bookmark watermark)
    const favoritesHtml = wrapProviders(React.createElement(FavoritesPage));
    assert.ok(favoritesHtml.includes("JavaScript Event Loop"));
    assert.ok(
      favoritesHtml.includes("pointer-events-none absolute z-0 select-none"),
      "Favorites card renders non-interactive z-0 watermark wrapper",
    );
    assert.ok(
      favoritesHtml.includes("h-[144px] w-[144px] sm:h-[160px] sm:w-[160px]"),
      "Favorites watermark uses 144-160px responsive dimensions",
    );
    assert.ok(
      favoritesHtml.includes("text-amber-500 dark:text-amber-400"),
      "Favorites watermark uses golden amber accent color",
    );
    assert.ok(
      favoritesHtml.includes("fill-amber-400/20 dark:fill-amber-400/15"),
      "Favorites watermark uses subtle golden tinted fill",
    );
    // Ensure only 1 CardWatermark is rendered per card and it uses Star (lucide-star), not BookmarkCheck (lucide-bookmark-check)
    const watermarkMatches =
      favoritesHtml.match(/pointer-events-none absolute z-0 select-none/g) ??
      [];
    assert.equal(
      watermarkMatches.length,
      1,
      "Favorites card renders exactly one watermark",
    );
    assert.equal(
      favoritesHtml.includes(
        "pointer-events-none absolute z-0 select-none inset-y-0 -right-3 sm:-right-4 flex items-center text-accent",
      ),
      false,
      "Favorites card must never render the Bookmarks watermark",
    );

    // 4. AllNotesPage remains completely unchanged (no watermarks on note cards)
    const allNotesHtml = wrapProviders(React.createElement(AllNotesPage));
    assert.ok(allNotesHtml.includes("JavaScript Event Loop"));
    assert.equal(
      allNotesHtml.includes("h-[144px] w-[144px]"),
      false,
      "AllNotesPage must not render Bookmarks or Favorites watermarks",
    );

    // 5. Page-level watermarks are isolated per route (Neural Highlights exclusive to FavoritesPage)
    assert.ok(
      favoritesHtml.includes('data-testid="neural-highlights-background"'),
      "FavoritesPage must render the Neural Highlights page-level watermark",
    );
    assert.ok(
      favoritesHtml.includes("var(--nh-atmosphere, var(--nc-atmosphere))") &&
        favoritesHtml.includes("var(--nh-amber"),
      "Neural Highlights watermark must use Favorites amber theme tokens",
    );
    assert.ok(
      favoritesHtml.includes('aria-hidden="true"') &&
        favoritesHtml.includes('focusable="false"'),
      "Neural Highlights watermark must be non-interactive and hidden from assistive tech",
    );
    assert.ok(
      bookmarksHtml.includes('data-testid="neural-memory-background"') &&
        !bookmarksHtml.includes("neural-highlights-background"),
      "BookmarksPage must render Neural Memory and never Neural Highlights",
    );
    assert.ok(
      allNotesHtml.includes('data-testid="neural-library-background"') &&
        !allNotesHtml.includes("neural-highlights-background") &&
        !allNotesHtml.includes("neural-horizon-background"),
      "AllNotesPage must render Neural Library and never Neural Highlights or Neural Horizon",
    );
    assert.ok(
      !favoritesHtml.includes("neural-horizon-background") &&
        !bookmarksHtml.includes("neural-horizon-background"),
      "FavoritesPage and BookmarksPage must never render Neural Horizon",
    );

    // 6. Neural Horizon goals variant renders crimson horizon tokens & accessibility attributes
    const horizonHtml = renderToStaticMarkup(
      React.createElement(PageWatermarkBackground, { variant: "goals" }),
    );
    assert.ok(
      horizonHtml.includes('data-testid="neural-horizon-background"'),
      "Goals watermark must render neural-horizon-background test id",
    );
    assert.ok(
      horizonHtml.includes("var(--ng-atmosphere, var(--nc-atmosphere))") &&
        horizonHtml.includes("var(--ng-horizon"),
      "Neural Horizon watermark must use Neural Goals crimson horizon theme tokens",
    );
    assert.ok(
      horizonHtml.includes('aria-hidden="true"') &&
        horizonHtml.includes('focusable="false"') &&
        horizonHtml.includes("pointer-events-none") &&
        horizonHtml.includes("select-none"),
      "Neural Horizon watermark must be non-interactive and hidden from assistive tech",
    );

    // 7. Neural Echo (recent) and Neural Control (settings) variants render theme tokens & accessibility attributes
    const echoHtml = renderToStaticMarkup(
      React.createElement(PageWatermarkBackground, { variant: "recent" }),
    );
    assert.ok(
      echoHtml.includes('data-testid="neural-echo-background"') &&
        echoHtml.includes("var(--ne-atmosphere, var(--nc-atmosphere))") &&
        echoHtml.includes("var(--ne-indigo") &&
        echoHtml.includes('aria-hidden="true"') &&
        echoHtml.includes('focusable="false"'),
      "Neural Echo watermark must render recent indigo tokens and non-interactive attributes",
    );

    const controlHtml = renderToStaticMarkup(
      React.createElement(PageWatermarkBackground, { variant: "settings" }),
    );
    assert.ok(
      controlHtml.includes('data-testid="neural-control-background"') &&
        controlHtml.includes("var(--nct-atmosphere, var(--nc-atmosphere))") &&
        controlHtml.includes("var(--nct-steel") &&
        controlHtml.includes('aria-hidden="true"') &&
        controlHtml.includes('focusable="false"'),
      "Neural Control watermark must render settings steel-blue tokens and non-interactive attributes",
    );
    assert.ok(
      !allNotesHtml.includes("neural-echo-background") &&
        !allNotesHtml.includes("neural-control-background") &&
        !bookmarksHtml.includes("neural-echo-background") &&
        !bookmarksHtml.includes("neural-control-background") &&
        !favoritesHtml.includes("neural-echo-background") &&
        !favoritesHtml.includes("neural-control-background"),
      "Other pages must never render Neural Echo or Neural Control watermarks",
    );

    // 8. Neural Atlas (categories) variant renders atlas tokens, accessibility attributes, and route isolation
    const atlasHtml = renderToStaticMarkup(
      React.createElement(PageWatermarkBackground, { variant: "atlas" }),
    );
    assert.ok(
      atlasHtml.includes('data-testid="neural-atlas-background"') &&
        atlasHtml.includes("var(--na-atmosphere, var(--nc-atmosphere))") &&
        atlasHtml.includes("var(--na-primary") &&
        atlasHtml.includes('aria-hidden="true"') &&
        atlasHtml.includes('focusable="false"') &&
        atlasHtml.includes("pointer-events-none") &&
        atlasHtml.includes("select-none"),
      "Neural Atlas watermark must render categories atlas tokens and non-interactive attributes",
    );
    assert.ok(
      !allNotesHtml.includes("neural-atlas-background") &&
        !bookmarksHtml.includes("neural-atlas-background") &&
        !favoritesHtml.includes("neural-atlas-background"),
      "Other pages must never render Neural Atlas watermark",
    );
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as unknown as { window?: unknown }).window;
    } else {
      (globalThis as unknown as { window: unknown }).window = prevWindow;
    }
  }
});

test("14. Neural Consciousness Background: dashboard-only fixed background, sidebar alignment, SVG asset, and theme tokens", () => {
  const svgAssetPath = path.join(
    rootDir,
    "src",
    "assets",
    "neural-consciousness.svg",
  );
  assert.ok(
    fs.existsSync(svgAssetPath),
    "Local neural-consciousness.svg asset must exist",
  );
  const svgSource = fs.readFileSync(svgAssetPath, "utf8");
  assert.ok(
    svgSource.includes('viewBox="65 96 948 878"'),
    "SVG uses tight full-bleed 948x878 viewBox",
  );
  assert.equal(
    svgSource.includes("<text"),
    false,
    "SVG must not contain text labels or watermarked branding",
  );
  assert.ok(
    svgSource.includes("nc-organic-hemisphere") &&
      svgSource.includes("nc-digital-hemisphere"),
  );

  const indexCssPath = path.join(rootDir, "src", "index.css");
  const cssSource = fs.readFileSync(indexCssPath, "utf8");
  for (const token of [
    "--nc-canvas:",
    "--nc-organic:",
    "--nc-digital:",
    "--nc-opacity:",
    "--nc-atmosphere:",
  ]) {
    const matches = cssSource.match(new RegExp(token, "g")) ?? [];
    assert.equal(
      matches.length,
      4,
      `Token ${token} must be defined across all 4 themes`,
    );
  }

  const renderWithSidebarState = (sidebarCollapsed: boolean) =>
    renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          SettingsContext.Provider,
          {
            value: {
              settings: { ...DEFAULT_SETTINGS, sidebarCollapsed },
              resolvedTheme: "light",
              updateSettings: () => {},
              isSyncing: false,
            },
          },
          React.createElement(NeuralConsciousnessBackground),
        ),
      ),
    );

  const expandedBgHtml = renderWithSidebarState(false);
  assert.ok(
    expandedBgHtml.includes('data-testid="neural-consciousness-background"'),
  );
  assert.ok(expandedBgHtml.includes("pointer-events-none"));
  assert.ok(expandedBgHtml.includes("select-none"));
  assert.ok(expandedBgHtml.includes('aria-hidden="true"'));
  assert.ok(expandedBgHtml.includes("fixed"));
  assert.ok(expandedBgHtml.includes("z-0"));
  assert.ok(
    expandedBgHtml.includes("lg:left-[264px]"),
    "Expanded sidebar offsets background by 264px",
  );
  assert.ok(
    expandedBgHtml.includes("lg:h-[108%]"),
    "Desktop artwork scales to full-bleed 108% viewport height",
  );
  assert.ok(
    expandedBgHtml.includes("lg:right-[-8px]"),
    "Desktop artwork anchors to right viewport edge",
  );
  assert.ok(
    expandedBgHtml.includes("aspect-[948/878]"),
    "Artwork preserves natural 948:878 aspect ratio",
  );
  assert.ok(
    cssSource.includes("mask-image: linear-gradient("),
    "Horizontal gradient fade mask softens left edge",
  );

  const collapsedBgHtml = renderWithSidebarState(true);
  assert.ok(
    collapsedBgHtml.includes("lg:left-[76px]"),
    "Collapsed sidebar offsets background by 76px",
  );

  const sampleNote: Note = {
    id: "nc-test-1",
    meta: {
      slug: "event-loop",
      title: "JavaScript Event Loop",
      description: "How the event loop and microtasks interact",
      category: "javascript",
      tags: ["async"],
      readingTime: 7,
      createdAt: "2026-04-01T10:00:00Z",
      updatedAt: "2026-04-02T10:00:00Z",
      difficulty: "intermediate",
      featured: true,
    },
    source: "builtin",
    content: [],
    headings: [],
    wordCount: 900,
    codeExampleCount: 3,
    searchableText: "event loop microtasks",
  };

  const notesCtx: NotesContextValue = {
    notes: [sampleNote],
    isLoading: false,
    error: null,
    getNoteBySlug: (slug) => (slug === "event-loop" ? sampleNote : undefined),
    createNote: async () => sampleNote,
    updateNote: async () => sampleNote,
    deleteNote: async () => {},
    refreshNotes: async () => {},
  };

  const renderPage = (element: React.ReactElement) =>
    renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          SettingsContext.Provider,
          {
            value: {
              settings: DEFAULT_SETTINGS,
              resolvedTheme: "light",
              updateSettings: () => {},
              isSyncing: false,
            },
          },
          React.createElement(
            NotesContext.Provider,
            { value: notesCtx },
            React.createElement(
              UserDataProvider,
              null,
              React.createElement(
                FavoritesProvider,
                null,
                React.createElement(
                  RevisionProvider,
                  null,
                  React.createElement(SearchProvider, null, element),
                ),
              ),
            ),
          ),
        ),
      ),
    );

  const dashboardHtml = renderPage(React.createElement(DashboardPage));
  assert.ok(
    dashboardHtml.includes('data-testid="neural-consciousness-background"'),
    "DashboardPage must render NeuralConsciousnessBackground",
  );
  assert.ok(
    dashboardHtml.includes("relative z-10 mx-auto max-w-7xl pb-16"),
    "Dashboard foreground content sits above z-0 background",
  );
  assert.ok(
    dashboardHtml.includes("Library Coverage") &&
      dashboardHtml.includes("h-[90px] w-[90px]"),
    "Existing MasteryHud cards and watermarks remain intact",
  );
  assert.ok(
    dashboardHtml.includes('data-testid="neural-pursuit-footer"'),
    "DashboardPage must render NeuralPursuitFooter",
  );
  assert.ok(
    dashboardHtml.includes('data-testid="neural-pursuit-quote"') &&
      dashboardHtml.includes("Your Knowledge. Your Rules."),
    "NeuralPursuitFooter must render daily quote and static brand signature",
  );
  assert.ok(
    dashboardHtml.indexOf("Neural Knowledge Graph") <
      dashboardHtml.indexOf('data-testid="neural-pursuit-footer"'),
    "NeuralPursuitFooter must render after Neural Knowledge Graph",
  );

  for (const nonDashboardPage of [
    React.createElement(AllNotesPage),
    React.createElement(CategoriesPage),
    React.createElement(BookmarksPage),
    React.createElement(FavoritesPage),
  ]) {
    const pageHtml = renderPage(nonDashboardPage);
    assert.equal(
      pageHtml.includes('data-testid="neural-consciousness-background"'),
      false,
      "Non-dashboard routes must not mount NeuralConsciousnessBackground",
    );
    assert.equal(
      pageHtml.includes('data-testid="neural-pursuit-footer"'),
      false,
      "Non-dashboard routes must not mount NeuralPursuitFooter",
    );
  }
});

test("15. Neural Challenges: renders at bottom of TopicPage outside NeuralTabs and hides when empty", () => {
  const noteWithChallenges: Note = {
    id: "nc-challenge-note-1",
    meta: {
      id: "nc-challenge-note-1",
      slug: "sliding-window-guide",
      title: "Sliding Window Guide",
      description: "Window patterns for substrings.",
      category: "dsa",
      tags: ["DSA"],
      readingTime: 6,
      createdAt: "2026-11-20",
      updatedAt: "2026-11-20",
      source: "user",
    },
    plainText: "Sliding Window Guide",
    codeExamples: 0,
    toc: [],
    contentBlocks: [
      { type: "paragraph", text: "Intro paragraph before tabs." },
      {
        type: "neuralTabs",
        items: [
          {
            id: "tab-1",
            label: "Concept",
            contentBlocks: [{ type: "paragraph", text: "Tab 1 body" }],
          },
          {
            id: "tab-2",
            label: "Template",
            contentBlocks: [{ type: "paragraph", text: "Tab 2 body" }],
          },
        ],
      },
      // Even if present in raw blocks, StructuredContentRenderer must ignore it
      {
        type: "neuralChallenges",
        practiceProblems: [
          {
            problemNumber: 3,
            title: "Longest Substring Without Repeating Characters",
            difficulty: "medium",
            url: "https://leetcode.com/problems/longest-substring-without-repeating-characters/",
          },
        ],
      },
    ],
    practiceProblems: [
      {
        problemNumber: 3,
        title: "Longest Substring Without Repeating Characters",
        difficulty: "medium",
        url: "https://leetcode.com/problems/longest-substring-without-repeating-characters/",
      },
      {
        problemNumber: 1,
        title: "Two Sum",
        difficulty: "easy",
        url: "https://leetcode.com/problems/two-sum/",
      },
      {
        problemNumber: 76,
        title: "Minimum Window Substring",
        difficulty: "hard",
        url: "https://leetcode.com/problems/minimum-window-substring/",
      },
    ],
  };

  const noteWithoutChallenges: Note = {
    ...noteWithChallenges,
    id: "nc-challenge-note-2",
    meta: {
      ...noteWithChallenges.meta,
      id: "nc-challenge-note-2",
      slug: "no-challenges-note",
      title: "No Challenges Note",
    },
    contentBlocks: [
      { type: "paragraph", text: "Simple note without challenges." },
    ],
    practiceProblems: undefined,
  };

  const notesCtx: NotesContextValue = {
    notes: [noteWithChallenges, noteWithoutChallenges],
    loading: false,
    getNoteBySlug: (slug) =>
      slug === noteWithChallenges.meta.slug
        ? noteWithChallenges
        : slug === noteWithoutChallenges.meta.slug
          ? noteWithoutChallenges
          : undefined,
    getNoteById: (id) =>
      id === noteWithChallenges.id
        ? noteWithChallenges
        : id === noteWithoutChallenges.id
          ? noteWithoutChallenges
          : undefined,
    getNotesForCategory: () => [noteWithChallenges, noteWithoutChallenges],
    getAdjacentNotes: () => ({}),
    getBacklinks: () => [],
    createNote: async () => noteWithChallenges,
    updateNote: async () => noteWithChallenges,
    deleteNote: async () => true,
    restoreNote: async () => false,
    resetNote: async () => false,
    refreshNotes: async () => {},
    repository: {} as NotesContextValue["repository"],
  };

  const renderTopicRoute = (slug: string) =>
    renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: [`/notes/${slug}`] },
        React.createElement(
          SettingsContext.Provider,
          {
            value: {
              settings: DEFAULT_SETTINGS,
              resolvedTheme: "light",
              updateSettings: () => {},
            },
          },
          React.createElement(
            NotesContext.Provider,
            { value: notesCtx },
            React.createElement(
              UserDataProvider,
              null,
              React.createElement(
                FavoritesProvider,
                null,
                React.createElement(
                  RevisionProvider,
                  null,
                  React.createElement(
                    Routes,
                    null,
                    React.createElement(Route, {
                      path: "/notes/:slug",
                      element: React.createElement(TopicPage),
                    }),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );

  const htmlWith = renderTopicRoute("sliding-window-guide");
  const sectionMatches =
    htmlWith.match(/data-testid="neural-challenges-section"/g) ?? [];
  assert.equal(
    sectionMatches.length,
    1,
    "Neural Challenges section must render exactly once",
  );
  assert.ok(htmlWith.includes("Neural Challenges"));
  assert.ok(htmlWith.includes("3 problems"));
  assert.ok(htmlWith.includes("Put your knowledge into practice."));
  assert.ok(
    htmlWith.includes("Longest Substring Without Repeating Characters"),
  );
  assert.ok(htmlWith.includes("Two Sum"));
  assert.ok(htmlWith.includes("Minimum Window Substring"));
  assert.ok(
    htmlWith.includes("Easy") &&
      htmlWith.includes("Medium") &&
      htmlWith.includes("Hard"),
  );
  assert.ok(htmlWith.includes('target="_blank"'));
  assert.ok(htmlWith.includes('rel="noopener noreferrer"'));

  // Placed outside and after NeuralTabs
  const tabsEndIdx = htmlWith.indexOf("</section>");
  const challengesIdx = htmlWith.indexOf(
    'data-testid="neural-challenges-section"',
  );
  assert.ok(
    tabsEndIdx !== -1 && challengesIdx > tabsEndIdx,
    "Neural Challenges must appear after NeuralTabs",
  );

  const htmlWithout = renderTopicRoute("no-challenges-note");
  assert.equal(
    htmlWithout.includes('data-testid="neural-challenges-section"'),
    false,
    "Neural Challenges section must be completely hidden when note has no challenges",
  );

  // Direct check for empty NeuralChallengesSection & unsafe URL filtering
  assert.equal(
    renderToStaticMarkup(
      React.createElement(NeuralChallengesSection, { challenges: [] }),
    ),
    "",
  );
  assert.equal(
    renderToStaticMarkup(
      React.createElement(NeuralChallengesSection, {
        challenges: [
          {
            problemNumber: 1,
            title: "Unsafe",
            difficulty: "easy",
            url: "javascript:alert(1)",
          },
        ],
      }),
    ),
    "",
  );

  // Segmented difficulty control in NeuralChallengesEditor
  const unselectedEditorHtml = renderToStaticMarkup(
    React.createElement(NeuralChallengesEditor, {
      drafts: [
        {
          id: "draft-new",
          url: "",
          title: "",
          problemNumber: "",
          difficulty: "",
          titleManuallyEdited: false,
        },
      ],
      onChange: () => {},
      errorsById: {},
      showValidationErrors: false,
    }),
  );
  assert.equal(
    unselectedEditorHtml.includes("<select"),
    false,
    "Difficulty must not render a native select",
  );
  assert.ok(unselectedEditorHtml.includes('role="radiogroup"'));
  assert.ok(unselectedEditorHtml.includes("grid-cols-3"));
  assert.equal((unselectedEditorHtml.match(/role="radio"/g) ?? []).length, 3);
  assert.equal(
    (unselectedEditorHtml.match(/aria-checked="true"/g) ?? []).length,
    1,
    "New challenge must default difficulty to Easy",
  );

  const selectedEditorHtml = renderToStaticMarkup(
    React.createElement(NeuralChallengesEditor, {
      drafts: [
        {
          id: "draft-edit",
          url: "https://leetcode.com/problems/two-sum/",
          title: "Two Sum",
          problemNumber: "1",
          difficulty: "medium",
          titleManuallyEdited: false,
        },
      ],
      onChange: () => {},
      errorsById: {},
      showValidationErrors: false,
    }),
  );
  assert.equal(
    (selectedEditorHtml.match(/aria-checked="true"/g) ?? []).length,
    1,
  );
  assert.ok(
    selectedEditorHtml.includes('aria-checked="true"') &&
      selectedEditorHtml.includes("text-amber-700"),
  );
  assert.ok(selectedEditorHtml.includes("Related LeetCode practice problems."));
  assert.ok(selectedEditorHtml.includes("bg-amber-500/[0.04]"));
  assert.ok(selectedEditorHtml.includes("grid w-full grid-cols-3 rounded-xl"));

  const emptyEditorHtml = renderToStaticMarkup(
    React.createElement(NeuralChallengesEditor, {
      drafts: [],
      onChange: () => {},
      errorsById: {},
      showValidationErrors: false,
    }),
  );
  assert.ok(emptyEditorHtml.includes("Related LeetCode practice problems."));
  assert.ok(emptyEditorHtml.includes("Add Challenge"));
  assert.equal(emptyEditorHtml.includes("Challenge #1"), false);

  const multiEditorHtml = renderToStaticMarkup(
    React.createElement(NeuralChallengesEditor, {
      drafts: [
        {
          id: "d1",
          url: "https://leetcode.com/problems/two-sum/",
          title: "Two Sum",
          problemNumber: "1",
          difficulty: "easy",
          titleManuallyEdited: false,
        },
        {
          id: "d2",
          url: "https://leetcode.com/problems/sort-an-array/",
          title: "Sort An Array",
          problemNumber: "912",
          difficulty: "medium",
          titleManuallyEdited: false,
        },
      ],
      onChange: () => {},
      errorsById: {},
      showValidationErrors: false,
    }),
  );
  assert.ok(multiEditorHtml.includes("divide-y divide-line"));
  assert.ok(
    multiEditorHtml.includes("Challenge #1") &&
      multiEditorHtml.includes("Challenge #2"),
  );

  // Verify NoteEditorModal places NeuralChallengesEditor below Markdown & Component Body and before Footer
  const editorModalSource = fs.readFileSync(
    path.join(rootDir, "src", "components", "notes", "NoteEditorModal.tsx"),
    "utf8",
  );
  const bodyIdx = editorModalSource.indexOf("Markdown & Component Body");
  const challengesIdxInEditor = editorModalSource.indexOf(
    "<NeuralChallengesEditor",
  );
  const footerIdx = editorModalSource.indexOf("{/* Footer Actions */}");
  assert.ok(
    bodyIdx !== -1 &&
      challengesIdxInEditor > bodyIdx &&
      challengesIdxInEditor < footerIdx,
    "NeuralChallengesEditor must appear after Markdown & Component Body and immediately before Footer Actions",
  );
});

test("16. TopicPage bottom section order, LeetCode card branding, watermark, and empty section handling", () => {
  const relatedNote: Note = {
    id: "nc-related-note",
    meta: {
      id: "nc-related-note",
      slug: "related-array-note",
      title: "Related Array Note",
      description: "Foundational array patterns.",
      category: "dsa",
      tags: ["DSA"],
      readingTime: 4,
      createdAt: "2026-11-20",
      updatedAt: "2026-11-20",
      source: "user",
    },
    plainText: "Related Array Note",
    codeExamples: 0,
    toc: [],
    contentBlocks: [{ type: "paragraph", text: "Related body." }],
  };

  const backlinkSource: Note = {
    ...relatedNote,
    id: "nc-backlink-source",
    meta: {
      ...relatedNote.meta,
      id: "nc-backlink-source",
      slug: "backlink-source-note",
      title: "Backlink Source Note",
      description: "Links to main note.",
    },
  };

  const fullNote: Note = {
    id: "nc-full-bottom-note",
    meta: {
      id: "nc-full-bottom-note",
      slug: "full-bottom-note",
      title: "Sorting Practice Note",
      description: "All bottom sections present.",
      category: "dsa",
      tags: ["DSA"],
      readingTime: 5,
      createdAt: "2026-11-20",
      updatedAt: "2026-11-20",
      source: "user",
      related: ["related-array-note"],
    },
    plainText: "Sorting Practice Note",
    codeExamples: 0,
    toc: [],
    contentBlocks: [
      {
        type: "neuralTabs",
        items: [
          {
            id: "t1",
            label: "Overview",
            contentBlocks: [{ type: "paragraph", text: "Overview body" }],
          },
        ],
      },
    ],
    practiceProblems: [
      {
        problemNumber: 912,
        title: "Sort an Array",
        difficulty: "medium",
        url: "https://leetcode.com/problems/sort-an-array/",
      },
    ],
  };

  const emptyBottomNote: Note = {
    ...fullNote,
    id: "nc-empty-bottom-note",
    meta: {
      ...fullNote.meta,
      id: "nc-empty-bottom-note",
      slug: "empty-bottom-note",
      title: "Empty Bottom Note",
      related: ["does-not-exist"],
    },
    practiceProblems: [],
  };

  const allNotes = [fullNote, emptyBottomNote, relatedNote, backlinkSource];
  const notesCtx: NotesContextValue = {
    notes: allNotes,
    loading: false,
    getNoteBySlug: (slug) => allNotes.find((n) => n.meta.slug === slug),
    getNoteById: (id) => allNotes.find((n) => n.id === id),
    getNotesForCategory: () => allNotes,
    getAdjacentNotes: (slug) =>
      slug === "full-bottom-note"
        ? { previous: relatedNote, next: backlinkSource }
        : {},
    getBacklinks: (id) =>
      id === "nc-full-bottom-note" ? [backlinkSource] : [],
    createNote: async () => fullNote,
    updateNote: async () => fullNote,
    deleteNote: async () => true,
    restoreNote: async () => false,
    resetNote: async () => false,
    refreshNotes: async () => {},
    repository: {} as NotesContextValue["repository"],
  };

  const renderRoute = (slug: string) =>
    renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: [`/notes/${slug}`] },
        React.createElement(
          SettingsContext.Provider,
          {
            value: {
              settings: DEFAULT_SETTINGS,
              resolvedTheme: "light",
              updateSettings: () => {},
            },
          },
          React.createElement(
            NotesContext.Provider,
            { value: notesCtx },
            React.createElement(
              UserDataProvider,
              null,
              React.createElement(
                FavoritesProvider,
                null,
                React.createElement(
                  RevisionProvider,
                  null,
                  React.createElement(
                    Routes,
                    null,
                    React.createElement(Route, {
                      path: "/notes/:slug",
                      element: React.createElement(TopicPage),
                    }),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );

  const fullHtml = renderRoute("full-bottom-note");

  // Verify exact order: NeuralTabs -> Neural Challenges -> Linked From -> Related Concepts -> Prev/Next
  const tabsIdx = fullHtml.indexOf("Overview body");
  const challengesIdx = fullHtml.indexOf(
    'data-testid="neural-challenges-section"',
  );
  const linkedFromIdx = fullHtml.indexOf('data-testid="linked-from-section"');
  const relatedIdx = fullHtml.indexOf('data-testid="related-concepts-section"');
  const navIdx = fullHtml.indexOf('data-testid="topic-navigation-section"');

  assert.ok(
    tabsIdx !== -1 && challengesIdx > tabsIdx,
    "Neural Challenges must follow note content and NeuralTabs",
  );
  assert.ok(
    linkedFromIdx > challengesIdx,
    "Linked From must appear below Neural Challenges",
  );
  assert.ok(
    relatedIdx > linkedFromIdx,
    "Related Concepts must appear below Linked From",
  );
  assert.ok(
    navIdx > relatedIdx,
    "Previous/Next navigation must appear below Related Concepts",
  );

  // Verify LeetCode brand header, singular count, permanent dark card tokens, and watermark attributes
  assert.ok(fullHtml.includes("LeetCode"));
  assert.ok(fullHtml.includes("1 problem"));
  assert.ok(fullHtml.includes("bg-[#202020]"));
  assert.ok(fullHtml.includes("bg-[#262626]"));
  assert.ok(fullHtml.includes("text-[#F5F5F5]"));
  assert.ok(fullHtml.includes("text-[#A3A3A3]"));
  assert.ok(fullHtml.includes("text-[#FFB700]"));
  assert.ok(fullHtml.includes('data-testid="neural-challenges-watermark"'));
  assert.ok(
    fullHtml.includes("pointer-events-none") &&
      fullHtml.includes("select-none") &&
      fullHtml.includes('aria-hidden="true"'),
  );

  // Verify empty bottom sections are completely omitted
  const emptyHtml = renderRoute("empty-bottom-note");
  assert.equal(
    emptyHtml.includes('data-testid="neural-challenges-section"'),
    false,
  );
  assert.equal(emptyHtml.includes('data-testid="linked-from-section"'), false);
  assert.equal(
    emptyHtml.includes('data-testid="related-concepts-section"'),
    false,
  );
  assert.equal(
    emptyHtml.includes('data-testid="topic-navigation-section"'),
    false,
  );
});

test("17. Neural Links heading rename and extended On This Page TOC conditional visibility", () => {
  const sourceA: Note = {
    id: "toc-source-a",
    meta: {
      id: "toc-source-a",
      slug: "source-a",
      title: "Source Note A",
      description: "Links to target.",
      category: "dsa",
      tags: ["DSA"],
      readingTime: 3,
      createdAt: "2026-11-20",
      updatedAt: "2026-11-20",
      source: "user",
    },
    plainText: "Source Note A",
    codeExamples: 0,
    toc: [],
    contentBlocks: [{ type: "paragraph", text: "Links to target." }],
  };

  const baseToc = [
    { id: "definition", text: "Definition", level: 2 as const },
    {
      id: "basic-implementation",
      text: "Basic Implementation",
      level: 2 as const,
    },
    { id: "dry-run", text: "Dry Run", level: 3 as const },
    { id: "quick-revision", text: "Quick Revision", level: 2 as const },
  ];

  const makeNote = (
    slug: string,
    opts: { withChallenges: boolean; withToc?: typeof baseToc },
  ): Note => ({
    id: `note-${slug}`,
    meta: {
      id: `note-${slug}`,
      slug,
      title: `Note ${slug}`,
      description: "Test note.",
      category: "dsa",
      tags: ["DSA"],
      readingTime: 5,
      createdAt: "2026-11-20",
      updatedAt: "2026-11-20",
      source: "user",
    },
    plainText: "Definition Quick Revision",
    codeExamples: 0,
    toc: opts.withToc ?? baseToc,
    contentBlocks:
      opts.withToc?.length === 0
        ? [{ type: "paragraph", text: "No headings." }]
        : [
            { type: "heading", level: 2, id: "definition", text: "Definition" },
      {
        type: "neuralTabs",
        items: [
          {
            id: "basic",
            label: "Basic",
            contentBlocks: [
              {
                type: "heading",
                level: 2,
                id: "basic-implementation",
                text: "Basic Implementation",
              },
              { type: "heading", level: 3, id: "dry-run", text: "Dry Run" },
            ],
          },
        ],
      },
      {
        type: "heading",
        level: 2,
        id: "quick-revision",
        text: "Quick Revision",
      },
    ],
    practiceProblems: opts.withChallenges
      ? [
          {
            problemNumber: 1,
            title: "Two Sum",
            difficulty: "easy",
            url: "https://leetcode.com/problems/two-sum/",
          },
        ]
      : [],
  });

  const bothNote = makeNote("both-sections", { withChallenges: true });
  const challengesOnlyNote = makeNote("challenges-only", {
    withChallenges: true,
  });
  const linksOnlyNote = makeNote("links-only", { withChallenges: false });
  const neitherNote = makeNote("neither-section", { withChallenges: false });
  const neitherEmptyTocNote = makeNote("neither-empty-toc", {
    withChallenges: false,
    withToc: [],
  });

  const allNotes = [
    bothNote,
    challengesOnlyNote,
    linksOnlyNote,
    neitherNote,
    neitherEmptyTocNote,
    sourceA,
  ];
  const notesCtx: NotesContextValue = {
    notes: allNotes,
    loading: false,
    getNoteBySlug: (slug) => allNotes.find((n) => n.meta.slug === slug),
    getNoteById: (id) => allNotes.find((n) => n.id === id),
    getNotesForCategory: () => allNotes,
    getAdjacentNotes: () => ({}),
    getBacklinks: (id) =>
      id === bothNote.id || id === linksOnlyNote.id ? [sourceA] : [],
    createNote: async () => bothNote,
    updateNote: async () => bothNote,
    deleteNote: async () => true,
    restoreNote: async () => false,
    resetNote: async () => false,
    refreshNotes: async () => {},
    repository: {} as NotesContextValue["repository"],
  };

  const renderNote = (slug: string) =>
    renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: [`/notes/${slug}`] },
        React.createElement(
          SettingsContext.Provider,
          {
            value: {
              settings: DEFAULT_SETTINGS,
              resolvedTheme: "light",
              updateSettings: () => {},
            },
          },
          React.createElement(
            NotesContext.Provider,
            { value: notesCtx },
            React.createElement(
              UserDataProvider,
              null,
              React.createElement(
                FavoritesProvider,
                null,
                React.createElement(
                  RevisionProvider,
                  null,
                  React.createElement(
                    Routes,
                    null,
                    React.createElement(Route, {
                      path: "/notes/:slug",
                      element: React.createElement(TopicPage),
                    }),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );

  // 1. Both Neural Challenges and Neural Links present
  const bothHtml = renderNote("both-sections");
  assert.equal(
    bothHtml.includes("Linked From"),
    false,
    "Visible heading Linked From must be renamed to Neural Links",
  );
  assert.ok(
    bothHtml.includes('id="neural-challenges"'),
    "Neural Challenges section must expose #neural-challenges anchor",
  );
  assert.ok(
    bothHtml.includes('id="neural-links"'),
    "Neural Links section must expose #neural-links anchor",
  );
  assert.ok(bothHtml.includes('href="#neural-challenges"'));
  assert.ok(bothHtml.includes('href="#neural-links"'));
  assert.ok(
    bothHtml.includes("Source Note A"),
    "Linked note card must remain intact",
  );

  // Verify TOC order: content headings (including NeuralTabs) -> Neural Challenges -> Neural Links
  const tocStart = bothHtml.indexOf('aria-label="Table of contents"');
  const tocSection = bothHtml.slice(tocStart);
  const defIdx = tocSection.indexOf('href="#definition"');
  const tabHeadingIdx = tocSection.indexOf('href="#basic-implementation"');
  const revIdx = tocSection.indexOf('href="#quick-revision"');
  const tocChalIdx = tocSection.indexOf('href="#neural-challenges"');
  const tocLinksIdx = tocSection.indexOf('href="#neural-links"');
  assert.ok(defIdx !== -1 && tabHeadingIdx > defIdx && revIdx > tabHeadingIdx);
  assert.ok(
    tocChalIdx > revIdx,
    "Neural Challenges must appear after all content and NeuralTabs headings",
  );
  assert.ok(
    tocLinksIdx > tocChalIdx,
    "Neural Links must appear after Neural Challenges",
  );

  // Supplemental entries must be top-level (pl-4), not nested (pl-8)
  const chalLinkMatch = tocSection.match(
    /<a[^>]*href="#neural-challenges"[^>]*>/,
  );
  const linksLinkMatch = tocSection.match(/<a[^>]*href="#neural-links"[^>]*>/);
  assert.ok(
    chalLinkMatch?.[0].includes("pl-4") && !chalLinkMatch?.[0].includes("pl-8"),
  );
  assert.ok(
    linksLinkMatch?.[0].includes("pl-4") &&
      !linksLinkMatch?.[0].includes("pl-8"),
  );

  // Stored note metadata must remain untouched
  assert.equal(
    bothNote.toc.some(
      (item) => item.id === "neural-challenges" || item.id === "neural-links",
    ),
    false,
  );

  // 2. Only Neural Challenges
  const chalOnlyHtml = renderNote("challenges-only");
  assert.ok(chalOnlyHtml.includes('href="#neural-challenges"'));
  assert.equal(chalOnlyHtml.includes('href="#neural-links"'), false);

  // 3. Only Neural Links
  const linksOnlyHtml = renderNote("links-only");
  assert.equal(linksOnlyHtml.includes('href="#neural-challenges"'), false);
  assert.ok(linksOnlyHtml.includes('href="#neural-links"'));

  // 4. Neither section
  const neitherHtml = renderNote("neither-section");
  assert.equal(neitherHtml.includes('href="#neural-challenges"'), false);
  assert.equal(neitherHtml.includes('href="#neural-links"'), false);

  // Empty content TOC + neither supplemental section omits TOC sidebar completely
  const neitherEmptyHtml = renderNote("neither-empty-toc");
  assert.equal(
    neitherEmptyHtml.includes('aria-label="Table of contents"'),
    false,
  );
});

test("18. TOC heading ID collision safety, active indicator, and bottom-of-page Scrollspy", () => {
  // Markdown/MDX heading collision safety
  const markdownWithCollidingHeadings = `## Neural Challenges\n\nBody.\n\n## Neural Links\n\nMore body.`;
  const parsedHeadings = extractHeadings(markdownWithCollidingHeadings);
  assert.deepEqual(
    parsedHeadings.map((h) => h.id),
    ["neural-challenges-heading", "neural-links-heading"],
  );

  const converted = convertMdxToStructuredNote(
    `export const meta = {\n  slug: 'collision-test',\n  title: 'Collision Test',\n  category: 'dsa',\n  description: 'Desc',\n  tags: ['DSA'],\n  readingTime: 2,\n  createdAt: '2026-11-20',\n  updatedAt: '2026-11-20',\n};\n\n${markdownWithCollidingHeadings}`,
  );
  assert.deepEqual(
    converted.toc.map((h) => h.id),
    ["neural-challenges-heading", "neural-links-heading"],
  );

  // Even if legacy stored toc has unprefixed IDs, buildTopicTocItems prevents duplicates/collisions
  const safeToc = buildTopicTocItems({
    contentToc: [
      { id: "neural-challenges", text: "Neural Challenges", level: 2 },
      { id: "neural-links", text: "Neural Links", level: 2 },
    ],
    hasChallenges: true,
    hasBacklinks: true,
  });
  assert.deepEqual(
    safeToc.map((i) => i.id),
    [
      "neural-challenges-heading",
      "neural-links-heading",
      "neural-challenges",
      "neural-links",
    ],
  );

  // Single active item with accessible aria-current="location"
  const tocMarkup = renderToStaticMarkup(
    React.createElement(TableOfContents, {
      items: safeToc,
      activeId: "neural-links",
    }),
  );
  assert.equal((tocMarkup.match(/aria-current="location"/g) ?? []).length, 1);
  assert.match(
    tocMarkup,
    /<a\b(?=[^>]*\bhref="#neural-links")(?=[^>]*\baria-current="location")[^>]*>/,
  );
  assert.ok(tocMarkup.includes("border-accent font-medium text-accent"));

  // Bottom-of-page Scrollspy progression
  // Simulate a 3450px tall page in a 900px viewport (maxScroll = 2550, normalThreshold = 252)
  const docPositions = [
    { id: "definition", y: 400 },
    { id: "quick-revision", y: 2400 },
    { id: "neural-challenges", y: 2732 },
    { id: "neural-links", y: 3084 },
  ];
  const atScroll = (scrollY: number) =>
    resolveActiveHeadingId({
      headings: docPositions.map((h) => ({ id: h.id, top: h.y - scrollY })),
      scrollY,
      viewportHeight: 900,
      scrollHeight: 3450,
    });

  assert.equal(atScroll(0), "");
  assert.equal(atScroll(200), "definition");
  assert.equal(atScroll(2148), "quick-revision");
  // Even though neural-challenges (top=416) and neural-links (top=534 at maxScroll)
  // never reach normalThreshold=252, bottom-of-page scrollspy transitions through both:
  assert.equal(atScroll(2320), "neural-challenges");
  assert.equal(atScroll(2550), "neural-links");

  // Short page without scroll overflow (maxScroll = 0) does not force last section active at scrollY = 0
  assert.equal(
    resolveActiveHeadingId({
      headings: [
        { id: "definition", top: 180 },
        { id: "neural-challenges", top: 420 },
        { id: "neural-links", top: 680 },
      ],
      scrollY: 0,
      viewportHeight: 900,
      scrollHeight: 850,
    }),
    "definition",
  );
});

test("23. Classification UI: CategoryDetailPage, CategoryHero live stats, CategoriesPage active counts, and SubcategoryCombobox render accurately", () => {
  const storage = new Map<string, string>();
  const prevWindow = (globalThis as unknown as { window?: unknown }).window;
  (globalThis as unknown as { window: unknown }).window = {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        storage.set(key, value);
      },
      removeItem: (key: string) => {
        storage.delete(key);
      },
      clear: () => {
        storage.clear();
      },
    },
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  try {
    const sampleDsaNotes: Note[] = [
      {
        id: "dsa-1",
        meta: {
          id: "dsa-1",
          slug: "time-complexity",
          title: "Time Complexity",
          category: "dsa",
          subcategory: "Complexity Analysis",
          description: "Big O",
          tags: ["DSA"],
          readingTime: 11,
          createdAt: "2026-12-01",
          updatedAt: "2026-12-01",
          source: "builtin",
        },
        plainText: "Time complexity",
        codeExamples: 4,
        toc: [],
      },
      {
        id: "dsa-2",
        meta: {
          id: "dsa-2",
          slug: "custom-fenwick",
          title: "Fenwick Trees",
          category: "dsa",
          subcategory: "Fenwick Trees",
          description: "BIT",
          tags: ["DSA"],
          readingTime: 13,
          createdAt: "2026-12-01",
          updatedAt: "2026-12-01",
          source: "user",
        },
        plainText: "Fenwick tree",
        codeExamples: 3,
        toc: [],
      },
      {
        id: "dsa-3",
        meta: {
          id: "dsa-3",
          slug: "unclassified-dsa",
          title: "Algorithm Intuition",
          category: "dsa",
          description: "General problem solving",
          tags: ["DSA"],
          readingTime: 7,
          createdAt: "2026-12-01",
          updatedAt: "2026-12-01",
          source: "user",
        },
        plainText: "Intuition",
        codeExamples: 2,
        toc: [],
      },
      {
        id: "dsa-archived",
        meta: {
          id: "dsa-archived",
          slug: "archived-dsa",
          title: "Archived DSA",
          category: "dsa",
          subcategory: "Graphs",
          description: "Hidden",
          tags: ["DSA"],
          readingTime: 99,
          createdAt: "2026-12-01",
          updatedAt: "2026-12-01",
          source: "user",
          isArchived: true,
        },
        plainText: "Hidden",
        codeExamples: 50,
        toc: [],
      },
    ];

    const mockNotesCtx: NotesContextValue = {
      notes: sampleDsaNotes,
      loading: false,
      getNoteBySlug: (slug) => sampleDsaNotes.find((n) => n.meta.slug === slug),
      getNoteById: (id) => sampleDsaNotes.find((n) => n.id === id),
      getNotesForCategory: (catSlug) =>
        sampleDsaNotes.filter(
          (n) => !n.meta.isArchived && n.meta.category === catSlug,
        ),
      getAdjacentNotes: () => ({}),
      getBacklinks: () => [],
      createNote: async () => {
        throw new Error("Not implemented");
      },
      updateNote: async () => {
        throw new Error("Not implemented");
      },
      deleteNote: async () => false,
      restoreNote: async () => false,
      resetNote: async () => false,
      refreshNotes: async () => {},
      repository: {} as NotesContextValue["repository"],
    };

    const detailHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: ["/categories/dsa"] },
        React.createElement(
          NotesContext.Provider,
          { value: mockNotesCtx },
          React.createElement(
            UserDataProvider,
            null,
            React.createElement(
              FavoritesProvider,
              null,
              React.createElement(
                RevisionProvider,
                null,
                React.createElement(
                  Routes,
                  null,
                  React.createElement(Route, {
                    path: "/categories/:slug",
                    element: React.createElement(CategoryDetailPage),
                  }),
                ),
              ),
            ),
          ),
        ),
      ),
    );

    // Dynamic focus areas + counts + Uncategorized, hiding empty curated areas & archived notes
    assert.ok(
      detailHtml.includes("All (3)"),
      "All chip must show active note count 3",
    );
    assert.ok(
      detailHtml.includes("Complexity Analysis (1)"),
      "Curated active subtopic must show count",
    );
    assert.ok(
      detailHtml.includes("Fenwick Trees (1)"),
      "Custom dynamic subtopic must appear as focus area chip",
    );
    assert.ok(
      detailHtml.includes("Uncategorized (1)"),
      "Uncategorized chip must appear when uncategorized notes exist",
    );
    assert.ok(
      !detailHtml.includes("Arrays and Strings"),
      "Empty curated subcategory must stay hidden on category page",
    );
    assert.ok(
      !detailHtml.includes("Graphs"),
      "Archived note subcategory must not appear",
    );

    // Live metrics (11+13+7 = 31 min read; 4+3+2 = 9 code examples) instead of static registry
    assert.ok(
      detailHtml.includes("~31 min read"),
      "Reading time must be computed from live notes",
    );
    assert.ok(
      detailHtml.includes("9 code examples"),
      "Code examples must be computed from live notes",
    );

    // CategoriesPage displays live active named subcategory count (2 for DSA: Complexity Analysis + Fenwick Trees)
    const categoriesHtml = renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          NotesContext.Provider,
          { value: mockNotesCtx },
          React.createElement(
            UserDataProvider,
            null,
            React.createElement(CategoriesPage),
          ),
        ),
      ),
    );
    assert.ok(
      categoriesHtml.includes("2 subcategories"),
      "CategoriesPage must show active named subcategory count",
    );

    // SubcategoryCombobox renders accessible combobox + near-match advisory suggestions
    const dsaCategory = getCategory("dsa")!;
    const suggestions = getSubcategorySuggestions(dsaCategory, sampleDsaNotes);
    const comboboxHtml = renderToStaticMarkup(
      React.createElement(SubcategoryCombobox, {
        categoryTitle: "Data Structures & Algorithms",
        value: "Complexity",
        onChange: () => {},
        suggestions,
      }),
    );
    assert.ok(comboboxHtml.includes('role="combobox"'));
    assert.ok(comboboxHtml.includes("Similar existing:"));
    assert.ok(comboboxHtml.includes("Complexity Analysis"));
  } finally {
    resetReadingProgressCache();
    if (prevWindow === undefined) {
      delete (globalThis as unknown as { window?: unknown }).window;
    } else {
      (globalThis as unknown as { window: unknown }).window = prevWindow;
    }
  }
});

test("24. Neural Blueprint Category Artwork: all 8 domains render distinct page and hero layers with theme tokens and unique SVG IDs", () => {
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const cssSource = fs.readFileSync(
    path.resolve(__dirname, "../src/index.css"),
    "utf8",
  );

  assert.ok(
    cssSource.includes("--nb-page-opacity:"),
    "CSS defines page artwork opacity token",
  );
  assert.ok(
    cssSource.includes("--nb-hero-opacity:"),
    "CSS defines hero artwork opacity token",
  );
  assert.ok(
    cssSource.includes(".nb-artwork-stage-page"),
    "CSS defines page gradient mask stage",
  );
  assert.ok(
    cssSource.includes(".nb-artwork-stage-hero"),
    "CSS defines hero gradient mask stage",
  );

  // Every configured category must have a dedicated registered pure-art sculpture (no <text> labels)
  const expectedSignatureBySlug: Record<string, string> = {
    javascript: 'id="js-core-',
    react: 'id="react-nuc-',
    "react-native": 'id="rn-top-',
    nodejs: 'id="node-hex-',
    dsa: 'id="dsa-canopy-',
    "system-design": 'id="sd-hub-',
    typescript: 'id="ts-frame-',
    "web-development": 'id="web-plane-',
  };

  const renderedSignatures = new Set<string>();

  for (const cat of categories) {
    assert.ok(
      CATEGORY_ARTWORK_REGISTRY[cat.slug],
      `Category ${cat.slug} must be registered`,
    );
    const resolved = resolveCategoryArtwork(cat.slug);
    assert.equal(
      resolved.isFallback,
      false,
      `Category ${cat.slug} must not fall back`,
    );
    assert.equal(
      resolved.accent,
      cat.accent,
      `Category ${cat.slug} must use its accent color`,
    );

    const pageHtml = renderToStaticMarkup(
      React.createElement(
        SettingsContext.Provider,
        {
          value: {
            settings: { ...DEFAULT_SETTINGS, sidebarCollapsed: false },
            resolvedTheme: "light",
            updateSettings: () => {},
            isSyncing: false,
          },
        },
        React.createElement(CategoryArtwork, {
          category: cat.slug,
          variant: "page",
        }),
      ),
    );

    const heroHtml = renderToStaticMarkup(
      React.createElement(CategoryArtwork, {
        category: cat.slug,
        variant: "hero",
      }),
    );

    assert.ok(
      pageHtml.includes(`data-testid="category-artwork-page-${cat.slug}"`),
    );
    assert.ok(pageHtml.includes("pointer-events-none"));
    assert.ok(pageHtml.includes('aria-hidden="true"'));
    assert.ok(pageHtml.includes("fixed inset-x-0 top-14 bottom-0 z-0"));
    assert.ok(pageHtml.includes("lg:left-[264px]"));
    assert.ok(pageHtml.includes("nb-artwork-stage-page"));
    assert.ok(pageHtml.includes('viewBox="0 0 1200 800"'));
    assert.ok(pageHtml.includes('preserveAspectRatio="xMaxYMid slice"'));
    assert.equal(
      pageHtml.includes("<text"),
      false,
      `Page sculpture for ${cat.slug} must contain no educational text labels`,
    );

    assert.ok(
      heroHtml.includes(`data-testid="category-artwork-hero-${cat.slug}"`),
    );
    assert.ok(heroHtml.includes("pointer-events-none absolute inset-0 z-0"));
    assert.ok(heroHtml.includes("rounded-[inherit]"));
    assert.ok(heroHtml.includes("nb-artwork-stage-hero"));
    assert.ok(heroHtml.includes('viewBox="80 95 1120 610"'));
    assert.equal(
      heroHtml.includes("<text"),
      false,
      `Hero sculpture for ${cat.slug} must contain no educational text labels`,
    );

    const signature = expectedSignatureBySlug[cat.slug];
    assert.ok(signature, `Expected signature defined for ${cat.slug}`);
    assert.ok(
      pageHtml.includes(signature),
      `Page blueprint for ${cat.slug} includes domain sculpture clip`,
    );
    assert.ok(
      heroHtml.includes(signature),
      `Hero blueprint for ${cat.slug} includes domain sculpture clip`,
    );
    renderedSignatures.add(signature);
  }

  assert.equal(
    renderedSignatures.size,
    8,
    "All 8 domains must have distinct artwork compositions",
  );

  // Collapsed sidebar offsets page background cleanly
  const collapsedPageHtml = renderToStaticMarkup(
    React.createElement(
      SettingsContext.Provider,
      {
        value: {
          settings: { ...DEFAULT_SETTINGS, sidebarCollapsed: true },
          resolvedTheme: "dark",
          updateSettings: () => {},
          isSyncing: false,
        },
      },
      React.createElement(CategoryArtwork, {
        category: "dsa",
        variant: "page",
      }),
    ),
  );
  assert.ok(collapsedPageHtml.includes("lg:left-[76px]"));

  // Unknown category safely falls back
  const fallbackResolved = resolveCategoryArtwork("quantum-computing");
  assert.equal(fallbackResolved.isFallback, true);
  const fallbackHtml = renderToStaticMarkup(
    React.createElement(CategoryArtwork, {
      category: "quantum-computing",
      variant: "hero",
    }),
  );
  assert.ok(
    fallbackHtml.includes(
      'data-testid="category-artwork-hero-quantum-computing"',
    ),
  );
  assert.ok(fallbackHtml.includes("<svg"));

  // CategoryDetailPage renders both page and hero layers with distinct SVG <defs> IDs
  const emptyNotesCtx: NotesContextValue = {
    notes: [],
    loading: false,
    getNoteBySlug: () => undefined,
    getNoteById: () => undefined,
    getNotesForCategory: () => [],
    getAdjacentNotes: () => ({}),
    getBacklinks: () => [],
    createNote: async () => {
      throw new Error("Not implemented");
    },
    updateNote: async () => {
      throw new Error("Not implemented");
    },
    deleteNote: async () => false,
    restoreNote: async () => false,
    resetNote: async () => false,
    refreshNotes: async () => {},
    repository: {} as NotesContextValue["repository"],
  };

  const pageRenderHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ["/categories/dsa"] },
      React.createElement(
        NotesContext.Provider,
        { value: emptyNotesCtx },
        React.createElement(
          UserDataProvider,
          null,
          React.createElement(
            FavoritesProvider,
            null,
            React.createElement(
              RevisionProvider,
              null,
              React.createElement(
                Routes,
                null,
                React.createElement(Route, {
                  path: "/categories/:slug",
                  element: React.createElement(CategoryDetailPage),
                }),
              ),
            ),
          ),
        ),
      ),
    ),
  );

  assert.ok(pageRenderHtml.includes('data-testid="category-artwork-page-dsa"'));
  assert.ok(pageRenderHtml.includes('data-testid="category-artwork-hero-dsa"'));
  assert.ok(pageRenderHtml.includes("relative z-10 mx-auto max-w-6xl"));
  assert.equal(
    pageRenderHtml.includes('data-testid="neural-consciousness-background"'),
    false,
  );

  const dotsIdMatches = [
    ...pageRenderHtml.matchAll(/id="(nb-dots-[^"]+)"/g),
  ].map((m) => m[1]);
  assert.equal(
    dotsIdMatches.length,
    2,
    "Page and hero layers must each emit a <pattern> ID",
  );
  assert.notEqual(
    dotsIdMatches[0],
    dotsIdMatches[1],
    "Page and hero SVG <defs> IDs must be unique",
  );
});

test("DynamicMarkdown: partial headings, inline HTML, malformed markdown, and single-line pipes never hang", () => {
  const trickyInputs = [
    "###Bubble Sort:",
    "###",
    "##### Deep Heading",
    "#hashtag-without-space",
    "  ### Indented Heading",
    "<code>array.sort()</code>",
    "<strong>Bold inline</strong> at line start",
    "< 5 items remaining",
    "*Bubble Sort:**",
    "**Bubble Sort:",
    "| single line pipe |",
    "Paragraph line\n---\nNext line",
    '<NeuralTabs>\n<TabItem label="Unclosed">\n###Bubble Sort:',
  ];

  for (const input of trickyInputs) {
    const start = performance.now();
    const html = renderToStaticMarkup(
      React.createElement(DynamicMarkdown, { content: input }),
    );
    const elapsedMs = performance.now() - start;
    assert.ok(html.length > 0, `Expected non-empty render for: ${input}`);
    assert.ok(
      elapsedMs < 100,
      `Render took too long (${elapsedMs}ms) for: ${input}`,
    );
  }

  const bubbleHtml = renderToStaticMarkup(
    React.createElement(DynamicMarkdown, {
      content: "###Bubble Sort:\n\n### Bubble Sort:",
    }),
  );
  assert.ok(bubbleHtml.includes("###Bubble Sort:"));
  assert.ok(bubbleHtml.includes("<h3"));
  assert.ok(bubbleHtml.includes("Bubble Sort:"));

  const indentedHtml = renderToStaticMarkup(
    React.createElement(DynamicMarkdown, { content: "  ### Indented Heading" }),
  );
  assert.ok(indentedHtml.includes("<h3"));
  assert.ok(indentedHtml.includes("Indented Heading"));

  const pipeHtml = renderToStaticMarkup(
    React.createElement(DynamicMarkdown, { content: "| single line pipe |" }),
  );
  assert.ok(pipeHtml.includes("| single line pipe |"));
});

test("FloatingEditNoteButton mirrors NewNoteFab fixed top-right desktop placement and preserves TopicPage layout", () => {
  const fabSource = fs.readFileSync(
    path.resolve(rootDir, "src/components/notes/FloatingEditNoteButton.tsx"),
    "utf8",
  );
  const newNoteFabSource = fs.readFileSync(
    path.resolve(rootDir, "src/components/ui/NewNoteFab.tsx"),
    "utf8",
  );
  const topicPageSource = fs.readFileSync(
    path.resolve(rootDir, "src/pages/TopicPage.tsx"),
    "utf8",
  );

  // Mirrors NewNoteFab fixed positioning, right inset, glow, glaze, and focus ring
  assert.ok(
    fabSource.includes("createPortal("),
    "Must portal to document.body like ReadingProgressBar/NoteEditorModal",
  );
  assert.ok(
    fabSource.includes("fixed z-40 hidden select-none lg:block"),
    "Must be desktop-only fixed at z-40",
  );
  assert.ok(
    fabSource.includes(
      "right: 'max(1.5rem, calc(1.5rem + env(safe-area-inset-right, 0px)))'",
    ),
    "Must use the same right inset as NewNoteFab",
  );
  assert.ok(
    fabSource.includes(
      "top: 'max(0.75rem, calc(0.75rem + env(safe-area-inset-top, 0px)))'",
    ),
    "Must use top inset that clears ReadingProgressBar (3px) and On this page (top-12 + pt-2)",
  );
  assert.ok(
    newNoteFabSource.includes(
      "bg-gradient-to-r from-accent via-accent to-accent-2/90",
    ),
  );
  assert.ok(
    fabSource.includes(
      "bg-gradient-to-r from-accent via-accent to-accent-2/90",
    ),
  );
  assert.ok(
    fabSource.includes("focus-visible:ring-4 focus-visible:ring-accent/40"),
  );
  assert.ok(fabSource.includes('aria-label="Edit note"'));

  // TopicPage reuses handleOpenEdit and preserves original article + aside layout
  assert.ok(
    topicPageSource.includes(
      "<FloatingEditNoteButton onClick={handleOpenEdit} />",
    ),
  );
  assert.ok(topicPageSource.includes("onClick={handleOpenEdit}"));
  assert.equal(
    topicPageSource.includes("lg:-mt-9"),
    false,
    "Must not shift article/aside layout",
  );

  const noteWithToc: Note = {
    id: "floating-edit-toc-note",
    meta: {
      id: "floating-edit-toc-note",
      slug: "floating-edit-toc-note",
      title: "Floating Edit TOC Note",
      description: "Tests floating edit button with TOC.",
      category: "javascript",
      tags: ["JS"],
      readingTime: 4,
      createdAt: "2026-01-01",
      updatedAt: "2026-01-01",
      source: "user",
    },
    content:
      "## Section One\n\nContent here.\n\n## Section Two\n\nMore content.",
    plainText: "Section One Content here. Section Two More content.",
    codeExamples: 0,
    toc: [
      { id: "section-one", text: "Section One", level: 2 },
      { id: "section-two", text: "Section Two", level: 2 },
    ],
  };

  const notesCtx: NotesContextValue = {
    notes: [noteWithToc],
    loading: false,
    getNoteBySlug: (slug) =>
      slug === noteWithToc.meta.slug ? noteWithToc : undefined,
    getNoteById: (id) => (id === noteWithToc.id ? noteWithToc : undefined),
    getNotesForCategory: () => [noteWithToc],
    getAdjacentNotes: () => ({}),
    getBacklinks: () => [],
    createNote: async () => noteWithToc,
    updateNote: async () => noteWithToc,
    deleteNote: async () => true,
    restoreNote: async () => true,
    resetNote: async () => false,
    refreshNotes: async () => {},
    repository: {} as NotesContextValue["repository"],
  };

  const htmlWithToc = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ["/notes/floating-edit-toc-note"] },
      React.createElement(
        SettingsContext.Provider,
        {
          value: {
            settings: DEFAULT_SETTINGS,
            resolvedTheme: "light",
            updateSettings: () => {},
          },
        },
        React.createElement(
          NotesContext.Provider,
          { value: notesCtx },
          React.createElement(
            UserDataProvider,
            null,
            React.createElement(
              FavoritesProvider,
              null,
              React.createElement(
                RevisionProvider,
                null,
                React.createElement(
                  Routes,
                  null,
                  React.createElement(Route, {
                    path: "/notes/:slug",
                    element: React.createElement(TopicPage),
                  }),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );

  assert.ok(
    htmlWithToc.includes("On this page"),
    "TOC heading must render unchanged",
  );
  assert.ok(
    htmlWithToc.includes('aria-label="More note actions"'),
    "More actions menu trigger (containing Edit Note) must render in NoteHero",
  );
});

test("23. Neural IQ button placement, rich Markdown modal rendering, legacy compatibility, XSS safety, and TOC preservation", () => {
  const heightCheckerMarkdown = `### Solution Decision Points

| Description / Constraint | Thinking / Decision |
|---|---|
| Non-decreasing order | Sort in ascending order. |
| \`heights[i] != expected[i]\` | Compare elements at corresponding indices. |
| \`1 <= heights.length <= 100\` | O(n²) is acceptable; Bubble Sort can be used. |

### Complexity Analysis

- Outer pass
  - Inner swap *optimization*
1. Copy array
2. Sort copy

\`\`\`ts
function heightChecker(heights: number[]): number {
  return 0;
}
\`\`\`

> Copy → Sort → Compare → Count.

---

**Core Pattern:** Copy → Sort → Compare → Count.
[Safe](https://leetcode.com) [Unsafe](javascript:alert(1))
<script>alert(1)</script> <Callout title="NoJSX">Literal</Callout>`;

  const challengeWithIQ = {
    problemNumber: 1051,
    title: "Height Checker",
    difficulty: "easy" as const,
    url: "https://leetcode.com/problems/height-checker/",
    neuralIQ: heightCheckerMarkdown,
  };

  const challengeWithLegacyArray = {
    problemNumber: 912,
    title: "Sort an Array",
    difficulty: "medium" as const,
    url: "https://leetcode.com/problems/sort-an-array/",
    neuralIQ: [
      "**Divide & Conquer** → Merge sort guarantees `O(n log n)`.",
      "Multiline insight\nContinuation line",
    ] as unknown as string,
  };

  const challengeWithoutIQ = {
    problemNumber: 1,
    title: "Two Sum",
    difficulty: "easy" as const,
    url: "https://leetcode.com/problems/two-sum/",
  };

  // 1. Button is outside the <a> challenge item, icon-only, active/muted states, accessible labels
  const sectionHtml = renderToStaticMarkup(
    React.createElement(NeuralChallengesSection, {
      challenges: [
        challengeWithIQ,
        challengeWithLegacyArray,
        challengeWithoutIQ,
      ],
    }),
  );

  const firstLinkEnd = sectionHtml.indexOf("</a>");
  const firstButtonStart = sectionHtml.indexOf(
    'data-testid="neural-iq-button"',
  );
  assert.ok(
    firstLinkEnd !== -1 && firstButtonStart > firstLinkEnd,
    "Brain button must be outside the <a> challenge item",
  );
  assert.equal(
    (sectionHtml.match(/data-testid="neural-iq-button"/g) ?? []).length,
    3,
  );
  assert.equal(
    (sectionHtml.match(/data-has-iq="true"/g) ?? []).length,
    2,
    "Both Markdown and legacy array challenges must activate orange button",
  );
  assert.equal((sectionHtml.match(/data-has-iq="false"/g) ?? []).length, 1);
  assert.ok(sectionHtml.includes('aria-label="Neural IQ for Height Checker"'));
  assert.ok(sectionHtml.includes('aria-label="Neural IQ for Two Sum"'));
  assert.ok(sectionHtml.includes("aspect-square"));
  assert.equal(
    sectionHtml.includes(">IQ<"),
    false,
    "Button must remain icon-only with no visible IQ text",
  );

  // 2. Populated Neural IQ Modal renders rich Markdown (headings, tables, nested lists, code blocks, quotes, hr, bold/italic), NO forced numbering or count
  const populatedModalHtml = renderToStaticMarkup(
    React.createElement(NeuralIQModalContent, {
      challenge: challengeWithIQ,
      onClose: () => {},
    }),
  );

  assert.ok(populatedModalHtml.includes("Neural IQ"));
  assert.ok(populatedModalHtml.includes("1051."));
  assert.ok(populatedModalHtml.includes("Height Checker"));
  assert.ok(populatedModalHtml.includes("Easy"));
  assert.ok(populatedModalHtml.includes("text-[#1CBABA]"));
  assert.equal(
    populatedModalHtml.includes('data-testid="neural-iq-point-count"'),
    false,
    "IQ point count badge must be removed",
  );
  assert.ok(
    populatedModalHtml.includes("<h3") &&
      populatedModalHtml.includes("Solution Decision Points"),
  );
  assert.ok(
    populatedModalHtml.includes("<table") &&
      populatedModalHtml.includes("overflow-x-auto"),
  );
  assert.ok(
    populatedModalHtml.includes("<th") &&
      populatedModalHtml.includes("Description / Constraint"),
  );
  assert.ok(
    populatedModalHtml.includes("<ul") &&
      populatedModalHtml.includes("Inner swap"),
  );
  assert.ok(
    populatedModalHtml.includes("<em") &&
      populatedModalHtml.includes("optimization"),
  );
  assert.ok(
    populatedModalHtml.includes("<ol") &&
      populatedModalHtml.includes("Copy array"),
  );
  assert.ok(populatedModalHtml.includes("heightChecker"));
  assert.ok(populatedModalHtml.includes("<blockquote"));
  assert.ok(populatedModalHtml.includes("<hr"));
  assert.ok(
    populatedModalHtml.includes("<strong") &&
      populatedModalHtml.includes("Core Pattern:"),
  );
  assert.ok(
    populatedModalHtml.includes("<code") &&
      populatedModalHtml.includes("heights[i] != expected[i]"),
  );
  assert.equal(
    populatedModalHtml.includes("<script>alert(1)</script>"),
    false,
    "Raw script tags must be escaped safely",
  );
  assert.ok(
    populatedModalHtml.includes("&lt;script&gt;alert(1)&lt;/script&gt;"),
  );
  assert.equal(
    populatedModalHtml.includes("javascript:alert(1)"),
    false,
    "Unsafe javascript: URLs must be sanitized",
  );
  assert.equal(
    populatedModalHtml.includes("data-callout"),
    false,
    "JSX components must not execute inside Neural IQ",
  );
  assert.ok(populatedModalHtml.includes("Open in LeetCode"));
  assert.ok(populatedModalHtml.includes("bg-[#202020]"));
  assert.ok(populatedModalHtml.includes('data-testid="neural-iq-watermark"'));
  assert.ok(
    populatedModalHtml.includes("rounded-t-2xl") &&
      populatedModalHtml.includes("sm:rounded-2xl"),
  );
  assert.ok(populatedModalHtml.includes("max-h-[85dvh]"));
  assert.ok(populatedModalHtml.includes("sm:max-w-[700px]"));

  // 3. Legacy array challenge renders seamlessly in modal without immediate DB write
  const legacyModalHtml = renderToStaticMarkup(
    React.createElement(NeuralIQModalContent, {
      challenge: challengeWithLegacyArray,
      onClose: () => {},
    }),
  );
  assert.ok(
    legacyModalHtml.includes("<ol") &&
      legacyModalHtml.includes("Divide &amp; Conquer"),
  );
  assert.ok(legacyModalHtml.includes("Continuation line"));

  // 4. Empty Neural IQ Modal state
  const emptyModalHtml = renderToStaticMarkup(
    React.createElement(NeuralIQModalContent, {
      challenge: challengeWithoutIQ,
      onClose: () => {},
    }),
  );
  assert.ok(emptyModalHtml.includes("No Neural IQ points yet."));
  assert.ok(
    emptyModalHtml.includes(
      "Add your problem-solving insights through the note editor.",
    ),
  );

  // 5. Editor renders collapsible Neural IQ subsection with required heading, subtitle, and Saved indicator
  const editorHtml = renderToStaticMarkup(
    React.createElement(NeuralChallengesEditor, {
      drafts: [
        {
          id: "d1",
          url: challengeWithIQ.url,
          title: challengeWithIQ.title,
          problemNumber: "1051",
          difficulty: "easy",
          titleManuallyEdited: true,
          neuralIQ: heightCheckerMarkdown,
        },
      ],
      onChange: () => {},
      errorsById: {},
      showValidationErrors: false,
    }),
  );
  assert.ok(editorHtml.includes("Neural IQ"));
  assert.ok(editorHtml.includes("Capture the thinking behind your solution."));
  assert.ok(editorHtml.includes("Saved"));
  assert.ok(editorHtml.includes('aria-expanded="false"'));
  assert.equal(
    editorHtml.includes("Add IQ Point"),
    false,
    "Legacy Add IQ Point UI must be replaced",
  );

  // 6. Neural IQ does not introduce any separate TOC entry
  const tocWithChallenges = buildTopicTocItems({
    contentToc: [{ id: "intro", text: "Intro", level: 2 }],
    hasChallenges: true,
    hasBacklinks: false,
  });
  assert.equal(
    tocWithChallenges.some((item) => item.text.includes("Neural IQ")),
    false,
  );
});

test("28. Neural Roadmap UI: CategoryPageTabs placement, All Notes default, empty state, populated roadmap, and unavailable note recovery", () => {
  const sampleNotes: Note[] = [
    {
      id: "note-bubble-uuid",
      meta: {
        id: "note-bubble-uuid",
        slug: "bubble-sort",
        title: "Bubble Sort",
        category: "dsa",
        subcategory: "Sorting Algorithms",
        description: "Comparison sort",
        tags: ["Sorting"],
        readingTime: 6,
        createdAt: "2026-12-01",
        updatedAt: "2026-12-01",
        source: "user",
      },
      plainText: "Bubble Sort notes",
      codeExamples: 1,
      toc: [],
    },
  ];

  const mockNotesCtx: NotesContextValue = {
    notes: sampleNotes,
    loading: false,
    getNoteBySlug: (slug) => sampleNotes.find((n) => n.meta.slug === slug),
    getNoteById: (id) => sampleNotes.find((n) => n.id === id),
    getNotesForCategory: (cat) =>
      sampleNotes.filter((n) => n.meta.category === cat),
    getAdjacentNotes: () => ({}),
    getBacklinks: () => [],
    createNote: async () => {
      throw new Error("Not implemented in SSR test");
    },
    updateNote: async () => {
      throw new Error("Not implemented in SSR test");
    },
    deleteNote: async () => false,
    restoreNote: async () => false,
    resetNote: async () => false,
    refreshNotes: async () => {},
    repository: {} as NotesContextValue["repository"],
  };

  const makeMockRoadmapCtx = (
    roadmapSections: Array<{
      id: string;
      title: string;
      topics: Array<{
        id: string;
        title: string;
        completed: boolean;
        noteId?: string;
      }>;
    }> | null,
  ): RoadmapContextValue => ({
    getRoadmap: (cat) =>
      cat === "dsa" && roadmapSections
        ? {
            id: "rm-dsa",
            userId: "u1",
            categoryId: "dsa",
            sections: roadmapSections,
            version: 1,
            createdAt: "2026-12-04T00:00:00Z",
            updatedAt: "2026-12-04T00:00:00Z",
          }
        : null,
    isLoadingCategory: () => false,
    isHydratedCategory: () => true,
    isSyncingCategory: () => false,
    getCategoryError: () => null,
    hasPendingOpsForCategory: () => false,
    conflictNoticeByCategory: {},
    dismissConflictNotice: () => {},
    pendingLinkFailure: null,
    retryPendingLink: async () => true,
    dismissPendingLinkFailure: () => {},
    recordPendingLinkFailure: () => {},
    loadCategoryRoadmap: async () => null,
    saveRoadmapSections: async () => ({
      ok: true,
      roadmap: null,
      errorMessage: null,
    }),
    toggleTopicCompletion: async () => {},
    linkTopicNote: async () => ({ ok: true, errorMessage: null }),
    retryCategorySync: async () => {},
  });

  const renderCategoryRoute = (url: string, roadmapCtx: RoadmapContextValue) =>
    renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        { initialEntries: [url] },
        React.createElement(
          NotesContext.Provider,
          { value: mockNotesCtx },
          React.createElement(
            UserDataProvider,
            null,
            React.createElement(
              RoadmapContext.Provider,
              { value: roadmapCtx },
              React.createElement(
                FavoritesProvider,
                null,
                React.createElement(
                  RevisionProvider,
                  null,
                  React.createElement(
                    Routes,
                    null,
                    React.createElement(Route, {
                      path: "/categories/:slug",
                      element: React.createElement(CategoryDetailPage),
                    }),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );

  // 1. Default route (/categories/dsa) selects All Notes and renders tabs below CategoryHero
  const defaultHtml = renderCategoryRoute(
    "/categories/dsa",
    makeMockRoadmapCtx(null),
  );
  assert.ok(defaultHtml.includes("All Notes"));
  assert.ok(defaultHtml.includes("Neural Roadmap"));
  assert.ok(
    defaultHtml.indexOf("</header>") <
      defaultHtml.indexOf('aria-label="Category views"'),
  );
  assert.ok(
    defaultHtml.includes('aria-selected="true"') &&
      !defaultHtml.includes("Related categories"),
  );

  // 2. Empty roadmap state at ?tab=roadmap
  const emptyRoadmapHtml = renderCategoryRoute(
    "/categories/dsa?tab=roadmap",
    makeMockRoadmapCtx(null),
  );
  assert.ok(emptyRoadmapHtml.includes("Your learning journey starts here."));
  assert.ok(emptyRoadmapHtml.includes("Create Roadmap"));
  assert.ok(emptyRoadmapHtml.includes("Import Markdown"));

  // 3. Populated roadmap with linked note, unavailable note, and Next Topic
  const populatedHtml = renderCategoryRoute(
    "/categories/dsa?tab=roadmap",
    makeMockRoadmapCtx([
      {
        id: "sec-1",
        title: "Sorting",
        topics: [
          {
            id: "t-1",
            title: "Bubble Sort",
            completed: true,
            noteId: "note-bubble-uuid",
          },
          {
            id: "t-2",
            title: "Merge Sort",
            completed: false,
            noteId: "deleted-note-id",
          },
          { id: "t-3", title: "Quick Sort", completed: false },
        ],
      },
    ]),
  );
  assert.ok(populatedHtml.includes("Map your learning. Build your knowledge."));
  assert.ok(populatedHtml.includes("Organize"));
  assert.ok(populatedHtml.includes("Planned Topics"));
  assert.ok(
    populatedHtml.includes("#8067F512") && populatedHtml.includes("#8067F538"),
    "Planned Topics card must use category accent tint and border",
  );
  assert.ok(
    populatedHtml.includes("text-emerald-600") &&
      populatedHtml.includes("bg-emerald-500/[0.08]"),
    "Completed card must use emerald tint and count",
  );
  assert.ok(
    populatedHtml.includes("text-amber-600") &&
      populatedHtml.includes("bg-amber-500/[0.06]"),
    "Remaining card must use soft amber tint and count",
  );
  assert.ok(
    populatedHtml.includes("linear-gradient(90deg, #8067F5cc"),
    "Progress bar must use category-derived gradient",
  );
  assert.ok(
    populatedHtml.includes("of") &&
      populatedHtml.includes("planned topics documented"),
  );
  assert.ok(populatedHtml.includes("Next Topic"));
  assert.ok(populatedHtml.includes("Merge Sort"));
  assert.ok(populatedHtml.includes("01.") && populatedHtml.includes("Sorting"));
  assert.ok(
    populatedHtml.includes("#8067F516"),
    "Section header must use category accent tint",
  );
  assert.equal(
    populatedHtml.includes("line-through"),
    false,
    "Completed topics must not have line-through styling",
  );
  assert.ok(populatedHtml.includes("1/3 completed"));
  assert.ok(populatedHtml.includes("View Note"));
  assert.ok(populatedHtml.includes("Note unavailable"));
});

test("Neural Diff: Live Preview source mapping, non-destructive editor surface, Changes view, and Neural IQ integration", () => {
  const original = `# Bubble Sort

Bubble Sort is a comparison-based sorting algorithm.

## Configuration

- Compare adjacent elements.
- Swap elements when they are in the wrong order.

## Time Complexity

- Best Case: O(n²)
- Average Case: O(n²)
- Worst Case: O(n²)

| Case | Complexity |
| --- | --- |
| Best | O(n²) |

\`\`\`ts
const x = 1;
\`\`\`

<Callout type="tip" title="Note">
Original callout text.
</Callout>

<NeuralTabs>
<TabItem id="tab1" label="Approach">
Original tab line.
</TabItem>
</NeuralTabs>`;

  const updated = `# Bubble Sort

Bubble Sort is a comparison-based sorting algorithm.

## Configuration

- Compare adjacent elements.
- Swap elements when they are in the wrong order.
- Repeat until the array is sorted.
- Stop early if no swaps occur.

## Time Complexity

- Best Case: O(n) with early termination
- Average Case: O(n²)
- Worst Case: O(n²)

| Case | Complexity |
| --- | --- |
| Best | O(n) |

\`\`\`ts
const x = 2;
const y = 3;
\`\`\`

<Callout type="tip" title="Note">
Updated callout text.
</Callout>

<NeuralTabs>
<TabItem id="tab1" label="Approach">
Updated tab line.
</TabItem>
</NeuralTabs>

## Space Complexity

- Auxiliary Space: O(1)`;

  const diff = computeNeuralDiff(original, updated);
  assert.ok(diff.summary.hasChanges);

  // 1. Live Preview renders added & modified markers + word highlights without deleting DOM text
  const previewHtml = renderToStaticMarkup(
    React.createElement(DynamicMarkdown, {
      content: updated,
      previewDiff: { enabled: true, diff },
    }),
  );
  assert.ok(previewHtml.includes('data-nd-status="added"'));
  assert.ok(previewHtml.includes('data-nd-status="modified"'));
  assert.ok(previewHtml.includes('data-nd-preview-word="true"'));
  assert.ok(previewHtml.includes('data-nd-code-line="modified"'));
  assert.ok(previewHtml.includes('data-nd-code-line="added"'));
  assert.ok(previewHtml.includes("with early termination"));

  // 2. Normal reading view (no previewDiff) has zero diff markers
  const readingHtml = renderToStaticMarkup(
    React.createElement(DynamicMarkdown, { content: updated }),
  );
  assert.equal(readingHtml.includes("data-nd-status"), false);
  assert.equal(readingHtml.includes("data-nd-preview-word"), false);

  // 3. Non-destructive editor surface preserves exact raw Markdown in <textarea>
  const surfaceHtml = renderToStaticMarkup(
    React.createElement(NeuralDiffEditorSurface, {
      value: updated,
      onChange: () => {},
      diff,
      highlightEnabled: true,
    }),
  );
  assert.ok(surfaceHtml.includes('data-nd-highlighting="active"'));
  assert.ok(surfaceHtml.includes('data-nd-line-kind="added"'));
  assert.ok(surfaceHtml.includes('data-nd-line-kind="modified"'));
  assert.ok(surfaceHtml.includes("nd-word-modified"));

  // 4. Disabled highlighting removes diff decoration layer
  const disabledSurfaceHtml = renderToStaticMarkup(
    React.createElement(NeuralDiffEditorSurface, {
      value: updated,
      onChange: () => {},
      diff,
      highlightEnabled: false,
    }),
  );
  assert.ok(disabledSurfaceHtml.includes('data-nd-highlighting="inactive"'));
  assert.equal(disabledSurfaceHtml.includes("nd-line-added"), false);

  // 5. Toolbar and Changes View render summary, navigation, and diff rows
  const toolbarHtml = renderToStaticMarkup(
    React.createElement(NeuralDiffToolbar, {
      hasBaseline: true,
      summary: diff.summary,
      highlightEnabled: true,
      onToggleHighlight: () => {},
      activeChangeIndex: 0,
      onPreviousChange: () => {},
      onNextChange: () => {},
    }),
  );
  assert.ok(toolbarHtml.includes("Neural Diff"));
  assert.ok(toolbarHtml.includes("Highlight Changes"));
  assert.ok(toolbarHtml.includes("1 of"));

  const diffViewHtml = renderToStaticMarkup(
    React.createElement(NeuralDiffView, {
      diff,
      activeChangeIndex: 0,
      onPreviousChange: () => {},
      onNextChange: () => {},
    }),
  );
  assert.ok(diffViewHtml.includes('data-testid="neural-diff-view"'));
  assert.ok(diffViewHtml.includes('data-nd-unified-kind="modified-old"'));
  assert.ok(diffViewHtml.includes('data-nd-unified-kind="modified-new"'));
  assert.ok(diffViewHtml.includes('data-nd-unified-kind="added"'));
  assert.ok(diffViewHtml.includes("Show Changes Only"));

  // 6. Neural IQ Markdown preview supports diff highlighting cleanly
  const iqBase = "## Intuition\n- Use hash map.";
  const iqDraft = "## Intuition\n- Use hash map in O(n) time.";
  const iqDiff = computeNeuralDiff(iqBase, iqDraft);
  const iqHtml = renderToStaticMarkup(
    React.createElement(NeuralIQModalContent, {
      challenge: {
        problemNumber: 1,
        title: "Two Sum",
        difficulty: "easy",
        url: "https://leetcode.com/problems/two-sum/",
        neuralIQ: iqDraft,
      },
      onClose: () => {},
    }),
  );
  assert.ok(iqHtml.includes("Two Sum"));
  assert.equal(iqHtml.includes("data-nd-status"), false);

  const iqPreviewDiffHtml = renderToStaticMarkup(
    React.createElement(DynamicMarkdown, {
      content: iqDraft,
      variant: "neuralIQ",
      previewDiff: { enabled: true, diff: iqDiff },
    }),
  );
  assert.ok(iqPreviewDiffHtml.includes('data-nd-status="modified"'));
  assert.ok(iqPreviewDiffHtml.includes('data-nd-preview-word="true"'));

  // 7. Verify NoteEditorModal and RoadmapEditorModal bundle cleanly without SSR issues
  assert.equal(typeof NoteEditorModal, "function");
  assert.equal(typeof RoadmapEditorModal, "function");
});

test("Unified 3D LearningStatusBadge & RevisionBadge: universal 24px dimensions, full labels, and visibility rules", async () => {
  const {
    LearningStatusBadges,
    formatRevisionLabel,
    UNIVERSAL_BADGE_CLASSES,
    UNIVERSAL_BADGE_ICON_CLASSES,
    LEARNING_STATUS_BADGE_PAIR_CLASSES,
  } = await import("@/components/ui/LearningStatusBadge");
  const { RevisionBadge } = await import("@/components/ui/RevisionBadge");

  // Full singular/plural labels without abbreviations
  assert.equal(formatRevisionLabel(1), "1 Revision");
  assert.equal(formatRevisionLabel(2), "2 Revisions");
  assert.equal(formatRevisionLabel(5), "5 Revisions");
  assert.equal(formatRevisionLabel(125), "125 Revisions");

  // Universal 24px dimensions
  assert.ok(UNIVERSAL_BADGE_CLASSES.includes("h-6"));
  assert.ok(UNIVERSAL_BADGE_CLASSES.includes("text-[12px]"));
  assert.ok(UNIVERSAL_BADGE_CLASSES.includes("font-bold"));
  assert.ok(UNIVERSAL_BADGE_CLASSES.includes("gap-1"));
  assert.ok(UNIVERSAL_BADGE_CLASSES.includes("px-2.5"));
  assert.ok(UNIVERSAL_BADGE_CLASSES.includes("rounded-full"));
  assert.ok(UNIVERSAL_BADGE_CLASSES.includes("shrink-0"));
  assert.ok(UNIVERSAL_BADGE_ICON_CLASSES.includes("h-3.5 w-3.5"));
  assert.ok(LEARNING_STATUS_BADGE_PAIR_CLASSES.includes("gap-1.5"));

  // Visibility rules & Learned -> Revision ordering
  const unlearnedHtml = renderToStaticMarkup(
    React.createElement(LearningStatusBadges, { isLearned: false, revisionCount: 0 }),
  );
  assert.equal(unlearnedHtml, "");

  const learnedZeroHtml = renderToStaticMarkup(
    React.createElement(LearningStatusBadges, { isLearned: true, revisionCount: 0 }),
  );
  assert.ok(learnedZeroHtml.includes("Learned"));
  assert.ok(!learnedZeroHtml.includes("Revision"));

  const learnedOneHtml = renderToStaticMarkup(
    React.createElement(LearningStatusBadges, { isLearned: true, revisionCount: 1 }),
  );
  assert.ok(learnedOneHtml.includes("Learned"));
  assert.ok(learnedOneHtml.includes("1 Revision"));
  assert.ok(learnedOneHtml.indexOf("Learned") < learnedOneHtml.indexOf("1 Revision"));

  const learnedFiveHtml = renderToStaticMarkup(
    React.createElement(LearningStatusBadges, { isLearned: true, revisionCount: 5 }),
  );
  assert.ok(learnedFiveHtml.includes("Learned"));
  assert.ok(learnedFiveHtml.includes("5 Revisions"));
  assert.ok(learnedFiveHtml.indexOf("Learned") < learnedFiveHtml.indexOf("5 Revisions"));

  // RevisionBadge delegates to LearningStatusBadge
  const revHtml = renderToStaticMarkup(React.createElement(RevisionBadge, { count: 3 }));
  assert.ok(revHtml.includes("3 Revisions"));
  assert.ok(revHtml.includes("h-6"));
  assert.ok(!revHtml.includes("3 revs"));
});

test("NeuralActionButton, FavoriteActionButton, and BookmarkActionButton preserve semantic 3D variants and states", () => {
  const learnHtml = renderToStaticMarkup(
    React.createElement(NeuralActionButton, { variant: "learn" }, "Mark as Learned"),
  );
  assert.ok(learnHtml.includes("from-emerald-400"));
  assert.ok(learnHtml.includes("Mark as Learned"));
  assert.ok(learnHtml.includes("h-9"));

  const reviseHtml = renderToStaticMarkup(
    React.createElement(NeuralActionButton, { variant: "revise" }, "Mark as Revised"),
  );
  assert.ok(reviseHtml.includes("from-[#A855F7]"));
  assert.ok(reviseHtml.includes("Mark as Revised"));

  const loadingHtml = renderToStaticMarkup(
    React.createElement(NeuralActionButton, { variant: "revise", loading: true }, "Mark as Revised"),
  );
  assert.ok(loadingHtml.includes("disabled"));
  assert.ok(loadingHtml.includes('aria-busy="true"'));
  assert.ok(loadingHtml.includes("animate-spin"));
  assert.ok(loadingHtml.includes("opacity-55"));

  const favSelectedHtml = renderToStaticMarkup(
    React.createElement(FavoriteActionButton, { favorited: true, presentation: "full" }),
  );
  assert.ok(favSelectedHtml.includes("from-[#FDE047]"));
  assert.ok(favSelectedHtml.includes('aria-pressed="true"'));
  assert.ok(favSelectedHtml.includes("fill-current"));
  assert.ok(favSelectedHtml.includes("Favorited"));

  const favUnselectedHtml = renderToStaticMarkup(
    React.createElement(FavoriteActionButton, { favorited: false, presentation: "compact" }),
  );
  assert.ok(favUnselectedHtml.includes("from-white via-slate-50"));
  assert.ok(favUnselectedHtml.includes('aria-pressed="false"'));
  assert.ok(!favUnselectedHtml.includes("fill-current"));
  assert.ok(favUnselectedHtml.includes("h-[30px] w-[30px]"));

  const bmSelectedHtml = renderToStaticMarkup(
    React.createElement(BookmarkActionButton, { bookmarked: true, presentation: "full" }),
  );
  assert.ok(bmSelectedHtml.includes("from-sky-400"));
  assert.ok(bmSelectedHtml.includes('aria-pressed="true"'));
  assert.ok(bmSelectedHtml.includes("fill-current"));
  assert.ok(bmSelectedHtml.includes("Bookmarked"));

  const bmUnselectedHtml = renderToStaticMarkup(
    React.createElement(BookmarkActionButton, { bookmarked: false, presentation: "compact" }),
  );
  assert.ok(bmUnselectedHtml.includes("from-white via-slate-50"));
  assert.ok(bmUnselectedHtml.includes('aria-pressed="false"'));
  assert.ok(!bmUnselectedHtml.includes("fill-current"));
  assert.ok(bmUnselectedHtml.includes("h-[30px] w-[30px]"));
});

test("Regression: Markdown table first column header is preserved across NoteBody, StructuredContentRenderer, NeuralTabs, Live Preview, and Neural IQ", () => {
  const markdownTable = [
    "| Feature | REST | GraphQL |",
    "| --- | --- | --- |",
    "| Endpoint | Multiple | Single |",
    "| Overfetching | Common | Avoided |",
  ].join("\n");

  // 1. Persisted ContentBlock[] transformation preserves all headers including column 0
  const blocks = parseMarkdownToStructuredBlocks(markdownTable);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, "comparison_table");
  assert.deepEqual(blocks[0].headers, ["Feature", "REST", "GraphQL"]);
  assert.deepEqual(blocks[0].rows, [
    ["Endpoint", "Multiple", "Single"],
    ["Overfetching", "Common", "Avoided"],
  ]);

  // 2. StructuredContentRenderer (NoteBody persisted path) renders first column header
  const structuredHtml = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks }),
  );
  assert.ok(structuredHtml.includes("Feature"), "StructuredContentRenderer must render first column header 'Feature'");
  assert.ok(structuredHtml.includes("REST"));
  assert.ok(structuredHtml.includes("GraphQL"));
  assert.ok(structuredHtml.includes("Endpoint"));

  // 3. DynamicMarkdown (Live Preview / Split Preview & Neural IQ) renders all headers
  const previewHtml = renderToStaticMarkup(
    React.createElement(DynamicMarkdown, { content: markdownTable }),
  );
  const neuralIqHtml = renderToStaticMarkup(
    React.createElement(DynamicMarkdown, { content: markdownTable, variant: "neuralIQ" }),
  );
  for (const html of [previewHtml, neuralIqHtml]) {
    assert.ok(html.includes("Feature"));
    assert.ok(html.includes("REST"));
    assert.ok(html.includes("GraphQL"));
  }

  // 4. NeuralTabs containing a Markdown table preserves first column header in both persisted & preview paths
  const tabsMarkdown = [
    "<NeuralTabs>",
    '<TabItem label="API Comparison">',
    markdownTable,
    "</TabItem>",
    "</NeuralTabs>",
  ].join("\n");
  const tabBlocks = parseMarkdownToStructuredBlocks(tabsMarkdown);
  const tabsStructuredHtml = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: tabBlocks }),
  );
  assert.ok(tabsStructuredHtml.includes("Feature"), "NeuralTabs persisted blocks must render first column header");
  assert.ok(tabsStructuredHtml.includes("REST"));
  assert.ok(tabsStructuredHtml.includes("GraphQL"));

  const tabsPreviewHtml = renderToStaticMarkup(
    React.createElement(DynamicMarkdown, { content: tabsMarkdown }),
  );
  assert.ok(tabsPreviewHtml.includes("Feature"), "NeuralTabs preview must render first column header");

  // 5. Round-trip edit reconstruction via structuredBlocksToMarkdown -> DynamicMarkdown
  const reconstructed = structuredBlocksToMarkdown(blocks);
  const reconstructedPreviewHtml = renderToStaticMarkup(
    React.createElement(DynamicMarkdown, { content: reconstructed }),
  );
  assert.ok(reconstructedPreviewHtml.includes("Feature"), "Reconstructed <ComparisonTable> preview must render first column header");
  assert.ok(reconstructedPreviewHtml.includes("REST"));
  assert.ok(reconstructedPreviewHtml.includes("GraphQL"));
});

test("Regression: ComparisonTable supports two-column tables, intentionally empty first headers, and both prop shapes", () => {
  // Two-column Markdown table
  const twoColMd = [
    "| Term | Definition |",
    "| --- | --- |",
    "| Closure | Function plus lexical scope |",
  ].join("\n");
  const twoColBlocks = parseMarkdownToStructuredBlocks(twoColMd);
  const twoColHtml = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: twoColBlocks }),
  );
  assert.ok(twoColHtml.includes("Term"));
  assert.ok(twoColHtml.includes("Definition"));
  assert.ok(twoColHtml.includes("Closure"));
  assert.ok(twoColHtml.includes("repeat(1, minmax(10rem, 1fr))"));

  // Intentionally empty first header cell in Markdown
  const emptyFirstHeaderMd = [
    "| | CommonJS | ES Modules |",
    "| --- | --- | --- |",
    "| Loaded | Sync | Async |",
  ].join("\n");
  const emptyFirstBlocks = parseMarkdownToStructuredBlocks(emptyFirstHeaderMd);
  assert.deepEqual(
    emptyFirstBlocks[0].type === "comparison_table" ? emptyFirstBlocks[0].headers : [],
    ["", "CommonJS", "ES Modules"],
  );
  const emptyFirstHtml = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: emptyFirstBlocks }),
  );
  assert.ok(emptyFirstHtml.includes("CommonJS"));
  assert.ok(emptyFirstHtml.includes("ES Modules"));
  assert.ok(emptyFirstHtml.includes("Loaded"));

  // Direct <ComparisonTable headers={...} rows={[[...]]} /> (canonical MDX & preview)
  const directHeadersHtml = renderToStaticMarkup(
    React.createElement(ComparisonTable, {
      headers: ["Type", "Direction", "Example"],
      rows: [["Readable", "Produces data", "fs.createReadStream()"]],
    }),
  );
  assert.ok(directHeadersHtml.includes("Type"));
  assert.ok(directHeadersHtml.includes("Direction"));
  assert.ok(directHeadersHtml.includes("Example"));
  assert.ok(directHeadersHtml.includes("Readable"));

  // Direct <ComparisonTable columns={...} rows={[{ label, values }]} /> (empty corner cell)
  const directColumnsHtml = renderToStaticMarkup(
    React.createElement(ComparisonTable, {
      title: "require vs import",
      columns: ["CommonJS", "ES Modules"],
      rows: [{ label: "Loaded", values: ["Synchronously", "Asynchronously"] }],
    }),
  );
  assert.ok(directColumnsHtml.includes("CommonJS"));
  assert.ok(directColumnsHtml.includes("ES Modules"));
  assert.ok(directColumnsHtml.includes("Loaded"));

  // Escaped pipes in Markdown table cells
  const escapedPipeMd = [
    "| Syntax | Meaning |",
    "| --- | --- |",
    "| A \\| B | Union type |",
  ].join("\n");
  const escapedBlocks = parseMarkdownToStructuredBlocks(escapedPipeMd);
  assert.equal(escapedBlocks[0].type, "comparison_table");
  if (escapedBlocks[0].type === "comparison_table") {
    assert.deepEqual(escapedBlocks[0].rows, [["A | B", "Union type"]]);
  }
});

test("Regression: NoteBody renders persisted comparison_table blocks with first column header", () => {
  const md = [
    "| Metric | Before | After |",
    "| --- | --- | --- |",
    "| Latency | 120ms | 18ms |",
  ].join("\n");
  const note: Note = {
    id: "test-table-note",
    meta: {
      id: "test-table-note",
      slug: "test-table-note",
      title: "Test Table Note",
      description: "Test",
      category: "system-design",
      tags: ["test"],
      readingTime: 1,
      createdAt: "2026-01-01",
      updatedAt: "2026-01-01",
      source: "user",
    },
    content: md,
    plainText: "Metric Before After",
    contentBlocks: parseMarkdownToStructuredBlocks(md),
  };

  const noteBodyHtml = renderToStaticMarkup(React.createElement(NoteBody, { note }));
  assert.ok(noteBodyHtml.includes("Metric"), "NoteBody must render first column header 'Metric'");
  assert.ok(noteBodyHtml.includes("Before"));
  assert.ok(noteBodyHtml.includes("After"));
  assert.ok(noteBodyHtml.includes("Latency"));

  const editorPreviewNote: Note = {
    ...note,
    contentBlocks: undefined,
  };
  const editorPreviewHtml = renderToStaticMarkup(
    React.createElement(NoteBody, { note: editorPreviewNote, isPreview: true }),
  );
  assert.ok(editorPreviewHtml.includes("Metric"), "Editor preview NoteBody must render first column header 'Metric'");
  assert.ok(editorPreviewHtml.includes("Before"));
  assert.ok(editorPreviewHtml.includes("After"));
  assert.ok(editorPreviewHtml.includes("Latency"));
});

test("NeuralIdentityPanel and NeuralCommandBar render expected expanded and collapsed DOM", () => {
  const renderPanel = (collapsed: boolean) =>
    renderToStaticMarkup(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          SettingsContext.Provider,
          {
            value: {
              settings: { ...DEFAULT_SETTINGS, sidebarCollapsed: collapsed },
              resolvedTheme: "light",
              updateSettings: () => {},
              isSyncing: false,
            },
          },
          React.createElement(
            "div",
            null,
            React.createElement(NeuralIdentityPanel, { collapsed }),
            React.createElement(NeuralCommandBar, {
              collapsed,
              onOpenSearch: () => {},
            }),
          ),
        ),
      ),
    );

  const expandedHtml = renderPanel(false);
  assert.ok(expandedHtml.includes('data-testid="neural-identity-panel"'));
  assert.ok(expandedHtml.includes("The Second Brain"));
  assert.ok(expandedHtml.includes("Your Knowledge. Your Rules."));
  assert.ok(expandedHtml.includes("h-9 w-9"));
  assert.ok(expandedHtml.includes("ncd-identity-link"));
  assert.ok(expandedHtml.includes("ncd-identity-text"));
  assert.ok(expandedHtml.includes('data-testid="neural-command-bar"'));
  assert.ok(expandedHtml.includes("ncd-command-bar-inner"));
  assert.ok(expandedHtml.includes('aria-label="Search notes"'));
  assert.ok(expandedHtml.includes("Search notes"));
  assert.ok(expandedHtml.includes("Supabase sync status:"));

  const collapsedHtml = renderPanel(true);
  assert.ok(collapsedHtml.includes("h-9 w-9"));
  assert.ok(!collapsedHtml.includes("Your Knowledge. Your Rules."));
  assert.ok(!collapsedHtml.includes(">Search notes<"));
  assert.ok(collapsedHtml.includes('aria-label="Search notes"'));
  assert.ok(collapsedHtml.includes("Supabase sync status:"));
});

test("NeuralInterviewSection renders collapsed by default with accessible button semantics and unique IDs", () => {
  const blocks: ContentBlock[] = [
    {
      type: "neuralInterview",
      questions: [
        {
          id: "q-render-1",
          question: "What is auxiliary space?",
          answer: "Extra memory excluding input.",
          difficulty: "basic",
        },
      ],
    },
    {
      type: "neuralInterview",
      questions: [
        {
          id: "q-render-2",
          question: "What is memoization?",
          answer: "Caching function results.",
        },
      ],
    },
  ];

  const html = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks }),
  );
  assert.ok(html.includes('id="neural-interview"'));
  assert.ok(html.includes('id="neural-interview-2"'));
  assert.ok(html.includes('neural-interview-ui'));
  assert.ok(html.includes('data-testid="neural-dialogue-watermark"'));
  assert.ok(html.includes('>01<'));
  assert.ok(html.includes("What is auxiliary space?"));
  assert.ok(html.includes("What is memoization?"));
  assert.ok(!html.includes("Reveal answer"));
  assert.ok(html.includes('aria-expanded="false"'));
  // Answers are collapsed by default and not rendered while collapsed
  assert.ok(!html.includes("Extra memory excluding input."));
  assert.ok(!html.includes("Caching function results."));
  // Add Question button is hidden outside an editable NoteRenderContext
  assert.ok(!html.includes("Add Question"));

  // SSR compatibility: NeuralInterviewModal safely returns empty markup when document is undefined
  const modalSsrHtml = renderToStaticMarkup(
    React.createElement(NeuralInterviewModal, {
      open: true,
      onClose: () => {},
      mode: "add-question",
      onConfirm: () => {},
    }),
  );
  assert.equal(modalSsrHtml, "");

  const editModalSsrHtml = renderToStaticMarkup(
    React.createElement(NeuralInterviewModal, {
      open: true,
      onClose: () => {},
      mode: "edit-question",
      initialQuestions: [
        {
          id: "q-render-1",
          question: "What is auxiliary space?",
          answer: "Extra memory excluding input.",
        },
      ],
      onConfirm: () => {},
    }),
  );
  assert.equal(editModalSsrHtml, "");

  // QuestionActionButtons renders accessible independent Edit & Delete icon buttons
  const actionButtonsHtml = renderToStaticMarkup(
    React.createElement(QuestionActionButtons, {
      questionLabel: "What is auxiliary space?",
      onEdit: () => {},
      onDelete: () => {},
    }),
  );
  assert.ok(actionButtonsHtml.includes('aria-label="Edit question: What is auxiliary space?"'));
  assert.ok(actionButtonsHtml.includes('aria-label="Delete question: What is auxiliary space?"'));
  assert.ok(actionButtonsHtml.includes('title="Edit Question"'));
  assert.ok(actionButtonsHtml.includes('title="Delete Question"'));
  assert.ok(!actionButtonsHtml.includes('aria-haspopup="menu"'));

  // SegmentedControl supports fullWidth semantic difficulty segments with radiogroup accessibility
  const segHtml = renderToStaticMarkup(
    React.createElement(SegmentedControl<"basic" | "intermediate" | "advanced">, {
      label: "Difficulty Level",
      fullWidth: true,
      value: "intermediate",
      onChange: () => {},
      options: [
        { value: "basic", label: "Basic", activeClassName: "bg-emerald-600", activeTextClassName: "text-white" },
        { value: "intermediate", label: "Intermediate", activeClassName: "bg-amber-500", activeTextClassName: "text-amber-950" },
        { value: "advanced", label: "Advanced", activeClassName: "bg-rose-600", activeTextClassName: "text-white" },
      ],
    }),
  );
  assert.ok(segHtml.includes('role="radiogroup"'));
  assert.ok(segHtml.includes('aria-label="Difficulty Level"'));
  assert.ok(segHtml.includes('role="radio"'));
  assert.ok(segHtml.includes('aria-checked="true"'));
  assert.ok(segHtml.includes("bg-amber-500"));
  assert.ok(segHtml.includes("text-amber-950"));

  // Also test direct NeuralInterviewSection empty state
  const emptyHtml = renderToStaticMarkup(
    React.createElement(NeuralInterviewSection, { questions: [] }),
  );
  assert.equal(emptyHtml, "");
});

test("ActiveRecallView and MockInterviewView render cleanly in MemoryRouter", () => {
  const sampleItems = [
    {
      compositeId: "n1::b0::q1",
      questionId: "q1",
      questionIndexInBlock: 1,
      blockIndex: 0,
      blockAnchorId: "neural-interview",
      noteId: "n1",
      noteSlug: "space-complexity",
      noteTitle: "Space Complexity",
      category: "dsa",
      categoryTitle: "Data Structures & Algorithms",
      question: {
        id: "q1",
        question: "What is an in-place algorithm?",
        answer: "Uses O(1) extra space.",
      },
    },
  ];

  const recallHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(ActiveRecallView, {
        questions: sampleItems,
        onExit: () => {},
      }),
    ),
  );
  assert.ok(recallHtml.includes("Active Recall"));
  assert.ok(recallHtml.includes("1 of 1"));
  assert.ok(recallHtml.includes("What is an in-place algorithm?"));
  assert.ok(recallHtml.includes("Reveal Answer"));
  assert.ok(recallHtml.includes('aria-label="Previous question"'));
  assert.ok(recallHtml.includes('aria-label="Next question"'));
  assert.ok(recallHtml.includes("Previous"));
  assert.ok(recallHtml.includes("Next"));
  assert.ok(!recallHtml.includes("Next question<"));
  assert.ok(!recallHtml.includes("Uses O(1) extra space."));

  const mockHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(MockInterviewView, {
        allQuestions: sampleItems,
        onExit: () => {},
      }),
    ),
  );
  assert.ok(mockHtml.includes("Configure Mock Interview"));
  assert.ok(mockHtml.includes("Start Interview"));

  const badgeHtml = renderToStaticMarkup(
    React.createElement(
      "div",
      null,
      React.createElement(InterviewDifficultyBadge, { difficulty: "basic" }),
      React.createElement(InterviewDifficultyBadge, { difficulty: "intermediate" }),
      React.createElement(InterviewDifficultyBadge, { difficulty: "advanced" }),
      React.createElement(InterviewDifficultyBadge, { showUnspecified: true }),
      React.createElement(NeuralEloquenceArtwork, null),
    ),
  );
  assert.ok(badgeHtml.includes("Basic"));
  assert.ok(badgeHtml.includes("Intermediate"));
  assert.ok(badgeHtml.includes("Advanced"));
  assert.ok(badgeHtml.includes("Unspecified"));
  assert.ok(badgeHtml.includes('data-testid="neural-eloquence-artwork"'));
});

test("Regression: InterviewQuestionDetails renders full Markdown formatting safely and consistently across themes", async () => {
  const { InterviewQuestionDetails } = await import("../src/components/notes/NeuralInterviewSection.tsx");
  const fs = await import("node:fs");
  const path = await import("node:path");

  const formattedQuestion = {
    id: "q-md-render-1",
    question: "Explain `O(n log n)` **Merge Sort**",
    answer: [
      "**Divide & Conquer** splits the array and *merges* sorted halves.",
      "Line two in same paragraph.",
      "",
      "- Time: `O(n log n)`",
      "- Space: `O(n)` with `temp = []` and `0` allocations per merge",
      "",
      "1. Split at `mid`",
      "2. Merge via [Visualgo](https://visualgo.net)",
      "",
      "```ts",
      "const mid = Math.floor(arr.length / 2);",
      "```",
    ].join("\n"),
    difficulty: "intermediate" as const,
    explanation: "Recursion depth is `log n` with **linear** work per level.",
    followUps: [
      {
        id: "fu-md-render-1",
        question: "What about **Linked Lists** with `O(1)` space?",
        answer: "Bottom-up merge sort achieves `O(1)` auxiliary space.\n- No recursion stack",
      },
    ],
  };

  const detailsHtml = renderToStaticMarkup(
    React.createElement(InterviewQuestionDetails, { question: formattedQuestion }),
  );

  // Bold & italic
  assert.ok(detailsHtml.includes("<strong"), "Must render <strong> for bold text");
  assert.ok(detailsHtml.includes("Divide &amp; Conquer"));
  assert.ok(detailsHtml.includes("<em"), "Must render <em> for italic text");
  assert.ok(detailsHtml.includes("merges"));

  // Theme-aware inline code (complexity, variables, numbers)
  assert.ok(detailsHtml.includes("<code"), "Must render <code> for inline code");
  assert.ok(detailsHtml.includes("bg-accent/10"), "Inline code must use theme-aware accent background");
  assert.ok(detailsHtml.includes("text-accent"), "Inline code must use theme-aware accent text");
  assert.ok(detailsHtml.includes("O(n log n)"));
  assert.ok(detailsHtml.includes("temp = []"));

  // Lists, paragraphs, links, fenced code blocks
  assert.ok(detailsHtml.includes("<ul"), "Must render unordered lists");
  assert.ok(detailsHtml.includes("<ol"), "Must render ordered lists");
  assert.ok(detailsHtml.includes("<li"), "Must render list items");
  assert.ok(detailsHtml.includes("<p"), "Must render paragraphs");
  assert.ok(detailsHtml.includes('href="https://visualgo.net"'), "Must render links");
  assert.ok(detailsHtml.includes("<figure"), "Must render fenced code blocks via CodeBlock");
  assert.ok(detailsHtml.includes("Math.floor") || detailsHtml.includes("floor"), "Must render fenced code block content");
  assert.ok(detailsHtml.includes("neural-interview-markdown"), "Must apply neural-interview-markdown container");

  // Safety: arbitrary HTML/JSX and javascript: URLs must not execute
  const unsafeQuestion = {
    id: "q-md-unsafe",
    question: "Safe rendering",
    answer: '<script>alert(1)</script> [bad](javascript:alert(1)) <Callout title="x">nope</Callout>',
  };
  const unsafeHtml = renderToStaticMarkup(
    React.createElement(InterviewQuestionDetails, { question: unsafeQuestion }),
  );
  assert.ok(!unsafeHtml.includes("<script>alert(1)</script>"), "Must escape <script> tags");
  assert.ok(unsafeHtml.includes("&lt;script&gt;"), "Must render script tag as escaped text");
  assert.ok(!unsafeHtml.includes("javascript:alert"), "Must sanitize javascript: links");

  // No auto-highlighting of plain unformatted text
  const plainQuestion = {
    id: "q-plain",
    question: "Plain question",
    answer: "Plain answer with O(n) and count = 0 without backticks.",
  };
  const plainHtml = renderToStaticMarkup(
    React.createElement(InterviewQuestionDetails, { question: plainQuestion }),
  );
  assert.ok(!plainHtml.includes("<code"), "Must not auto-highlight unformatted text with <code>");
  assert.ok(!plainHtml.includes("<strong"), "Must not auto-highlight unformatted text with <strong>");

  // Verify index.css does not suppress .neural-interview-markdown inside .brain-prose
  const css = fs.readFileSync(path.resolve(process.cwd(), "src/index.css"), "utf8");
  assert.ok(css.includes(".neural-interview-markdown strong"), "index.css must style .neural-interview-markdown strong");
  assert.ok(css.includes(".neural-interview-markdown :not(pre) > code"), "index.css must style .neural-interview-markdown inline code");
  assert.ok(css.includes("margin-top: 1rem;"), "index.css must provide 1rem (16px) paragraph spacing in .neural-interview-markdown");
  assert.ok(!css.includes(".brain-prose .neural-interview-ui p {"), "index.css must not suppress all p margins inside .neural-interview-ui");
});

test("End-to-end Auxiliary Space Markdown preservation across modal, persistence, Study mode, repeated edit cycles, and rendering", async () => {
  const { LocalNoteRepository } = await import("../src/repositories/LocalNoteRepository.ts");
  const { CompositeNoteRepository } = await import("../src/repositories/CompositeNoteRepository.ts");
  const { BuiltinNoteRepository } = await import("../src/repositories/BuiltinNoteRepository.ts");
  const { createMemoryNotesDb } = await import("../src/lib/notesIndexedDb.ts");
  const {
    appendQuestionToNoteMarkdown,
    extractNeuralInterviewFromMarkdown,
    formatNeuralInterviewMarkdown,
    updateQuestionInNoteMarkdown,
    validateNeuralInterviewQuestions,
  } = await import("../src/lib/neuralInterview.ts");
  const { aggregateInterviewQuestions } = await import("../src/lib/neuralInterviewAggregation.ts");
  const { resolveInitialInterviewQuestions } = await import("../src/lib/neuralInterview.ts");
  const { InterviewQuestionDetails } = await import("../src/components/notes/NeuralInterviewSection.tsx");

  const AUXILIARY_SPACE_ANSWER = [
    "**Auxiliary space** is the extra memory an algorithm uses during execution, excluding the input and usually the required output. **Total space** includes the input, output and additional memory used by the algorithm.",
    "",
    "For example, if I calculate the sum of an array using a single variable, the auxiliary space is `O(1)`, while the total space is `O(n)` because the input array contains `n` elements.",
  ].join("\n");

  const DETAILED_EXPLANATION = "Use `O(1)` when no extra **heap** or **stack** frames scale with `n`.";
  const FOLLOW_UP_ANSWER = "Recursive calls use `O(n)` call-stack space, so **auxiliary space** becomes `O(n)`.";

  // 1. Setup real LocalNoteRepository + CompositeNoteRepository backed by in-memory IndexedDB
  const db = createMemoryNotesDb();
  const localRepo = new LocalNoteRepository(db);
  const compositeRepo = new CompositeNoteRepository(new BuiltinNoteRepository([]), localRepo);

  const initialBlock = formatNeuralInterviewMarkdown(
    [
      {
        id: "q-existing",
        question: "What is time complexity?",
        answer: "Measures growth of operations with `n`.",
        difficulty: "basic",
      },
    ],
    "ni-space",
  );
  const createdNote = await compositeRepo.createNote({
    title: "Space Complexity",
    category: "dsa",
    description: "Space complexity notes",
    tags: ["dsa"],
    content: `# Space Complexity\n\n${initialBlock}\n`,
  });

  // 2. Validate & normalize pasted Auxiliary Space answer (as NeuralInterviewModal.handleConfirm does)
  const draftQuestion = {
    id: "q-aux-1",
    question: "What is the difference between auxiliary space and total space?",
    answer: AUXILIARY_SPACE_ANSWER,
    difficulty: "basic" as const,
    explanation: DETAILED_EXPLANATION,
    followUps: [
      {
        id: "fu-aux-1",
        question: "How does recursion affect auxiliary space?",
        answer: FOLLOW_UP_ANSWER,
      },
    ],
  };
  const validation = validateNeuralInterviewQuestions([draftQuestion]);
  assert.equal(validation.isValid, true);
  assert.equal(validation.normalized[0].answer, AUXILIARY_SPACE_ANSWER);
  assert.equal(validation.normalized[0].explanation, DETAILED_EXPLANATION);
  assert.equal(validation.normalized[0].followUps?.[0].answer, FOLLOW_UP_ANSWER);

  // 3. Add question to note & persist through CompositeNoteRepository -> LocalNoteRepository
  const { updatedMarkdown: afterAddMd } = appendQuestionToNoteMarkdown(
    createdNote,
    { blockId: "ni-space", blockIndex: 0 },
    validation.normalized[0],
  );
  await compositeRepo.updateNote(createdNote.id, { content: afterAddMd });

  // 4. Reload from persistence and verify raw Markdown in both content & contentBlocks
  const reloadedAfterAdd = await compositeRepo.getNoteById(createdNote.id);
  assert.ok(reloadedAfterAdd, "Reloaded note must exist");
  const extractedAfterAdd = extractNeuralInterviewFromMarkdown(reloadedAfterAdd.content ?? "");
  assert.equal(extractedAfterAdd[0]?.questions[1]?.answer, AUXILIARY_SPACE_ANSWER);
  const persistedBlock = reloadedAfterAdd.contentBlocks?.find((b) => b.type === "neuralInterview");
  assert.ok(persistedBlock && persistedBlock.type === "neuralInterview");
  assert.equal(persistedBlock.questions[1]?.answer, AUXILIARY_SPACE_ANSWER);
  assert.equal(persistedBlock.questions[1]?.explanation, DETAILED_EXPLANATION);
  assert.equal(persistedBlock.questions[1]?.followUps?.[0]?.answer, FOLLOW_UP_ANSWER);

  // 5. Centralized Study mode aggregation & update cycle (repeat edit -> save -> reload 2x)
  for (let cycle = 0; cycle < 2; cycle++) {
    const allNotes = await compositeRepo.getAllNotes();
    const aggregated = aggregateInterviewQuestions(allNotes);
    const targetItem = aggregated.find((item) => item.questionId === "q-aux-1");
    assert.ok(targetItem, `Cycle ${cycle}: Study mode must find q-aux-1`);
    assert.equal(targetItem.question.answer, AUXILIARY_SPACE_ANSWER);

    // Reopen Edit Question modal state and verify raw answer/explanation/follow-up Markdown
    const reopenedQuestions = resolveInitialInterviewQuestions("edit-question", [targetItem.question]);
    assert.equal(reopenedQuestions[0]?.answer, AUXILIARY_SPACE_ANSWER);
    assert.equal(reopenedQuestions[0]?.explanation, DETAILED_EXPLANATION);
    assert.equal(reopenedQuestions[0]?.followUps?.[0]?.answer, FOLLOW_UP_ANSWER);

    const latestNote = await compositeRepo.getNoteById(targetItem.noteId);
    assert.ok(latestNote);
    const { updatedMarkdown: afterEditMd } = updateQuestionInNoteMarkdown(
      latestNote,
      { blockId: targetItem.blockId, blockIndex: targetItem.blockIndex, questionId: targetItem.questionId },
      { ...targetItem.question, answer: AUXILIARY_SPACE_ANSWER },
    );
    await compositeRepo.updateNote(latestNote.id, { content: afterEditMd });
  }

  // 6. Final rendering check on persisted question
  const finalNote = await compositeRepo.getNoteById(createdNote.id);
  const finalItem = aggregateInterviewQuestions(finalNote ? [finalNote] : []).find(
    (item) => item.questionId === "q-aux-1",
  );
  assert.ok(finalItem);
  assert.equal(finalItem.question.answer, AUXILIARY_SPACE_ANSWER);

  const renderedHtml = renderToStaticMarkup(
    React.createElement(InterviewQuestionDetails, { question: finalItem.question }),
  );
  assert.ok(renderedHtml.includes("<strong") && renderedHtml.includes("Auxiliary space"));
  assert.ok(renderedHtml.includes("Total space"));
  assert.ok(renderedHtml.includes("<code") && renderedHtml.includes("O(1)"));
  assert.ok(renderedHtml.includes("O(n)"));
  assert.ok(renderedHtml.includes(">n</code>"));
  // Two separate paragraphs in the answer (plus explanation/follow-up elements)
  const pMatches = renderedHtml.match(/<p\b/g) ?? [];
  assert.ok(pMatches.length >= 2, "Double newline must render separate <p> elements");
});

test("Component regression: NeuralInterviewModal preserves cleared and pasted Markdown draft across parent re-renders", async () => {
  const ReactRuntime = await import("react");
  const { createRoot } = await import("react-dom/client");
  const { NeuralInterviewModal } = await import("../src/components/notes/NeuralInterviewModal.tsx");

  const AUXILIARY_SPACE_ANSWER = [
    "**Auxiliary space** is the extra memory an algorithm uses during execution, excluding the input and usually the required output. **Total space** includes the input, output and additional memory used by the algorithm.",
    "",
    "For example, if I calculate the sum of an array using a single variable, the auxiliary space is `O(1)`, while the total space is `O(n)` because the input array contains `n` elements.",
  ].join("\n");

  const OLD_ANSWER = "Old plain text answer.";

  // Minimal DOM environment for React 18 createRoot + NeuralModal portal
  class MiniNode {
    nodeType: number;
    tagName: string;
    children: MiniNode[] = [];
    parentNode: MiniNode | null = null;
    props: Record<string, unknown> = {};
    listeners: Record<string, Array<(e: unknown) => void>> = {};
    style: Record<string, string> = {};
    className = "";
    textContent = "";
    _rawValue = "";
    get value() {
      return this._rawValue;
    }
    set value(v: string) {
      this._rawValue = String(v);
    }
    id = "";
    disabled = false;
    type = "";

    constructor(nodeType: number, tagName: string) {
      this.nodeType = nodeType;
      this.tagName = tagName;
    }
    get nodeName() {
      return this.tagName;
    }
    get ownerDocument() {
      return miniDoc;
    }
    get firstChild() {
      return this.children[0] ?? null;
    }
    get lastChild() {
      return this.children[this.children.length - 1] ?? null;
    }
    get nextSibling() {
      if (!this.parentNode) return null;
      const idx = this.parentNode.children.indexOf(this);
      return idx >= 0 ? this.parentNode.children[idx + 1] ?? null : null;
    }
    appendChild(child: MiniNode) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    }
    insertBefore(child: MiniNode, ref: MiniNode | null) {
      if (!ref) return this.appendChild(child);
      const idx = this.children.indexOf(ref);
      if (idx === -1) return this.appendChild(child);
      child.parentNode = this;
      this.children.splice(idx, 0, child);
      return child;
    }
    removeChild(child: MiniNode) {
      const idx = this.children.indexOf(child);
      if (idx !== -1) this.children.splice(idx, 1);
      child.parentNode = null;
      return child;
    }
    setAttribute(k: string, v: string) {
      this.props[k] = v;
      if (k === "id") this.id = v;
      if (k === "class") this.className = v;
      if (k === "type") this.type = v;
    }
    removeAttribute(k: string) {
      delete this.props[k];
    }
    addEventListener(type: string, fn: (e: unknown) => void) {
      (this.listeners[type] ??= []).push(fn);
    }
    removeEventListener(type: string, fn: (e: unknown) => void) {
      if (!this.listeners[type]) return;
      this.listeners[type] = this.listeners[type].filter((f) => f !== fn);
    }
    dispatchEvent(evt: { type: string; target?: unknown; currentTarget?: unknown; bubbles?: boolean }) {
      const list = this.listeners[evt.type] ?? [];
      for (const fn of list) fn(evt);
      if (this.parentNode) {
        this.parentNode.dispatchEvent(evt);
      } else {
        const docListeners = (miniDoc._listeners as Record<string, Array<(e: unknown) => void>>)[evt.type] ?? [];
        for (const fn of docListeners) fn(evt);
      }
      return true;
    }
    focus() {}
    getBoundingClientRect() {
      return { top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: 0 };
    }
    querySelectorAll() {
      return [];
    }
    contains(other: MiniNode | null): boolean {
      if (!other) return false;
      if (other === this) return true;
      return this.children.some((c) => c.contains(other));
    }
  }

  const miniDocListeners: Record<string, Array<(e: unknown) => void>> = {};
  const miniDoc: Record<string, unknown> = {
    nodeType: 9,
    documentElement: new MiniNode(1, "HTML"),
    body: new MiniNode(1, "BODY"),
    activeElement: null,
    _listeners: miniDocListeners,
    createElement: (tag: string) => new MiniNode(1, tag.toUpperCase()),
    createElementNS: (_ns: string, tag: string) => new MiniNode(1, tag.toUpperCase()),
    createTextNode: (text: string) => {
      const n = new MiniNode(3, "#text");
      n.textContent = text;
      return n;
    },
    createComment: (text: string) => {
      const n = new MiniNode(8, "#comment");
      n.textContent = text;
      return n;
    },
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      (miniDocListeners[type] ??= []).push(fn);
    },
    removeEventListener: (type: string, fn: (e: unknown) => void) => {
      if (!miniDocListeners[type]) return;
      miniDocListeners[type] = miniDocListeners[type].filter((f) => f !== fn);
    },
  };

  function findAll(root: MiniNode, pred: (n: MiniNode) => boolean, out: MiniNode[] = []): MiniNode[] {
    if (pred(root)) out.push(root);
    for (const c of root.children) findAll(c, pred, out);
    return out;
  }

  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevDocument = (globalThis as Record<string, unknown>).document;
  const prevHTMLElement = (globalThis as Record<string, unknown>).HTMLElement;
  const prevElement = (globalThis as Record<string, unknown>).Element;
  const prevActEnv = (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT;

  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as Record<string, unknown>).document = miniDoc;
  (globalThis as Record<string, unknown>).HTMLElement = MiniNode;
  (globalThis as Record<string, unknown>).Element = MiniNode;
  (globalThis as Record<string, unknown>).window = {
    document: miniDoc,
    innerWidth: 1280,
    HTMLElement: MiniNode,
    Element: MiniNode,
    Node: MiniNode,
    HTMLIFrameElement: class MiniIFrame extends MiniNode {},
    getComputedStyle: () => ({ paddingRight: "0px" }),
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    addEventListener: () => {},
    removeEventListener: () => {},
  };

  try {
    const container = new MiniNode(1, "DIV");
    let triggerParentRerender!: () => void;
    let closeAndReopenWithSaved!: () => void;
    let savedAnswer = OLD_ANSWER;

    function ParentHarness() {
      const [open, setOpen] = ReactRuntime.useState(true);
      const [tick, setTick] = ReactRuntime.useState(0);
      const [persistedAnswer, setPersistedAnswer] = ReactRuntime.useState(OLD_ANSWER);

      triggerParentRerender = () => setTick((t) => t + 1);
      closeAndReopenWithSaved = () => {
        setOpen(false);
        setPersistedAnswer(savedAnswer);
        setTimeout(() => setOpen(true), 0);
      };

      // Deliberately pass a fresh inline array on every render (tick) to simulate unstable parent prop
      const unstableInitialQuestions = [{
        id: "q-aux-state",
        question: "What is auxiliary space?",
        answer: persistedAnswer,
        difficulty: "basic" as const,
        _renderTick: tick,
      }].map((item) => ({
        id: item.id,
        question: item.question,
        answer: item.answer,
        difficulty: item.difficulty,
      }));

      return ReactRuntime.createElement(NeuralInterviewModal, {
        open,
        onClose: () => setOpen(false),
        mode: "edit-question",
        initialQuestions: unstableInitialQuestions,
        onConfirm: async (qs) => {
          savedAnswer = qs[0].answer;
        },
      });
    }

    const root = createRoot(container as unknown as Element);
    await ReactRuntime.act(async () => {
      root.render(ReactRuntime.createElement(ParentHarness));
    });

    const getAnswerTextarea = () =>
      findAll(miniDoc.body as MiniNode, (n) => n.tagName === "TEXTAREA" && n.id === "ni-a-q-aux-state")[0];
    const getSaveButton = () =>
      findAll(miniDoc.body as MiniNode, (n) => n.tagName === "BUTTON" && findAll(n, (c) => c.textContent.includes("Update Question")).length > 0)[0];

    // 1. Initial value loaded
    const ta1 = getAnswerTextarea();
    assert.ok(ta1, "Answer textarea must be mounted");
    assert.equal(ta1.value, OLD_ANSWER);

    const triggerReactProp = (node: MiniNode, propName: "onChange" | "onClick", extra?: Record<string, unknown>) => {
      const entry = Object.entries(node as unknown as Record<string, unknown>).find(([k]) =>
        k.startsWith("__reactProps$"),
      );
      const propsObj = entry?.[1] as Record<string, ((e: unknown) => void) | undefined> | undefined;
      assert.ok(propsObj && typeof propsObj[propName] === "function", `Expected ${propName} on element`);
      propsObj[propName]!({ target: node, currentTarget: node, ...extra });
    };

    // 2. Clear textarea completely -> trigger parent re-render -> must stay empty
    const setNativeValue = Object.getOwnPropertyDescriptor(MiniNode.prototype, "value")!.set!;
    await ReactRuntime.act(async () => {
      setNativeValue.call(ta1, "");
      triggerReactProp(ta1, "onChange");
    });
    assert.equal(getAnswerTextarea().value, "");

    await ReactRuntime.act(async () => {
      triggerParentRerender();
    });
    assert.equal(getAnswerTextarea().value, "", "Cleared textarea must remain empty after parent re-render");

    // 3. Paste formatted Markdown -> trigger parent re-render -> must remain intact
    await ReactRuntime.act(async () => {
      const ta = getAnswerTextarea();
      setNativeValue.call(ta, AUXILIARY_SPACE_ANSWER);
      triggerReactProp(ta, "onChange");
    });
    assert.equal(getAnswerTextarea().value, AUXILIARY_SPACE_ANSWER);

    await ReactRuntime.act(async () => {
      triggerParentRerender();
    });
    assert.equal(
      getAnswerTextarea().value,
      AUXILIARY_SPACE_ANSWER,
      "Pasted Markdown must not be overwritten on parent re-render",
    );

    // 4. Click Update Question -> close -> reopen -> verify updated Markdown is loaded
    await ReactRuntime.act(async () => {
      triggerReactProp(getSaveButton(), "onClick");
    });
    assert.equal(savedAnswer, AUXILIARY_SPACE_ANSWER);

    await ReactRuntime.act(async () => {
      closeAndReopenWithSaved();
      await new Promise((r) => setTimeout(r, 10));
    });
    assert.equal(
      getAnswerTextarea().value,
      AUXILIARY_SPACE_ANSWER,
      "Reopened modal must display the newly saved Markdown answer",
    );

    await ReactRuntime.act(async () => {
      await new Promise((r) => setTimeout(r, 20));
      root.unmount();
    });
  } finally {
    (globalThis as Record<string, unknown>).window = prevWindow;
    (globalThis as Record<string, unknown>).document = prevDocument;
    (globalThis as Record<string, unknown>).HTMLElement = prevHTMLElement;
    (globalThis as Record<string, unknown>).Element = prevElement;
    (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = prevActEnv;
  }
});

test("Callout Multiline Acceptance Fixture: DynamicMarkdown and StructuredContentRenderer produce identical, valid markup", () => {
  const fixture = `<Callout type="important" title="The Problem-Solving Mindset">

Before implementing any sorting algorithm, ask yourself these five questions.

1. What is the **fundamental idea** behind this algorithm?
2. Which **element or position** am I processing?
3. What portion of the array is **already organized**?
4. What **operation** moves the array closer to being sorted?
5. When should the algorithm **stop**?

Once you understand these answers, you can reconstruct the implementation without memorizing every line of code.

</Callout>`;

  const previewHtml = renderToStaticMarkup(
    React.createElement(DynamicMarkdown, { content: fixture }),
  );
  const blocks = parseMarkdownToStructuredBlocks(fixture);
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, "callout");

  const savedHtml = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks }),
  );

  assert.equal(
    (previewHtml.match(/role="note"/g) || []).length,
    1,
    "Must render exactly one Callout container",
  );
  assert.ok(!previewHtml.includes("&lt;/Callout&gt;") && !previewHtml.includes("</Callout>"), "Closing </Callout> must not appear as visible text");
  assert.ok(previewHtml.includes("The Problem-Solving Mindset"));
  assert.ok(previewHtml.includes("<p class=\"my-0 leading-relaxed text-inherit\">Before implementing any sorting algorithm"));
  assert.ok(previewHtml.includes("<ol "));
  assert.equal((previewHtml.match(/<li /g) || []).length, 5, "Must render 5 numbered list items");
  assert.ok(previewHtml.includes("<strong class=\"font-semibold text-ink\">fundamental idea</strong>"));
  assert.ok(previewHtml.includes("Once you understand these answers, you can reconstruct the implementation without memorizing every line of code."));

  // Saved note rendering (StructuredContentRenderer) must match live preview (DynamicMarkdown)
  assert.ok(savedHtml.includes(previewHtml), "Saved note Callout HTML must match live preview Callout HTML");
});

test("Callout Rich Markdown & <br />: supports <br />, nested lists, unordered lists, inline code, links, italic, strikethrough", () => {
  const markdown = `<Callout type="tip" title="Rich Formatting">
First paragraph with **bold**, *italic*, ~~strike~~, \`inlineCode\`, and [a link](https://example.com).

Line A<br />Line B

- Top bullet
  1. Nested ordered one
  2. Nested ordered two
- Second bullet
</Callout>`;

  const previewHtml = renderToStaticMarkup(
    React.createElement(DynamicMarkdown, { content: markdown }),
  );
  const blocks = parseMarkdownToStructuredBlocks(markdown);
  const savedHtml = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks }),
  );

  for (const [label, html] of [
    ["preview", previewHtml],
    ["saved", savedHtml],
  ] as const) {
    assert.equal((html.match(/role="note"/g) || []).length, 1, `${label}: <br /> must not split Callout into multiple containers`);
    assert.ok(!html.includes("&lt;/Callout&gt;") && !html.includes("</Callout>"), `${label}: </Callout> must not appear as text`);
    assert.ok(html.includes("<br/>") || html.includes("<br />"), `${label}: <br /> must render as a line break`);
    assert.ok(html.includes("<strong"), `${label}: bold must render`);
    assert.ok(html.includes("<em"), `${label}: italic must render`);
    assert.ok(html.includes("<del"), `${label}: strikethrough must render`);
    assert.ok(html.includes("<code"), `${label}: inline code must render`);
    assert.ok(html.includes('href="https://example.com"'), `${label}: link must render`);
    assert.ok(html.includes("<ul") && html.includes("<ol"), `${label}: nested ul/ol must render`);
  }
});

test("Callout Live Editing & Variants: handles incomplete tags safely and preserves all variants and single-line callouts", () => {
  const incomplete = `<Callout type="warning" title="Draft">\nStill typing without closing tag`;
  const incompleteHtml = renderToStaticMarkup(
    React.createElement(DynamicMarkdown, { content: incomplete }),
  );
  assert.ok(incompleteHtml.includes("Malformed component tag"), "Incomplete Callout during live typing should show malformed tag notice");

  const variants = ["info", "success", "warning", "danger", "insight", "important", "remember", "tip", "note", "caution"] as const;
  for (const variant of variants) {
    const singleLine = `<Callout type="${variant}" title="T-${variant}">Single line \`code\` body.</Callout>`;
    const html = renderToStaticMarkup(
      React.createElement(DynamicMarkdown, { content: singleLine }),
    );
    assert.equal((html.match(/role="note"/g) || []).length, 1, `Variant ${variant} must render a Callout`);
    assert.ok(html.includes(`T-${variant}`), `Variant ${variant} title must render`);
    assert.ok(html.includes("Single line"), `Variant ${variant} body must render`);
  }
});

test("Unrelated Components Compatibility: ChartBlock, FlowDiagram, ComparisonTable, and NeuralTabs still render in DynamicMarkdown", () => {
  const doc = [
    `<ChartBlock title="Throughput" type="bar" data={[{ label: "A", value: 10 }, { label: "B", value: 20 }]} />`,
    `<FlowDiagram chart={"graph TD; A-->B;"} caption="Flow" />`,
    `<ComparisonTable title="Compare" headers={["Feature", "X"]} rows={[{ label: "Speed", values: ["Fast"] }]} />`,
    `<NeuralTabs>\n<TabItem label="Tab 1">\nTab body\n</TabItem>\n</NeuralTabs>`,
  ].join("\n\n");

  const html = renderToStaticMarkup(
    React.createElement(
      SettingsContext.Provider,
      { value: { settings: DEFAULT_SETTINGS, resolvedTheme: "light", updateSettings: () => {} } },
      React.createElement(DynamicMarkdown, { content: doc }),
    ),
  );
  assert.ok(html.includes("Throughput"), "ChartBlock must render");
  assert.ok(html.includes("Flow"), "FlowDiagram must render");
  assert.ok(html.includes("Compare") && html.includes("Speed"), "ComparisonTable must render");
  assert.ok(html.includes("Tab 1") && html.includes("Tab body"), "NeuralTabs must render");
});

test("ThemedIllustration & ImageBlock: accessibility, single role=img, decorative handling, and fallback images", () => {
  const stackLifoSvg = fs.readFileSync(
    path.join(rootDir, "src/assets/illustrations/dsa/stack/stack-lifo.svg"),
    "utf8",
  );
  const registry = createIllustrationRegistry({
    "../../assets/illustrations/dsa/stack/stack-lifo.svg": stackLifoSvg,
  });

  // 1. Accessible labeled illustration has exactly one role="img" and preserves alt + title + desc
  const labeledHtml = renderToStaticMarkup(
    React.createElement(ThemedIllustration, {
      src: "/illustrations/dsa/stack/stack-lifo.svg",
      alt: "Stack LIFO",
      registry,
    }),
  );
  assert.equal((labeledHtml.match(/role="img"/g) || []).length, 1, "Must have exactly one role=img");
  assert.ok(labeledHtml.includes('aria-label="Stack LIFO"'), "Must set aria-label from alt");
  assert.ok(labeledHtml.includes("<title>Stack  ·  Last In, First Out</title>"), "Must preserve SVG title");

  // 2. Decorative illustration (alt="") hides from screen readers without role="img"
  const decorativeHtml = renderToStaticMarkup(
    React.createElement(ThemedIllustration, {
      src: "/illustrations/dsa/stack/stack-lifo.svg",
      alt: "",
      registry,
    }),
  );
  assert.ok(decorativeHtml.includes('aria-hidden="true"'), "Decorative image must have aria-hidden=true");
  assert.equal((decorativeHtml.match(/role="img"/g) || []).length, 0, "Decorative image must not have role=img");

  // 3. Ordinary PNG/JPEG/WebP/external image fallback in ImageBlock
  const fallbackHtml = renderToStaticMarkup(
    React.createElement(ImageBlock, {
      src: "https://example.com/diagram.webp",
      alt: "External diagram",
      caption: "WebP caption",
    }),
  );
  assert.ok(fallbackHtml.includes("<figure"), "Fallback image must render figure");
  assert.ok(fallbackHtml.includes('<img src="https://example.com/diagram.webp"'), "Fallback image must render img");
  assert.ok(fallbackHtml.includes("WebP caption"), "Fallback image must render caption");
  assert.ok(fallbackHtml.includes("border-line bg-surface-2"), "Fallback image keeps card container");
});

test("Markdown & Structured Image Rendering: prevents figure-inside-p nesting and renders type:image blocks", () => {
  const md = [
    "Intro paragraph.",
    "",
    "![External](/images/sample.png)",
    "",
    "Inline ![InlineImg](/images/inline.png) in text.",
  ].join("\n");

  const dynHtml = renderToStaticMarkup(
    React.createElement(DynamicMarkdown, { content: md }),
  );
  assert.ok(!/<p[^>]*>(?:(?!<\/p>)[\s\S])*?<figure\b/.test(dynHtml), "DynamicMarkdown must never nest <figure> inside <p>");
  assert.ok(dynHtml.includes('<figure class="my-8">'), "Standalone image must render <figure>");
  assert.ok(dynHtml.includes('src="/images/inline.png"'), "Inline image must render <img> inside <p>");

  const structuredBlocks: ContentBlock[] = [
    { type: "image", src: "/images/arch.png", alt: "Architecture", caption: "System Arch" },
    { type: "paragraph", text: "![SavedPara](/images/saved.png)" },
  ];
  const structHtml = renderToStaticMarkup(
    React.createElement(StructuredContentRenderer, { blocks: structuredBlocks }),
  );
  assert.ok(structHtml.includes('src="/images/arch.png"'), "Structured type:image block must render");
  assert.ok(structHtml.includes("System Arch"), "Structured type:image caption must render");
  assert.ok(structHtml.includes('src="/images/saved.png"'), "Saved paragraph standalone image must render");
  assert.ok(!/<p[^>]*>(?:(?!<\/p>)[\s\S])*?<figure\b/.test(structHtml), "StructuredContentRenderer must never nest <figure> inside <p>");
});

test("Neural Celebration System: centered NeuralIgnition, NoteMetadata, and NoteRevisionActions render cleanly", () => {
  const providerHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(
        NeuralCelebrationProvider,
        null,
        React.createElement("div", null, "App Child"),
      ),
    ),
  );
  assert.ok(providerHtml.includes("App Child"));
  assert.ok(!providerHtml.includes("neural-celebration-layer"), "Idle provider must not render empty overlay");

  const ignitionHtml = renderToStaticMarkup(
    React.createElement(NeuralIgnition, {
      celebration: {
        id: "test-cel-1",
        operationId: "op-test-1",
        noteTitle: "Event Loop",
      },
    }),
  );
  assert.ok(ignitionHtml.includes("neural-ignition-root"));
  assert.ok(ignitionHtml.includes("A New Connection Formed."));
  assert.ok(!ignitionHtml.includes("Event Loop"));
  assert.ok(ignitionHtml.includes("<svg"), "NeuralIgnition renders lightweight SVG geometry");

  // NoteRevisionActions defers revision controls during active celebration without a bordered Learned button
  const celebratingActionsHtml = renderToStaticMarkup(
    React.createElement(NoteRevisionActions, {
      topicSlug: "js-event-loop",
      topicTitle: "Event Loop",
      isLearned: true,
      isLearningHydrated: true,
      isCelebratingOverride: true,
      onRevise: async () => undefined,
      onOpenHistory: () => {},
    }),
  );
  assert.ok(celebratingActionsHtml.includes("revision-controls-deferred"));
  assert.ok(!celebratingActionsHtml.includes("learned-confirmation-state"));
  assert.ok(!celebratingActionsHtml.includes("Mark as Revised"));

  // NoteRevisionActions renders revision controls immediately for pre-learned notes or completed celebrations
  const readyActionsHtml = renderToStaticMarkup(
    React.createElement(NoteRevisionActions, {
      topicSlug: "js-event-loop",
      topicTitle: "Event Loop",
      isLearned: true,
      isLearningHydrated: true,
      isCelebratingOverride: false,
      onRevise: async () => undefined,
      onOpenHistory: () => {},
    }),
  );
  assert.ok(readyActionsHtml.includes("revision-controls-group"));
  assert.ok(readyActionsHtml.includes("Revision Note"));
  assert.ok(readyActionsHtml.includes("Sessions"));
  assert.ok(readyActionsHtml.includes("Mark as Revised"));

  // NoteMetadata renders the original Learned badge when not celebrating
  const metadataHtml = renderToStaticMarkup(
    React.createElement(NoteMetadata, {
      topicSlug: "js-event-loop",
      readingTime: 5,
      updatedAt: "2026-12-28",
      revisionCount: 0,
      isLearned: true,
    }),
  );
  assert.ok(metadataHtml.includes("note-metadata-learned-badge"));
  assert.ok(metadataHtml.includes("Learned"));

  // NoteMetadata suppresses the Learned badge while presentation guard or celebration is active
  const guardedMetadataHtml = renderToStaticMarkup(
    React.createElement(
      NeuralCelebrationContext.Provider,
      {
        value: {
          isCelebrating: true,
          beginLearningPresentation: () => "g1",
          cancelLearningPresentation: () => {},
          triggerNeuralIgnition: () => true,
          isCelebratingNote: (key: string) => key === "js-event-loop",
          clearCelebrations: () => {},
        },
      },
      React.createElement(NoteMetadata, {
        topicSlug: "js-event-loop",
        readingTime: 5,
        updatedAt: "2026-12-28",
        revisionCount: 0,
        isLearned: true,
      }),
    ),
  );
  assert.ok(!guardedMetadataHtml.includes("note-metadata-learned-badge"));
  assert.ok(!guardedMetadataHtml.includes("Learned"));
});
