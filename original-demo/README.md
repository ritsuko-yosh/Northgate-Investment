# Equity Retention Console: front-end handoff

A class prototype (course A2, Option 5). Everything here is synthetic. "Northgate Investments" is a made-up firm, and none of the clients are real people.

Live version: https://claude.ai/artifact/9b7e7HGtSeMyhByz6PDFET

## Files
| File | What it is |
|---|---|
| index.html | The whole app: HTML, CSS and JavaScript in one file, with no build step |
| data.json | All the data the page shows (see "Data shape" below) |
| logo.png | Made-up firm logo |
| rm_avatar.jpg, rm_RM061.jpg, rm_RM017.jpg, rm_RM051.jpg | Photos for the 4 demo managers (Pablo Spencer, Jun Hussain, Nikhil Bailey, Pooja Lawson) |
| CLAUDE.md | The team's rules for the agent. The design must follow them. |

## Open it locally
The page loads `data.json` with `fetch`, so double-clicking index.html will not work (browsers block it). Start a small local server in this folder instead:

    python3 -m http.server 8000

Then open http://localhost:8000.

The icons load from unpkg.com (lucide@0.460.0), so you need an internet connection to see them.

## What only works inside Claude
- **Live chatbot.** The Assistant panel calls Claude through the Claude artifact runtime (`window.claude.use("sample")`). Opened locally, it falls back to scripted answers that still cite fields and refuse advice.
- **"Sync with agent".** This reads drafts from the team's n8n workflow, and Approve sends through it. It uses the viewer's n8n connector in Claude (`window.claude.use("mcp")`). Opened locally, the button does not appear, and approving only changes the status on screen.

If you rebuild in another tool (React, Lovable and so on), keep these two calls behind an "if available" check so the page still works without them.

## Rules the design must keep
1. **AI disclosure.** The assistant says it is an AI and that this is not financial advice, once at the start of every session.
2. **A person approves every send.** Each email needs the "I have read this reply" tick, then Approve. After that there is an 8-second undo before anything is sent. Edit and Reject (with a reason) must stay. Nothing is ever sent automatically.
3. **Escalations are locked.** Tax, rollover, estate, insider/blackout, expiring awards, complaints and "human first" cases show a locked page. There is no draft and no product offer, and the case is handled by a licensed advisor or a person.
4. **Each manager sees only their own book.** The signed-in manager sees only their own clients, everywhere: counts, lists, cases, approvals and the chatbot. The manager switcher is for the demo only.
5. **Show the reasons and the evidence.** Each client page shows why they may leave (points from the data) and the client's own words, with a link to the full conversation.
6. **Keep an audit trail.** Every action goes to Action history.
7. **Synthetic data and a fictional firm.** Use no real company names, logos or branding (no Fidelity or Salesforce marks). Say "class prototype, synthetic data" wherever it is presented.
8. **Clients who are transferring.** If a client has said they are moving their shares, product offers are disabled, so we respect the decision.
9. **Call tasks.** Clients who prefer a phone call get a call script and a "Log call done" button, never an email.

## Data shape (data.json)
- `clients`: the 44 clients on today's list. Key fields:
  - Ranking: rank, score, A_points, B_points, C_points, reasons[] (field, label, points)
  - Ownership: assigned_rm_id, rm_name
  - Value and dates: transferable_value_usd, next_key_date, next_key_date_type, days_to_next_key_date
  - Draft: channel (email or phone), language, subject, draft, second_check, second_check_notes, needs_confirmation
  - Products: has_products, missing_products, conversation_ideas_for_rm
  - Messages: messages[] (id, thread, ts, dir, who, channel, subject, body) and evidence[] (a quote for each reason)
- `rms`: the 4 demo managers. Each has rm_id, rm_name, book[] (one row per client: [client_id, name, queue, queue_reason, score, value, next_key_date, on_today_list]), queue_counts and cases[] (escalations and human-review cases, with quotes).
- `queue_counts`, `queue_reasons`, `escalations`, `as_of`: firm-wide totals, kept for reference.

## Screens today
- **Home:** agent run summary (each count is clickable), priority list with a status filter and a "Deadline in 30 days" filter, clients by queue (clickable), latest escalations.
- **Clients:** the priority table.
- **Client page:** the same layout from every entry point. The score, reasons, the client's words and products are on the left. The ready-to-send reply, inside the existing conversation, is on the right. Previous and Next buttons move between clients, and the page moves on by itself after each decision.
- **Approvals:** drafts by status. "Review one by one" walks through them.
- **Cases:** escalations with a reason filter.
- **Action history:** audit log, agent log and assistant log.
