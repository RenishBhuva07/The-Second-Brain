import { Atom, Binary, Braces, Globe, Network, Server, ShieldCheck, Smartphone } from 'lucide-react';
import type { Category } from '@/types/content';

export const categories: Category[] = [
  {
    slug: 'javascript',
    title: 'JavaScript',
    description: 'The language underneath everything: scope, closures, the event loop and async code.',
    icon: Braces,
    accent: '#E8A43A',
    subcategories: ['Fundamentals', 'Functions and Scope', 'Objects and Arrays', 'Asynchronous JavaScript', 'Event Loop'],
  },
  {
    slug: 'react',
    title: 'React.js',
    description: 'Components, rendering, hooks and the mental model that makes React predictable.',
    icon: Atom,
    accent: '#3BA7D9',
    subcategories: ['Fundamentals', 'Rendering', 'Hooks'],
  },
  {
    slug: 'react-native',
    title: 'React Native',
    description: 'Native mobile apps with React: architecture, the new runtime and list performance.',
    icon: Smartphone,
    accent: '#20A779',
    subcategories: ['Architecture', 'Performance'],
  },
  {
    slug: 'nodejs',
    title: 'Node.js',
    description: 'Server-side JavaScript: the runtime, modules, streams and the event loop in practice.',
    icon: Server,
    accent: '#6DB36B',
    subcategories: ['Runtime', 'Modules', 'Streams'],
  },
  {
    slug: 'dsa',
    title: 'Data Structures & Algorithms',
    description: 'Complexity, arrays, strings, searching and sorting, explained with visuals.',
    icon: Binary,
    accent: '#8067F5',
    subcategories: [
      'Complexity Analysis',
      'Mathematics',
      'Recursion',
      'Arrays and Strings',
      'Linked Lists',
      'Stacks and Queues',
      'Hashing',
      'Trees',
      'Heaps and Priority Queues',
      'Graphs',
      'Tries',
      'Searching Algorithms',
      'Sorting Algorithms',
      'Backtracking',
      'Greedy Algorithms',
      'Dynamic Programming',
      'Bit Manipulation',
      'Two Pointers',
      'Sliding Window',
      'Prefix Sum',
      'Divide and Conquer',
      'Monotonic Stack',
      'Union Find',
    ],
  },
  {
    slug: 'system-design',
    title: 'System Design',
    description: 'Designing systems that scale: trade-offs, caching, queues and distributed thinking.',
    icon: Network,
    accent: '#E0708C',
    subcategories: ['Fundamentals', 'Scalability'],
  },
  {
    slug: 'typescript',
    title: 'TypeScript',
    description: 'Types as a thinking tool: narrowing, generics and designing safer APIs.',
    icon: ShieldCheck,
    accent: '#3B7DDD',
    subcategories: ['Fundamentals', 'Advanced Types'],
  },
  {
    slug: 'web-development',
    title: 'Web Development',
    description: 'How the browser, HTTP and the web platform fit together.',
    icon: Globe,
    accent: '#F08A4B',
    subcategories: ['Browser', 'HTTP', 'Rendering'],
  },
];

let dynamicCategoriesBySlug = new Map<string, Category>();

export function setDynamicCategories(nextCategories: readonly Category[]): void {
  dynamicCategoriesBySlug = new Map(
    nextCategories.map((cat) => [cat.slug.toLowerCase(), cat])
  );
}

export function getCategory(slug: string): Category | undefined {
  const normalized = slug.trim().toLowerCase();
  return (
    dynamicCategoriesBySlug.get(normalized) ??
    categories.find((category) => category.slug === slug || category.slug === normalized)
  );
}
