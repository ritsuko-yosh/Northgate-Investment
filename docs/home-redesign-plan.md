# Home page redesign plan

Status: built (chapters.js, site.css "Six chapters" section). The signals now show Luis's three score groups (22 + 34 + 17), so the tally honestly reaches 73. Builds on the compass film (`home-motion-plan.md`), which stays as it is.

## What is wrong today

- Every section is the same shape: text in the left column, nothing on the right except the film. After the hero the page reads as a long document.
- One dark ground from top to bottom except Guardrails. Nothing marks a new chapter.
- The numbers that sell the product (73, 89%, 25,000 clients, three signals) are scattered and small.
- "Meet NorthGate" shows five steps as boxed cards, the most generic block on the page.
- The score preview is a light dashboard dropped into a dark page, with no transition into it.

## The story, one chapter per screen

The page follows one client, Luis, from a warning sign to an approved reply. Each chapter has its own field colour and its own layout; the film carries the eye between them.

| # | Chapter | Field | Layout | What moves |
|---|---|---|---|---|
| 1 | **The compass** (hero) | Obsidian | Headline left, compass right; under the buttons a row of three gold figures: 25,000 clients · 3 signals · 1 person approves | Compass loop, jelly hover and coin lens; figures count up once |
| 2 | **The signals** | Obsidian, warming to deep emerald | Pinned: the three quotes pass on the left while a gold score tally on the right adds up, 22 + 34 + 17 = **73** | Compass melts to the coin as you arrive; each signal drops its points into the tally |
| 3 | **Meet NorthGate** | Deep emerald | The N assembles on the right; the five steps become one horizontal gold track (Sort → Score → Rank → Draft → Approve) that fills as you scroll | Pillars rise, needle locks; the track fills step by step |
| 4 | **Luis's file** (See why) | Ivory, like paper | The score preview as a client file: score ring, reasons with coloured score-group tags (Intent, Behavior, Relationship, matching the bars), the drafted Spanish reply, Approve | The page colour turns from emerald to ivory as the file slides up; bars fill; the 73 lands from the tally |
| 5 | **Guardrails** | Obsidian | Four refusals as large serif lines with a gold mark beside each, not cards | Lines rise one by one |
| 6 | **Close** | Obsidian | Gold N mark, one sentence, Explore the demo and Secure sign in; footer wordmark in dark gold | Footer letters rise |

## Colour system

| Role | Colour | Used for |
|---|---|---|
| Ground | Obsidian #071B16 | Chapters 1, 2, 5, 6 |
| Second ground | Deep emerald #0E3A2B | Chapter 3 |
| Paper | Ivory #F3EBD8, panels #E9DEC4 | Chapter 4, the client file |
| Headlines on dark | Ivory #F3EBD8 | Every heading on a dark field |
| Actions | Gold #C9A24A, hover #E2C36E | Primary buttons, links in the header |
| Figures | Soft gold #E2C36E (dark gold #8A6A22 on ivory) | 73, 89%, points, the tally |
| Product states | Emerald #2E7D4F, jade #8CCB9B | Score bars, ticks, "approved" |
| Score groups | Intent gold, Behavior emerald, Relationship jade | Bars and the reason tags (PDF item 3) |

Rules: gold only on actions and numbers; one light chapter only; no new hues beyond these.

## Scroll-through experience

- **Colour follows the story.** The page background blends between chapter colours as you scroll (obsidian → deep emerald → ivory → obsidian), so chapters change without hard edges.
- **Pinned moments, not a pinned page.** Only chapters 2 and 3 pin, for about one screen each. Everything else scrolls normally, so the page never feels stuck.
- **A chapter rail.** A small gold rail on the left edge (desktop) names the six chapters and marks where you are; clicking jumps there. On phones it becomes the existing header progress bar.
- **One thread.** The number 73 is built in chapter 2, travels with the scroll and lands in Luis's file in chapter 4.

## Phones

- Same chapters and colours; nothing pins on phones. The tally and the track become simple stacked lists that animate in.
- The film sits lower right and dims behind text as now. Motion off: stills, no pinning, no count-ups.

## Build order

1. Colour fields and the background blend, the chapter rail.
2. Chapter 2 tally and pin.
3. Chapter 3 gold track (replaces the boxed steps).
4. Chapter 4 client file on ivory, with score-group tags.
5. Chapter 5 guardrail lines, chapter 6 close.
6. Phone pass, Motion off pass, tests, screenshots at 1440 / 768 / 390.

No new Higgsfield spend is needed; every new element is built in HTML and CSS from the existing palette.
