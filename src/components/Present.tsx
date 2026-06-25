import { useEffect, useRef } from 'react';
import Reveal from 'reveal.js';
import RevealNotes from 'reveal.js/plugin/notes/notes.esm.js';
import 'reveal.js/dist/reveal.css';
import { CANVAS_H, CANVAS_W, useStore } from '../store';
import { MarkdownSlide, parseDirectives } from '../markdown';
import { THEMES } from '../themes';
import type { Slide } from '../types';

// Map a background directive VALUE to the matching reveal.js section attribute:
// url(...) => data-background-image (bare URL), gradient(...) =>
// data-background-gradient, anything else (a CSS color) => data-background-color.
function backgroundAttrs(background?: string): Record<string, string> {
  if (!background) return {};
  const url = /^url\(\s*['"]?(.*?)['"]?\s*\)$/i.exec(background);
  if (url) return { 'data-background-image': url[1] };
  if (background.includes('gradient(')) return { 'data-background-gradient': background };
  return { 'data-background-color': background };
}

function SlideSection({ slide, dark }: { slide: Slide; dark: boolean }) {
  const { background } = parseDirectives(slide.markdown);
  return (
    <section {...backgroundAttrs(background)}>
      <MarkdownSlide md={slide.markdown} hydrateTweets tweetTheme={dark ? 'dark' : 'light'} />
      {slide.notes?.trim() && <aside className="notes">{slide.notes}</aside>}
    </section>
  );
}

export function Present() {
  const deck = useStore((s) => s.deck);
  const setMode = useStore((s) => s.setMode);
  const deckRef = useRef<HTMLDivElement>(null);
  const theme = THEMES[deck.theme] ?? THEMES.white;

  // Load the reveal theme stylesheet for the current deck theme.
  useEffect(() => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.id = 'reveal-theme';
    link.href = theme.url;
    document.head.appendChild(link);
    return () => link.remove();
  }, [theme.url]);

  // Initialise reveal.js once on mount.
  useEffect(() => {
    if (!deckRef.current) return;
    const r = new Reveal(deckRef.current, {
      width: CANVAS_W,
      height: CANVAS_H,
      margin: 0.04,
      minScale: 0.1,
      maxScale: 4,
      controls: true,
      progress: true,
      hash: false,
      embedded: false,
      transition: (deck.transition ?? 'slide') as any,
      plugins: [RevealNotes],
    });
    r.initialize();
    return () => {
      try {
        r.destroy();
      } catch {
        /* reveal throws if already torn down */
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Esc exits the presentation back to the editor.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMode('edit');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setMode]);

  return (
    <div className="present-overlay">
      <button className="exit-present" onClick={() => setMode('edit')}>
        ✕ Exit (Esc)
      </button>
      <div className="reveal" ref={deckRef}>
        <div className="slides">
          {deck.columns.map((column, ci) =>
            column.length === 1 ? (
              <SlideSection key={ci} slide={column[0]} dark={theme.dark} />
            ) : (
              <section key={ci}>
                {column.map((slide) => (
                  <SlideSection key={slide.id} slide={slide} dark={theme.dark} />
                ))}
              </section>
            ),
          )}
        </div>
      </div>
    </div>
  );
}
