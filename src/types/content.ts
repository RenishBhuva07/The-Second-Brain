import type { ComponentType } from 'react';
import type { LucideIcon } from 'lucide-react';

export interface TopicMeta {
  slug: string;
  title: string;
  category: string;
  subcategory?: string;
  description: string;
  tags: string[];
  readingTime: number;
  createdAt: string;
  updatedAt: string;
  featured?: boolean;
  order?: number;
  related?: string[];
}

export interface Topic {
  meta: TopicMeta;
  Content: ComponentType;
  plainText: string;
  codeExamples: number;
}

export interface Category {
  slug: string;
  title: string;
  description: string;
  icon: LucideIcon;
  accent: string;
  subcategories: string[];
}
