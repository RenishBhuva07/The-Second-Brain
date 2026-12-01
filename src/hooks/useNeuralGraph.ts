import { useCallback, useMemo, useState } from 'react';
import { useNotes } from '@/context/NotesContext';
import {
  buildNeuralGraph,
  DEFAULT_GRAPH_FILTERS,
  filterNeuralGraph,
  type FilteredNeuralGraph,
  type NeuralGraphData,
  type NeuralGraphFilters,
  type NeuralGraphNeighborLink,
  type NeuralGraphNode,
} from '@/lib/neuralGraph';

export interface UseNeuralGraphResult {
  loading: boolean;
  graph: NeuralGraphData;
  filtered: FilteredNeuralGraph;
  filters: NeuralGraphFilters;
  showLabels: boolean;
  selectedNodeId: string | null;
  selectedNode: NeuralGraphNode | null;
  selectedOutgoing: NeuralGraphNeighborLink[];
  selectedIncoming: NeuralGraphNeighborLink[];
  setSearchQuery: (query: string) => void;
  setCategory: (category: string) => void;
  setShowDisconnected: (show: boolean) => void;
  setShowLabels: (show: boolean) => void;
  setLocalDepth: (depth: 1 | 2 | 3) => void;
  selectNode: (nodeId: string | null) => void;
  focusOnNode: (nodeId: string) => void;
  switchToGlobal: () => void;
  resetFilters: () => void;
}

export function useNeuralGraph(): UseNeuralGraphResult {
  const { notes, loading } = useNotes();

  const [filters, setFilters] = useState<NeuralGraphFilters>(DEFAULT_GRAPH_FILTERS);
  const [showLabels, setShowLabels] = useState<boolean>(true);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const graph = useMemo(() => buildNeuralGraph(notes), [notes]);

  const filtered = useMemo(
    () => filterNeuralGraph(graph, filters),
    [graph, filters]
  );

  // Resolve selected node against the complete active graph so selection clears cleanly if deleted
  const selectedNode = useMemo(
    () => (selectedNodeId ? graph.nodesById.get(selectedNodeId) ?? null : null),
    [graph, selectedNodeId]
  );

  const selectedOutgoing = useMemo(
    () => (selectedNode ? graph.outgoingByNodeId.get(selectedNode.id) ?? [] : []),
    [graph, selectedNode]
  );

  const selectedIncoming = useMemo(
    () => (selectedNode ? graph.incomingByNodeId.get(selectedNode.id) ?? [] : []),
    [graph, selectedNode]
  );

  const setSearchQuery = useCallback((searchQuery: string) => {
    setFilters((prev) => ({ ...prev, searchQuery }));
  }, []);

  const setCategory = useCallback((category: string) => {
    setFilters((prev) => ({ ...prev, category }));
  }, []);

  const setShowDisconnected = useCallback((showDisconnected: boolean) => {
    setFilters((prev) => ({ ...prev, showDisconnected }));
  }, []);

  const setLocalDepth = useCallback((localDepth: 1 | 2 | 3) => {
    setFilters((prev) => ({ ...prev, localDepth }));
  }, []);

  const selectNode = useCallback((nodeId: string | null) => {
    setSelectedNodeId(nodeId);
  }, []);

  const focusOnNode = useCallback((nodeId: string) => {
    setSelectedNodeId(nodeId);
    setFilters((prev) => ({
      ...prev,
      mode: 'local',
      focusNodeId: nodeId,
    }));
  }, []);

  const switchToGlobal = useCallback(() => {
    setFilters((prev) => ({
      ...prev,
      mode: 'global',
      focusNodeId: null,
    }));
  }, []);

  const resetFilters = useCallback(() => {
    setFilters(DEFAULT_GRAPH_FILTERS);
    setSelectedNodeId(null);
  }, []);

  return {
    loading,
    graph,
    filtered,
    filters,
    showLabels,
    selectedNodeId: selectedNode?.id ?? null,
    selectedNode,
    selectedOutgoing,
    selectedIncoming,
    setSearchQuery,
    setCategory,
    setShowDisconnected,
    setShowLabels,
    setLocalDepth,
    selectNode,
    focusOnNode,
    switchToGlobal,
    resetFilters,
  };
}
