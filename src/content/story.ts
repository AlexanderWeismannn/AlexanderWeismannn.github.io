import type { PropKind } from '@/engine/props';
import type { SceneKind } from '@/engine/scenes';

/**
 * All site copy lives here. Edit text without touching the components.
 * `dot` picks the palette blue (0 navy … 5 pale, see BLUES) for the heading's off-register second ink.
 * `scene` picks the looping block formation behind the section (src/engine/scenes.ts). When two sections
 *   in a row share a scene, its animals swim to their new place instead of morphing.
 * `depth` is metres below the surface. Scrolling dives through these depths: the water darkens toward
 *   black and the print turns into bioluminescent light (src/engine/depth.ts). Deep sections print light text.
 * `prop` is the small block model on the descent line beside the section (src/engine/props.ts).
 * Wrap a figure in braces ({7×}) to set it in the mono figure style.
 */
export const HERO = {
  scene: 'jelly' as SceneKind,
  depth: 0,
  /** The jellyfish sit right of the name; above 1 pushes them further right, clear of the big type. */
  side: 1.12,
  kicker: 'Full-stack engineer · Fredericton, Canada',
  name: ['Alexander', 'Weismann'],
  lede: 'I build software end to end, from the interface people use to the pipelines and models running behind it.',
  cue: 'Take a deep dive ↓',
};

export interface Item {
  name: string;
  href?: string;
  /** A small mono line under the name: venue, school or stack. */
  note?: string;
  text?: string;
  /** A small extra link under the text, such as a thesis repository. */
  link?: { label: string; href: string };
}

export interface Chapter {
  id: string;
  label: string;
  meta: string[];
  title: string;
  dot: number;
  scene: SceneKind;
  depth: number;
  prop: PropKind;
  /** Dates, set under the depth in the left column. */
  when?: string;
  body?: string;
  bullets?: string[];
  /** Bullets in labelled groups, for long sections. */
  groups?: { title: string; bullets: string[] }[];
  items?: Item[];
  /** Labelled one-line rows at the end, lined up with the items: languages, courses. */
  details?: { label: string; text: string }[];
  /** Short mono tags at the end: the stack. */
  facts?: string[];
}

export const CHAPTERS: Chapter[] = [
  {
    id: 'education',
    label: 'Education',
    meta: [],
    title: 'Computer science and media arts, in Canada and Japan',
    dot: 2,
    scene: 'jelly',
    depth: 30,
    prop: 'coral',
    items: [
      {
        name: 'M.Sc. Computer Science, human-centred computing',
        note: 'Kyushu Institute of Technology, Japan',
        text: 'My thesis made extra training images for datasets that are short on photos. I rebuilt each photo as a 3D scene in Blender and used diffusion models to render new views of it.',
        link: { label: 'Thesis code', href: 'https://github.com/AlexanderWeismannn/Semantic-Data-Augmentation' },
      },
      {
        name: 'B.Sc. Computer Science, co\u2011op',
        note: 'University of New Brunswick',
      },
      {
        name: 'B.A. Media Arts and Culture',
        note: 'University of New Brunswick',
      },
    ],
    details: [
      { label: 'Languages', text: 'English and French. Learning German and Japanese.' },
      { label: 'Courses', text: 'Stanford Machine Learning Specialization' },
    ],
  },
  {
    id: 'research',
    label: 'Research',
    meta: ['Canadian Institute for Cybersecurity'],
    when: '2021–2023',
    title: 'Finding threats and fake news with machine learning',
    dot: 3,
    scene: 'jelly',
    depth: 200,
    prop: 'school',
    bullets: [
      'Trained TensorFlow and PyTorch models that made threat detection {15%} more accurate.',
      'Built data pipelines for over {100,000} records, and ran crawlers that watched the dark web.',
    ],
    items: [
      {
        name: 'TruthSeeker: the largest social-media ground-truth dataset',
        href: 'https://doi.org/10.1109/TCSS.2023.3322303',
        note: 'IEEE Transactions on Computational Social Systems',
        text: 'We collected and crowd-labelled over {180,000} tweets, then trained BERT models to tell real news from fake.',
      },
      {
        name: 'Multimodal fake news analysis based on image-text similarity',
        href: 'https://doi.org/10.1109/TCSS.2023.3244068',
        note: 'IEEE Transactions on Computational Social Systems',
        text: 'We measured how closely news photos match the articles they sit in. Fake stories matched their photos more closely than real ones.',
      },
    ],
  },
  {
    id: 'now',
    label: 'Postilize',
    meta: ['Software engineer', 'Remote'],
    when: 'Since 2025',
    title: 'Mapping who knows whom',
    dot: 2,
    scene: 'jelly',
    depth: 1500,
    prop: 'cable',
    body: "Postilize reads a company's email, calendars and CRM to show who knows whom. I work on all of it, from data ingestion to the React app.",
    groups: [
      {
        title: 'Ingestion',
        bullets: [
          'Led our switch from polling to Microsoft Graph webhooks for every Microsoft customer.',
          'Got {~700} quietly stalled mailboxes syncing again, and cut peak web-tier logs by {7×}.',
        ],
      },
      {
        title: 'Data and AI',
        bullets: [
          'Built the relationship-scoring pipelines, which run over millions of records.',
          'Built LLM features, including tool-calling agents and the tests that grade them.',
        ],
      },
      {
        title: 'Integrations',
        bullets: [
          'Connected Dynamics, Salesforce, HubSpot and InterAction through one shared sync design.',
          'Built ethical walls for law firms, with audit logs that show any tampering.',
        ],
      },
    ],
    facts: ['Node.js', 'TypeScript', 'MongoDB', 'Redis', 'React', 'Azure'],
  },
  {
    id: 'interfaces',
    label: 'Interfaces',
    meta: ['UI and UX'],
    title: 'Interfaces people want to use',
    dot: 1,
    scene: 'jelly',
    depth: 2200,
    prop: 'nautilus',
    body: 'I studied media arts alongside computer science, and I still do much of the design work on what I build.',
    bullets: [
      'The React dashboards at Postilize, for analytics, monitoring and admin.',
      'The product interfaces for Otterfund and Adroit.',
      'Generative art sketches in Processing and p5.js.',
    ],
    facts: ['React', 'Next.js', 'Tailwind CSS', 'shadcn/ui', 'three.js', 'Processing'],
  },
  {
    id: 'made',
    label: 'Side projects',
    meta: [],
    title: 'Things I build on my own time',
    dot: 3,
    scene: 'jelly',
    depth: 3000,
    prop: 'sub',
    items: [
      {
        name: 'Adroit',
        href: 'https://alexanderweismannn.github.io/adroit/',
        note: 'Go · Bubble Tea · tmux',
        text: 'A terminal app for running several coding agents at once. Each one gets its own branch and worktree, and you watch them all from one screen.',
      },
      {
        name: 'Otterfund',
        href: 'https://otterfund.ai',
        note: 'Next.js · Supabase · Plaid',
        text: 'A budgeting app I co-built with a small team. It syncs bank accounts, tracks budgets and goals, and has an AI advisor.',
      },
      {
        name: 'Also on GitHub',
        href: 'https://github.com/AlexanderWeismannn',
        text: 'Smaller experiments, like a GPT built from scratch, neural style transfer and a webcam ASCII-art generator.',
      },
    ],
  },
];

export const CONTACT = {
  label: 'Contact',
  title: 'Get in touch',
  /** The contact scene fills the screen: jellyfish stream past, round the centred details. */
  scene: 'swarm' as SceneKind,
  depth: 4200,
  dot: 1,
  note: 'Open to backend, full-stack and AI engineering roles.',
  email: 'aweisman@unb.ca',
  links: [
    { name: 'GitHub', href: 'https://github.com/AlexanderWeismannn' },
    { name: 'LinkedIn', href: 'https://www.linkedin.com/in/alexander-weismann-740138229/' },
    { name: 'Adroit', href: 'https://alexanderweismannn.github.io/adroit/' },
  ],
};
