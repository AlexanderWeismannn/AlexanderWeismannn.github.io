'use client';

import { Fragment, useState, type CSSProperties, type ReactNode } from 'react';
import { CHAPTERS, CONTACT, HERO, type Chapter } from '@/content/story';
import { DEEP_CARD, darkAt, lineAt } from '@/engine/depth';
import { useEnding } from './useEnding';

/**
 * The story is a descent line: one dotted line runs down the page, and each section is a stop on it.
 * A stop has its depth, a small block model on the line (a `[data-prop]` slot the engine draws into)
 * and its text. The jellyfish swim on the free right side, so every section asks for the right
 * (data-side); the two values alternate so the jellyfish swim a little from stop to stop.
 */
const sideFor = (chapterIndex: number) => (chapterIndex % 2 === 0 ? 1.25 : 1.45);

const metres = (depth: number) => `${depth.toLocaleString('en-US')} m`;

/** Deep sections print light text on the dark water; see DEEP_CARD in depth.ts. */
const stopClass = (depth: number) => ['s', 'stop', darkAt(depth) >= DEEP_CARD && 'deep'].filter(Boolean).join(' ');

/** Per-stop colours: the second ink of the heading, and the line from this depth to the next. */
const stopStyle = (dot: number, depth: number, next: number) =>
  ({ '--reg': `var(--c${dot})`, '--lc': lineAt(depth), '--lc2': lineAt(next) }) as CSSProperties;

/** Text with {figures} set in the mono figure style. */
function withFigures(text: string): ReactNode {
  return text.split(/\{([^}]+)\}/).map((part, i) =>
    i % 2 ? (
      <span className="n" key={i}>
        {part}
      </span>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

function Label({ depth, parts, when }: { depth: number; parts: string[]; when?: string }) {
  return (
    <p className="lab">
      <span className="lab-depth">{metres(depth)} · </span>
      {parts.join(' · ')}
      {/* On narrow screens the depth column is hidden, so the dates join the label. */}
      {when && <span className="lab-depth"> · {when}</span>}
    </p>
  );
}

function BulletList({ bullets }: { bullets: string[] }) {
  return (
    <ul>
      {bullets.map((b) => (
        <li key={b}>
          <span>{withFigures(b)}</span>
        </li>
      ))}
    </ul>
  );
}

function Stop({ c, index, next }: { c: Chapter; index: number; next: number }) {
  return (
    <section
      className={stopClass(c.depth)}
      id={c.id}
      style={stopStyle(c.dot, c.depth, next)}
      data-scene={c.scene}
      data-side={sideFor(index)}
      data-depth={c.depth}
    >
      <div className="s-inner">
        <div className="stop-grid">
          <p className="depth">
            <span>{metres(c.depth)}</span>
            {c.when && <span className="when">{c.when}</span>}
          </p>
          <div className="prop">
            <div className="prop-slot" data-prop={c.prop} aria-hidden="true" />
          </div>
          <div className="txt">
            <Label depth={c.depth} parts={[c.label, ...c.meta]} when={c.when} />
            <h2>{c.title}</h2>
            {c.body && <p>{withFigures(c.body)}</p>}
            {c.bullets && <BulletList bullets={c.bullets} />}
            {c.groups && (
              <div className="groups">
                {c.groups.map((g) => (
                  <div key={g.title} className="group">
                    <h3 className="grp">{g.title}</h3>
                    <BulletList bullets={g.bullets} />
                  </div>
                ))}
              </div>
            )}
            {c.items && (
              <div className="projects">
                {c.items.map((it) => (
                  <div key={it.name}>
                    <div className="it-head">
                      <h3>
                        {it.href ? (
                          <a href={it.href} target="_blank" rel="noopener noreferrer">
                            {it.name}
                          </a>
                        ) : (
                          it.name
                        )}
                      </h3>
                      {it.note && <p className="it-note">{it.note}</p>}
                    </div>
                    {(it.text || it.link) && (
                      <div className="it-body">
                        {it.text && <p>{withFigures(it.text)}</p>}
                        {it.link && (
                          <a className="it-link" href={it.link.href} target="_blank" rel="noopener noreferrer">
                            {it.link.label} ↗
                          </a>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
            {c.details && (
              <dl className="details">
                {c.details.map((d) => (
                  <div key={d.label}>
                    <dt>{d.label}</dt>
                    <dd>{d.text}</dd>
                  </div>
                ))}
              </dl>
            )}
            {c.facts && (
              <p className="facts">
                {c.facts.map((f) => (
                  <span key={f}>{f}</span>
                ))}
              </p>
            )}
          </div>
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

/** The scrolling story over the print layer. */
export default function Story() {
  useEnding('contact');
  return (
    <main className="story">
      <section className="s hero" data-scene={HERO.scene} data-side={HERO.side} data-depth={HERO.depth}>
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
        <Stop key={c.id} c={c} index={i} next={(CHAPTERS[i + 1] ?? CONTACT).depth} />
      ))}

      {/* The end of the line: the jellyfish stream past on all sides (the swarm scene), round the centred details. */}
      <section
        className={`${stopClass(CONTACT.depth)} contact`}
        id="contact"
        style={stopStyle(CONTACT.dot, CONTACT.depth, CONTACT.depth)}
        data-scene={CONTACT.scene}
        data-side={0}
        data-depth={CONTACT.depth}
      >
        <div className="s-inner">
          <div className="contact-in">
            <p className="lab">
              {metres(CONTACT.depth)} · {CONTACT.label}
            </p>
            <h2>{CONTACT.title}</h2>
            <p className="contact-note">{CONTACT.note}</p>
            <CopyEmail email={CONTACT.email} />
            <div className="links">
              {CONTACT.links.map((l) => (
                <a key={l.name} href={l.href} target="_blank" rel="noopener noreferrer">
                  {l.name}
                </a>
              ))}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
