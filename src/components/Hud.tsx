import type { Action } from '@/engine/engine';
import { GOAL } from '@/engine/game';

interface Props {
  lines: number;
  gone: boolean;
  toast: string | null;
  onAct(a: Action): void;
  onSkip(): void;
}

const PAD: { act: Action; label: string; glyph: string }[] = [
  { act: 'left', label: 'Move left', glyph: '←' },
  { act: 'rotate', label: 'Rotate', glyph: '↻' },
  { act: 'right', label: 'Move right', glyph: '→' },
  { act: 'drop', label: 'Drop', glyph: '↓' },
];

/** Intro overlay: title, line counter, key hints, touch pad and the skip button. */
export default function Hud({ lines, gone, toast, onAct, onSkip }: Props) {
  return (
    <div className={gone ? 'hud gone' : 'hud'}>
      <div className="hud-top">
        <span className="tag">Alexander Weismann</span>
        <span className="tag">Portfolio</span>
      </div>
      <div className="hud-copy">
        <p className="kicker">Start here</p>
        <h1 className="hud-title">Finish the board.</h1>
        <p className="hud-sub">Clear four lines to come in. The two pieces you need are first in the queue.</p>
        <div className="score" aria-live="polite">
          <b>{lines}</b>
          <span>/ {GOAL} lines</span>
        </div>
        <ul className="keys">
          <li>
            <kbd>←</kbd>
            <kbd>→</kbd> move
          </li>
          <li>
            <kbd>↑</kbd> rotate
          </li>
          <li>
            <kbd>↓</kbd> faster
          </li>
          <li>
            <kbd>Space</kbd> drop
          </li>
        </ul>
        <button className="btn" type="button" onClick={onSkip}>
          Skip the game
        </button>
      </div>
      <div className="pad">
        {PAD.map((b) => (
          <button key={b.act} type="button" aria-label={b.label} onClick={() => onAct(b.act)}>
            {b.glyph}
          </button>
        ))}
      </div>
      {toast && <p className="toast">{toast}</p>}
    </div>
  );
}
