import { getCategory } from '../data/categories.ts';
import type { Note } from '../types/content.ts';
import { extractTargetNoteIdsFromNote } from './neuralLinks.ts';

export type GraphEdgeKind = 'neural_link' | 'related_note';

export interface NeuralGraphNode {
  id: string;
  slug: string;
  title: string;
  category: string;
  categoryTitle: string;
  color: string;
  description: string;
  source: 'builtin' | 'user';
  inDegree: number;
  outDegree: number;
  degree: number;
  radius: number;
}

export interface NeuralGraphEdge {
  id: string;
  sourceId: string;
  targetId: string;
  kind: GraphEdgeKind;
}

export interface NeuralGraphNeighborLink {
  node: NeuralGraphNode;
  kind: GraphEdgeKind;
  direction: 'outgoing' | 'incoming';
}

export interface NeuralGraphData {
  nodes: NeuralGraphNode[];
  edges: NeuralGraphEdge[];
  nodesById: Map<string, NeuralGraphNode>;
  nodesBySlug: Map<string, NeuralGraphNode>;
  adjacency: Map<string, Set<string>>;
  outgoingByNodeId: Map<string, NeuralGraphNeighborLink[]>;
  incomingByNodeId: Map<string, NeuralGraphNeighborLink[]>;
}

export interface NeuralGraphFilters {
  searchQuery: string;
  category: string; // 'all' or category slug
  showDisconnected: boolean;
  mode: 'global' | 'local';
  focusNodeId: string | null;
  localDepth: 1 | 2 | 3;
}

export interface NeuralGraphStats {
  totalNodes: number;
  totalEdges: number;
  neuralLinkEdges: number;
  relatedNoteEdges: number;
  connectedNodes: number;
  disconnectedNodes: number;
  isFiltered: boolean;
  completeTotalNodes: number;
  completeTotalEdges: number;
}

export interface FilteredNeuralGraph {
  nodes: NeuralGraphNode[];
  edges: NeuralGraphEdge[];
  matchedSearchIds: Set<string>;
  stats: NeuralGraphStats;
  topologyKey: string;
}

export const DEFAULT_GRAPH_FILTERS: NeuralGraphFilters = {
  searchQuery: '',
  category: 'all',
  showDisconnected: true,
  mode: 'global',
  focusNodeId: null,
  localDepth: 1,
};

function computeNodeRadius(degree: number): number {
  return Number(Math.min(14, Math.max(5.5, 5.5 + Math.sqrt(degree) * 2.1)).toFixed(2));
}

/**
 * Extracts a deterministic, deduplicated knowledge graph from active accessible notes.
 * Distinguishes explicit Neural Links (`neural_link`) from metadata `related` (`related_note`).
 * Never fabricates or infers connections from shared categories or text similarity.
 */
export function buildNeuralGraph(notes: Note[]): NeuralGraphData {
  const activeNotes = notes.filter((n) => !n.meta.isArchived);
  const activeById = new Map<string, Note>();
  const activeBySlug = new Map<string, Note>();

  for (const note of activeNotes) {
    activeById.set(note.id, note);
    activeBySlug.set(note.meta.slug, note);
  }

  const edgeMap = new Map<string, NeuralGraphEdge>();
  const inDegreeMap = new Map<string, number>();
  const outDegreeMap = new Map<string, number>();
  const adjacency = new Map<string, Set<string>>();

  for (const note of activeNotes) {
    inDegreeMap.set(note.id, 0);
    outDegreeMap.set(note.id, 0);
    adjacency.set(note.id, new Set());
  }

  const addEdge = (sourceId: string, targetId: string, kind: GraphEdgeKind) => {
    if (!sourceId || !targetId || sourceId === targetId) return; // Reject self-references
    if (!activeById.has(sourceId) || !activeById.has(targetId)) return; // Reject unresolved/deleted targets

    const edgeKey = `${sourceId}-->${targetId}:${kind}`;
    if (edgeMap.has(edgeKey)) return; // Deduplicate identical directional edge + kind

    edgeMap.set(edgeKey, {
      id: edgeKey,
      sourceId,
      targetId,
      kind,
    });

    outDegreeMap.set(sourceId, (outDegreeMap.get(sourceId) ?? 0) + 1);
    inDegreeMap.set(targetId, (inDegreeMap.get(targetId) ?? 0) + 1);
    adjacency.get(sourceId)?.add(targetId);
    adjacency.get(targetId)?.add(sourceId);
  };

  for (const note of activeNotes) {
    // 1. Explicit Neural Links from contentBlocks (including NeuralTabs/tab_group) or Markdown
    const neuralTargetIds = extractTargetNoteIdsFromNote(note);
    for (const targetId of neuralTargetIds) {
      addEdge(note.id, targetId, 'neural_link');
    }

    // 2. Metadata related slugs
    if (Array.isArray(note.meta.related)) {
      for (const relSlug of note.meta.related) {
        const target = activeBySlug.get(relSlug);
        if (target) {
          addEdge(note.id, target.id, 'related_note');
        }
      }
    }
  }

  const nodes: NeuralGraphNode[] = [];
  const nodesById = new Map<string, NeuralGraphNode>();
  const nodesBySlug = new Map<string, NeuralGraphNode>();

  for (const note of activeNotes) {
    const category = getCategory(note.meta.category);
    const inDegree = inDegreeMap.get(note.id) ?? 0;
    const outDegree = outDegreeMap.get(note.id) ?? 0;
    const degree = inDegree + outDegree;

    const graphNode: NeuralGraphNode = {
      id: note.id,
      slug: note.meta.slug,
      title: note.meta.title,
      category: note.meta.category,
      categoryTitle: category?.title ?? note.meta.category,
      color: category?.accent ?? '#8067F5',
      description: note.meta.description,
      source: note.meta.source,
      inDegree,
      outDegree,
      degree,
      radius: computeNodeRadius(degree),
    };

    nodes.push(graphNode);
    nodesById.set(graphNode.id, graphNode);
    nodesBySlug.set(graphNode.slug, graphNode);
  }

  const outgoingByNodeId = new Map<string, NeuralGraphNeighborLink[]>();
  const incomingByNodeId = new Map<string, NeuralGraphNeighborLink[]>();
  for (const node of nodes) {
    outgoingByNodeId.set(node.id, []);
    incomingByNodeId.set(node.id, []);
  }

  const edges = Array.from(edgeMap.values());
  for (const edge of edges) {
    const sourceNode = nodesById.get(edge.sourceId);
    const targetNode = nodesById.get(edge.targetId);
    if (!sourceNode || !targetNode) continue;

    outgoingByNodeId.get(edge.sourceId)?.push({
      node: targetNode,
      kind: edge.kind,
      direction: 'outgoing',
    });
    incomingByNodeId.get(edge.targetId)?.push({
      node: sourceNode,
      kind: edge.kind,
      direction: 'incoming',
    });
  }

  return {
    nodes,
    edges,
    nodesById,
    nodesBySlug,
    adjacency,
    outgoingByNodeId,
    incomingByNodeId,
  };
}

/**
 * Computes undirected BFS neighborhood up to `depth` (1..3) starting from `centerNodeId`.
 */
export function getLocalNeighborhoodIds(
  adjacency: Map<string, Set<string>>,
  centerNodeId: string,
  depth: 1 | 2 | 3
): Set<string> {
  const visited = new Set<string>();
  if (!adjacency.has(centerNodeId)) return visited;

  visited.add(centerNodeId);
  let frontier: string[] = [centerNodeId];

  for (let hop = 0; hop < depth; hop++) {
    const nextFrontier: string[] = [];
    for (const current of frontier) {
      const neighbors = adjacency.get(current);
      if (!neighbors) continue;
      for (const neighborId of neighbors) {
        if (!visited.has(neighborId)) {
          visited.add(neighborId);
          nextFrontier.push(neighborId);
        }
      }
    }
    frontier = nextFrontier;
    if (frontier.length === 0) break;
  }

  return visited;
}

/**
 * Filters graph nodes and edges cleanly without mutating the underlying graph model.
 */
export function filterNeuralGraph(
  graph: NeuralGraphData,
  filters: NeuralGraphFilters
): FilteredNeuralGraph {
  const trimmedSearch = filters.searchQuery.trim().toLowerCase();
  const isLocalActive =
    filters.mode === 'local' &&
    Boolean(filters.focusNodeId && graph.nodesById.has(filters.focusNodeId));

  const localIds =
    isLocalActive && filters.focusNodeId
      ? getLocalNeighborhoodIds(graph.adjacency, filters.focusNodeId, filters.localDepth)
      : null;

  const matchedSearchIds = new Set<string>();
  const candidateNodes: NeuralGraphNode[] = [];

  for (const node of graph.nodes) {
    if (localIds && !localIds.has(node.id)) continue;

    if (filters.category !== 'all' && node.category !== filters.category) {
      if (!(isLocalActive && node.id === filters.focusNodeId)) {
        continue;
      }
    }

    if (trimmedSearch) {
      const matchesTitle = node.title.toLowerCase().includes(trimmedSearch);
      if (matchesTitle) {
        matchedSearchIds.add(node.id);
      } else if (!(isLocalActive && node.id === filters.focusNodeId)) {
        continue;
      }
    }

    candidateNodes.push(node);
  }

  const candidateIdSet = new Set(candidateNodes.map((n) => n.id));
  const candidateEdges = graph.edges.filter(
    (e) => candidateIdSet.has(e.sourceId) && candidateIdSet.has(e.targetId)
  );

  const filteredDegreeMap = new Map<string, number>();
  for (const node of candidateNodes) {
    filteredDegreeMap.set(node.id, 0);
  }
  for (const edge of candidateEdges) {
    filteredDegreeMap.set(edge.sourceId, (filteredDegreeMap.get(edge.sourceId) ?? 0) + 1);
    filteredDegreeMap.set(edge.targetId, (filteredDegreeMap.get(edge.targetId) ?? 0) + 1);
  }

  const finalNodes = filters.showDisconnected
    ? candidateNodes
    : candidateNodes.filter(
        (node) =>
          (filteredDegreeMap.get(node.id) ?? 0) > 0 ||
          (isLocalActive && node.id === filters.focusNodeId)
      );

  const finalNodeIds = new Set(finalNodes.map((n) => n.id));
  const finalEdges = candidateEdges.filter(
    (e) => finalNodeIds.has(e.sourceId) && finalNodeIds.has(e.targetId)
  );

  // Compute connected/disconnected counts over the final displayed graph
  const finalDegree = new Map<string, number>();
  for (const n of finalNodes) finalDegree.set(n.id, 0);
  for (const e of finalEdges) {
    finalDegree.set(e.sourceId, (finalDegree.get(e.sourceId) ?? 0) + 1);
    finalDegree.set(e.targetId, (finalDegree.get(e.targetId) ?? 0) + 1);
  }

  let connectedNodes = 0;
  let disconnectedNodes = 0;
  for (const deg of finalDegree.values()) {
    if (deg > 0) connectedNodes += 1;
    else disconnectedNodes += 1;
  }

  let neuralLinkEdges = 0;
  let relatedNoteEdges = 0;
  for (const edge of finalEdges) {
    if (edge.kind === 'neural_link') neuralLinkEdges += 1;
    else relatedNoteEdges += 1;
  }

  const isFiltered =
    isLocalActive ||
    filters.category !== 'all' ||
    trimmedSearch.length > 0 ||
    !filters.showDisconnected;

  const topologyKey = `${finalNodes.map((n) => n.id).join(',')}||${finalEdges
    .map((e) => e.id)
    .join(',')}`;

  return {
    nodes: finalNodes,
    edges: finalEdges,
    matchedSearchIds,
    stats: {
      totalNodes: finalNodes.length,
      totalEdges: finalEdges.length,
      neuralLinkEdges,
      relatedNoteEdges,
      connectedNodes,
      disconnectedNodes,
      isFiltered,
      completeTotalNodes: graph.nodes.length,
      completeTotalEdges: graph.edges.length,
    },
    topologyKey,
  };
}
