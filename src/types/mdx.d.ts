declare module '*.mdx' {
  import type { ComponentType } from 'react';
  import type { TopicMeta } from '@/types/content';

  export const meta: TopicMeta;
  const MDXContent: ComponentType;
  export default MDXContent;
}
