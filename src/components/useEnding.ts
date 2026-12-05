'use client';

import { useEffect } from 'react';
import {
  END_AT,
  END_BACK,
  END_CLASS,
  END_LEAVE_AT,
  END_LEAVE_TO,
  END_SCROLL_TIME,
  END_TIME,
} from '@/engine/ending';

const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - (-2 * k + 2) ** 3 / 2);
const SCROLL_KEYS = new Set(['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' ']);

/**
 * The ending (src/engine/ending.ts): the page snaps into the last section on the way down and back out
 * of it on the way up. Each snap locks scrolling, glides, and sets or clears END_CLASS, which the engine
 * and the CSS follow. Scrolling unlocks when the engine's morph has played.
 */
export function useEnding(id: string) {
  useEffect(() => {
    const el = document.getElementById(id);
    if (!el) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.classList.add('ending'); // the text waits for END_CLASS only once this script runs
    let lastY = window.scrollY;
    let raf = 0;
    let lockUntil = 0;
    let unlockTimer = 0;
    const locked = () => performance.now() < lockUntil;
    const topShare = () => el.getBoundingClientRect().top / window.innerHeight;

    const glideTo = (y: number) => {
      cancelAnimationFrame(raf);
      const y0 = window.scrollY;
      const t0 = performance.now();
      const step = (now: number) => {
        const k = Math.min(1, (now - t0) / (END_SCROLL_TIME * 1000));
        window.scrollTo(0, y0 + (y - y0) * easeInOut(k));
        raf = k < 1 ? requestAnimationFrame(step) : 0;
      };
      raf = requestAnimationFrame(step);
    };

    /** Set or clear the mark, then lock and glide so the section's top edge sits at `at` (share of the viewport). */
    const snap = (arrived: boolean, at: number, morphTime: number) => {
      el.classList.toggle(END_CLASS, arrived);
      const y = window.scrollY + el.getBoundingClientRect().top - at * window.innerHeight;
      if (reduce) {
        window.scrollTo(0, y);
        return;
      }
      const lockMs = Math.max(END_SCROLL_TIME, morphTime) * 1000;
      lockUntil = performance.now() + lockMs;
      glideTo(y);
      // The scrollbar can still be dragged while locked: settle the state once the lock ends.
      window.clearTimeout(unlockTimer);
      unlockTimer = window.setTimeout(settle, lockMs + 50);
    };

    /** Match the mark to where the page is, without gliding (a reload, or a scrollbar drag while locked). */
    const settle = () => {
      const top = topShare();
      if (top < END_LEAVE_AT) el.classList.add(END_CLASS);
      else if (top > END_AT) el.classList.remove(END_CLASS);
    };

    const onScroll = () => {
      const y = window.scrollY;
      const down = y > lastY;
      const up = y < lastY;
      lastY = y;
      if (locked()) return; // the glide's own scrolling
      const top = topShare();
      const arrived = el.classList.contains(END_CLASS);
      if (!arrived && down && top < END_AT) snap(true, 0, END_TIME);
      else if (arrived && up && top > END_LEAVE_AT) snap(false, END_LEAVE_TO, END_TIME / END_BACK);
    };

    // While locked, swallow the reader's scrolling (wheel and trackpad momentum, touch, keys).
    const block = (e: Event) => {
      if (locked()) e.preventDefault();
    };
    const blockKey = (e: KeyboardEvent) => {
      if (locked() && SCROLL_KEYS.has(e.key)) e.preventDefault();
    };

    settle(); // a reload at the bottom: arrived at once, without the glide (the engine starts at the end too)
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('wheel', block, { passive: false });
    window.addEventListener('touchmove', block, { passive: false });
    window.addEventListener('keydown', blockKey);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(unlockTimer);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('wheel', block);
      window.removeEventListener('touchmove', block);
      window.removeEventListener('keydown', blockKey);
      el.classList.remove('ending', END_CLASS);
    };
  }, [id]);
}
