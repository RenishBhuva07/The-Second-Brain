import { LearningStatusBadge } from '@/components/ui/LearningStatusBadge';

export interface RevisionBadgeProps {
  count: number;
  className?: string;
}

/**
 * 3D Purple Revision Badge — thin compatibility wrapper around LearningStatusBadge.
 */
export function RevisionBadge({
  count,
  className = '',
}: RevisionBadgeProps) {
  return (
    <LearningStatusBadge
      variant="revision"
      count={count}
      className={className}
    />
  );
}
