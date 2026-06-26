import { useEffect, useRef, useState } from 'react';
import { CANVAS_H, CANVAS_W, useStore } from '../store';
import { renderMarkdown, parseDirectives } from '../markdown';
import { THEME_NAMES } from '../themes';
import { buildViewerUrl } from '../share';
import { loadDeckFromFile } from '../deckIO';
import type { Deck, Slide } from '../types';

const TRANSITIONS = ['none', 'fade', 'slide', 'convex', 'concave', 'zoom'];

// reveal.js 5.x CDN base on jsDelivr (pinned to major to match local 5.x).
const CDN = 'https://cdn.jsdelivr.net/npm/reveal.js@5';

// The 8 deck theme names already match reveal's CDN theme filenames; fall back
// to white for anything unexpected.
const CDN_THEMES = new Set(THEME_NAMES);
const themeHref = (theme: string) =>
  `${CDN}/dist/theme/${CDN_THEMES.has(theme) ? theme : 'white'}.css`;

const escAttr = (v: string) => v.replace(/"/g, '&quot;');
const escText = (v: string) => v.replace(/[<>&]/g, (c) => (c === '<' ? '&lt;' : c === '>' ? '&gt;' : '&amp;'));

// Mirror Present.tsx's backgroundAttrs as an attribute string for the exported
// <section>: url(...) => image, gradient(...) => gradient, else color.
function bgAttrs(background?: string): string {
  if (!background) return '';
  const url = /^url\(\s*['"]?(.*?)['"]?\s*\)$/i.exec(background);
  if (url) return ` data-background-image="${escAttr(url[1])}"`;
  if (background.includes('gradient(')) return ` data-background-gradient="${escAttr(background)}"`;
  return ` data-background-color="${escAttr(background)}"`;
}

// Build one exported slide. We render through the app's own renderMarkdown so
// fragments, KaTeX math, code highlighting and tweet placeholders all carry
// over exactly as in-app; backgrounds become reveal section attributes and
// notes become a presenter-view <aside>.
function slideSection(slide: Slide): string {
  const { background } = parseDirectives(slide.markdown);
  const body = renderMarkdown(slide.markdown);
  const notes = slide.notes?.trim();
  const aside = notes ? `<aside class="notes">${escText(notes)}</aside>` : '';
  return `<section${bgAttrs(background)}>${body}${aside}</section>`;
}

// Build a self-contained reveal.js HTML document mirroring Present.tsx's column
// logic: a length-1 column emits one slide section; a longer column wraps its
// slides in an outer <section> so they stack vertically (nested sections).
function buildStandaloneHtml(deck: Deck): string {
  const title = escText(deck.title || 'Presentation');
  const transition = deck.transition ?? 'slide';
  const slidesHtml = deck.columns
    .map((column) =>
      column.length === 1
        ? slideSection(column[0])
        : `<section>\n${column.map(slideSection).join('\n')}\n</section>`,
    )
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <link rel="stylesheet" href="${CDN}/dist/reveal.css">
  <link rel="stylesheet" href="${themeHref(deck.theme)}" id="theme">
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/highlight.js@11/styles/atom-one-dark.min.css">
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16/dist/katex.min.css">
</head>
<body>
  <div class="reveal">
    <div class="slides">
${slidesHtml}
    </div>
  </div>
  <script src="${CDN}/dist/reveal.js"></script>
  <script src="${CDN}/plugin/notes/notes.js"></script>
  <script src="https://platform.twitter.com/widgets.js" async></script>
  <script async src="https://embed.bsky.app/static/embed.js" charset="utf-8"></script>
  <script>
    Reveal.initialize({
      width: ${CANVAS_W},
      height: ${CANVAS_H},
      margin: 0.04,
      hash: true,
      transition: '${transition}',
      plugins: [RevealNotes],
    });
    // Hydrate tweet placeholders the same way the app does, once widgets.js loads.
    (function hydrate() {
      if (!(window.twttr && twttr.widgets)) return setTimeout(hydrate, 300);
      document.querySelectorAll('.md-tweet[data-tweet-url]').forEach(function (el) {
        if (el.dataset.loaded) return;
        var m = (el.getAttribute('data-tweet-url') || '').match(/(?:twitter\\.com|x\\.com)\\/[^/]+\\/status(?:es)?\\/(\\d+)/i);
        if (!m) return;
        el.dataset.loaded = '1';
        twttr.widgets.createTweet(m[1], el, { align: 'center', dnt: true });
      });
    })();
    // Hydrate Bluesky placeholders: resolve handle->DID, then let embed.js render.
    (function hydrateBsky() {
      if (!(window.bluesky && window.bluesky.scan)) return setTimeout(hydrateBsky, 300);
      document.querySelectorAll('.md-bluesky[data-bluesky-url]').forEach(function (el) {
        if (el.dataset.loaded) return;
        var m = (el.getAttribute('data-bluesky-url') || '').match(/bsky\\.app\\/profile\\/([^/\\s]+)\\/post\\/([^/\\s?#]+)/i);
        if (!m) return;
        el.dataset.loaded = '1';
        var repo = m[1], rkey = m[2];
        var render = function (did) {
          if (!did) { el.textContent = '🦋 could not load Bluesky post'; return; }
          var ph = document.createElement('div');
          ph.setAttribute('data-bluesky-uri', 'at://' + did + '/app.bsky.feed.post/' + rkey);
          el.appendChild(ph);
          window.bluesky.scan(el);
        };
        if (repo.indexOf('did:') === 0) return render(repo);
        fetch('https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=' + encodeURIComponent(repo))
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (j) { render(j && j.did); })
          .catch(function () { render(null); });
      });
    })();
  </script>
</body>
</html>
`;
}

export function Toolbar() {
  const deck = useStore((s) => s.deck);
  const setTitle = useStore((s) => s.setTitle);
  const setTheme = useStore((s) => s.setTheme);
  const setTransition = useStore((s) => s.setTransition);
  const setMode = useStore((s) => s.setMode);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const resetDeck = useStore((s) => s.resetDeck);

  const fileInput = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const [fileOpen, setFileOpen] = useState(false);

  // Close the File menu on any outside click or Escape.
  useEffect(() => {
    if (!fileOpen) return;
    const close = () => setFileOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setFileOpen(false);
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [fileOpen]);

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(deck, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${deck.title.replace(/\s+/g, '-').toLowerCase() || 'deck'}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Build a self-contained reveal.js 5.x HTML document (assets from jsDelivr CDN)
  // and download it like exportJson. Open it and Print to PDF — or append
  // ?print-pdf — to satisfy the PDF-export need.
  const exportHtml = () => {
    const blob = new Blob([buildStandaloneHtml(deck)], { type: 'text/html' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${deck.title.replace(/\s+/g, '-').toLowerCase() || 'deck'}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Copy a no-backend, read-only viewer link (the deck compressed into the URL
  // hash) to the clipboard, with brief "Copied!" feedback.
  const share = async () => {
    try {
      await navigator.clipboard.writeText(buildViewerUrl(deck));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      alert('Could not copy the share link.');
    }
  };

  const importJson = async (file: File) => {
    const r = await loadDeckFromFile(file);
    if (!r.ok) alert(r.error);
  };

  return (
    <div className="toolbar">
      <div className="brand" title="RevealSlides">◆</div>
      <input
        className="title-input"
        value={deck.title}
        onChange={(e) => setTitle(e.target.value)}
        aria-label="Deck title"
      />

      <div className="tb-group">
        <button className="icon" title="Undo (⌘Z)" disabled={!canUndo} onClick={undo}>
          ↶
        </button>
        <button className="icon" title="Redo (⇧⌘Z)" disabled={!canRedo} onClick={redo}>
          ↷
        </button>
      </div>

      <div className="tb-group">
        <label className="tb-label">Theme</label>
        <select value={deck.theme} onChange={(e) => setTheme(e.target.value)}>
          {THEME_NAMES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <label className="tb-label">Transition</label>
        <select value={deck.transition ?? 'slide'} onChange={(e) => setTransition(e.target.value)}>
          {TRANSITIONS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      <div className="tb-spacer" />

      <button onClick={share} title="Copy a read-only share link to the clipboard">
        {copied ? 'Copied!' : 'Share'}
      </button>

      <div className="tb-menu" onMouseDown={(e) => e.stopPropagation()}>
        <button onClick={() => setFileOpen((o) => !o)}>File ▾</button>
        {fileOpen && (
          <div className="menu-pop">
            <button onClick={() => { exportJson(); setFileOpen(false); }}>Export JSON</button>
            <button
              title="Standalone reveal.js .html — open it and Print to PDF, or add ?print-pdf"
              onClick={() => { exportHtml(); setFileOpen(false); }}
            >
              Export HTML…
            </button>
            <button onClick={() => { fileInput.current?.click(); setFileOpen(false); }}>Import deck…</button>
            <div className="sep" />
            <button
              className="danger"
              onClick={() => {
                if (confirm('Start a new empty deck? This replaces the current deck.')) resetDeck();
                setFileOpen(false);
              }}
            >
              New deck
            </button>
          </div>
        )}
      </div>
      <input
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])}
      />

      <button className="present-btn" onClick={() => setMode('present')}>
        ▶ Present
      </button>
    </div>
  );
}
