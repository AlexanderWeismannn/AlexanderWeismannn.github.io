/**
 * The ending: the last section (contact) is a separate stop that the page snaps into and out of.
 * - On the way down, once its top edge rises past END_AT, the page locks scrolling, glides to it and marks
 *   it END_CLASS (src/components/useEnding.ts); while it has the mark, the engine plays the morph into its
 *   scene as a timed animation, not tied to the scroll (src/engine/engine.ts).
 * - On the way up, any scroll away from it removes the mark, locks scrolling and glides back until its
 *   top edge sits at END_LEAVE_TO; the engine plays the morph back, END_BACK times faster.
 * The page alone decides the mark, so the page and the engine never disagree, and there is no state in
 * between where the stream covers the section above.
 * Positions are the last section's top edge, as a share of the viewport height.
 */
export const END_CLASS = 'arrived';
export const END_AT = 0.72; // scrolling down, the ending starts once the top edge rises above this …
export const END_LEAVE_AT = 0.02; // … scrolling up, it is undone once the top edge drops below this …
export const END_LEAVE_TO = 1; // … and the page glides back until the top edge sits here (just out of view)
export const END_SCROLL_TIME = 1.6; // seconds each glide takes
export const END_TIME = 3.2; // seconds the morph plays; scrolling stays locked until it ends …
export const END_BACK = 1.5; // … and it plays back this many times faster
