import {
  BookOpen,
  ExternalLink,
  FileText,
  GitBranch,
  GraduationCap,
  Map as MapIcon,
  Video,
  type LucideIcon,
} from 'lucide-react';
import type { NeuralReference } from '@/types/category';

export type ReferenceResourceType =
  | 'video'
  | 'repo'
  | 'docs'
  | 'course'
  | 'article'
  | 'roadmap'
  | 'link';

export const MAX_REFERENCE_TITLE_LENGTH = 140;
export const MAX_REFERENCE_URL_LENGTH = 2048;
export const MAX_REFERENCES_PER_CATEGORY = 100;

/**
 * Validates and normalizes an external learning resource URL.
 * Allows only HTTP and HTTPS protocols; rejects unsafe protocols and malformed URLs.
 */
export function validateAndNormalizeReferenceUrl(
  rawUrl: string
): { valid: boolean; normalizedUrl: string; canonicalKey: string; error?: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, normalizedUrl: '', canonicalKey: '', error: 'URL is required.' };
  }
  if (trimmed.length > MAX_REFERENCE_URL_LENGTH) {
    return {
      valid: false,
      normalizedUrl: '',
      canonicalKey: '',
      error: `URL must be ${MAX_REFERENCE_URL_LENGTH} characters or fewer.`,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      normalizedUrl: '',
      canonicalKey: '',
      error: 'Please enter a valid URL starting with http:// or https://.',
    };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      valid: false,
      normalizedUrl: '',
      canonicalKey: '',
      error: 'Only http:// and https:// URLs are supported.',
    };
  }

  if (!parsed.hostname || !parsed.hostname.includes('.')) {
    return {
      valid: false,
      normalizedUrl: '',
      canonicalKey: '',
      error: 'URL must include a valid domain name.',
    };
  }

  const normalizedUrl = parsed.toString();
  // Conservative canonical key for duplicate detection:
  // lowercase protocol+host, strip trailing slash on path, preserve query and hash
  const host = parsed.hostname.toLowerCase();
  const port = parsed.port ? `:${parsed.port}` : '';
  const path = parsed.pathname === '/' ? '' : parsed.pathname.replace(/\/+$/, '');
  const canonicalKey = `${parsed.protocol.toLowerCase()}//${host}${port}${path}${parsed.search}${parsed.hash}`;

  return { valid: true, normalizedUrl, canonicalKey };
}

export function validateNeuralReference(
  input: { title: string; url: string },
  existing: readonly NeuralReference[],
  excludeId?: string
): { valid: boolean; title: string; url: string; error?: string } {
  const title = input.title.trim();
  if (!title) {
    return { valid: false, title, url: input.url.trim(), error: 'Reference title is required.' };
  }
  if (title.length > MAX_REFERENCE_TITLE_LENGTH) {
    return {
      valid: false,
      title,
      url: input.url.trim(),
      error: `Title must be ${MAX_REFERENCE_TITLE_LENGTH} characters or fewer.`,
    };
  }

  const urlResult = validateAndNormalizeReferenceUrl(input.url);
  if (!urlResult.valid) {
    return {
      valid: false,
      title,
      url: input.url.trim(),
      error: urlResult.error,
    };
  }

  const duplicate = existing.find((ref) => {
    if (excludeId && ref.id === excludeId) return false;
    const other = validateAndNormalizeReferenceUrl(ref.url);
    return other.valid && other.canonicalKey === urlResult.canonicalKey;
  });

  if (duplicate) {
    return {
      valid: false,
      title,
      url: urlResult.normalizedUrl,
      error: `This URL is already saved under "${duplicate.title}".`,
    };
  }

  return { valid: true, title, url: urlResult.normalizedUrl };
}

export function extractReferenceDomain(url: string): string {
  try {
    const parsed = new URL(url.trim());
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export function inferReferenceResourceType(url: string): {
  type: ReferenceResourceType;
  label: string;
  icon: LucideIcon;
} {
  let host = '';
  let pathname = '';
  try {
    const parsed = new URL(url.trim());
    host = parsed.hostname.toLowerCase();
    pathname = parsed.pathname.toLowerCase();
  } catch {
    return { type: 'link', label: 'External Link', icon: ExternalLink };
  }

  if (
    host.includes('youtube.com') ||
    host === 'youtu.be' ||
    host.includes('vimeo.com') ||
    host.includes('loom.com')
  ) {
    return { type: 'video', label: 'Video', icon: Video };
  }

  if (
    host.includes('github.com') ||
    host.includes('gitlab.com') ||
    host.includes('bitbucket.org')
  ) {
    return { type: 'repo', label: 'Repository', icon: GitBranch };
  }

  if (host.includes('roadmap.sh')) {
    return { type: 'roadmap', label: 'Roadmap', icon: MapIcon };
  }

  if (
    host.includes('coursera.org') ||
    host.includes('udemy.com') ||
    host.includes('edx.org') ||
    host.includes('frontendmasters.com') ||
    host.includes('egghead.io') ||
    host.includes('pluralsight.com') ||
    host.includes('khanacademy.org') ||
    host.includes('freecodecamp.org') ||
    host.includes('deeplearning.ai') ||
    host.includes('codecademy.com') ||
    host.includes('scrimba.com') ||
    host.includes('ocw.mit.edu') ||
    host.includes('duolingo.com') ||
    host.includes('babbel.com') ||
    host.includes('busuu.com') ||
    host.includes('italki.com') ||
    host.includes('memrise.com') ||
    host.includes('lingq.com') ||
    host.includes('wanikani.com') ||
    host.includes('ankiweb.net')
  ) {
    return { type: 'course', label: 'Course', icon: GraduationCap };
  }

  if (
    host.startsWith('docs.') ||
    host.includes('developer.mozilla.org') ||
    host.includes('react.dev') ||
    host.includes('nodejs.org') ||
    host.includes('typescriptlang.org') ||
    host.includes('postgresql.org') ||
    host.includes('kubernetes.io') ||
    host.includes('python.org') ||
    host.includes('spanishdict.com') ||
    host.includes('jisho.org') ||
    host.includes('forvo.com') ||
    host.includes('wikipedia.org') ||
    pathname.includes('/docs')
  ) {
    return { type: 'docs', label: 'Documentation', icon: BookOpen };
  }

  if (
    host.includes('medium.com') ||
    host.includes('dev.to') ||
    host.includes('substack.com') ||
    host.includes('hashnode.dev') ||
    host.includes('martinfowler.com') ||
    host.includes('arxiv.org') ||
    host.includes('baeldung.com') ||
    host.includes('realpython.com')
  ) {
    return { type: 'article', label: 'Article', icon: FileText };
  }

  return { type: 'link', label: 'External Link', icon: ExternalLink };
}

export function sanitizeNeuralReferences(raw: unknown): NeuralReference[] {
  if (!Array.isArray(raw)) return [];
  const seenUrls = new Set<string>();
  const result: NeuralReference[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as { id?: unknown; title?: unknown; url?: unknown };
    if (typeof obj.id !== 'string' || typeof obj.title !== 'string' || typeof obj.url !== 'string') {
      continue;
    }
    const id = obj.id.trim();
    const title = obj.title.trim();
    const urlCheck = validateAndNormalizeReferenceUrl(obj.url);
    if (!id || !title || !urlCheck.valid) continue;
    if (seenUrls.has(urlCheck.canonicalKey)) continue;
    seenUrls.add(urlCheck.canonicalKey);
    result.push({
      id,
      title: title.slice(0, MAX_REFERENCE_TITLE_LENGTH),
      url: urlCheck.normalizedUrl,
    });
    if (result.length >= MAX_REFERENCES_PER_CATEGORY) break;
  }

  return result;
}
