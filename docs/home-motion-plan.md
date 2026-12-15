# Home page motion plan: gold compass film

Status: approved direction from the client ("plan it then generate with Higgsfield, dark gold border and green inside, full motion for all"). Supersedes the hero part of `scroll-world-plan.md`.

## The idea

The compass finds the clients who might leave; behind it is what is at stake, their money. Pointing at the compass melts it and shows the dollar coin it guards. Scrolling melts the coin into the gate pillars of the NorthGate mark.

## Look

- Compass: thick polished **dark gold** rim and case, **deep emerald** enamel dial, gold ticks, two-part needle, small gold "N". No other text.
- Coin: same gold and emerald, a raised gold dollar sign, hidden exactly behind the compass.
- Mark (redesigned): two emerald gate pillars with gold caps; the N's diagonal is a compass needle, gold north half and green south half, with a gold pivot. Vector in `public/assets/logo-mark.svg`, 3D render in `public/assets/film/mark.webp`.
- Page colours: obsidian and emerald stay; gold (#C9A24A), soft gold (#E2C36E), dark gold (#8A6A22) and ivory (#F3EBD8) join. Headlines ivory, actions and figures gold, Guardrails on a full ivory field.

## The film (Seedance 2.0, 720p, 1:1, no audio)

| # | Clip | Driven by | Start frame | End frame |
|---|---|---|---|---|
| 0 | Needle swings and settles | Loops by itself | compass still | same still |
| 1 | Compass liquefies into molten gold, drains away, the coin remains | Pointer over the compass (tap on phones), reversed on leave; scrolling out of the hero also plays it | compass still | coin still |
| 2 | Coin melts and rises into the pillars and needle of the N | Scroll from The signals to Meet NorthGate | clip 1's real last frame | mark still |

The clip backgrounds are lifted to the page colour at encode time, so they sit on the page with no box.

## Full motion for everyone

- Desktop: the film stays fixed on the right while the copy scrolls on the left.
- Phones: the same square film sits fixed behind the top of the screen, smaller, with the copy over a dark fade. Same clips, so phones get the full motion, not a still.
- Every section's copy rises in on entry (headings word by word, lists one by one, numbers count up), as now.
- Reduced motion (device setting or the Motion switch): the stills only, with a dissolve between them.

## Smoothness

- Clips load as blobs (always seekable on any host), encoded with short keyframe gaps (GOP 4) so seeking is cheap on phones.
- Scroll position eases toward its target each frame, so a trackpad flick never jumps a frame.
- Seeks are never queued while the decoder is busy.
- The old Three.js scene is no longer loaded on the home page: less work on the main thread, nothing to compile.

## Budget

Seedance 2.0 at 720p, 5 s: about 22.5 credits per clip. Spent: 4 clips (one discarded draft of the melt) and 10 stills, about 100 credits.
