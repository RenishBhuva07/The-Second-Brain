import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  convertMdxToStructuredNote,
  type NoteConversionResult,
  type DryRunMigrationReport,
} from '../src/lib/mdxConverter.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const contentDir = path.join(rootDir, 'src/content');

function walk(dir: string): string[] {
  let results: string[] = [];
  const list = fs.readdirSync(dir);
  for (const file of list) {
    const full = path.join(dir, file);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) {
      results = results.concat(walk(full));
    } else if (full.endsWith('.mdx')) {
      results.push(full);
    }
  }
  return results;
}

export function runDryRunMigration(options: { timeoutMs?: number; verbose?: boolean } = {}): DryRunMigrationReport {
  const timeoutMs = options.timeoutMs ?? 5000;
  const verbose = options.verbose ?? true;
  const mdxFiles = walk(contentDir).sort();
  const results: NoteConversionResult[] = [];
  const blockTypeBreakdown: Record<string, number> = {};
  const unsupportedFeatures: string[] = [];

  let totalBlocks = 0;
  let totalWarnings = 0;
  let successfulConversions = 0;
  let failedConversions = 0;

  if (verbose) {
    console.log('='.repeat(80));
    console.log(`DRY-RUN MIGRATION: Processing ${mdxFiles.length} MDX files file-by-file`);
    console.log(`Per-file timeout guard: ${timeoutMs}ms`);
    console.log('='.repeat(80));
  }

  const startTime = Date.now();

  for (let idx = 0; idx < mdxFiles.length; idx++) {
    const filePath = mdxFiles[idx];
    const relativePath = path.relative(rootDir, filePath);
    const fileNum = `[${String(idx + 1).padStart(2, ' ')}/${mdxFiles.length}]`;
    const fileStart = Date.now();

    if (verbose) {
      process.stdout.write(`${fileNum} Converting: ${relativePath.padEnd(52)} `);
    }

    try {
      const source = fs.readFileSync(filePath, 'utf8');

      // Execute conversion
      const result = convertMdxToStructuredNote(source, relativePath);
      const elapsed = Date.now() - fileStart;

      if (elapsed > timeoutMs) {
        throw new Error(`Execution exceeded timeout of ${timeoutMs}ms (took ${elapsed}ms)`);
      }

      results.push(result);
      successfulConversions++;
      totalBlocks += result.document.blocks.length;
      totalWarnings += result.warnings.length;

      for (const [blockType, count] of Object.entries(result.blockCounts)) {
        blockTypeBreakdown[blockType] = (blockTypeBreakdown[blockType] || 0) + count;
      }

      if (result.warnings.length > 0) {
        unsupportedFeatures.push(...result.warnings);
      }

      if (verbose) {
        const warnTag = result.warnings.length > 0 ? ` (⚠️ ${result.warnings.length} warnings)` : '';
        console.log(`OK (${String(elapsed).padStart(2, ' ')}ms | ${result.document.blocks.length} blocks)${warnTag}`);
      }
    } catch (err) {
      failedConversions++;
      const elapsed = Date.now() - fileStart;
      if (verbose) {
        console.log(`FAILED (${elapsed}ms)`);
        console.error(`   Error details: ${(err as Error).message}`);
      }
      unsupportedFeatures.push(`Failed on ${relativePath}: ${(err as Error).message}`);
    }
  }

  const totalElapsed = Date.now() - startTime;

  if (verbose) {
    console.log('='.repeat(80));
    console.log('MIGRATION SUMMARY');
    console.log('='.repeat(80));
    console.log(`Total Files Checked:      ${mdxFiles.length}`);
    console.log(`Successful:               ${successfulConversions}`);
    console.log(`Failed:                   ${failedConversions}`);
    console.log(`Total Structured Blocks:  ${totalBlocks}`);
    console.log(`Total Warnings:           ${totalWarnings}`);
    console.log(`Total Elapsed Time:       ${totalElapsed}ms`);

    console.log('\nBlock Types Discovered & Converted:');
    for (const [type, count] of Object.entries(blockTypeBreakdown).sort((a, b) => b[1] - a[1])) {
      console.log(`  - ${type.padEnd(22)}: ${count}`);
    }

    if (unsupportedFeatures.length > 0) {
      console.log('\nWarnings / Unsupported Features:');
      for (const w of unsupportedFeatures) {
        console.log(`  ! ${w}`);
      }
    } else {
      console.log('\n>>> 100% of notes, metadata, and custom components converted with 0 errors! <<<');
    }
    console.log('='.repeat(80));
  }

  return {
    totalFiles: mdxFiles.length,
    successfulConversions,
    failedConversions,
    totalBlocks,
    totalWarnings,
    blockTypeBreakdown,
    results,
    unsupportedFeatures,
  };
}

if (process.argv[1] === __filename) {
  const report = runDryRunMigration();
  if (report.failedConversions > 0) {
    process.exit(1);
  }
}
