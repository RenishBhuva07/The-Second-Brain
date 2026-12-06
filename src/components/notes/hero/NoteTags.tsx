import { Tag } from 'lucide-react';

interface NoteTagsProps {
  tags: string[];
}

export function NoteTags({ tags }: NoteTagsProps) {
  if (!tags || tags.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {tags.map((tag) => (
        <span
          key={tag}
          className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-2 py-0.5 text-xs font-medium leading-5 text-muted"
        >
          <Tag className="h-3 w-3 shrink-0" aria-hidden="true" />
          <span>{tag}</span>
        </span>
      ))}
    </div>
  );
}
