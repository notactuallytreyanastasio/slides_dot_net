import { useState } from 'react';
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

export function SlideNavigator() {
  const deck = useStore((s) => s.deck);
  const col = useStore((s) => s.col);
  const row = useStore((s) => s.row);
  const selectSlide = useStore((s) => s.selectSlide);
  const addColumnAfter = useStore((s) => s.addColumnAfter);
  const addSlideAfter = useStore((s) => s.addSlideAfter);
  const moveSlideTo = useStore((s) => s.moveSlideTo);
  const dark = (THEMES[deck.theme] ?? THEMES.white).dark;

  // The slide being dragged and the drop target currently under the cursor.
  const [drag, setDrag] = useState<{ col: number; row: number } | null>(null);
  const [over, setOver] = useState<string | null>(null);

  const drop = (ci: number, ri: number) => {
    if (drag) moveSlideTo(drag, { col: ci, row: ri });
    setDrag(null);
    setOver(null);
  };

  return (
    <div className="navigator">
      <div className="nav-head">
        <span>Slides</span>
        <span className="hint">→ horizontal · ↓ vertical · drag to reorder</span>
      </div>
      <div className="nav-grid">
        {deck.columns.map((column, ci) => (
          <div className="nav-col" key={ci}>
            {column.map((slide, ri) => (
              <div
                className={`nav-slide${over === `${ci},${ri}` ? ' drag-over' : ''}`}
                key={slide.id}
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
    </div>
  );
}
