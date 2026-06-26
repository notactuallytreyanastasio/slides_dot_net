import { useEffect, lazy, Suspense } from 'react';
import { useStore } from './store';
import { Toolbar } from './components/Toolbar';
import { SlideNavigator } from './components/SlideNavigator';
import { Editor } from './components/Editor';

const Present = lazy(() => import('./components/Present').then((m) => ({ default: m.Present })));

// True when the user is typing in a field, so navigation keys are left alone.
function inField(el: EventTarget | null) {
  const t = el as HTMLElement | null;
  return !!t && (t.tagName === 'TEXTAREA' || t.tagName === 'INPUT' || t.isContentEditable);
}

export default function App() {
  const mode = useStore((s) => s.mode);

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

      // Arrow navigation only when not editing text.
      if (inField(e.target)) return;
      const { col, row, selectSlide } = useStore.getState();
      if (e.key === 'ArrowLeft') (e.preventDefault(), selectSlide(col - 1, row));
      else if (e.key === 'ArrowRight') (e.preventDefault(), selectSlide(col + 1, row));
      else if (e.key === 'ArrowUp') (e.preventDefault(), selectSlide(col, row - 1));
      else if (e.key === 'ArrowDown') (e.preventDefault(), selectSlide(col, row + 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mode]);

  return (
    <div className="app">
      <Toolbar />
      <div className="body">
        <SlideNavigator />
        <Editor />
      </div>
      {mode === 'present' && (
        <Suspense fallback={null}>
          <Present />
        </Suspense>
      )}
    </div>
  );
}
