'use client';

import { useState, type CSSProperties } from 'react';
import { CHAPTERS, CONTACT, HERO, type Chapter } from '@/content/story';

const dot = (i: number) => ({ '--dot': `var(--c${i})` }) as CSSProperties;

/**
 * Cards alternate left / right (see `.s:nth-of-type(odd) .print` in globals.css).
 * The engine reads data-scene / data-side / data-video and puts the formation on the free side.
 */
const sideFor = (chapterIndex: number) => (chapterIndex % 2 === 0 ? 1 : -1);

function ChapterCard({ c, index }: { c: Chapter; index: number }) {
  return (
    <section
      className="s"
      id={c.id}
      style={dot(c.dot)}
      data-scene={c.scene}
      data-side={sideFor(index)}
      data-video={c.video}
    >
      <div className="s-inner">
        <div className="print">
          <article className="card">
            <p className="meta">
              <b>{c.label}</b>
              {c.meta.map((m) => (
                <span key={m}>{m}</span>
              ))}
            </p>
            <h2>{c.title}</h2>
            {c.body && <p>{c.body}</p>}
            {c.bullets && (
              <ul>
                {c.bullets.map((b) => (
                  <li key={b}>{b}</li>
                ))}
              </ul>
            )}
            {c.items && (
              <div className="made">
                {c.items.map((it) => (
                  <div key={it.name}>
                    <h3>
                      {it.href ? (
                        <a href={it.href} target="_blank" rel="noopener noreferrer">
                          {it.name}
                        </a>
                      ) : (
                        it.name
                      )}
                    </h3>
                    <p>{it.text}</p>
                  </div>
                ))}
              </div>
            )}
            {c.chips && (
              <div className="chips">
                {c.chips.map((ch) => (
                  <span className="chip" key={ch}>
                    {ch}
                  </span>
                ))}
              </div>
            )}
          </article>
        </div>
      </div>
    </section>
  );
}

function CopyEmail({ email }: { email: string }) {
  const [label, setLabel] = useState('Copy');
  const copy = () => {
    const done = (t: string) => {
      setLabel(t);
      window.setTimeout(() => setLabel('Copy'), 1400);
    };
    navigator.clipboard?.writeText(email).then(
      () => done('Copied'),
      () => done('Select it'),
    );
  };
  return (
    <div className="email-row">
      <span className="email">{email}</span>
      <button className="copy" type="button" onClick={copy}>
        {label}
      </button>
    </div>
  );
}

/** The scrolling story that appears after the burst. */
export default function Story({ onReplay }: { onReplay(): void }) {
  return (
    <main className="story">
      <section className="s hero" data-scene={HERO.scene} data-side={1}>
        <div className="s-inner">
          <p className="kicker rise">{HERO.kicker}</p>
          <h1 className="rise">
            {HERO.name[0]}
            <br />
            {HERO.name[1]}
          </h1>
          <p className="lede rise">{HERO.lede}</p>
          <p className="cue rise">{HERO.cue}</p>
        </div>
      </section>

      {CHAPTERS.map((c, i) => (
        <ChapterCard key={c.id} c={c} index={i} />
      ))}

      <section
        className="s"
        id="contact"
        style={dot(CONTACT.dot)}
        data-scene={CONTACT.scene}
        data-side={sideFor(CHAPTERS.length)}
      >
        <div className="s-inner">
          <div className="print">
            <article className="card">
              <p className="meta">
                <b>{CONTACT.label}</b>
              </p>
              <h2>{CONTACT.title}</h2>
              <CopyEmail email={CONTACT.email} />
              <div className="links">
                {CONTACT.links.map((l) => (
                  <a key={l.name} href={l.href} target="_blank" rel="noopener noreferrer">
                    {l.name}
                  </a>
                ))}
              </div>
              <button className="btn" type="button" onClick={onReplay}>
                Play the intro again
              </button>
            </article>
          </div>
        </div>
      </section>
      <p className="foot">Printed live in your browser with three.js: a halftone screen per ink, slightly off register.</p>
    </main>
  );
}
