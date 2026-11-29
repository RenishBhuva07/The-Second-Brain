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

export interface TocHeading {
  id: string;
  text: string;
  level: 2 | 3;
}

export interface Topic {
  meta: TopicMeta;
  Content: ComponentType;
  plainText: string;
  codeExamples: number;
  toc?: TocHeading[];
}

export interface Category {
  slug: string;
  title: string;
  description: string;
  icon: LucideIcon;
  accent: string;
  subcategories: string[];
}
