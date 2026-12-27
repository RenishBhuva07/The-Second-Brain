import React, { type ReactNode } from 'react';
import { Annotation } from '../components/content/Annotation.tsx';
import { FormulaBlock } from '../components/content/FormulaBlock.tsx';
import { HighlightText } from '../components/content/HighlightText.tsx';
import { ImageBlock } from '../components/content/ImageBlock.tsx';
import { parsePropsString, sanitizeUrl } from './propParser.ts';
import { parseMarkdownImageTarget } from './themedIllustrationRegistry.ts';

function SafeMarkdownLink({ href, children }: { href: string; children: ReactNode }) {
  const isExternal = !!href && /^https?:\/\//.test(href);
  const safeHref = sanitizeUrl(href);
  return (
    <a
      href={safeHref}
      target={isExternal ? '_blank' : undefined}
      rel={isExternal ? 'noopener noreferrer' : undefined}
      className="text-accent underline decoration-accent/35 underline-offset-[3px] transition-colors hover:decoration-accent"
    >
      {children}
    </a>
  );
}

function SafeMarkdownImage({
  src,
  alt,
  title,
  inline = true,
}: {
  src: string;
  alt?: string;
  title?: string;
  inline?: boolean;
}) {
  const safeSrc = sanitizeUrl(src);
  if (!safeSrc || safeSrc === '#') return null;
  return <ImageBlock src={safeSrc} alt={alt} title={title} inline={inline} />;
}

/**
 * Safely decodes standard HTML entities in text without using eval or innerHTML.
 */
export function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&(?:#39|#x27|apos);/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&mdash;/g, '—')
    .replace(/&ndash;/g, '–')
    .replace(/&copy;/g, '©')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

/**
 * Parses inline formatting: bold, italic, code, links, inline math, and inline tags.
 * Safely supports inline HTML tags (<code>, <em>, <strong>, <b>, <i>, <del>, <s>, <sup>, <sub>, <br>, <a>)
 * without unsafe innerHTML or code execution.
 */
export function renderInline(text: string): ReactNode[] {
  if (!text) return [];
  const parts: ReactNode[] = [];
  // Normalize JSX escaped curlies like {'{'} and {'}'}
  let remaining = text.replace(/\{'\{'\}/g, '{').replace(/\{'\}'\}/g, '}');
  let keyIndex = 0;

  while (remaining.length > 0) {
    // 1. Inline code: `code`
    const codeMatch = remaining.match(/^`([^`]+)`/);
    if (codeMatch) {
      parts.push(
        <code
          key={keyIndex++}
          className="rounded-[6px] bg-accent/10 px-[0.4em] py-[0.15em] font-mono text-[0.85em] text-accent"
        >
          {decodeHtmlEntities(codeMatch[1])}
        </code>
      );
      remaining = remaining.slice(codeMatch[0].length);
      continue;
    }

    // 2. HTML inline code: <code>...</code>
    const htmlCodeMatch = remaining.match(/^<code\b[^>]*>([\s\S]*?)<\/code>/);
    if (htmlCodeMatch) {
      parts.push(
        <code
          key={keyIndex++}
          className="rounded-[6px] bg-accent/10 px-[0.4em] py-[0.15em] font-mono text-[0.85em] text-accent"
        >
          {decodeHtmlEntities(htmlCodeMatch[1])}
        </code>
      );
      remaining = remaining.slice(htmlCodeMatch[0].length);
      continue;
    }

    // 3. Inline LaTeX math: $tex$
    const mathMatch = remaining.match(/^\$([^$]+)\$/);
    if (mathMatch) {
      parts.push(<FormulaBlock key={keyIndex++} tex={mathMatch[1]} inline />);
      remaining = remaining.slice(mathMatch[0].length);
      continue;
    }

    // 4. Bold: **text** or __text__ or <strong>/<b>
    const boldMatch = remaining.match(/^(\*\*|__)(.*?)\1/);
    if (boldMatch) {
      parts.push(
        <strong key={keyIndex++} className="font-semibold text-ink">
          {renderInline(boldMatch[2])}
        </strong>
      );
      remaining = remaining.slice(boldMatch[0].length);
      continue;
    }
    const htmlBoldMatch = remaining.match(/^<(?:strong|b)\b[^>]*>([\s\S]*?)<\/(?:strong|b)>/);
    if (htmlBoldMatch) {
      parts.push(
        <strong key={keyIndex++} className="font-semibold text-ink">
          {renderInline(htmlBoldMatch[1])}
        </strong>
      );
      remaining = remaining.slice(htmlBoldMatch[0].length);
      continue;
    }

    // 5. Italic: *text* or _text_ or <em>/<i>
    const italicMatch = remaining.match(/^(\*|_)(.*?)\1/);
    if (italicMatch && !italicMatch[2].startsWith('*') && !italicMatch[2].startsWith('_')) {
      parts.push(
        <em key={keyIndex++} className="italic">
          {renderInline(italicMatch[2])}
        </em>
      );
      remaining = remaining.slice(italicMatch[0].length);
      continue;
    }
    const htmlItalicMatch = remaining.match(/^<(?:em|i)\b[^>]*>([\s\S]*?)<\/(?:em|i)>/);
    if (htmlItalicMatch) {
      parts.push(
        <em key={keyIndex++} className="italic">
          {renderInline(htmlItalicMatch[1])}
        </em>
      );
      remaining = remaining.slice(htmlItalicMatch[0].length);
      continue;
    }

    // 6. Strikethrough: ~~text~~ or <del>/<s>/<strike>
    const strikeMatch = remaining.match(/^~~(.*?)~~/);
    if (strikeMatch) {
      parts.push(
        <del key={keyIndex++} className="line-through text-muted">
          {renderInline(strikeMatch[1])}
        </del>
      );
      remaining = remaining.slice(strikeMatch[0].length);
      continue;
    }
    const htmlStrikeMatch = remaining.match(/^<(?:del|s|strike)\b[^>]*>([\s\S]*?)<\/(?:del|s|strike)>/);
    if (htmlStrikeMatch) {
      parts.push(
        <del key={keyIndex++} className="line-through text-muted">
          {renderInline(htmlStrikeMatch[1])}
        </del>
      );
      remaining = remaining.slice(htmlStrikeMatch[0].length);
      continue;
    }

    // 7. Superscript & Subscript: <sup> / <sub>
    const supMatch = remaining.match(/^<sup\b[^>]*>([\s\S]*?)<\/sup>/);
    if (supMatch) {
      parts.push(
        <sup key={keyIndex++} className="text-xs align-super">
          {renderInline(supMatch[1])}
        </sup>
      );
      remaining = remaining.slice(supMatch[0].length);
      continue;
    }
    const subMatch = remaining.match(/^<sub\b[^>]*>([\s\S]*?)<\/sub>/);
    if (subMatch) {
      parts.push(
        <sub key={keyIndex++} className="text-xs align-sub">
          {renderInline(subMatch[1])}
        </sub>
      );
      remaining = remaining.slice(subMatch[0].length);
      continue;
    }

    // 8. Line breaks: <br>, <br/>, <br />
    const brMatch = remaining.match(/^<br\s*\/?>/i);
    if (brMatch) {
      parts.push(<br key={keyIndex++} />);
      remaining = remaining.slice(brMatch[0].length);
      continue;
    }

    // 9. HTML link: <a href="...">...</a>
    const htmlLinkMatch = remaining.match(/^<a\b([^>]*)>([\s\S]*?)<\/a>/i);
    if (htmlLinkMatch) {
      const props = parsePropsString(htmlLinkMatch[1]);
      const href = typeof props.href === 'string' ? props.href : '';
      parts.push(
        <SafeMarkdownLink key={keyIndex++} href={href}>
          {renderInline(htmlLinkMatch[2])}
        </SafeMarkdownLink>
      );
      remaining = remaining.slice(htmlLinkMatch[0].length);
      continue;
    }

    // 10. Image: ![alt](url) or ![alt](url "title")
    const imgMatch = remaining.match(/^!\[([^\]]*)\]\(([^)\n]+)\)/);
    if (imgMatch) {
      const parsedImg = parseMarkdownImageTarget(imgMatch[2]);
      parts.push(
        <SafeMarkdownImage
          key={keyIndex++}
          src={parsedImg.url}
          alt={imgMatch[1]}
          title={parsedImg.title}
          inline
        />
      );
      remaining = remaining.slice(imgMatch[0].length);
      continue;
    }

    // 11. Link: [text](url)
    const linkMatch = remaining.match(/^\[([^\]]+)\]\(([^)]+)\)/);
    if (linkMatch) {
      parts.push(
        <SafeMarkdownLink key={keyIndex++} href={linkMatch[2]}>
          {renderInline(linkMatch[1])}
        </SafeMarkdownLink>
      );
      remaining = remaining.slice(linkMatch[0].length);
      continue;
    }

    // 12. Inline HighlightText tag: <HighlightText tone="...">text</HighlightText>
    const hlMatch = remaining.match(/^<HighlightText\b([^>]*)>(.*?)<\/HighlightText>/s);
    if (hlMatch) {
      const props = parsePropsString(hlMatch[1]);
      parts.push(
        <HighlightText key={keyIndex++} {...props}>
          {renderInline(hlMatch[2])}
        </HighlightText>
      );
      remaining = remaining.slice(hlMatch[0].length);
      continue;
    }

    // 13. Inline Annotation tag: <Annotation note="...">text</Annotation>
    const annoMatch = remaining.match(/^<Annotation\b([^>]*)>(.*?)<\/Annotation>/s);
    if (annoMatch) {
      const props = parsePropsString(annoMatch[1]) as { note?: string };
      parts.push(
        <Annotation key={keyIndex++} note={props.note || ''}>
          {renderInline(annoMatch[2])}
        </Annotation>
      );
      remaining = remaining.slice(annoMatch[0].length);
      continue;
    }

    // 14. Plain text slice until next delimiter
    const nextSpecial = remaining.search(/[`$*_[<~&!]/);
    if (nextSpecial === -1) {
      parts.push(decodeHtmlEntities(remaining));
      break;
    } else if (nextSpecial > 0) {
      parts.push(decodeHtmlEntities(remaining.slice(0, nextSpecial)));
      remaining = remaining.slice(nextSpecial);
    } else {
      // Delimiter at position 0 did not match a valid token
      const entityMatch = remaining.match(/^&([a-zA-Z0-9#]+);/);
      if (entityMatch) {
        parts.push(decodeHtmlEntities(entityMatch[0]));
        remaining = remaining.slice(entityMatch[0].length);
      } else {
        parts.push(remaining[0]);
        remaining = remaining.slice(1);
      }
    }
  }

  return parts;
}
