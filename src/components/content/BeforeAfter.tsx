import { CodeBlock } from '@/components/content/CodeBlock';

export interface BeforeAfterProps {
  before: string;
  after: string;
  beforeLabel?: string;
  afterLabel?: string;
  language?: string;
}

export function BeforeAfter({ before, after, beforeLabel = 'Before', afterLabel = 'After', language = 'text' }: BeforeAfterProps) {
  return (
    <div className="my-8 grid gap-5 md:grid-cols-2 [&>div>figure]:my-0 [&>div]:min-w-0">
      <div>
        <CodeBlock code={before} language={language} title={beforeLabel} showLineNumbers={false} />
      </div>
      <div>
        <CodeBlock code={after} language={language} title={afterLabel} showLineNumbers={false} />
      </div>
    </div>
  );
}
