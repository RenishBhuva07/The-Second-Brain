import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  forceCenter,
  forceCollide,
  forceLink,
  forceManyBody,
  forceSimulation,
  forceX,
  forceY,
  type Simulation,
  type SimulationLinkDatum,
  type SimulationNodeDatum,
} from 'd3-force';
import { useSettings } from '@/context/SettingsContext';
import type { GraphEdgeKind, NeuralGraphEdge, NeuralGraphNode } from '@/lib/neuralGraph';

export interface NeuralGraphCanvasHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  fitToView: () => void;
  resetView: () => void;
}

export interface NeuralGraphCanvasProps {
  nodes: NeuralGraphNode[];
  edges: NeuralGraphEdge[];
  topologyKey: string;
  selectedNodeId: string | null;
  focusNodeId: string | null;
  matchedSearchIds?: ReadonlySet<string>;
  showLabels: boolean;
  paused?: boolean;
  enableWheelZoom?: boolean;
  allowTouchPan?: boolean;
  className?: string;
  onSelectNode: (nodeId: string | null) => void;
}

interface SimNode extends SimulationNodeDatum {
  id: string;
  data: NeuralGraphNode;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface SimLink extends SimulationLinkDatum<SimNode> {
  id: string;
  kind: GraphEdgeKind;
}

interface ViewTransform {
  x: number;
  y: number;
  k: number;
}

interface ThemeColors {
  canvasBg: string;
  surfaceBg: string;
  ink: string;
  muted: string;
  line: string;
  accent: string;
}

function readThemeColors(): ThemeColors {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      canvasBg: '248 248 252',
      surfaceBg: '255 255 255',
      ink: '23 23 37',
      muted: '107 107 124',
      line: '234 234 241',
      accent: '128 103 245',
    };
  }
  const style = getComputedStyle(document.documentElement);
  const readVar = (name: string, fallback: string) =>
    style.getPropertyValue(name).trim() || fallback;

  return {
    canvasBg: readVar('--color-canvas', '248 248 252'),
    surfaceBg: readVar('--color-surface', '255 255 255'),
    ink: readVar('--color-ink', '23 23 37'),
    muted: readVar('--color-muted', '107 107 124'),
    line: readVar('--color-line', '234 234 241'),
    accent: readVar('--color-accent', '128 103 245'),
  };
}

function rgbStr(rgbTuple: string, alpha = 1): string {
  return alpha >= 1 ? `rgb(${rgbTuple})` : `rgb(${rgbTuple} / ${alpha})`;
}

export const NeuralGraphCanvas = forwardRef<NeuralGraphCanvasHandle, NeuralGraphCanvasProps>(
  function NeuralGraphCanvas(
    {
      nodes,
      edges,
      topologyKey,
      selectedNodeId,
      focusNodeId,
      matchedSearchIds,
      showLabels,
      paused = false,
      enableWheelZoom = false,
      allowTouchPan = false,
      className = '',
      onSelectNode,
    },
    ref
  ) {
    const { resolvedTheme, settings } = useSettings();

    const containerRef = useRef<HTMLDivElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);

    const simNodesMapRef = useRef<Map<string, SimNode>>(new Map());
    const simNodesRef = useRef<SimNode[]>([]);
    const simLinksRef = useRef<SimLink[]>([]);
    const simulationRef = useRef<Simulation<SimNode, SimLink> | null>(null);
    const rafIdRef = useRef<number | null>(null);

    const sizeRef = useRef<{ width: number; height: number }>({ width: 640, height: 340 });
    const transformRef = useRef<ViewTransform>({ x: 0, y: 0, k: 1 });
    const themeRef = useRef<ThemeColors>(readThemeColors());
    const [isVisibleOnScreen, setIsVisibleOnScreen] = useState(true);
    const [hoveredInfo, setHoveredInfo] = useState<{
      node: NeuralGraphNode;
      screenX: number;
      screenY: number;
    } | null>(null);

    const hoveredNodeIdRef = useRef<string | null>(null);
    const selectedNodeIdRef = useRef<string | null>(selectedNodeId);
    selectedNodeIdRef.current = selectedNodeId;
    const focusNodeIdRef = useRef<string | null>(focusNodeId);
    focusNodeIdRef.current = focusNodeId;
    const matchedSearchIdsRef = useRef<ReadonlySet<string> | undefined>(matchedSearchIds);
    matchedSearchIdsRef.current = matchedSearchIds;
    const showLabelsRef = useRef<boolean>(showLabels);
    showLabelsRef.current = showLabels;
    const onSelectNodeRef = useRef(onSelectNode);
    onSelectNodeRef.current = onSelectNode;
    const latestNodesRef = useRef(nodes);
    latestNodesRef.current = nodes;
    const latestEdgesRef = useRef(edges);
    latestEdgesRef.current = edges;
    const pausedRef = useRef(paused);
    pausedRef.current = paused;
    const isVisibleRef = useRef(isVisibleOnScreen);
    isVisibleRef.current = isVisibleOnScreen;

    const dragStateRef = useRef<{
      mode: 'none' | 'node' | 'pan';
      node: SimNode | null;
      startX: number;
      startY: number;
      lastX: number;
      lastY: number;
      moved: boolean;
    }>({
      mode: 'none',
      node: null,
      startX: 0,
      startY: 0,
      lastX: 0,
      lastY: 0,
      moved: false,
    });

    const getReducedMotion = () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const draw = useCallback(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const { width, height } = sizeRef.current;
      if (width <= 0 || height <= 0) return;

      const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
      const targetW = Math.floor(width * dpr);
      const targetH = Math.floor(height * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const theme = themeRef.current;
      const t = transformRef.current;
      const simNodes = simNodesRef.current;
      const simLinks = simLinksRef.current;

      const activeId = hoveredNodeIdRef.current ?? selectedNodeIdRef.current;
      const neighborIds = new Set<string>();
      if (activeId) {
        neighborIds.add(activeId);
        for (const link of simLinks) {
          const s = typeof link.source === 'object' ? link.source.id : String(link.source);
          const d = typeof link.target === 'object' ? link.target.id : String(link.target);
          if (s === activeId) neighborIds.add(d);
          else if (d === activeId) neighborIds.add(s);
        }
      }

      ctx.save();
      ctx.translate(width / 2 + t.x, height / 2 + t.y);
      ctx.scale(t.k, t.k);

      // 1. Draw Edges (distinguish neural_link solid vs related_note dashed)
      for (const link of simLinks) {
        const source = link.source as SimNode;
        const target = link.target as SimNode;
        if (
          typeof source?.x !== 'number' ||
          typeof source?.y !== 'number' ||
          typeof target?.x !== 'number' ||
          typeof target?.y !== 'number'
        ) {
          continue;
        }

        const isAdjacent =
          activeId !== null && (source.id === activeId || target.id === activeId);
        const isDimmed = activeId !== null && !isAdjacent;

        ctx.save();
        ctx.beginPath();
        if (link.kind === 'related_note') {
          ctx.setLineDash([4 / t.k, 3.5 / t.k]);
        }

        if (isAdjacent) {
          ctx.strokeStyle =
            link.kind === 'neural_link'
              ? rgbStr(theme.accent, 0.9)
              : rgbStr(theme.ink, 0.6);
          ctx.lineWidth = (link.kind === 'neural_link' ? 2.1 : 1.6) / t.k;
        } else {
          ctx.strokeStyle =
            link.kind === 'neural_link'
              ? rgbStr(theme.muted, isDimmed ? 0.12 : 0.38)
              : rgbStr(theme.muted, isDimmed ? 0.08 : 0.25);
          ctx.lineWidth = (link.kind === 'neural_link' ? 1.2 : 1.0) / t.k;
        }

        ctx.moveTo(source.x, source.y);
        ctx.lineTo(target.x, target.y);
        ctx.stroke();

        // Subtle directional arrowhead for highlighted neural links
        if (isAdjacent && link.kind === 'neural_link') {
          const dx = target.x - source.x;
          const dy = target.y - source.y;
          const dist = Math.hypot(dx, dy);
          if (dist > target.data.radius + 8) {
            const angle = Math.atan2(dy, dx);
            const arrowDist = target.data.radius + 3 / t.k;
            const ax = target.x - Math.cos(angle) * arrowDist;
            const ay = target.y - Math.sin(angle) * arrowDist;
            const headLen = 5.5 / t.k;
            ctx.setLineDash([]);
            ctx.beginPath();
            ctx.moveTo(ax, ay);
            ctx.lineTo(
              ax - headLen * Math.cos(angle - Math.PI / 6),
              ay - headLen * Math.sin(angle - Math.PI / 6)
            );
            ctx.lineTo(
              ax - headLen * Math.cos(angle + Math.PI / 6),
              ay - headLen * Math.sin(angle + Math.PI / 6)
            );
            ctx.closePath();
            ctx.fillStyle = rgbStr(theme.accent, 0.95);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // 2. Draw Nodes
      for (const node of simNodes) {
        const isSelected = node.id === selectedNodeIdRef.current;
        const isHovered = node.id === hoveredNodeIdRef.current;
        const isFocusedAnchor = node.id === focusNodeIdRef.current;
        const isSearchMatch = matchedSearchIdsRef.current?.has(node.id) ?? false;
        const isDimmed = activeId !== null && !neighborIds.has(node.id);

        ctx.save();
        ctx.globalAlpha = isDimmed ? 0.2 : 1;

        // Selection / Focus outer ring
        if (isSelected || isHovered || isFocusedAnchor || isSearchMatch) {
          ctx.beginPath();
          ctx.arc(
            node.x,
            node.y,
            node.data.radius + (isSelected || isHovered ? 4 / t.k : 3 / t.k),
            0,
            Math.PI * 2
          );
          ctx.strokeStyle =
            isSelected || isHovered
              ? rgbStr(theme.accent, 0.95)
              : rgbStr(theme.ink, 0.55);
          ctx.lineWidth = 1.8 / t.k;
          ctx.stroke();
        }

        // Core node circle
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.data.radius, 0, Math.PI * 2);
        ctx.fillStyle = node.data.color;
        ctx.fill();

        // Crisp border matching surface background
        ctx.strokeStyle = rgbStr(theme.surfaceBg, 0.95);
        ctx.lineWidth = 1.5 / t.k;
        ctx.stroke();
        ctx.restore();
      }

      // 3. Adaptive Labels (collision-avoided to prevent clutter)
      const placedBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
      const fontSize = Math.max(9.5, Math.min(12.5, 11 / Math.sqrt(Math.max(0.5, t.k))));
      ctx.font = `600 ${fontSize}px Inter, system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';

      // Prioritize labels: hovered/selected -> search match -> neighbors -> high degree
      const orderedForLabels = [...simNodes].sort((a, b) => {
        const score = (n: SimNode) => {
          if (n.id === hoveredNodeIdRef.current) return 1000;
          if (n.id === selectedNodeIdRef.current) return 900;
          if (n.id === focusNodeIdRef.current) return 850;
          if (matchedSearchIdsRef.current?.has(n.id)) return 800;
          if (activeId && neighborIds.has(n.id)) return 700;
          return n.data.degree;
        };
        return score(b) - score(a);
      });

      for (const node of orderedForLabels) {
        const isPriority =
          node.id === hoveredNodeIdRef.current ||
          node.id === selectedNodeIdRef.current ||
          node.id === focusNodeIdRef.current ||
          (matchedSearchIdsRef.current?.has(node.id) ?? false) ||
          (activeId !== null && neighborIds.has(node.id));

        if (!showLabelsRef.current && !isPriority) continue;
        if (showLabelsRef.current && !isPriority && t.k < 0.6 && node.data.degree === 0) {
          continue;
        }
        if (activeId !== null && !neighborIds.has(node.id)) continue;

        const text =
          node.data.title.length > 26
            ? `${node.data.title.slice(0, 24)}…`
            : node.data.title;
        const metrics = ctx.measureText(text);
        const pad = 4 / t.k;
        const labelX = node.x;
        const labelY = node.y + node.data.radius + 4 / t.k;
        const box = {
          x1: labelX - metrics.width / 2 - pad,
          y1: labelY - 1,
          x2: labelX + metrics.width / 2 + pad,
          y2: labelY + fontSize + 3,
        };

        const overlaps =
          !isPriority &&
          placedBoxes.some(
            (b) => !(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2)
          );
        if (overlaps) continue;
        placedBoxes.push(box);

        ctx.save();
        ctx.fillStyle = rgbStr(theme.surfaceBg, 0.85);
        ctx.fillRect(box.x1, box.y1, box.x2 - box.x1, box.y2 - box.y1);
        ctx.fillStyle = isPriority ? rgbStr(theme.ink, 1) : rgbStr(theme.muted, 0.95);
        ctx.fillText(text, labelX, labelY);
        ctx.restore();
      }

      ctx.restore();
    }, []);

    const fitToView = useCallback(() => {
      const simNodes = simNodesRef.current;
      const { width, height } = sizeRef.current;
      if (simNodes.length === 0 || width <= 0 || height <= 0) {
        transformRef.current = { x: 0, y: 0, k: 1 };
        draw();
        return;
      }

      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      for (const n of simNodes) {
        minX = Math.min(minX, n.x - n.data.radius);
        maxX = Math.max(maxX, n.x + n.data.radius);
        minY = Math.min(minY, n.y - n.data.radius);
        maxY = Math.max(maxY, n.y + n.data.radius);
      }

      const spanX = Math.max(40, maxX - minX);
      const spanY = Math.max(40, maxY - minY);
      const padding = 56;
      const k = Math.max(
        0.35,
        Math.min(1.6, Math.min((width - padding) / spanX, (height - padding) / spanY))
      );
      const cx = (minX + maxX) / 2;
      const cy = (minY + maxY) / 2;
      transformRef.current = { x: -cx * k, y: -cy * k, k };
      draw();
    }, [draw]);

    useImperativeHandle(
      ref,
      () => ({
        zoomIn: () => {
          const prev = transformRef.current;
          transformRef.current = { ...prev, k: Math.min(3.5, prev.k * 1.25) };
          draw();
        },
        zoomOut: () => {
          const prev = transformRef.current;
          transformRef.current = { ...prev, k: Math.max(0.25, prev.k * 0.8) };
          draw();
        },
        fitToView,
        resetView: () => {
          transformRef.current = { x: 0, y: 0, k: 1 };
          fitToView();
        },
      }),
      [draw, fitToView]
    );

    // Repaint smoothly when theme, selection, focus, or label settings change (without restarting physics!)
    useEffect(() => {
      themeRef.current = readThemeColors();
      draw();
    }, [resolvedTheme, settings.colorScheme, selectedNodeId, focusNodeId, matchedSearchIds, showLabels, draw]);

    // Track container resize & DPR
    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const updateSize = () => {
        const rect = container.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) {
          sizeRef.current = { width: rect.width, height: rect.height };
          draw();
        }
      };

      updateSize();
      const ro =
        typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateSize) : null;
      ro?.observe(container);
      return () => ro?.disconnect();
    }, [draw]);

    // Pause animation loop when offscreen
    useEffect(() => {
      const container = containerRef.current;
      if (!container || typeof IntersectionObserver === 'undefined') return;
      const io = new IntersectionObserver(
        (entries) => {
          const visible = entries.some((entry) => entry.isIntersecting);
          setIsVisibleOnScreen(visible);
        },
        { threshold: 0.05 }
      );
      io.observe(container);
      return () => io.disconnect();
    }, []);

    // Initialize or update force simulation ONLY when graph topology/filters change
    useEffect(() => {
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
      simulationRef.current?.stop();

      const prevMap = simNodesMapRef.current;
      const nextMap = new Map<string, SimNode>();

      const simNodes: SimNode[] = latestNodesRef.current.map((node, index) => {
        const existing = prevMap.get(node.id);
        if (existing) {
          const updated: SimNode = {
            ...existing,
            data: node,
          };
          nextMap.set(node.id, updated);
          return updated;
        }
        // Deterministic spiral placement for brand new nodes (avoids overlapping at 0,0)
        const angle = index * 2.39996;
        const radius = 28 + Math.sqrt(index + 1) * 24;
        const created: SimNode = {
          id: node.id,
          data: node,
          x: Math.cos(angle) * radius,
          y: Math.sin(angle) * radius,
          vx: 0,
          vy: 0,
        };
        nextMap.set(node.id, created);
        return created;
      });

      simNodesMapRef.current = nextMap;
      simNodesRef.current = simNodes;

      const simLinks: SimLink[] = latestEdgesRef.current
        .filter((e) => nextMap.has(e.sourceId) && nextMap.has(e.targetId))
        .map((e) => ({
          id: e.id,
          kind: e.kind,
          source: nextMap.get(e.sourceId)!,
          target: nextMap.get(e.targetId)!,
        }));
      simLinksRef.current = simLinks;

      if (simNodes.length === 0) {
        draw();
        return;
      }

      const sim = forceSimulation<SimNode, SimLink>(simNodes)
        .force(
          'link',
          forceLink<SimNode, SimLink>(simLinks)
            .id((d) => d.id)
            .distance((l) => (l.kind === 'neural_link' ? 78 : 96))
            .strength((l) => (l.kind === 'neural_link' ? 0.55 : 0.35))
        )
        .force('charge', forceManyBody<SimNode>().strength(-165).distanceMax(320))
        .force('center', forceCenter(0, 0).strength(0.08))
        .force('x', forceX<SimNode>(0).strength(0.05))
        .force('y', forceY<SimNode>(0).strength(0.05))
        .force(
          'collide',
          forceCollide<SimNode>((d) => d.data.radius + 10).iterations(2)
        )
        .alphaDecay(0.032)
        .stop();

      simulationRef.current = sim;

      // Always pre-settle enough ticks for clean initial positioning without chaotic bounce
      const hadExistingPositions = prevMap.size > 0;
      const preTicks = getReducedMotion() ? 140 : hadExistingPositions ? 24 : 75;
      for (let i = 0; i < preTicks; i++) {
        sim.tick();
      }
      if (!hadExistingPositions) {
        fitToView();
      } else {
        draw();
      }

      if (getReducedMotion()) {
        sim.stop();
        return;
      }

      if (!pausedRef.current && isVisibleRef.current) {
        sim.alpha(hadExistingPositions ? 0.25 : 0.45);
        const step = () => {
          if (sim.alpha() < sim.alphaMin()) {
            sim.stop();
            rafIdRef.current = null;
            draw();
            return;
          }
          sim.tick();
          draw();
          rafIdRef.current = requestAnimationFrame(step);
        };
        rafIdRef.current = requestAnimationFrame(step);
      }

      return () => {
        if (rafIdRef.current !== null) {
          cancelAnimationFrame(rafIdRef.current);
          rafIdRef.current = null;
        }
        sim.stop();
      };
    }, [topologyKey, draw, fitToView]);

    // Pause / resume active simulation cleanly when visibility or paused prop changes
    useEffect(() => {
      const sim = simulationRef.current;
      if (!sim) return;

      if (paused || !isVisibleOnScreen || getReducedMotion()) {
        if (rafIdRef.current !== null) {
          cancelAnimationFrame(rafIdRef.current);
          rafIdRef.current = null;
        }
        return;
      }

      if (sim.alpha() >= sim.alphaMin() && rafIdRef.current === null) {
        const step = () => {
          if (sim.alpha() < sim.alphaMin()) {
            sim.stop();
            rafIdRef.current = null;
            draw();
            return;
          }
          sim.tick();
          draw();
          rafIdRef.current = requestAnimationFrame(step);
        };
        rafIdRef.current = requestAnimationFrame(step);
      }
    }, [paused, isVisibleOnScreen, draw]);

    // Wheel zoom (strictly enabled only when enableWheelZoom=true, e.g. full-screen explorer)
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas || !enableWheelZoom) return;

      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const sx = e.clientX - rect.left - rect.width / 2;
        const sy = e.clientY - rect.top - rect.height / 2;

        const prev = transformRef.current;
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        const nextK = Math.max(0.25, Math.min(3.5, prev.k * factor));
        const ratio = nextK / prev.k;

        transformRef.current = {
          k: nextK,
          x: sx - (sx - prev.x) * ratio,
          y: sy - (sy - prev.y) * ratio,
        };
        draw();
      };

      canvas.addEventListener('wheel', onWheel, { passive: false });
      return () => canvas.removeEventListener('wheel', onWheel);
    }, [enableWheelZoom, draw]);

    const screenToWorld = (clientX: number, clientY: number) => {
      const canvas = canvasRef.current;
      if (!canvas) return { wx: 0, wy: 0, sx: 0, sy: 0 };
      const rect = canvas.getBoundingClientRect();
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const t = transformRef.current;
      const wx = (sx - rect.width / 2 - t.x) / t.k;
      const wy = (sy - rect.height / 2 - t.y) / t.k;
      return { wx, wy, sx, sy };
    };

    const findNodeAt = (wx: number, wy: number): SimNode | null => {
      const hitPad = 6 / transformRef.current.k;
      const simNodes = simNodesRef.current;
      for (let i = simNodes.length - 1; i >= 0; i--) {
        const n = simNodes[i];
        const dx = wx - n.x;
        const dy = wy - n.y;
        if (Math.hypot(dx, dy) <= n.data.radius + hitPad) {
          return n;
        }
      }
      return null;
    };

    const wakeSimulation = () => {
      const sim = simulationRef.current;
      if (!sim || paused || !isVisibleOnScreen || getReducedMotion()) return;
      if (rafIdRef.current === null) {
        const step = () => {
          if (sim.alpha() < sim.alphaMin() && dragStateRef.current.mode !== 'node') {
            sim.stop();
            rafIdRef.current = null;
            draw();
            return;
          }
          sim.tick();
          draw();
          rafIdRef.current = requestAnimationFrame(step);
        };
        rafIdRef.current = requestAnimationFrame(step);
      }
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const { wx, wy } = screenToWorld(e.clientX, e.clientY);
      const hit = findNodeAt(wx, wy);

      if (hit) {
        e.currentTarget.setPointerCapture(e.pointerId);
        dragStateRef.current = {
          mode: 'node',
          node: hit,
          startX: e.clientX,
          startY: e.clientY,
          lastX: e.clientX,
          lastY: e.clientY,
          moved: false,
        };
        hit.fx = hit.x;
        hit.fy = hit.y;
        if (!getReducedMotion() && simulationRef.current) {
          simulationRef.current.alphaTarget(0.18).restart();
          wakeSimulation();
        }
      } else if (e.pointerType === 'mouse' || allowTouchPan) {
        e.currentTarget.setPointerCapture(e.pointerId);
        dragStateRef.current = {
          mode: 'pan',
          node: null,
          startX: e.clientX,
          startY: e.clientY,
          lastX: e.clientX,
          lastY: e.clientY,
          moved: false,
        };
      } else {
        // Touch tap on empty preview area (let touch pan scroll dashboard normally)
        dragStateRef.current = {
          mode: 'none',
          node: null,
          startX: e.clientX,
          startY: e.clientY,
          lastX: e.clientX,
          lastY: e.clientY,
          moved: false,
        };
      }
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const drag = dragStateRef.current;
      const { wx, wy, sx, sy } = screenToWorld(e.clientX, e.clientY);

      if (drag.mode === 'node' && drag.node) {
        if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 4) {
          drag.moved = true;
        }
        drag.node.fx = wx;
        drag.node.fy = wy;
        drag.node.x = wx;
        drag.node.y = wy;
        setHoveredInfo({ node: drag.node.data, screenX: sx, screenY: sy });
        draw();
        return;
      }

      if (drag.mode === 'pan') {
        const dx = e.clientX - drag.lastX;
        const dy = e.clientY - drag.lastY;
        if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 4) {
          drag.moved = true;
        }
        drag.lastX = e.clientX;
        drag.lastY = e.clientY;
        transformRef.current = {
          ...transformRef.current,
          x: transformRef.current.x + dx,
          y: transformRef.current.y + dy,
        };
        draw();
        return;
      }

      if (e.pointerType === 'mouse') {
        const hit = findNodeAt(wx, wy);
        const nextHoverId = hit?.id ?? null;
        if (hoveredNodeIdRef.current !== nextHoverId) {
          hoveredNodeIdRef.current = nextHoverId;
          draw();
        }
        if (hit) {
          setHoveredInfo({ node: hit.data, screenX: sx, screenY: sy });
        } else {
          setHoveredInfo(null);
        }
      }
    };

    const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const drag = dragStateRef.current;
      if (drag.mode === 'node' && drag.node) {
        drag.node.fx = null;
        drag.node.fy = null;
        if (simulationRef.current && !getReducedMotion()) {
          simulationRef.current.alphaTarget(0);
        }
        if (!drag.moved) {
          onSelectNodeRef.current(drag.node.id);
        }
      } else if (drag.mode === 'pan') {
        if (!drag.moved) {
          onSelectNodeRef.current(null);
        }
      }

      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      dragStateRef.current = {
        mode: 'none',
        node: null,
        startX: 0,
        startY: 0,
        lastX: 0,
        lastY: 0,
        moved: false,
      };
    };

    const handlePointerLeave = () => {
      if (hoveredNodeIdRef.current !== null) {
        hoveredNodeIdRef.current = null;
        draw();
      }
      setHoveredInfo(null);
    };

    return (
      <div
        ref={containerRef}
        className={`relative h-full w-full select-none overflow-hidden ${className}`}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerLeave}
          aria-label="Interactive Neural Knowledge Graph visualization"
          style={{ touchAction: allowTouchPan ? 'none' : 'pan-y' }}
          className={`block h-full w-full ${
            hoveredInfo ? 'cursor-pointer' : 'cursor-grab active:cursor-grabbing'
          }`}
        />

        {/* Hover Tooltip */}
        {hoveredInfo && (
          <div
            role="status"
            aria-live="polite"
            style={{
              left: Math.min(
                Math.max(12, hoveredInfo.screenX + 14),
                Math.max(12, sizeRef.current.width - 210)
              ),
              top: Math.max(12, hoveredInfo.screenY - 56),
            }}
            className="pointer-events-none absolute z-20 w-48 rounded-xl border border-line bg-surface/95 px-3 py-2 shadow-lift backdrop-blur-sm"
          >
            <div className="flex items-center gap-1.5">
              <span
                className="h-2 w-2 shrink-0 rounded-full"
                style={{ backgroundColor: hoveredInfo.node.color }}
                aria-hidden="true"
              />
              <span className="truncate text-[10px] font-semibold uppercase tracking-wider text-muted">
                {hoveredInfo.node.categoryTitle}
              </span>
            </div>
            <p className="mt-0.5 truncate text-xs font-bold text-ink">
              {hoveredInfo.node.title}
            </p>
            <p className="mt-0.5 text-[11px] text-muted">
              {hoveredInfo.node.degree}{' '}
              {hoveredInfo.node.degree === 1 ? 'connection' : 'connections'}
            </p>
          </div>
        )}
      </div>
    );
  }
);
