import { useEffect, useRef, useState } from 'react';
import { CANVAS_H, CANVAS_W, useStore } from '../store';
import { MarkdownSlide, parseDirectives } from '../markdown';
import { bgStyle } from './Editor';
import { THEMES } from '../themes';
import type { Slide } from '../types';

const THUMB_W = 168;
const THUMB_H = (THUMB_W * CANVAS_H) / CANVAS_W;

function Thumb({ slide, active, dark, onClick }: { slide: Slide; active: boolean; dark: boolean; onClick: () => void }) {
  const scale = THUMB_W / CANVAS_W;
  const background = bgStyle(parseDirectives(slide.markdown).background);
  return (
    <div className={`thumb${active ? ' active' : ''}`} style={{ width: THUMB_W, height: THUMB_H }} onClick={onClick}>
      <div style={{ width: CANVAS_W, height: CANVAS_H, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
        <MarkdownSlide md={slide.markdown} className={`md-slide${dark ? ' dark' : ''}`} style={background ? { background } : undefined} />
      </div>
    </div>
  );
}

export function SlideNavigator({ width }: { width?: number }) {
  const deck = useStore((s) => s.deck);
  const col = useStore((s) => s.col);
  const row = useStore((s) => s.row);
  const selectSlide = useStore((s) => s.selectSlide);
  const addColumnAfter = useStore((s) => s.addColumnAfter);
  const addSlideAfter = useStore((s) => s.addSlideAfter);
  const duplicateSlide = useStore((s) => s.duplicateSlide);
  const deleteSlide = useStore((s) => s.deleteSlide);
  const moveSlideTo = useStore((s) => s.moveSlideTo);
  const dark = (THEMES[deck.theme] ?? THEMES.white).dark;

  // The slide being dragged and the drop target currently under the cursor.
  const [drag, setDrag] = useState<{ col: number; row: number } | null>(null);
  const [over, setOver] = useState<string | null>(null);

  // Right-click context menu: cursor position + which slide it targets.
  const [menu, setMenu] = useState<{ x: number; y: number; col: number; row: number } | null>(null);

  // Keep the selected thumbnail visible as the selection moves (arrow keys, etc).
  const activeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [col, row]);

  const total = deck.columns.reduce((n, c) => n + c.length, 0);

  // Close the menu on any outside click or Escape. Registered only while open,
  // after the opening click, so it can't dismiss the menu it just spawned.
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(null);
    };
    window.addEventListener('mousedown', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  const drop = (ci: number, ri: number) => {
    if (drag) moveSlideTo(drag, { col: ci, row: ri });
    setDrag(null);
    setOver(null);
  };

  return (
    <div className="navigator" style={width ? { width } : undefined}>
      <div className="nav-head">
        <span>Slides · {total}</span>
        <span className="hint">→ horizontal · ↓ vertical · drag to reorder</span>
      </div>
      <div className="nav-grid">
        {deck.columns.map((column, ci) => (
          <div className="nav-col" key={ci}>
            {column.map((slide, ri) => (
              <div
                className={`nav-slide${over === `${ci},${ri}` ? ' drag-over' : ''}`}
                key={slide.id}
                ref={ci === col && ri === row ? activeRef : undefined}
                draggable
                onDragStart={() => setDrag({ col: ci, row: ri })}
                onDragEnd={() => {
                  setDrag(null);
                  setOver(null);
                }}
                onDragOver={(e) => {
                  if (!drag) return;
                  e.preventDefault();
                  setOver(`${ci},${ri}`);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  drop(ci, ri);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  setMenu({ x: e.clientX, y: e.clientY, col: ci, row: ri });
                }}
              >
                <span className="nav-index">
                  {ci + 1}
                  {column.length > 1 ? `.${ri + 1}` : ''}
                </span>
                <div className="nav-tile">
                  <Thumb slide={slide} active={ci === col && ri === row} dark={dark} onClick={() => selectSlide(ci, ri)} />
                  <button
                    className="plus plus-right"
                    title="Add slide to the right (new horizontal stack)"
                    onClick={() => addColumnAfter(ci)}
                  >
                    +
                  </button>
                  <button
                    className="plus plus-down"
                    title="Add slide below (vertical)"
                    onClick={() => addSlideAfter(ci, ri)}
                  >
                    +
                  </button>
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
      {menu && (
        <div className="ctx-menu" style={{ left: menu.x, top: menu.y }} onMouseDown={(e) => e.stopPropagation()}>
          <button onClick={() => { selectSlide(menu.col, menu.row); addSlideAfter(menu.col, menu.row); setMenu(null); }}>Add slide below</button>
          <button onClick={() => { addColumnAfter(menu.col); setMenu(null); }}>Add slide right</button>
          <button onClick={() => { selectSlide(menu.col, menu.row); duplicateSlide(menu.col, menu.row); setMenu(null); }}>Duplicate</button>
          <div className="sep" />
          <button className="danger" onClick={() => { selectSlide(menu.col, menu.row); deleteSlide(); setMenu(null); }}>Delete</button>
        </div>
      )}
    </div>
  );
}
