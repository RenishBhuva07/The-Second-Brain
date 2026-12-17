import {
  Atom,
  Binary,
  BookOpen,
  Bot,
  Boxes,
  Braces,
  Brain,
  BrainCircuit,
  Briefcase,
  Calculator,
  Camera,
  Cloud,
  Code2,
  Compass,
  Cpu,
  Database,
  Dna,
  FlaskConical,
  GitBranch,
  Globe,
  Landmark,
  Languages,
  Layers,
  Lock,
  Map as MapIcon,
  MessageSquare,
  Microscope,
  Music,
  Network,
  Orbit,
  Palette,
  PenTool,
  Radar,
  Rocket,
  Server,
  Shield,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Terminal,
  TrendingUp,
  Workflow,
  Zap,
  type LucideIcon,
} from 'lucide-react';

export interface CategoryIconOption {
  key: string;
  label: string;
  icon: LucideIcon;
}

export const CATEGORY_ICON_OPTIONS: readonly CategoryIconOption[] = [
  { key: 'braces', label: 'Code Braces', icon: Braces },
  { key: 'atom', label: 'React / Atom', icon: Atom },
  { key: 'smartphone', label: 'Mobile', icon: Smartphone },
  { key: 'server', label: 'Server', icon: Server },
  { key: 'binary', label: 'Algorithms', icon: Binary },
  { key: 'network', label: 'System Network', icon: Network },
  { key: 'shield-check', label: 'Type Safety', icon: ShieldCheck },
  { key: 'globe', label: 'Web Platform', icon: Globe },
  { key: 'brain-circuit', label: 'AI / Neural', icon: BrainCircuit },
  { key: 'bot', label: 'Machine Learning', icon: Bot },
  { key: 'cpu', label: 'Compute / Systems', icon: Cpu },
  { key: 'database', label: 'Database', icon: Database },
  { key: 'cloud', label: 'Cloud / AWS', icon: Cloud },
  { key: 'boxes', label: 'Containers', icon: Boxes },
  { key: 'workflow', label: 'DevOps / Pipelines', icon: Workflow },
  { key: 'shield', label: 'Cybersecurity', icon: Shield },
  { key: 'lock', label: 'Security / Crypto', icon: Lock },
  { key: 'terminal', label: 'CLI / Shell', icon: Terminal },
  { key: 'code-2', label: 'Language', icon: Code2 },
  { key: 'git-branch', label: 'Architecture / Git', icon: GitBranch },
  { key: 'layers', label: 'Full Stack', icon: Layers },
  { key: 'compass', label: 'Exploration', icon: Compass },
  { key: 'rocket', label: 'Launch / Growth', icon: Rocket },
  { key: 'radar', label: 'Observability', icon: Radar },
  { key: 'microscope', label: 'Research', icon: Microscope },
  { key: 'zap', label: 'Performance', icon: Zap },
  { key: 'languages', label: 'Languages', icon: Languages },
  { key: 'calculator', label: 'Mathematics', icon: Calculator },
  { key: 'orbit', label: 'Physics / Space', icon: Orbit },
  { key: 'flask-conical', label: 'Chemistry', icon: FlaskConical },
  { key: 'dna', label: 'Biology / Life Sciences', icon: Dna },
  { key: 'landmark', label: 'History / Civics', icon: Landmark },
  { key: 'map', label: 'Geography', icon: MapIcon },
  { key: 'trending-up', label: 'Finance / Economics', icon: TrendingUp },
  { key: 'brain', label: 'Psychology / Mind', icon: Brain },
  { key: 'palette', label: 'Art', icon: Palette },
  { key: 'pen-tool', label: 'Design', icon: PenTool },
  { key: 'music', label: 'Music', icon: Music },
  { key: 'camera', label: 'Photography', icon: Camera },
  { key: 'briefcase', label: 'Business', icon: Briefcase },
  { key: 'message-square', label: 'Communication', icon: MessageSquare },
  { key: 'book-open', label: 'Literature', icon: BookOpen },
  { key: 'sparkles', label: 'General', icon: Sparkles },
] as const;

const ICON_MAP = new Map<string, LucideIcon>(
  CATEGORY_ICON_OPTIONS.map((opt) => [opt.key, opt.icon])
);

export const DEFAULT_CATEGORY_ICON_KEY = 'brain-circuit';

export function resolveCategoryIcon(iconKey?: string | null): LucideIcon {
  if (!iconKey) return Sparkles;
  const normalized = iconKey.trim().toLowerCase();
  return ICON_MAP.get(normalized) ?? Sparkles;
}

export function isSupportedCategoryIcon(iconKey: string): boolean {
  return ICON_MAP.has(iconKey.trim().toLowerCase());
}

export function getCategoryIconLabel(iconKey?: string | null): string {
  if (!iconKey) return 'General';
  const found = CATEGORY_ICON_OPTIONS.find(
    (opt) => opt.key === iconKey.trim().toLowerCase()
  );
  return found?.label ?? 'General';
}

// Ordered from most specific phrases to broader domain keywords
const ICON_KEYWORD_RULES: ReadonlyArray<{ keywords: readonly string[]; iconKey: string }> = [
  { keywords: ['artificial intelligence', 'deep learning', 'neural network', 'llm', 'generative ai', 'genai', 'nlp', 'computer vision'], iconKey: 'brain-circuit' },
  { keywords: ['machine learning', 'mlops', 'reinforcement learning', 'ai', 'ml'], iconKey: 'brain-circuit' },
  { keywords: ['robotics', 'autonomous', 'bot', 'chatbot', 'agent'], iconKey: 'bot' },
  { keywords: ['postgresql', 'postgres', 'mysql', 'mongodb', 'sqlite', 'redis', 'cassandra', 'dynamodb', 'sql', 'database', 'prisma', 'supabase'], iconKey: 'database' },
  { keywords: ['aws', 'amazon web services', 'azure', 'gcp', 'google cloud', 'cloud computing', 'serverless', 'lambda', 'cloudflare'], iconKey: 'cloud' },
  { keywords: ['docker', 'kubernetes', 'k8s', 'container', 'helm', 'podman'], iconKey: 'boxes' },
  { keywords: ['devops', 'ci/cd', 'cicd', 'github actions', 'terraform', 'ansible', 'jenkins', 'pipeline'], iconKey: 'workflow' },
  { keywords: ['cybersecurity', 'infosec', 'penetration testing', 'appsec', 'oauth', 'security'], iconKey: 'shield-check' },
  { keywords: ['cryptography', 'crypto', 'encryption', 'zero trust', 'blockchain'], iconKey: 'lock' },
  { keywords: ['github', 'gitlab', 'git', 'version control'], iconKey: 'git-branch' },
  { keywords: ['embedded systems', 'embedded', 'microcontroller', 'firmware', 'fpga', 'operating system', 'os', 'kernel', 'rust', 'c++', 'systems'], iconKey: 'cpu' },
  { keywords: ['networking', 'network', 'tcp', 'http', 'dns', 'grpc', 'graphql', 'websocket'], iconKey: 'network' },
  { keywords: ['mobile development', 'mobile', 'ios', 'android', 'swift', 'kotlin', 'flutter'], iconKey: 'smartphone' },
  { keywords: ['linux', 'bash', 'zsh', 'shell', 'cli', 'terminal'], iconKey: 'terminal' },
  { keywords: ['observability', 'monitoring', 'prometheus', 'grafana', 'telemetry'], iconKey: 'radar' },
  { keywords: ['performance', 'optimization', 'webassembly', 'wasm'], iconKey: 'zap' },
  { keywords: ['python', 'golang', 'go', 'java', 'programming', 'coding', 'compiler'], iconKey: 'code-2' },
  { keywords: ['web', 'html', 'css', 'frontend', 'browser'], iconKey: 'globe' },
  { keywords: ['architecture', 'microservices', 'fullstack', 'full stack'], iconKey: 'layers' },
  // Languages & linguistics (including native names and common learning phrases)
  {
    keywords: [
      'language', 'languages', 'linguistics', 'spoken english', 'english grammar',
      'learn german', 'german', 'deutsch', 'english', 'french', 'français', 'francais',
      'spanish', 'español', 'espanol', 'japanese', '日本語', 'nihongo', 'hindi', 'हिन्दी',
      'gujarati', 'ગુજરાતી', 'mandarin', 'chinese', 'korean', 'arabic', 'portuguese',
      'italian', 'russian', 'sanskrit', 'dutch', 'swedish', 'turkish', 'grammar', 'vocabulary',
    ],
    iconKey: 'languages',
  },
  // Non-technical & universal knowledge domains
  { keywords: ['mathematics', 'math', 'calculus', 'linear algebra', 'algebra', 'geometry', 'trigonometry', 'statistics', 'probability'], iconKey: 'calculator' },
  { keywords: ['physics', 'quantum mechanics', 'astrophysics', 'astronomy', 'mechanics', 'thermodynamics', 'electromagnetism'], iconKey: 'orbit' },
  { keywords: ['chemistry', 'organic chemistry', 'inorganic chemistry', 'biochemistry', 'chemical'], iconKey: 'flask-conical' },
  { keywords: ['biology', 'genetics', 'anatomy', 'microbiology', 'ecology', 'medicine', 'botany', 'zoology'], iconKey: 'dna' },
  { keywords: ['history', 'world history', 'ancient history', 'modern history', 'civics', 'politics', 'archaeology'], iconKey: 'landmark' },
  { keywords: ['geography', 'geopolitics', 'cartography', 'earth science', 'geology'], iconKey: 'map' },
  { keywords: ['finance', 'economics', 'investing', 'accounting', 'stock market', 'macroeconomics', 'microeconomics', 'personal finance'], iconKey: 'trending-up' },
  { keywords: ['psychology', 'cognitive science', 'neuroscience', 'behavioral', 'mental health'], iconKey: 'brain' },
  { keywords: ['photography', 'videography', 'filmmaking', 'cinematography', 'photo editing'], iconKey: 'camera' },
  { keywords: ['design', 'ui/ux', 'ui ux', 'ux design', 'graphic design', 'typography', 'product design', 'figma'], iconKey: 'pen-tool' },
  { keywords: ['art', 'painting', 'drawing', 'sketching', 'illustration', 'sculpture'], iconKey: 'palette' },
  { keywords: ['music', 'piano', 'guitar', 'music theory', 'composition', 'singing', 'audio production'], iconKey: 'music' },
  { keywords: ['business', 'entrepreneurship', 'management', 'marketing', 'strategy', 'startup', 'leadership'], iconKey: 'briefcase' },
  { keywords: ['communication', 'public speaking', 'rhetoric', 'negotiation', 'storytelling', 'presentation'], iconKey: 'message-square' },
  { keywords: ['literature', 'creative writing', 'writing', 'poetry', 'philosophy', 'reading'], iconKey: 'book-open' },
];

/**
 * Deterministically suggests a supported category icon key from a goal name.
 * Normalizes case, whitespace, and punctuation, preferring specific matches first.
 */
export function resolveCategoryIconForName(name: string): string {
  const normalized = name
    .trim()
    .toLowerCase()
    .replace(/[&/+,._-]+/g, ' ')
    .replace(/\s+/g, ' ');

  if (!normalized) return DEFAULT_CATEGORY_ICON_KEY;

  for (const rule of ICON_KEYWORD_RULES) {
    for (const kw of rule.keywords) {
      const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pattern = new RegExp(`(^|\\s)${escaped}(\\s|$)`, 'i');
      if (pattern.test(normalized)) {
        return rule.iconKey;
      }
    }
  }

  return 'sparkles';
}

export interface CategoryAccentOption {
  hex: string;
  label: string;
}

/**
 * Five curated accent colors distinct from all 8 built-in category accents
 * (#E8A43A, #3BA7D9, #20A779, #6DB36B, #8067F5, #E0708C, #3B7DDD, #F08A4B)
 * and distinct from one another across all four application themes.
 */
export const CURATED_UNUSED_ACCENT_PRESETS: readonly CategoryAccentOption[] = [
  { hex: '#0D9488', label: 'Deep Teal' },
  { hex: '#9333EA', label: 'Royal Purple' },
  { hex: '#E11D48', label: 'Ruby' },
  { hex: '#06B6D4', label: 'Arctic Cyan' },
  { hex: '#65A30D', label: 'Leaf Lime' },
] as const;

export const DEFAULT_CATEGORY_ACCENT = '#0D9488';

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;

export function normalizeCategoryAccentStrict(accent?: string | null): string | null {
  if (!accent) return null;
  const trimmed = accent.trim();
  if (!HEX_COLOR_RE.test(trimmed)) return null;
  return trimmed.toUpperCase();
}

export function normalizeCategoryAccent(accent?: string | null): string {
  return normalizeCategoryAccentStrict(accent) ?? DEFAULT_CATEGORY_ACCENT;
}

export function isValidCategoryAccent(accent: string): boolean {
  return HEX_COLOR_RE.test(accent.trim());
}

export function getUsedAccentColors(
  records: ReadonlyArray<{ id: string; accentColor: string }>,
  excludeId?: string
): Set<string> {
  const used = new Set<string>();
  for (const rec of records) {
    if (excludeId && rec.id === excludeId) continue;
    const norm = normalizeCategoryAccentStrict(rec.accentColor);
    if (norm) used.add(norm);
  }
  return used;
}

export function getAvailableAccentPresets(
  records: ReadonlyArray<{ id: string; accentColor: string }>,
  excludeId?: string
): CategoryAccentOption[] {
  const used = getUsedAccentColors(records, excludeId);
  return CURATED_UNUSED_ACCENT_PRESETS.filter(
    (preset) => !used.has(preset.hex.toUpperCase())
  );
}

export function isAccentColorTaken(
  hex: string,
  records: ReadonlyArray<{ id: string; accentColor: string }>,
  excludeId?: string
): boolean {
  const norm = normalizeCategoryAccentStrict(hex);
  if (!norm) return false;
  return getUsedAccentColors(records, excludeId).has(norm);
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

/**
 * Returns a matching existing category if the candidate color is visually
 * near-identical (Euclidean RGB distance < 38) to an already-assigned color.
 */
export function findNearIdenticalAccent(
  hex: string,
  records: ReadonlyArray<{ id: string; name: string; accentColor: string }>,
  excludeId?: string
): { name: string; accentColor: string } | null {
  const norm = normalizeCategoryAccentStrict(hex);
  if (!norm) return null;
  const [r1, g1, b1] = hexToRgb(norm);

  for (const rec of records) {
    if (excludeId && rec.id === excludeId) continue;
    const other = normalizeCategoryAccentStrict(rec.accentColor);
    if (!other || other === norm) continue;
    const [r2, g2, b2] = hexToRgb(other);
    const dist = Math.sqrt((r1 - r2) ** 2 + (g1 - g2) ** 2 + (b1 - b2) ** 2);
    if (dist < 38) {
      return { name: rec.name, accentColor: other };
    }
  }
  return null;
}

export function pickFirstAvailableAccent(
  records: ReadonlyArray<{ id: string; accentColor: string }>,
  excludeId?: string
): string {
  const available = getAvailableAccentPresets(records, excludeId);
  if (available.length > 0) return available[0].hex;

  // Deterministic fallback palette if all 5 curated presets are exhausted
  const fallbacks = ['#0284C7', '#D97706', '#7C3AED', '#DB2777', '#059669', '#DC2626', '#4F46E5'];
  const used = getUsedAccentColors(records, excludeId);
  for (const hex of fallbacks) {
    if (!used.has(hex)) return hex;
  }
  return '#0284C7';
}
