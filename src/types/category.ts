import type { Category } from './content.ts';

export type CategoryLifecycleStatus = 'planned' | 'active' | 'archived';
export type GoalPriority = 'high' | 'medium' | 'low';
export type GoalTimeline = 'next' | 'later' | 'exploring';

export interface NeuralReference {
  id: string;
  title: string;
  url: string;
}

export interface UserCategoryRecord {
  id: string;
  userId: string;
  name: string;
  slug: string;
  description: string;
  icon: string;
  accentColor: string;
  status: CategoryLifecycleStatus;
  priority: GoalPriority;
  learningTimeline: GoalTimeline;
  targetStartAt: string | null;
  references: NeuralReference[];
  activatedAt: string | null;
  archivedAt: string | null;
  orderIndex: number;
  isBuiltin: boolean;
  subcategories: string[];
  createdAt: string;
  updatedAt: string;
}

export interface ResolvedCategory extends Category {
  id?: string;
  iconKey: string;
  status: CategoryLifecycleStatus;
  priority: GoalPriority;
  learningTimeline: GoalTimeline;
  targetStartAt?: string | null;
  references: NeuralReference[];
  activatedAt?: string | null;
  archivedAt?: string | null;
  orderIndex: number;
  isBuiltin: boolean;
}

export interface CreateNeuralGoalInput {
  name: string;
  slug?: string;
  icon?: string;
  accentColor?: string;
  priority?: GoalPriority;
  learningTimeline?: GoalTimeline;
  targetStartAt?: string | null;
  references?: NeuralReference[];
}

export interface UpdateUserCategoryInput {
  name?: string;
  slug?: string;
  icon?: string;
  accentColor?: string;
  priority?: GoalPriority;
  learningTimeline?: GoalTimeline;
  targetStartAt?: string | null;
  references?: NeuralReference[];
}

export const RESERVED_CATEGORY_SLUGS = new Set([
  'all',
  'new',
  'edit',
  'notes',
  'categories',
  'neural-goals',
  'bookmarks',
  'favorites',
  'recent',
  'settings',
  'unlock',
  '404',
  'api',
  'admin',
]);
