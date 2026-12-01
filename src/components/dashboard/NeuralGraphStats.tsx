import type { NeuralGraphStats as NeuralGraphStatsData } from '@/lib/neuralGraph';

interface NeuralGraphStatsProps {
  stats: NeuralGraphStatsData;
  className?: string;
}

/**
 * Compact inline statistics bar for Neural Knowledge Graph views.
 * Uses negative-margin clipping so wrapped rows never leave orphaned separators.
 */
export function NeuralGraphStats({ stats, className = '' }: NeuralGraphStatsProps) {
  const items = [
    {
      key: 'nodes',
      value: stats.totalNodes,
      label: stats.totalNodes === 1 ? 'node' : 'nodes',
    },
    {
      key: 'connections',
      value: stats.totalEdges,
      label: stats.totalEdges === 1 ? 'connection' : 'connections',
    },
    {
      key: 'connected',
      value: stats.connectedNodes,
      label: 'connected',
    },
    {
      key: 'disconnected',
      value: stats.disconnectedNodes,
      label: 'disconnected',
    },
  ];

  return (
    <div className={`overflow-x-clip ${className}`}>
      <ul
        aria-label="Graph statistics"
        className="-ml-4 flex flex-wrap items-baseline gap-y-1 text-xs leading-relaxed text-muted"
      >
        {items.map((item) => (
          <li
            key={item.key}
            className="relative inline-flex items-baseline gap-1 whitespace-nowrap pl-4"
          >
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-[6px] top-1/2 h-1 w-1 -translate-y-1/2 rounded-full bg-muted/50"
            />
            <span className="font-semibold tabular-nums text-ink">{item.value}</span>
            <span className="text-muted">{item.label}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
