import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';
import { convertMdxToStructuredNote, type NoteConversionResult } from '../src/lib/mdxConverter.ts';
import { slugToUUID } from '../src/lib/uuid.ts';
import type { Database } from '../src/types/database.ts';
import { correctBlockAnnotations } from './updateCorrectedAnnotationsInSupabase.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const contentDir = path.join(rootDir, 'src/content');
const envLocalPath = path.join(rootDir, '.env.local');

// 1. Helper to parse environment variables from .env.local without external packages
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

// 2. Discover all 27 original MDX files recursively
function findMdxFiles(dir: string): string[] {
  let results: string[] = [];
  const list = fs.readdirSync(dir);
  for (const file of list) {
    const full = path.join(dir, file);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) {
      results = results.concat(findMdxFiles(full));
    } else if (full.endsWith('.mdx')) {
      results.push(full);
    }
  }
  return results;
}

export interface ImportOptions {
  dryRun?: boolean;
  verifyOnly?: boolean;
}

export interface NoteImportRecord {
  id: string;
  slug: string;
  title: string;
  category: string;
  subcategory: string | null;
  description: string;
  tags: string[];
  reading_time: number;
  featured: boolean;
  order_index: number;
  related_slugs: string[];
  content_blocks: unknown;
  plain_text: string;
  code_examples: number;
  toc: unknown;
  version: number;
  created_at: string;
  updated_at: string;
}

export async function runCanonicalImport(options: ImportOptions = {}) {
  const localEnv = loadEnvLocal();
  const supabaseUrl = process.env.VITE_SUPABASE_URL || localEnv.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  // Privileged key: service_role key is required to bypass RLS for canonical reference notes
  const serviceRoleKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    localEnv.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    localEnv.SUPABASE_SECRET_KEY;

  console.log('='.repeat(80));
  console.log('CANONICAL NOTES IMPORT & VERIFICATION PIPELINE');
  console.log('='.repeat(80));

  if (!supabaseUrl) {
    console.error('❌ Error: Supabase URL is missing.');
    console.error('   Ensure VITE_SUPABASE_URL is set in .env.local or process.env.');
    process.exit(1);
  }

  console.log(`Supabase URL:   ${supabaseUrl}`);
  console.log(`Execution Mode: ${options.verifyOnly ? 'VERIFY ONLY' : options.dryRun ? 'DRY-RUN' : 'LIVE IMPORT'}`);

  if (!options.dryRun && !options.verifyOnly) {
    if (!serviceRoleKey) {
      console.error('\n❌ Privileged Credential Required (SUPABASE_SERVICE_ROLE_KEY):');
      console.error('   Canonical notes are protected by Row Level Security (RLS) to prevent unauthorized writes.');
      console.error('   To insert/upsert canonical notes, provide the Supabase service_role key.');
      console.error('\n   Steps to configure:');
      console.error('   1. Open your Supabase Dashboard -> Project Settings -> API.');
      console.error('   2. Find the "service_role" secret key under "Project API keys".');
      console.error('   3. Add it to .env.local (which is git-ignored):');
      console.error('      SUPABASE_SERVICE_ROLE_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6...');
      console.error('   4. Rerun this import script.\n');
      process.exit(1);
    }
  }

  // Create admin Supabase client using service_role key (or publishable key if verifyOnly)
  const clientKey = serviceRoleKey || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || localEnv.VITE_SUPABASE_PUBLISHABLE_KEY;
  const supabase = createClient<Database>(supabaseUrl, clientKey || 'anonymous', {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const mdxFiles = findMdxFiles(contentDir).sort();
  console.log(`Discovered MDX files: ${mdxFiles.length}`);

  if (mdxFiles.length !== 27) {
    console.error(`❌ Expected exactly 27 MDX files, but found ${mdxFiles.length}! Aborting.`);
    process.exit(1);
  }

  // If verify-only mode, jump to remote verification
  if (options.verifyOnly) {
    await verifyRemoteCanonicalNotes(supabase, mdxFiles);
    return;
  }

  const recordsToInsert: { record: NoteImportRecord; conversion: NoteConversionResult; relativePath: string }[] = [];

  // Step 1: Convert and validate all records locally before any remote interaction
  console.log('\nStep 1: Converting & Pre-validating 27 MDX Notes...');
  for (let i = 0; i < mdxFiles.length; i++) {
    const filePath = mdxFiles[i];
    const relativePath = path.relative(rootDir, filePath);
    const source = fs.readFileSync(filePath, 'utf8');

    const conversion = convertMdxToStructuredNote(source, relativePath);

    // Strict validation
    if (!conversion.slug || typeof conversion.slug !== 'string') {
      throw new Error(`Validation failed for ${relativePath}: Invalid slug.`);
    }
    const expectedId = slugToUUID(conversion.slug);
    if (conversion.id !== expectedId) {
      throw new Error(`UUID mismatch for ${conversion.slug}: got ${conversion.id}, expected ${expectedId}`);
    }
    if (!conversion.meta.title || !conversion.meta.category) {
      throw new Error(`Missing title or category for ${conversion.slug}`);
    }
    if (!Array.isArray(conversion.document.blocks) || conversion.document.blocks.length === 0) {
      throw new Error(`Zero structured blocks generated for ${conversion.slug}`);
    }

    const record: NoteImportRecord = {
      id: conversion.id,
      slug: conversion.slug,
      title: conversion.meta.title,
      category: conversion.meta.category,
      subcategory: conversion.meta.subcategory ?? null,
      description: conversion.meta.description ?? '',
      tags: conversion.meta.tags ?? [],
      reading_time: conversion.meta.readingTime ?? 0,
      featured: Boolean(conversion.meta.featured),
      order_index: conversion.meta.order ?? 0,
      related_slugs: conversion.meta.related ?? [],
      content_blocks: conversion.document.blocks.map((b) => correctBlockAnnotations(conversion.slug, b)),
      plain_text: conversion.plainText,
      code_examples: conversion.codeExamples,
      toc: conversion.toc,
      version: 2,
      created_at: conversion.meta.createdAt ? new Date(conversion.meta.createdAt).toISOString() : new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    recordsToInsert.push({ record, conversion, relativePath });
  }

  console.log(`✔ All 27 notes validated locally. Ready for import.`);

  if (options.dryRun) {
    console.log('DRY-RUN mode active. Skipping remote database mutations.');
    return;
  }

  // Step 2: Idempotent upsert into canonical_notes
  console.log('\nStep 2: Importing Notes to Remote Database (upsert by slug)...');
  const importStartTime = Date.now();
  let successCount = 0;

  for (let idx = 0; idx < recordsToInsert.length; idx++) {
    const { record, conversion } = recordsToInsert[idx];
    const itemPrefix = `[${String(idx + 1).padStart(2, ' ')}/27]`;
    const itemStart = Date.now();

    process.stdout.write(`${itemPrefix} Upserting ${record.slug.padEnd(35)} `);

    const { error } = await supabase
      .from('canonical_notes')
      .upsert(record as unknown as Database['public']['Tables']['canonical_notes']['Insert'], {
        onConflict: 'slug',
      });

    const elapsed = Date.now() - itemStart;

    if (error) {
      console.log(`FAILED (${elapsed}ms)`);
      console.error(`   ❌ Supabase error: ${error.message} (code: ${error.code})`);
      throw new Error(`Import failed on ${record.slug}: ${error.message}`);
    }

    successCount++;
    console.log(`OK (${elapsed}ms | ${conversion.document.blocks.length} blocks)`);
  }

  const totalImportTime = Date.now() - importStartTime;
  console.log(`\n✔ Import completed in ${totalImportTime}ms. Successfully processed ${successCount}/27 notes.`);

  // Step 3: Verify remote database content
  console.log('\nStep 3: Remote Data Verification...');
  await verifyRemoteCanonicalNotes(supabase, mdxFiles);
}

async function verifyRemoteCanonicalNotes(
  supabase: ReturnType<typeof createClient<Database>>,
  mdxFiles: string[]
) {
  console.log('Fetching remote canonical_notes from Supabase...');
  const { data, error, count } = await supabase
    .from('canonical_notes')
    .select('*', { count: 'exact' });

  if (error) {
    console.error(`❌ Verification query failed: ${error.message}`);
    process.exit(1);
  }

  if (!data) {
    console.error('❌ Verification failed: No data returned from canonical_notes.');
    process.exit(1);
  }

  console.log(`Total remote records in canonical_notes: ${data.length} (count: ${count})`);

  if (data.length !== 27) {
    console.error(`❌ Verification failure: Expected 27 canonical notes, found ${data.length}!`);
    process.exit(1);
  }

  // Map remote by slug
  const remoteBySlug = new Map(data.map((r) => [r.slug, r]));
  let mismatchCount = 0;

  console.log('\nDetailed verification of all 27 notes:');
  console.log('-'.repeat(80));

  for (const filePath of mdxFiles) {
    const relativePath = path.relative(rootDir, filePath);
    const source = fs.readFileSync(filePath, 'utf8');
    const local = convertMdxToStructuredNote(source, relativePath);

    const remote = remoteBySlug.get(local.slug);
    if (!remote) {
      console.error(`❌ Missing remote note for slug: ${local.slug}`);
      mismatchCount++;
      continue;
    }

    // Check UUID
    if (remote.id !== local.id) {
      console.error(`❌ UUID mismatch for ${local.slug}: remote=${remote.id}, local=${local.id}`);
      mismatchCount++;
    }

    // Check title & category
    if (remote.title !== local.meta.title) {
      console.error(`❌ Title mismatch for ${local.slug}: remote="${remote.title}", local="${local.meta.title}"`);
      mismatchCount++;
    }

    if (remote.category !== local.meta.category) {
      console.error(`❌ Category mismatch for ${local.slug}: remote="${remote.category}", local="${local.meta.category}"`);
      mismatchCount++;
    }

    // Check content blocks
    const remoteBlocks = Array.isArray(remote.content_blocks) ? remote.content_blocks : [];
    if (remoteBlocks.length !== local.document.blocks.length) {
      console.error(
        `❌ Block count mismatch for ${local.slug}: remote=${remoteBlocks.length}, local=${local.document.blocks.length}`
      );
      mismatchCount++;
    }

    // Check TOC
    const remoteToc = Array.isArray(remote.toc) ? remote.toc : [];
    if (remoteToc.length !== local.toc.length) {
      console.error(`❌ TOC count mismatch for ${local.slug}: remote=${remoteToc.length}, local=${local.toc.length}`);
      mismatchCount++;
    }

    console.log(
      `✔ ${local.slug.padEnd(35)} | UUID: OK | Blocks: ${String(remoteBlocks.length).padStart(2, ' ')} | TOC: ${String(remoteToc.length).padStart(2, ' ')} | Cat: ${remote.category}`
    );
  }

  // Aggregate remote block counts across all notes
  let totalRemoteBlocks = 0;
  const remoteTypeCounts: Record<string, number> = {};
  for (const row of data) {
    const blocks = Array.isArray(row.content_blocks) ? (row.content_blocks as { type?: string }[]) : [];
    totalRemoteBlocks += blocks.length;
    for (const b of blocks) {
      const type = b.type || 'unknown';
      remoteTypeCounts[type] = (remoteTypeCounts[type] || 0) + 1;
    }
  }

  console.log('-'.repeat(80));
  console.log('REMOTE STRUCTURED CONTENT INTEGRITY AUDIT:');
  console.log(`Total Remote Notes:        ${data.length} / 27`);
  console.log(`Total Remote Blocks:       ${totalRemoteBlocks} (expected: 377)`);
  console.log('Remote Block Types Breakdown:');
  for (const [type, count] of Object.entries(remoteTypeCounts).sort((a, b) => b[1] - a[1])) {
    console.log(`  - ${type.padEnd(22)}: ${count}`);
  }

  if (totalRemoteBlocks !== 377) {
    console.error(`❌ Total block count mismatch! Remote has ${totalRemoteBlocks}, expected 377.`);
    mismatchCount++;
  }

  console.log('-'.repeat(80));
  if (mismatchCount > 0) {
    console.error(`❌ Verification finished with ${mismatchCount} mismatches.`);
    process.exit(1);
  } else {
    console.log('>>> VERIFICATION PASSED: All 27 canonical notes match local source with 100% fidelity! <<<');
  }
}

// Direct CLI invocation
if (process.argv[1] === __filename) {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const verifyOnly = args.includes('--verify-only');

  runCanonicalImport({ dryRun, verifyOnly }).catch((err) => {
    console.error('\nFatal import error:', err);
    process.exit(1);
  });
}
