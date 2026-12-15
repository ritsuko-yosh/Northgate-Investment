# Home page: scroll world and viewing plan

Status: plan only, nothing generated or changed yet. Decisions needed are marked **Decide**.

## Where the home page is today

- Hero: live Three.js emerald dollar (desktop, motion on), rendered still on phones and with motion off.
- Four scroll beats driven by GSAP ScrollTrigger in `public/js/home.js`: `melt` (hero), `fall` (signals), `gather` (meet), `open` (see why).
- Sections: hero → Which clients need a conversation? → Meet NorthGate → See why Luis scored 73 (the live score) → Trust is the product → close.
- What's weak: the camera never travels. Scenes change by fading copy over the same dollar, so scrolling feels like reading slides, not moving through a place. Phones get no motion at all below 900 px.

## The idea

Scrolling flies a camera through Northgate's world, in the order an RM meets the problem:
someone leaves → the signals appear → NorthGate ranks them → a person approves the message → the call is made.
Scroll only drives time (pre-rendered video scrubbed by scroll position), so it plays smoothly forwards and backwards.

## The journey (5 scenes)

| # | Scene (what's in the miniature) | Copy it carries (existing section) |
|---|---|---|
| 1 | The Northgate tower at dusk; one figure walks out of the lobby holding a box of desk things | When employees leave, their equity may follow. (hero) |
| 2 | A mail and records desk: a new-employer letter, a transfer form, a vesting calendar, each lit by a small emerald marker | Which clients need a conversation? |
| 3 | The RM's desk: a board of ranked cards, one card lifted and glowing (Luis, 73) | Meet NorthGate / See why Luis scored 73 |
| 4 | An approval room: a drafted letter under a lamp, a hand-stamp marked with a check; a separate door marked for the licensed advisor | Trust is the product. |
| 5 | Finale: the emerald dollar floating alone in obsidian space, a phone beside it lit with an outgoing call | Close + Secure sign in |

No real company names, logos or branding anywhere in the prompts; every prompt ends "no text, no letters, no logos".

## Art direction (shared preamble, identical in every prompt)

Glossy emerald miniature diorama on a plain obsidian (#071B16) background, soft studio light with a lime (#C8F169) rim,
palette obsidian #071B16, deep #0F3B2E, brand #2F7A4F, jade #47AD79, mint #E6F4E9. Matches the live dollar so the 3D hero and the film feel like one world.

## Camera (**Decide**)

- **Fly through the world** (dive into each scene, rise out, hop to the next). Most playful, suits miniatures. Needs connector clips, about twice the video cost.
- **One continuous walkthrough** (always forward, scene to scene). Recommended: calmer, fits a finance product, and cheapest per scene.
- **Locked isometric glide** (one fixed angle, the world slides past). Calmest, cheapest to redo.

## Budget (**Decide**)

Higgsfield is signed in with **189 credits**. Rough costs (from observed rates, not yet calibrated on this account):
still ≈ 15, standard video ≈ 40–55, draft video ≈ a quarter of that.

| Option | What renders | Estimate | Fits 189? |
|---|---|---|---|
| A. Draft walkthrough (`seedance_2_0_mini`, 720p) | 5 stills + 5 legs + re-rolls | ≈ 140 | Yes |
| B. Standard walkthrough (`seedance_2_0`, 1080p) | 5 stills + 5 legs + re-rolls | ≈ 330 | No, needs a top-up |
| C. Standard fly-through | 5 stills + 5 dives + 4 connectors + re-rolls | ≈ 560 | No |
| D. No credits: upgrade the existing Three.js scenes | camera flight in WebGL, no video | 0 | Yes |

Before the full run: render one still and one leg, read the balance before and after, and re-estimate. Stop if it would go past ~70% of the balance.
Draft clips can later be re-rendered at standard quality without breaking the seams.

## Mobile (**Decide**)

- Desktop only (phones get the stills with a dissolve between scenes; the player is still phone-safe).
- Desktop + native 9:16 phone film: a second set of portrait clips, roughly doubles the video cost. Not affordable on the current balance with B or C.

## How it fits the existing page

1. Keep the live 3D dollar hero. The scroll world starts as you leave the hero, and its last scene hands back to the dollar.
2. Keep the live score ("See why Luis scored 73") as a real section after the flight: it is the page's interactive proof and must not be a video.
3. Put the player in `public/js/scroll-world.js` and its styles in `public/css/scroll-world.css` (our CSP blocks injected `<style>` tags).
4. CSP change: add `media-src 'self' blob:` (the player loads each clip as a blob so scrubbing works on any host).
5. Restyle the player to the house style: Instrument Serif titles, no "01 / 05" counters, no small uppercase labels, no glass nav or particles; reuse the existing header, progress line and section highlight.
6. Motion off (device setting or the Motion switch) → no video; the scene stills dissolve as you scroll.
7. Weight: clips load only when you get near them (≈ 5–8 MB each at 1080p, ≈ 3 MB at 720p). The first screen loads nothing extra.

## Viewing improvements (free, do with any option)

- A thin chapter rail on the right (Leave · Signals · Rank · Approve · Call) that you can click to jump.
- A "Skip the film" link right under the hero, straight to the live score.
- Lite motion on phones: the dollar scene at lower resolution instead of nothing below 900 px.
- Pause all rendering when the tab or section is off screen (battery and fans).
- Smoother scrub: ease scroll into the timeline so a trackpad flick doesn't jump.

## Checks before calling it done

- Screenshot just before and after every seam: the frames must match (same composition, no pop).
- Scroll fast both ways with the CPU slowed 4×: no freezing.
- Motion off and phone views: stills show, nothing overlaps, no sideways overflow.
- `node tests/run.mjs` still 27/27, plus a check that the CSP allows blob media and nothing else new.
- Credits used reported against the estimate.
