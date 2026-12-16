# Plan: Suggestions pt2 and the product-offer add-on

Date: 2026-12-15. Sources: `PDF document.pdf` ("Suggestions pt2") and `Dominic-20261215T214315Z-1-001.zip` (Dominic's offer outputs, v4).
Synthetic data only. Nothing here changes the score, the rank, the 44 drafts or the trap check.

## What I checked first

| Point in the PDF | What the site does today |
| --- | --- |
| Rank column | There is no rank column. `data.json` already has each top-list client's rank, so this needs no new data. |
| Auditor sees all 44 | The auditor sees the 4 demo RMs' books, and only **12 of the 44** top-list clients are in them. The other 32 belong to 24 other RMs. `data.json` already has full records for all 44. |
| "Whole book" filter | The auditor's list filter says "Whole book", but it covers only the 4 demo books. |
| Advisor can't open a referral | True. On Referrals the client ID is plain text, and there is no case page for the advisor. |
| Blackout insider → compliance | Blackout cases go to the licensed advisor only. There is no compliance route. |
| 247 days waiting | Waiting is counted from the client's message date to the Dec 11 snapshot. Old messages give large numbers. |
| Email signatures in quotes | "Sent from my Galaxy", "Get Outlook for iOS" and cut-off signatures ("Sent from my i") appear in case quotes. |
| Holdings and key dates for referred clients | `client_holdings.csv` covers 73 of the 74 referred clients. Grant dates and the full message history are in the full dataset (`grants.xlsx`, `communications.xlsx`). |
| Offers in the 4 demo books | Luis Hernandez (C107820, Pablo) gets staged diversification and needs a Series 7/66 advisor. Pablo has 2 offers, Nikhil 3, Jun 1, Pooja 0. Pooja's 3 top clients are all INFO_ONLY, which matches the PDF. |
| Jessica Foster (C121987) | NONE_HUMAN_REVIEW in `offer_plan.csv`, but her draft in `data.json` still offers a report. |
| NG.json | **Not in the upload.** The local copy is `n8n-v2/Opt5 Dashboard Decision v2.json`. |

## Phase 1: quick fixes to what exists

Small, low risk, no new data files.

1. **Rank column first** on Clients, from each client's real rank. Clients who aren't on the top list show "—". Also add it to the Overview priority list.
2. **Auditor sees all 44 top-list clients.** Add the 32 off-book top clients to the auditor's view, read-only, with an RM column and an RM filter. Managers still see only their own book.
3. **Rename the filter.** The auditor sees "Demo books"; a manager sees "My book".
4. **Blackout insider also goes to compliance.** These cases get a second route, "Compliance", with its own label on Cases and Referrals and an audit entry.
5. **Waiting times.** Count waiting from the referral date (the Dec 11 run), not the message date. Show the message's age separately, and for expiring SARs show "expires in N days" when the date is known. The Cases page text says which date each number uses.
6. **Strip email signatures from quotes**, server-side: "Sent from my …", "Get Outlook for iOS", and signatures cut off mid-word. The stored message stays unchanged; only the displayed quote is trimmed.
7. **Jessica Foster (C121987):** lock her to human review, with no offer in her script or draft.

## Phase 2: the licensed advisor's case page

1. Clicking a referral opens `#referral/<id>`. The server checks that the client was referred to this advisor; anyone else gets a 404.
2. The page shows:
   - Holdings and key dates: RSUs, ESPP, SARs and their expiry dates.
   - The full message history, with signatures trimmed.
   - Why the case was referred: the reason, the quote and the route.
3. Outcome buttons: "Called client", "Resolved", "Sent to compliance", plus a notes box. Every action goes to the audit log.
4. The limits stay: no AI drafts, no product offers, the assistant is off, and only referred clients are shown.
5. A build step adds a slim record for each referred client (holdings, grants, messages) to the server-side data. It never goes under `public/`. Where data is missing, the page says "I do not have that data."

## Phase 3: product offers on the staff side

1. **Load the offer files on the server only.** A build script turns these four files into `server/data/offers.json`:
   - `offer_plan.csv`
   - `offer_ev.csv`
   - `in_app_notes.csv`
   - `products.csv`

   It also adds the evidence quotes from `reason_tags.csv`. A test checks that the file is never served publicly.
2. **Product card on each client page (RM):**
   - The product name, its expected value per year (staff only, marked ASSUMPTION), and the reason with the client's own quote.
   - Whether a licensed advisor has to approve it.
   - `chosen_offer_id` decides what shows: `OFF_…` shows the offer, `INFO_ONLY` shows "No product offer", `NONE_HUMAN_REVIEW` shows "Human review first".
3. **Plain-words reason** from the `why` column: "not worth the cost", "doesn't qualify", "no reason found", or "escalated to a licensed advisor because of a rollover".
4. **"Why this product" view:** every offer considered, with EV in green (worth offering) or red (not worth it). The chosen offer, the highest positive one, is marked.
5. **Approval queue:**
   - The advisor approves the 15 offers that need Series 7/66.
   - The RM approves the 4 that need no licensed rep.
   - The server checks the role on every approval, and a rejection needs a reason.

## Phase 4: client app simulation

1. **A "Client view" demo page**, reached from a client page, shows that client's Transfer page.
2. **Tapping Transfer** asks the server whether to show the in-app note. The server returns the note only when all six conditions are true, each checked in code:
   - `chosen_offer_id` starts with `OFF_`.
   - The note is approved.
   - The second check is PASS.
   - The client isn't escalated.
   - The client isn't in the holdout group.
   - The client hasn't chosen to continue the transfer.
3. **The pop-up:**
   - It uses the approved note text. The demo shows English; a switch shows the client's own language (Luis gets Spanish), built from the same approved sentences.
   - "Continue transfer" and "Learn more" are the same size and style.
   - It never shows EV, dollar figures or links.
4. **Every event is logged:** pop-up shown, accept, dismiss and transfer continued. After the client continues the transfer, offers stay hidden.
5. **Holdout:** read from `offer_plan.csv` (0 this month), with a demo switch so the hidden state can be shown.

## Phase 5: notifications

1. **A bell in the app** for the RM and the advisor. It alerts when:
   - An offer is waiting for approval.
   - A client taps Transfer.
   - A client accepts an offer.
2. **Alerts carry client IDs only.** Optionally they're also sent through n8n to the test inbox; delivery stays off in the preview.

## Phase 6: n8n workflows (live changes, each needs your OK)

1. **Start from the current v2 Dashboard Decision.** Either you attach NG.json, or I read the live workflow through the n8n connector. I compare it with the local v2 and never overwrite it with an older version.
2. **Add approve and reject actions for the pop-up note**, using the same secret header and claim lock as the draft decisions.
3. **New webhook for client app events** (shown, accepted, dismissed, transfer continued). It writes to the Opt5 Offers table and the audit log.
4. **Add a `holdout` column to the Opt5 Offers table.** From next month, clients in holdout get no offer and no pop-up.
5. **The monthly run** loads the offer files into the Offers table and skips human-review clients.
6. **Rules that stay:**
   - Keys live only in n8n credentials and Render settings.
   - Code decides, not AI.
   - Email goes only to the test inbox.

## Phase 7: tests (added in each phase, run before each commit)

Each item below gets a test:

- The offer file and referral data are never served publicly.
- Each of the six pop-up conditions blocks the pop-up on its own.
- No EV or dollar figure reaches the client view.
- An advisor can't open a client who wasn't referred to them.
- A rejection without a reason is refused.
- An RM can't approve a Series 7/66 offer.
- The auditor sees 44 top clients.
- Signatures are stripped from quotes.
- Blackout cases also reach compliance.
- C121987 has no offer.

## Improvements of my own

- **Auditor:** an RM column and an RM filter on Clients and Cases, so 28 RMs stay readable.
- **Assumption labels:** EV figures carry an "ASSUMPTION" tag and link to the method, because most lift values are assumptions.
- **Flag the lift label** for the data owner. In the "why" view, `lift_source` reads "holdout minus offered", which may be reversed.
- **A demo script page** (`docs/demo-script.md`) for the presentation:
  1. Demo client: Vikram Cook (C123457, rank 2, 73 points, RM Pamela Montgomery, RM014), English-speaking, email queue, not escalated, not in the holdout, offered concentrated stock planning with a Northgate advisor (+$97.81 a year expected value). The highest-ranked English client with a product offer; Luis (rank 1, +$106) is the alternative with a Spanish note. Pamela and Vikram have their own demo sign-ins; Vikram's opens the client portal, never the workspace.
  2. Pamela opens Vikram's offer on Offers: it needs a Series 7/66 advisor, so she cannot approve it.
  3. Avery approves it on Offer approvals.
  4. Sign in as Vikram: on the Transfer page he clicks Transfer, the note appears, and he continues.
  5. Sign in as Pamela: Client view shows his clicks, and the audit log shows each step.
  Alternatives: Caleb Kelly (C112988, rank 15, Nikhil) for an offer the RM approves; Luis Hernandez (C107820, rank 1) shows the note in English with a switch to Spanish.
  6. Client view is only for clients with a product offer: a chosen product with a positive expected value. Clients with no offer (not worth it or not relevant) or with human review first have no Client view.
- **A Referrals summary strip** for the advisor: open, urgent, sent to compliance and resolved this month.

## Open questions

1. **NG.json** was mentioned but isn't in the upload. Attach it, or should I read the live workflow from n8n?
2. **Advisor approval scope.** Today Avery covers only Pablo's and Jun's referrals, so the advisor queue would hold just 1 licensed offer (Luis). Should Avery also approve offers for Nikhil's clients, which adds 1 more (C107990)?
3. **Waiting times.** Is the referral date (Dec 11 run) the right start date, or do you prefer another?

## Order and size

| Phase | Size | Depends on |
| --- | --- | --- |
| 1 Quick fixes | small | nothing |
| 2 Advisor case page | medium | build step for referral data |
| 3 Offers, staff side | medium | offers build step |
| 4 Client app simulation | medium | phase 3 |
| 5 Notifications | small | phases 3–4 |
| 6 n8n | medium | NG.json, your OK for live changes |
| 7 Tests | throughout | — |

Each phase ends with the test run, a check in the browser on the temporary server (no real MFA email), and a commit only when you approve it.
