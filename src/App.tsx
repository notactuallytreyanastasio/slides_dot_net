import { useEffect, useMemo, useRef, useState, lazy, Suspense } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import { useStore } from './store';
import { Toolbar } from './components/Toolbar';
import { SlideNavigator } from './components/SlideNavigator';
import { Editor } from './components/Editor';
import { readViewerHash, decodeDeck } from './share';
import { loadDeckFromFile } from './deckIO';

const Present = lazy(() => import('./components/Present').then((m) => ({ default: m.Present })));

// True when the user is typing in a field, so navigation keys are left alone.
function inField(el: EventTarget | null) {
  const t = el as HTMLElement | null;
  return !!t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.isContentEditable);
}

// Persisted, draggable width of the slide-navigator rail.
const NAV_KEY = 'rs-nav-w';
const NAV_DEFAULT = 252;
const NAV_MIN = 190;
const NAV_MAX = 620;

export default function App() {
  const mode = useStore((s) => s.mode);

  const [navW, setNavW] = useState(() => {
    const n = Number(localStorage.getItem(NAV_KEY));
    return n >= NAV_MIN && n <= NAV_MAX ? n : NAV_DEFAULT;
  });
  const [navDragging, setNavDragging] = useState(false);
  const navLastDown = useRef(0);

  // Drag-and-drop a .json deck file anywhere onto the app to load it.
  const [fileOver, setFileOver] = useState(false);
  const dragDepth = useRef(0);

  const onNavSplitDown = (e: ReactMouseEvent) => {
    e.preventDefault(); // suppress selection (also suppresses native dblclick)
    const now = Date.now();
    if (now - navLastDown.current < 300) {
      navLastDown.current = 0;
      setNavW(NAV_DEFAULT);
      localStorage.setItem(NAV_KEY, String(NAV_DEFAULT));
      return;
    }
    navLastDown.current = now;
    setNavDragging(true);
    let latest = navW;
    const move = (ev: MouseEvent) => {
      latest = Math.max(NAV_MIN, Math.min(NAV_MAX, ev.clientX));
      setNavW(latest);
    };
    const up = () => {
      setNavDragging(false);
      localStorage.setItem(NAV_KEY, String(latest));
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
  };

  // Detect a read-only viewer link once on mount. `isViewer` is true whenever
  // the hash is a /view/ link (even if the payload is garbage); `deck` is the
  // decoded deck or undefined on decode failure. The viewer path renders an
  // isolated Present and NEVER mutates the store, so the visitor's own saved
  // deck in localStorage is left untouched.
  const { isViewer, viewerDeck } = useMemo(() => {
    const h = readViewerHash();
    return { isViewer: h !== null, viewerDeck: h ? decodeDeck(h) : undefined };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (mode === 'present') return; // Present has its own key handling
      const mod = e.metaKey || e.ctrlKey;

      // Undo / redo work everywhere, overriding the textarea's native undo so a
      // single, deck-wide history is the source of truth.
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) useStore.getState().redo();
        else useStore.getState().undo();
        return;
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        useStore.getState().redo();
        return;
      }

      // Duplicate the current slide (⌘D), and start presenting (⌘↵ or F5).
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        const { col, row, duplicateSlide } = useStore.getState();
        duplicateSlide(col, row);
        return;
      }
      if (e.key === 'F5' || (mod && e.key === 'Enter')) {
        e.preventDefault();
        useStore.getState().setMode('present');
        return;
      }

      // Arrow navigation + delete only when not editing text.
      if (inField(e.target)) return;
      const { col, row, selectSlide, deleteSlide } = useStore.getState();
      if (e.key === 'ArrowLeft') (e.preventDefault(), selectSlide(col - 1, row));
      else if (e.key === 'ArrowRight') (e.preventDefault(), selectSlide(col + 1, row));
      else if (e.key === 'ArrowUp') (e.preventDefault(), selectSlide(col, row - 1));
      else if (e.key === 'ArrowDown') (e.preventDefault(), selectSlide(col, row + 1));
      else if (e.key === 'Delete') (e.preventDefault(), deleteSlide());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode]);

  // Drag a deck file (.json) anywhere onto the app to load it. We only claim
  // non-image file drags, so the editor's image-paste/drop is left untouched.
  // Loading is undoable (importDeck records history), so this can't silently
  // clobber unsaved work.
  useEffect(() => {
    if (isViewer || mode === 'present') return;
    const isDeckDrag = (e: DragEvent) =>
      !!e.dataTransfer && Array.from(e.dataTransfer.items || []).some((i) => i.kind === 'file' && !i.type.startsWith('image/'));
    const onOver = (e: DragEvent) => {
      if (isDeckDrag(e)) e.preventDefault();
    };
    const onEnter = (e: DragEvent) => {
      if (isDeckDrag(e)) {
        dragDepth.current++;
        setFileOver(true);
      }
    };
    const onLeave = () => {
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setFileOver(false);
    };
    const onDrop = async (e: DragEvent) => {
      dragDepth.current = 0;
      setFileOver(false);
      const file = Array.from(e.dataTransfer?.files || []).find(
        (f) => f.name.toLowerCase().endsWith('.json') || f.type === 'application/json',
      );
      if (!file) return; // not a deck file — leave it to the editor's image-drop handler
      e.preventDefault();
      const r = await loadDeckFromFile(file);
      if (!r.ok) alert(r.error);
    };
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
      dragDepth.current = 0;
    };
  }, [isViewer, mode]);

  // Viewer link: render only the read-only presentation (or an error). This
  // branch must not touch any store mutation so it cannot clobber localStorage.
  if (isViewer) {
    if (!viewerDeck) return <div className="invalid-share">This share link is invalid.</div>;
    return (
      <Suspense fallback={null}>
        <Present deck={viewerDeck} viewer />
      </Suspense>
    );
  }

  return (
    <div className="app">
      <Toolbar />
      <div className="body">
        <SlideNavigator width={navW} />
        <div
          className={`splitter${navDragging ? ' dragging' : ''}`}
          onMouseDown={onNavSplitDown}
          title="Drag to resize · double-click to reset"
        />
        <Editor />
        {navDragging && <div className="drag-overlay" />}
      </div>
      {mode === 'present' && (
        <Suspense fallback={null}>
          <Present />
        </Suspense>
      )}
      {fileOver && (
        <div className="file-drop-overlay">
          <div className="file-drop-card">
            <div className="fd-icon">⤓</div>
            <div className="fd-title">Drop to load deck</div>
            <div className="fd-sub">
              Release a <code>.json</code> deck export to open it
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
