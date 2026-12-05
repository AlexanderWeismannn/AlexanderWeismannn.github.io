# Alexander Weismann — portfolio

Blocky jellyfish beside the name, then a deep dive: an underwater scroll story that sinks from white surface water to the black abyss. Each section is a stop on a dotted descent line, with a small block model of its own, while the jellyfish swim alongside. Everything is printed live with three.js as a riso halftone that turns into bioluminescent light in the deep.

## Run

```bash
nvm use 24
npm install
npm run dev        # http://localhost:3000
npm run build      # static export to out/ + typecheck
npm run lint
```

Deploy: every push to `main` builds the static export and publishes it to GitHub Pages
(`.github/workflows/deploy.yml`), at https://alexanderweismannn.github.io/.

## Where things live

| To change | Edit |
| --- | --- |
| Copy: hero, chapters, contact | `src/content/story.ts` |
| Colours (ocean blues, ink, paper, water by depth, glow inks) | `src/engine/palette.ts` (`BLUES`, `INK`, `PAPER`, `WATER`, `GLOW`) |
| Depth of each section | `depth` (metres) in `src/content/story.ts` |
| Darkness curve, when text turns light, line colour | `src/engine/depth.ts` (`darkAt`, `DEEP_CARD`, `lineAt`) |
| When the print turns to light | `DEEP_FROM`, `DEEP_TO` in `src/engine/depth.ts` |
| Halo, photophores | `HALO_REACH`, `PHOTOPHORES` in `src/engine/engine.ts` |
| Small models on the descent line (wavy soft coral, fish school, seabed cable, nautilus, submersible; a spider crab is built but unused) | `src/engine/props.ts`; which one each section shows: `prop` in `src/content/story.ts` |
| Jellyfish size in story sections, how close they may come to the screen edges | `CHAPTER_SIZE`, `EDGE_X`, `EDGE_Y`, `TEXT_GAP` in `src/engine/engine.ts` |
| Arrival on load (`ARRIVE_FROM`, `ARRIVE_TO`: each block flies a fixed curve with an ease-out landing), camera, morph timing | `src/engine/engine.ts` (tuning constants at the top) |
| How the jellyfish swim between sections: speed, strokes, drag, lean | `SWIM_*` in `src/engine/engine.ts` |
| How closely the scene follows the scroll, how fast the jellyfish slide back on screen | `SCROLL_FOLLOW`, `EDGE_EASE` in `src/engine/engine.ts` |
| The ending: when the page glides to the contact and how long that takes; how long the burst into the stream plays | `END_*` in `src/engine/ending.ts` (thresholds, glide time, burst time and the scroll lock) |
| Jellyfish: size, position, tentacles, swim stroke | `JELLY_DEFS` in `src/engine/scenes.ts` |
| Formations: jelly, swarm (contact) | `src/engine/scenes.ts` |
| Contact stream: number, size, speed, the clear band round the text | `SWARM_*` in `src/engine/scenes.ts` |
| Which formation each section shows | `scene` in `src/content/story.ts` |
| Block shading, halftone dot pitch and angles, tide wash shape | `src/engine/shaders.ts` |
| Watercolour strength: tide (and its fade-in on load), wash, edge, bleed, granulation | `TIDE`, `TIDE_IN_FROM`, `TIDE_IN_TO`, `WASH`, `WASH_EDGE`, `WASH_BLEED`, `GRAIN` in `src/engine/engine.ts` |
| Block shape (until the Blender .glb replaces it) | `src/engine/geometry.ts` |
| HTML overlay: hero and descent-line stops | `src/components/Story.tsx` |
| Styles, page width and margins (`--w`, `--pad`), text column (`--col`), descent line layout (`--m`, `--dc`, `--pt`) | `src/app/globals.css` |
| Text legibility in the mid-depths: inks, pool colour and strength | `--ink*`, `--sea-ink*`, `--pool`, `--pool-a` in `src/app/globals.css` |
| Section copy: dates (`when`, work only), grouped bullets (`groups`), items with a `note` line, optional `text` and an extra `link`, labelled rows (`details`) | `src/content/story.ts` |

## How it fits together

- `Experience.tsx` creates the engine once on a fixed full-screen canvas under the story. There is no
  intro game: on load, the blocks rise from below the screen into the hero's jellyfish.
- The hero formation (`jelly`) is three jellyfish. Each bell is rings of blocks stacked like an igloo,
  with a dark cross on top; tentacles are chains of blocks. Each jellyfish swims in strokes: the bell
  contracts and lifts, the stroke runs down the tentacles, then it relaxes and sinks a little.
- The engine renders the scene into a render target, then a full-screen halftone pass prints it:
  one rotated dot screen per ink channel, green slightly off register. Under the dots, the same pass
  lays watercolour tide washes across the page: hard-edged, granulated bands that rise slower than the
  scroll, so the reader sinks through them. A faint wet wash with a darker dried edge sits round the
  blocks; it comes from the scene blurred at quarter resolution.
- The jellyfish stay with the reader from the hero down to 3,000 m. When two sections in a row share a
  scene with a `swim` (a `Swimmer`), its animals are not morphed: the engine gives each jellyfish its own
  place and speed and moves it toward the place of the section under the viewport centre. Its speed only
  changes on the push of each bell stroke and water drag slows it in between, so it swims in pulses,
  slows near its place and arrives in its own time, not with the scroll. The scene leans each bell into
  the swim and trails its tentacles behind (`SwimState`). Sections sit alternately above and below the
  centre, so the jellies swim diagonally. At the bottom (contact) they burst into the `swarm`: an endless
  stream of small jellyfish rising past on all sides, with the contact details centred on a pool of dark
  water. The swarm is a `fill` scene: the engine centres it and scales it to the whole screen. Each
  jellyfish takes a new lane each time it wraps (golden-ratio spacing, so the stream never repeats);
  near ones keep out of the band round the text (`SWARM_CLEAR`), far ones pass faintly behind it.
- The ending does not follow the scroll: the contact is a stop the page snaps into and out of
  (`useEnding`). Scrolling down, once its top edge rises past `END_AT`, the page locks scrolling (wheel,
  trackpad momentum, touch and keys), glides to it and marks it `.arrived`; the engine plays the burst
  into the stream on its own clock (`END_TIME`) and the details rise in. Scrolling up from it at all
  clears the mark, locks again and glides back until its top edge sits just out of view (`END_LEAVE_TO`),
  while the engine plays the burst back (`END_BACK` times faster). The page alone decides the mark, so
  the page and the engine never disagree and the stream never stays over the section above.
- The dive: each section has a depth in metres, from 0 m (hero) to 4,200 m (contact). Darkness follows
  the log of the depth. The print pass tints the paper with the water colour, then turns ink dots on paper
  into light dots in the dark: two fluorescent inks, a blurred halo, and a white core where a block glows.
  Blocks glow through the scene's alpha channel (`g` on a pose: lures, snow, photophores, prop lights).
  Sections past `DEEP_CARD` print light text.
- The descent line: one dotted line runs down the left of the story, coloured by depth (`lineAt`). Each
  section is a stop on it: its depth, a small block model (a prop) and the text. A prop slot is an empty
  `[data-prop]` box in the page; every frame the engine finds the slots on screen and draws the matching
  prop (`props.ts`) in the same scene, centred on the slot and scaled to its width, so props get the same
  print, wash and glow as the jellyfish. At the contact the line runs out; there is no prop.
- Legibility: the water is one colour across the screen and follows the scroll, so text crosses mid-blue
  water as a section scrolls in or out. A pool sits behind each text column: a lighter shade of the water
  behind dark text, a darker shade behind light text, blurred with `filter: blur` so it has no visible edge and the small labels outside it get a glow round their letters.
  Both take their strength from `--dark`, so they only show in the mid-depths. Modelled contrast stays at
  5:1 or better for secondary text across every section's scroll range.
- Every story section has a `data-scene` attribute. The engine finds which section sits under the
  viewport centre and plays that section's looping formation (`scenes.ts`). All formations place the
  same `N` blocks (the hero jellies hide the ones they do not need), so between two section centres with different formations the blocks morph:
  staggered, flung out and spun in transit, while the dot screen swells and the inks pull off register.
- Formations sit on the right (`data-side`, alternating a little so the jellyfish swim), smaller in story
  sections (`CHAPTER_SIZE`) so they stay clear of the text. Each frame the engine measures how far the
  swimming jellyfish reach and slides them back inside `EDGE_X` / `EDGE_Y` and right of the text column
  (`TEXT_GAP`), so they never leave the screen; the screen edge wins when there is no room for both; on narrow screens they shrink into the band
  above the content.

## Next

- Replace `roundedBox()` with the Blender block (`.glb`, loaded with `GLTFLoader`).
- More watercolour layers (trail, blooms, spatter, block fill) are prototyped outside the repo; only the tide and a faint wash ship.
