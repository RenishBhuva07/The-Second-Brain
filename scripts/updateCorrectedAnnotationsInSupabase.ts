import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const envLocalPath = path.join(rootDir, '.env.local');

function loadEnvLocal(): Record<string, string> {
  const env: Record<string, string> = {};
  if (fs.existsSync(envLocalPath)) {
    const raw = fs.readFileSync(envLocalPath, 'utf8');
    for (const line of raw.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIdx = trimmed.indexOf('=');
      if (eqIdx !== -1) {
        const key = trimmed.slice(0, eqIdx).trim();
        let val = trimmed.slice(eqIdx + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        env[key] = val;
      }
    }
  }
  return env;
}

export function correctBlockAnnotations<T extends { type?: string; [key: string]: unknown }>(slug: string, block: T): T {
  if (block.type !== 'code_block') return block;

  const b = { ...block } as Record<string, unknown>;

  if (slug === 'javascript-event-loop' && b.filename === 'order.js') {
    b.highlightLines = [3, 6, 8];
    b.annotations = {
      3: 'macrotask — waits for its delay and a free stack',
      6: 'microtask — runs before the timeout',
      8: 'microtask, queued after the console.log promise',
    };
  } else if (slug === 'javascript-array-methods' && b.filename === 'reduce.js') {
    b.highlightLines = [10];
    b.annotations = {
      10: 'the accumulator can be anything — an object here',
    };
  } else if (slug === 'javascript-variables-data-types' && b.filename === 'copies.js') {
    b.annotations = {
      1: 'shallow: nested objects are still shared',
      3: 'deep clone: handles nesting, dates, maps',
    };
  } else if (slug === 'react-hooks' && b.filename === 'Counter.tsx') {
    b.highlightLines = [7, 12];
    b.annotations = {
      7: 'batched: React groups these into one render',
      12: 'functional update: safe when the next value depends on the previous',
    };
  } else if (slug === 'react-hooks' && b.filename === 'Chat.tsx') {
    b.highlightLines = [7, 10];
    b.annotations = {
      7: 'setup per roomId change',
      10: 'cleanup prevents duplicate connections',
    };
  } else if (slug === 'react-useeffect' && b.filename === 'Presence.tsx') {
    b.highlightLines = [6, 9];
    b.annotations = {
      6: 'setup: subscribe with the current roomId',
      9: 'cleanup: undo the subscription before the next one starts',
    };
  } else if (slug === 'react-usememo-usecallback' && b.filename === 'FilterList.tsx' && b.annotations?.[12]) {
    b.highlightLines = [4, 9];
    b.annotations = {
      4: 'new array identity every render — defeats the dependency check',
      9: 'new function identity every render — re-renders the memoized child',
    };
  } else if (slug === 'typescript-narrowing' && b.filename === 'narrow.ts') {
    b.highlightLines = [2, 3];
    b.annotations = {
      2: 'inside this branch, value is a string',
      3: 'here, it is a number',
    };
  } else if (slug === 'javascript-async-await' && b.filename === 'loops.js') {
    b.annotations = {
      2: 'for...of runs sequentially — right when order matters',
    };
  } else if (slug === 'react-native-jsi' && b.filename === 'host-object.ts') {
    b.annotations = {
      2: 'a native class exposed to JS through JSI',
    };
  }

  return b;
}

async function main() {
  const env = loadEnvLocal();
  const url = process.env.VITE_SUPABASE_URL || env.VITE_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    console.error('Missing Supabase URL or service_role key');
    process.exit(1);
  }

  const supabase = createClient(url, key, { auth: { persistSession: false } });

  const targetSlugs = [
    'javascript-event-loop',
    'javascript-array-methods',
    'javascript-variables-data-types',
    'react-hooks',
    'react-useeffect',
    'react-usememo-usecallback',
    'typescript-narrowing',
    'javascript-async-await',
    'react-native-jsi',
  ];

  console.log(`Checking and updating ${targetSlugs.length} notes in Supabase...`);

  for (const slug of targetSlugs) {
    const { data, error } = await supabase
      .from('canonical_notes')
      .select('id, slug, content_blocks')
      .eq('slug', slug)
      .single();

    if (error || !data) {
      console.error(`Failed to fetch ${slug}:`, error);
      continue;
    }

    const updatedBlocks = data.content_blocks.map((b: { type?: string; [key: string]: unknown }) => correctBlockAnnotations(slug, b));

    const { error: updateError } = await supabase
      .from('canonical_notes')
      .update({
        content_blocks: updatedBlocks,
        updated_at: new Date().toISOString(),
      })
      .eq('slug', slug);

    if (updateError) {
      console.error(`❌ Failed to update ${slug}:`, updateError);
    } else {
      console.log(`✔ Successfully updated annotations for ${slug}`);
    }
  }

  console.log('\nVerification of updated records in Supabase:');
  for (const slug of targetSlugs) {
    const { data } = await supabase
      .from('canonical_notes')
      .select('content_blocks')
      .eq('slug', slug)
      .single();

    const codeBlocks = (data?.content_blocks as Array<{ type?: string; filename?: string; highlightLines?: number[]; annotations?: Record<number, string> }> || []).filter((b) => b.type === 'code_block' && b.annotations);
    for (const cb of codeBlocks) {
      console.log(`  [${slug}] ${cb.filename}: highlightLines=${JSON.stringify(cb.highlightLines)}, annotations=${JSON.stringify(cb.annotations)}`);
    }
  }
}

if (process.argv[1] === __filename) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
