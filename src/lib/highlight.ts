import Prism from 'prismjs';
import 'prismjs/components/prism-clike';
import 'prismjs/components/prism-markup';
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-jsx';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-tsx';
import 'prismjs/components/prism-css';
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-bash';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-http';
import 'prismjs/components/prism-sql';
import 'prismjs/components/prism-yaml';
import 'prismjs/components/prism-markdown';
import 'prismjs/components/prism-diff';

const LANGUAGE_ALIASES: Record<string, string> = {
  js: 'javascript',
  ts: 'typescript',
  sh: 'bash',
  shell: 'bash',
  zsh: 'bash',
  html: 'markup',
  xml: 'markup',
  svg: 'markup',
  py: 'python',
  yml: 'yaml',
  md: 'markdown',
  txt: 'text',
  text: 'text',
};

function escapeHtml(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function highlightCode(code: string, language: string = 'text'): string {
  if (!code) return '';
  const lang = (language || 'text').toLowerCase().trim();
  const key = LANGUAGE_ALIASES[lang] ?? lang;
  if (key === 'text' || key === 'plain') return escapeHtml(code);
  const grammar = Prism.languages[key];
  if (!grammar) return escapeHtml(code);
  try {
    const raw = Prism.highlight(code, grammar, key);
    return raw.replace(/class="token\s+([^"]+)"/g, (_, classList) => {
      const classes = classList.split(/\s+/).filter(Boolean);
      const prefixed = classes.map((c: string) => `code-token-${c}`).join(' ');
      return `class="token ${classes.join(' ')} code-token ${prefixed}"`;
    });
  } catch {
    return escapeHtml(code);
  }
}
