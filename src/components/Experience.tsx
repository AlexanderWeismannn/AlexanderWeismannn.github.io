'use client';

import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { createEngine, type Action, type Engine } from '@/engine/engine';
import { cssVars } from '@/engine/palette';
import Hud from './Hud';
import Story from './Story';

type Phase = 'game' | 'burst' | 'story';

/** Owns the WebGL engine and switches the HTML layer between the intro HUD and the story. */
export default function Experience() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<Engine | null>(null);
  const [phase, setPhase] = useState<Phase>('game');
  const [lines, setLines] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [glFailed, setGlFailed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let toastTimer: number | undefined;
    let engine: Engine | null = null;
    try {
      engine = createEngine(
        canvas,
        {
          onLines: setLines,
          onToast: (msg) => {
            setToast(msg);
            window.clearTimeout(toastTimer);
            toastTimer = window.setTimeout(() => setToast(null), 2600);
          },
          onBurst: () => setPhase('burst'),
          onStoryReveal: () => setPhase('story'),
        },
        { reduceMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches },
      );
    } catch (err) {
      console.error(err);
      setGlFailed(true);
    }
    engineRef.current = engine;
    return () => {
      window.clearTimeout(toastTimer);
      engine?.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    document.body.classList.toggle('playing', phase === 'game');
    if (phase === 'story') window.scrollTo(0, 0);
  }, [phase]);

  const act = useCallback((a: Action) => engineRef.current?.act(a), []);
  const skip = useCallback(() => {
    if (engineRef.current) engineRef.current.skip();
    else setPhase('story');
  }, []);
  const replay = useCallback(() => {
    window.scrollTo(0, 0);
    setPhase('game');
    engineRef.current?.replay();
  }, []);

  return (
    <div className="site" style={cssVars as CSSProperties}>
      <canvas ref={canvasRef} className="gl" aria-hidden="true" />
      {glFailed && phase === 'game' && (
        <div className="gl-fail">
          <p>This browser could not start WebGL, so the game and the printed scene are off.</p>
          <button className="btn" type="button" onClick={() => setPhase('story')}>
            Read the story
          </button>
        </div>
      )}
      {!glFailed && phase !== 'story' && (
        <Hud lines={lines} gone={phase === 'burst'} toast={toast} onAct={act} onSkip={skip} />
      )}
      {phase === 'story' && <Story onReplay={replay} />}
    </div>
  );
}
