import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildNeuralGraph,
  DEFAULT_GRAPH_FILTERS,
  filterNeuralGraph,
  getLocalNeighborhoodIds,
} from '../src/lib/neuralGraph.ts';
import type { Note } from '../src/types/content.ts';

function makeNote(overrides: Partial<Note> & { id: string; slug: string; title: string }): Note {
  const { id, slug, title, ...rest } = overrides;
  return {
    id,
    meta: {
      id,
      slug,
      title,
      category: 'javascript',
      description: `${title} description`,
      tags: ['JS'],
      readingTime: 5,
      createdAt: '2026-11-01',
      updatedAt: '2026-11-01',
      source: 'builtin',
      ...(rest.meta ?? {}),
    },
    plainText: rest.plainText ?? title,
    codeExamples: 0,
    toc: [],
    contentBlocks: rest.contentBlocks,
    content: rest.content,
  };
}

test('Extracts canonical & user notes, distinguishes neural_link vs related_note, and handles nested tabs & cycles', () => {
  const n1 = makeNote({
    id: 'n1',
    slug: 'closures',
    title: 'Closures',
    contentBlocks: [
      { type: 'noteLink', targetNoteId: 'n2' },
      { type: 'noteLink', targetNoteId: 'n2' }, // duplicate -> deduplicated
      { type: 'noteLink', targetNoteId: 'n1' }, // self-link -> ignored
      { type: 'noteLink', targetNoteId: 'missing-id' }, // unresolved -> ignored
      {
        type: 'neuralTabs',
        items: [
          {
            id: 't1',
            label: 'Deep Dive',
            contentBlocks: [{ type: 'noteLink', targetNoteId: 'n3' }],
          },
        ],
      },
    ],
    meta: {
      id: 'n1',
      slug: 'closures',
      title: 'Closures',
      category: 'javascript',
      description: '',
      tags: [],
      readingTime: 5,
      createdAt: '2026-11-01',
      updatedAt: '2026-11-01',
      source: 'builtin',
      related: ['scope', 'non-existent-slug'],
    },
  });

  const n2 = makeNote({
    id: 'n2',
    slug: 'scope',
    title: 'Lexical Scope',
    content: '<NoteLink targetNoteId="n1" />', // cycle n1 <-> n2 via markdown fallback
    meta: {
      id: 'n2',
      slug: 'scope',
      title: 'Lexical Scope',
      category: 'javascript',
      description: '',
      tags: [],
      readingTime: 5,
      createdAt: '2026-11-01',
      updatedAt: '2026-11-01',
      source: 'user',
    },
  });

  const n3 = makeNote({
    id: 'n3',
    slug: 'hooks',
    title: 'React Hooks',
    meta: {
      id: 'n3',
      slug: 'hooks',
      title: 'React Hooks',
      category: 'react',
      description: '',
      tags: [],
      readingTime: 7,
      createdAt: '2026-11-01',
      updatedAt: '2026-11-01',
      source: 'builtin',
    },
  });

  const nIsolated = makeNote({
    id: 'n4',
    slug: 'isolated',
    title: 'Isolated Note',
    meta: {
      id: 'n4',
      slug: 'isolated',
      title: 'Isolated Note',
      category: 'dsa',
      description: '',
      tags: [],
      readingTime: 4,
      createdAt: '2026-11-01',
      updatedAt: '2026-11-01',
      source: 'user',
    },
  });

  const nArchived = makeNote({
    id: 'n5',
    slug: 'archived',
    title: 'Archived Note',
    meta: {
      id: 'n5',
      slug: 'archived',
      title: 'Archived Note',
      category: 'dsa',
      description: '',
      tags: [],
      readingTime: 4,
      createdAt: '2026-11-01',
      updatedAt: '2026-11-01',
      source: 'user',
      isArchived: true,
    },
  });

  const graph = buildNeuralGraph([n1, n2, n3, nIsolated, nArchived]);

  assert.equal(graph.nodes.length, 4);
  assert.ok(!graph.nodesById.has('n5'));

  // Edges: n1->n2 (neural_link), n1->n3 (neural_link), n1->n2 (related_note), n2->n1 (neural_link)
  assert.equal(graph.edges.length, 4);
  assert.equal(graph.edges.filter((e) => e.kind === 'neural_link').length, 3);
  assert.equal(graph.edges.filter((e) => e.kind === 'related_note').length, 1);

  const node1 = graph.nodesById.get('n1')!;
  assert.equal(node1.outDegree, 3);
  assert.equal(node1.inDegree, 1);
  assert.equal(node1.degree, 4);

  const node4 = graph.nodesById.get('n4')!;
  assert.equal(node4.degree, 0);
});

test('Supports category filtering, title search, hiding disconnected nodes, and local BFS depths 1-3', () => {
  const a = makeNote({ id: 'a', slug: 'a', title: 'Alpha', contentBlocks: [{ type: 'noteLink', targetNoteId: 'b' }] });
  const b = makeNote({ id: 'b', slug: 'b', title: 'Beta', contentBlocks: [{ type: 'noteLink', targetNoteId: 'c' }] });
  const c = makeNote({ id: 'c', slug: 'c', title: 'Gamma', contentBlocks: [{ type: 'noteLink', targetNoteId: 'd' }] });
  const d = makeNote({
    id: 'd',
    slug: 'd',
    title: 'Delta',
    meta: {
      id: 'd',
      slug: 'd',
      title: 'Delta',
      category: 'react',
      description: '',
      tags: [],
      readingTime: 5,
      createdAt: '2026-11-01',
      updatedAt: '2026-11-01',
      source: 'builtin',
    },
  });
  const iso = makeNote({ id: 'iso', slug: 'iso', title: 'Solo' });

  const graph = buildNeuralGraph([a, b, c, d, iso]);

  // Local BFS depths 1, 2, 3 from 'a'
  assert.deepEqual(Array.from(getLocalNeighborhoodIds(graph.adjacency, 'a', 1)).sort(), ['a', 'b']);
  assert.deepEqual(Array.from(getLocalNeighborhoodIds(graph.adjacency, 'a', 2)).sort(), ['a', 'b', 'c']);
  assert.deepEqual(Array.from(getLocalNeighborhoodIds(graph.adjacency, 'a', 3)).sort(), ['a', 'b', 'c', 'd']);

  // Hide disconnected nodes
  const connectedOnly = filterNeuralGraph(graph, {
    ...DEFAULT_GRAPH_FILTERS,
    showDisconnected: false,
  });
  assert.equal(connectedOnly.stats.isFiltered, true);
  assert.equal(connectedOnly.stats.totalNodes, 4);
  assert.equal(connectedOnly.stats.disconnectedNodes, 0);
  assert.equal(connectedOnly.stats.completeTotalNodes, 5);

  // Category filter
  const reactOnly = filterNeuralGraph(graph, {
    ...DEFAULT_GRAPH_FILTERS,
    category: 'react',
  });
  assert.equal(reactOnly.nodes.length, 1);
  assert.equal(reactOnly.nodes[0].id, 'd');
  assert.equal(reactOnly.edges.length, 0);

  // Search filter
  const searched = filterNeuralGraph(graph, {
    ...DEFAULT_GRAPH_FILTERS,
    searchQuery: 'gam',
  });
  assert.equal(searched.nodes.length, 1);
  assert.ok(searched.matchedSearchIds.has('c'));

  // Local graph view
  const local2 = filterNeuralGraph(graph, {
    ...DEFAULT_GRAPH_FILTERS,
    mode: 'local',
    focusNodeId: 'a',
    localDepth: 2,
  });
  assert.deepEqual(local2.nodes.map((n) => n.id).sort(), ['a', 'b', 'c']);
  assert.equal(local2.edges.length, 2);
});

test('Handles large note collections (300 nodes, 600 edges) efficiently', () => {
  const notes: Note[] = [];
  for (let i = 0; i < 300; i++) {
    const target1 = `n-${(i + 1) % 300}`;
    const target2 = `n-${(i + 7) % 300}`;
    notes.push(
      makeNote({
        id: `n-${i}`,
        slug: `note-${i}`,
        title: `Concept ${i}`,
        contentBlocks: [
          { type: 'noteLink', targetNoteId: target1 },
          { type: 'noteLink', targetNoteId: target2 },
        ],
      })
    );
  }

  const start = performance.now();
  const graph = buildNeuralGraph(notes);
  const filtered = filterNeuralGraph(graph, DEFAULT_GRAPH_FILTERS);
  const elapsedMs = performance.now() - start;

  assert.equal(graph.nodes.length, 300);
  assert.equal(graph.edges.length, 600);
  assert.equal(filtered.stats.connectedNodes, 300);
  assert.ok(elapsedMs < 250, `Expected <250ms, took ${elapsedMs.toFixed(1)}ms`);
});
