'use client';

import { useEffect, useRef, type CSSProperties } from 'react';
import { createEngine, type Engine } from '@/engine/engine';
import { waterAt } from '@/engine/depth';
import { cssVars } from '@/engine/palette';
import Story from './Story';

/** Owns the WebGL print layer behind the story. Without WebGL the story still reads on plain paper. */
export default function Experience() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let engine: Engine | null = null;
    try {
      const root = document.documentElement;
      engine = createEngine(canvas, {
        reduceMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        // The page behind the canvas (overscroll) follows the water colour.
        onDepth: (_m, dark) => {
          root.style.setProperty('--water', waterAt(dark));
          root.style.setProperty('--dark', dark.toFixed(3));
        },
      });
    } catch (err) {
      console.error(err);
    }
    return () => engine?.dispose();
  }, []);

  return (
    <div className="site" style={cssVars as CSSProperties}>
      <canvas ref={canvasRef} className="gl" aria-hidden="true" />
      <Story />
    </div>
  );
}
