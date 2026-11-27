import type { SceneKind } from '@/engine/scenes';

/**
 * All site copy lives here. Edit text without touching the components.
 * `dot` picks the palette colour (0–5) for the card's printed shadow.
 * `scene` picks the looping block formation behind the section (src/engine/scenes.ts).
 * `video` (screen scene only) is a muted, looping clip in /public, e.g. '/videos/otterfund.mp4'.
 *   Until the file exists, the screen shows a drawn placeholder.
 */
export const HERO = {
  scene: 'drift' as SceneKind,
  kicker: 'Software engineer · New Brunswick, Canada',
  name: ['Alexander', 'Weismann'],
  lede: 'I build production systems end to end: backend services, background pipelines, React interfaces and tools that use LLMs. I studied computer science and media arts, which is why this site starts with a game.',
  cue: 'Scroll for the story ↓',
};

export interface Chapter {
  id: string;
  label: string;
  meta: string[];
  title: string;
  dot: number;
  scene: SceneKind;
  video?: string;
  body?: string;
  bullets?: string[];
  chips?: string[];
  items?: { name: string; href?: string; text: string }[];
}

export const CHAPTERS: Chapter[] = [
  {
    id: 'origin',
    label: '01 · Origin',
    meta: ['University of New Brunswick'],
    title: 'Code and art, at the same time',
    dot: 3,
    scene: 'helix',
    body: 'I did two degrees in parallel: a B.Sc. in Computer Science with co-op, and a B.A. in Media Arts and Culture. Algorithms, operating systems and graph theory on one side. Media and culture on the other.',
    chips: ['B.Sc. CS · 2022', 'B.A. Media Arts · 2023'],
  },
  {
    id: 'research',
    label: '02 · Research',
    meta: ['Canadian Institute for Cybersecurity', '2021 – 2023'],
    title: 'Finding threats and fake news in data',
    dot: 4,
    scene: 'wave',
    bullets: [
      'Built Python data pipelines over 100k+ records, from ingestion to evaluation.',
      'Trained TensorFlow and PyTorch models that raised threat-detection accuracy by 15%.',
      'Built BERT fake-news detectors and co-authored two IEEE papers, including TruthSeeker: 180,000+ labelled tweets.',
      'Ran automated crawlers for dark-web monitoring.',
    ],
  },
  {
    id: 'japan',
    label: '03 · Japan',
    meta: ['Kyushu Institute of Technology', '2023 – 2025'],
    title: "A master's on the other side of the world",
    dot: 0,
    scene: 'enso',
    body: 'M.Sc. in Computer Science, in human-centred computing. My thesis used generative AI to expand and diversify training datasets: semantic data augmentation.',
    chips: ['English', 'French', 'German · learning', 'Japanese · learning'],
  },
  {
    id: 'now',
    label: '04 · Now',
    meta: ['Postilize', '2025 – now'],
    title: 'Keeping customer mail flowing',
    dot: 1,
    scene: 'flow',
    bullets: [
      'Led a six-part move of Microsoft 365 mail and calendar ingestion from polling to Graph webhook push.',
      'Traced a production event-loop stall from logs and metrics, moved the work to a BullMQ worker, and cut peak web log volume 7×.',
      'Built a self-healing sweep that restored ~700 enterprise mailboxes that had stopped syncing.',
      'Shipped Adoption Analytics end to end, an ethical-wall subsystem with tamper-evident audit ledgers, and 40 resumable migrations.',
    ],
  },
  {
    id: 'made',
    label: '05 · Made',
    meta: ['Side projects'],
    title: 'Things I built because I wanted them',
    dot: 5,
    scene: 'screen',
    video: '/videos/made.mp4',
    items: [
      {
        name: 'Otterfund',
        href: 'https://otterfund.ai',
        text: 'An AI budgeting app. I built its LLM advisor, which answers questions about your own spending, plus Plaid bank sync and Stripe billing.',
      },
      {
        name: 'Adroit',
        href: 'https://github.com/AlexanderWeismannn',
        text: 'An open-source Go terminal app that runs several AI coding agents side by side, each in its own tmux session and git worktree.',
      },
      {
        name: 'Also',
        text: "A 3D Mandelbulb renderer, Conway's Game of Life, Blackjack in Rust and a Discord music bot.",
      },
    ],
  },
];

export const CONTACT = {
  label: '06 · Contact',
  title: 'Say hello',
  dot: 2,
  scene: 'gap' as SceneKind,
  email: 'aweisman@unb.ca',
  links: [
    { name: 'GitHub', href: 'https://github.com/AlexanderWeismannn' },
    { name: 'LinkedIn', href: 'https://linkedin.com/in/alexander-weismann' },
  ],
};
