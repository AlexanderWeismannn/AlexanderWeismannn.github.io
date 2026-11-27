# Alexander Weismann — portfolio

A falling-block intro that bursts into a scroll story, printed live as a riso halftone with three.js.

## Run

```bash
nvm use 24
npm install
npm run dev        # http://localhost:3000
npm run build      # production build + typecheck
npm run lint
```

## Where things live

| To change | Edit |
| --- | --- |
| Copy: hero, chapters, contact | `src/content/story.ts` |
| Colours and vibrance | `src/engine/palette.ts` (`BASE`, `VIBRANCE`, `INK`, `PAPER`) |
| Board size, first pieces, gravity, lock delay | `src/engine/game.ts` |
| Burst, camera, morph timing (stagger, burst, ink separation) | `src/engine/engine.ts` (tuning constants at the top) |
| Section formations (the looping block animations) | `src/engine/scenes.ts` |
| Which formation / video each section shows | `scene` and `video` in `src/content/story.ts` |
| Video sampling, placeholder clip | `src/engine/media.ts` |
| Block shading, halftone dot pitch and angles | `src/engine/shaders.ts` |
| Block shape (until the Blender .glb replaces it) | `src/engine/geometry.ts` |
| HTML overlay: intro HUD, story cards | `src/components/Hud.tsx`, `src/components/Story.tsx` |
| Styles | `src/app/globals.css` |

## How it fits together

- `Experience.tsx` creates the engine once on a fixed full-screen canvas and switches the HTML layer
  between the intro HUD (`game` → `burst`) and the story (`story`).
- The engine renders the scene into a render target, then a full-screen halftone pass prints it:
  one rotated dot screen per ink channel, green slightly off register.
- Every story section has a `data-scene` attribute. The engine finds which section sits under the
  viewport centre and plays that section's looping formation (`scenes.ts`). All formations place the
  same 240 blocks, so between two section centres the blocks morph from one formation to the next:
  staggered, flung out and spun in transit, while the dot screen swells and the inks pull off register.
- Formations sit on the side opposite the card (`data-side`); on narrow screens they shrink into the
  band above the content.
- The `screen` formation is a 20 × 12 grid of block-pixels coloured from the section's video
  (mapped onto the palette ramp). When the section is centred, a plane with the full video fades in
  over the blocks; both go through the halftone pass.

## Videos

1. Export a muted 5–15 s loop: 720p H.264 MP4, about 1–3 MB.
2. Put it in `public/videos/`, for example `public/videos/made.mp4`.
3. Set `video: '/videos/made.mp4'` on a chapter with `scene: 'screen'` in `src/content/story.ts`.

Until the file exists, the screen plays a drawn placeholder and the console logs one warning.

## Next

- Replace `roundedBox()` with the Blender block (`.glb`, loaded with `GLTFLoader`).
- Real clips for the Made screen (Otterfund, Adroit).
