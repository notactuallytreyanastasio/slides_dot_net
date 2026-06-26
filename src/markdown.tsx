import { useEffect, useMemo, useRef } from 'react';
import type { CSSProperties } from 'react';
import { marked } from 'marked';
import { markedHighlight } from 'marked-highlight';
import hljs from 'highlight.js/lib/common';
import 'highlight.js/styles/atom-one-dark.css';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { loadTwitter, tweetId, TWEET_LINE } from './tweet';
import { loadBluesky, parseBlueskyUrl, resolveBlueskyDid, BLUESKY_LINE } from './bluesky';

// Syntax-highlight fenced code blocks. Runs for both the editor preview and
// presentation, since both render through <MarkdownSlide>.
marked.use(
  markedHighlight({
    langPrefix: 'hljs language-',
    highlight(code, lang) {
      const language = lang && hljs.getLanguage(lang) ? lang : 'plaintext';
      return hljs.highlight(code, { language }).value;
    },
  }),
);
marked.setOptions({ breaks: true, gfm: true });

// LaTeX math via KaTeX, as inline-level marked extensions so both the editor
// preview and the presentation render it (both go through <MarkdownSlide>).
// Display ($$...$$) is registered first so it wins over inline ($...$). marked
// consumes fenced/inline code with its built-in tokenizers before reaching
// these, so `$` inside code is left untouched.
marked.use({
  extensions: [
    {
      name: 'mathDisplay',
      level: 'inline',
      start(src: string) {
        return src.indexOf('$$');
      },
      tokenizer(src: string) {
        const match = /^\$\$([\s\S]+?)\$\$/.exec(src);
        if (match) {
          return { type: 'mathDisplay', raw: match[0], text: match[1].trim() };
        }
      },
      renderer(token) {
        return katex.renderToString(token.text, { throwOnError: false, displayMode: true });
      },
    },
    {
      name: 'mathInline',
      level: 'inline',
      start(src: string) {
        return src.indexOf('$');
      },
      tokenizer(src: string) {
        // Require non-space adjacent to the delimiters and a single-line body so
        // currency ("$5 and $7") and prose are not mistaken for math.
        const match = /^\$(?!\$)([^\s$][^$\n]*?[^\s$]|[^\s$])\$(?!\$)/.exec(src);
        if (match) {
          return { type: 'mathInline', raw: match[0], text: match[1] };
        }
      },
      renderer(token) {
        return katex.renderToString(token.text, { throwOnError: false, displayMode: false });
      },
    },
  ],
});

// A directive line that (alone, trimmed) turns every list item in the slide into
// a reveal fragment, revealed one at a time when presenting.
const FRAGMENTS_LINE = /^<!--\s*fragments\s*-->$/;

// A directive line setting the slide background, e.g. "<!-- bg: #1e293b -->",
// "<!-- bg: linear-gradient(...) -->" or "<!-- bg: url(https://...) -->". The
// key is case-insensitive; VALUE is trimmed; last directive on the slide wins.
const BG_LINE = /^<!--\s*bg\s*:\s*(.+?)\s*-->$/i;

// Slide-level directives parsed out of the Markdown. Structured to grow as more
// directives are added (e.g. transitions); for now it carries the background and
// the fragments flag, plus the body with all directive lines stripped.
export interface SlideDirectives {
  background?: string;
  fragments: boolean;
  body: string;
}

// Single shared directive parser used by both the editor preview and Present, so
// directives behave identically everywhere. Scans each (trimmed) line for known
// directives, captures them, and removes those lines from the returned body
// (replaced with '' so block boundaries hold for marked).
export function parseDirectives(md: string): SlideDirectives {
  let background: string | undefined;
  let fragments = false;
  const body = md
    .split('\n')
    .map((line) => {
      const t = line.trim();
      if (FRAGMENTS_LINE.test(t)) {
        fragments = true;
        return ''; // drop the directive but keep the line so block boundaries hold
      }
      const bg = BG_LINE.exec(t);
      if (bg) {
        background = bg[1]; // last-one-wins: a later directive overwrites
        return '';
      }
      return line;
    })
    .join('\n');
  return { background, fragments, body };
}

// Render markdown to HTML. A line that is only a tweet/X or Bluesky post link
// becomes a placeholder div that gets hydrated into a live embed by <MarkdownSlide>.
// Directives ("<!-- fragments -->", "<!-- bg: ... -->") are parsed and stripped
// up front so they never leak into the output, in preview or present.
export function renderMarkdown(md: string, codeTools = false): string {
  const { fragments, body } = parseDirectives(md);
  const prepared = body
    .split('\n')
    .map((line) => {
      const t = line.trim();
      if (TWEET_LINE.test(t)) {
        const url = t.startsWith('http') ? t : `https://${t}`;
        return `\n<div class="md-tweet" data-tweet-url="${url}"></div>\n`;
      }
      if (BLUESKY_LINE.test(t)) {
        const url = t.startsWith('http') ? t : `https://${t}`;
        return `\n<div class="md-bluesky" data-bluesky-url="${url}"></div>\n`;
      }
      return line;
    })
    .join('\n');
  let html = marked.parse(prepared) as string;
  if (fragments) {
    // Mark each list item as a fragment. reveal.css hides .fragment until
    // stepped (present mode); the editor preview never loads it, so all show.
    html = html.replace(/<li(?=[\s>])/g, '<li class="fragment"');
  }
  // The copy button + line-number gutter are an editor-authoring affordance,
  // styled under `.md-slide`. Only emit them when asked (the editor preview), so
  // present mode, thumbnails and the static HTML export get clean code blocks.
  if (codeTools) html = augmentCodeBlocks(html);
  return html;
}

// marked-highlight emits each fenced block as `<pre><code class="hljs ...">...
// hljs spans...</code></pre>`. Wrap each in a `.md-code` div carrying a copy
// button and (for multi-line blocks) a CSS line-number gutter. The gutter is a
// SEPARATE sibling built from a plain newline COUNT of the rendered HTML — the
// hljs token spans are passed through verbatim, so multi-line tokens (block
// comments, template strings) keep their nesting intact. The copy button is
// hydrated in <MarkdownSlide>; in the static HTML export it is inert markup.
const CODE_BLOCK = /<pre><code class="hljs([^"]*)">([\s\S]*?)<\/code><\/pre>/g;
function augmentCodeBlocks(html: string): string {
  return html.replace(CODE_BLOCK, (_m, cls, inner) => {
    // highlight.js preserves source newlines literally, so a newline count maps
    // to rendered rows; strip a trailing fence newline so there's no extra row.
    const lineCount = inner.replace(/\n$/, '').split('\n').length;
    const gutter =
      lineCount > 1
        ? `<span class="md-code-gutter" aria-hidden="true">${Array.from(
            { length: lineCount },
            (_, i) => `<span>${i + 1}</span>`,
          ).join('')}</span>`
        : '';
    return `<div class="md-code"><button class="md-code-copy" type="button" aria-label="Copy code">Copy</button><pre>${gutter}<code class="hljs${cls}">${inner}</code></pre></div>`;
  });
}

// Renders rendered-markdown HTML and replaces tweet placeholders with live
// embeds (when `hydrateTweets`). `className` lets callers opt into the
// editor/thumbnail slide chrome; present mode leaves it off so reveal styles it.
export function MarkdownSlide({
  md,
  className,
  style,
  hydrateTweets = false,
  hydrateCode = false,
  tweetTheme = 'light',
}: {
  md: string;
  className?: string;
  style?: CSSProperties;
  hydrateTweets?: boolean;
  hydrateCode?: boolean;
  tweetTheme?: 'light' | 'dark';
}) {
  const ref = useRef<HTMLDivElement>(null);
  const html = useMemo(() => renderMarkdown(md, hydrateCode), [md, hydrateCode]);

  // Wire up the per-block copy buttons. Mirrors the tweet hydration: only the
  // editor preview and Present opt in (thumbnails leave buttons inert), and the
  // dataset.bound guard avoids double-binding across re-renders. Buttons are
  // recreated whenever `html` changes (dangerouslySetInnerHTML), so old
  // listeners are GC'd with their nodes and the flag resets naturally.
  useEffect(() => {
    if (!hydrateCode || !ref.current) return;
    const buttons = Array.from(ref.current.querySelectorAll<HTMLButtonElement>('.md-code-copy'));
    buttons.forEach((btn) => {
      if (btn.dataset.bound === '1') return;
      btn.dataset.bound = '1';
      btn.addEventListener('click', () => {
        const code = btn.parentElement?.querySelector('code');
        if (!code) return;
        navigator.clipboard
          .writeText(code.innerText)
          .then(() => {
            btn.textContent = 'Copied!';
            btn.classList.add('copied');
            setTimeout(() => {
              btn.textContent = 'Copy';
              btn.classList.remove('copied');
            }, 1200);
          })
          .catch(() => {
            btn.textContent = 'Failed';
            setTimeout(() => {
              btn.textContent = 'Copy';
            }, 1200);
          });
      });
    });
  }, [html, hydrateCode]);

  useEffect(() => {
    if (!hydrateTweets || !ref.current) return;
    const hosts = Array.from(ref.current.querySelectorAll<HTMLElement>('.md-tweet[data-tweet-url]'));
    let cancelled = false;
    hosts.forEach((host) => {
      if (host.dataset.loaded === '1') return;
      const id = tweetId(host.dataset.tweetUrl || '');
      if (!id) {
        host.textContent = '𝕏 invalid tweet link';
        return;
      }
      host.dataset.loaded = '1';
      loadTwitter().then((twttr) => {
        if (cancelled || !twttr) return;
        twttr.widgets.createTweet(id, host, { theme: tweetTheme, conversation: 'none', align: 'center', dnt: true });
      });
    });
    return () => {
      cancelled = true;
    };
  }, [html, hydrateTweets, tweetTheme]);

  // Hydrate Bluesky placeholders, mirroring the tweet effect. embed.js needs an
  // at:// URI carrying a DID, so we resolve the handle first, drop in the
  // `[data-bluesky-uri]` node it looks for, then ask it to scan our host.
  useEffect(() => {
    if (!hydrateTweets || !ref.current) return;
    const hosts = Array.from(ref.current.querySelectorAll<HTMLElement>('.md-bluesky[data-bluesky-url]'));
    let cancelled = false;
    hosts.forEach((host) => {
      if (host.dataset.loaded === '1') return;
      const parsed = parseBlueskyUrl(host.dataset.blueskyUrl || '');
      if (!parsed) {
        host.textContent = '🦋 invalid Bluesky link';
        return;
      }
      host.dataset.loaded = '1';
      resolveBlueskyDid(parsed.repo).then((did) => {
        if (cancelled) return;
        if (!did) {
          host.textContent = '🦋 could not load Bluesky post';
          return;
        }
        const ph = document.createElement('div');
        ph.setAttribute('data-bluesky-uri', `at://${did}/app.bsky.feed.post/${parsed.rkey}`);
        ph.dataset.blueskyEmbedColorMode = tweetTheme;
        host.appendChild(ph);
        loadBluesky().then((bsky) => {
          if (cancelled || !bsky) return;
          bsky.scan(host);
        });
      });
    });
    return () => {
      cancelled = true;
    };
  }, [html, hydrateTweets, tweetTheme]);

  return <div ref={ref} className={className} style={style} dangerouslySetInnerHTML={{ __html: html }} />;
}
