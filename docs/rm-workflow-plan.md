# Making a relationship manager's day easier: findings and plan

## What the research says

- **Preparing for a meeting means stitching data together.** Client information sits across core systems, the CRM, spreadsheets and email, and bankers spend hours compiling it for a single meeting. ([Backbase](https://www.backbase.com/blog/rm-productivity-crisis))
- **Follow-up is the most neglected task.** After a client conversation the RM is expected to log notes, update the record, note action items and draft follow-ups, and it is often done from memory at the end of the day. ([Backbase](https://www.backbase.com/blog/what-does-70-of-rm-time-really-look-like))
- **The time at stake is large.** PwC estimates redesigned workflows could give advisers back 10 to 15 hours a week now spent on meeting prep, notes and follow-up admin (cited by [ITWeb](https://www.itweb.co.za/article/financial-advisers-need-crm-to-do-more-than-store-client-details/lLn14MmQzNZMJ6Aa)). Vendor claims are in the same range (about an hour saved per meeting with prep help, [Salesforce](https://www.salesforce.com/financial-services/wealth-management-var1/)); treat those as vendor figures.
- **Departing employees run on hard deadlines.** ISOs generally must be exercised within three months of leaving to keep their tax treatment, and the clock starts at the separation date, not the notice date; unvested RSUs are usually forfeited at departure. ([Carta](https://carta.com/learn/equity/leaving-company/post-termination-exercise-period/), [Carta](https://carta.com/learn/equity/leaving-company/))
- **Staying in touch converts former participants.** Advisers who keep in contact after someone leaves can win them as wealth clients later. ([ADP](https://www.adp.com/resources/articles-and-insights/articles/r/retirement-planning-and-wealth-management))

## What NorthGate already does

Ranked list with evidence, drafts with approve / edit / reject / escalate / undo, translation, Ask NorthGate, cases, monthly report, timeline, previous/next through a list.

## The gaps, ranked by time saved

| # | Gap | What to build | Data it uses |
|---|---|---|---|
| 1 | Prep takes the longest | **Call prep sheet**: one printable page per client: who, best time, language, why now (top reasons with the client's own words), key date, what they hold with us, conversation notes, what not to say, last call and open follow-up | Existing fields only |
| 2 | Follow-up is forgotten | **Log a call with an outcome** (reached: staying / still deciding / moving, voicemail, no answer, asked not to be contacted), a note and a follow-up date in one step | New, recorded by the RM |
| 3 | Nothing reminds you | **Follow-ups on the Overview**: overdue, today, this week, each one click from the client | New |
| 4 | Work lives in your calendar | **Add follow-ups and key dates to your calendar** (.ics file). Events carry the client ID only, never a name, so client data doesn't leak into an outside calendar | New + key dates |
| 5 | Context gets lost between calls | **Private notes** on each client, shown on the client page and the prep sheet | New |
| 6 | Report should reflect real work | The monthly report counts logged calls as **Contacted**, and "asked not to be contacted" as **Not contactable here** | New |

Rules kept: the AI still never sends anything; balances still never rank anyone; notes and outcomes are written by the RM, stay in their own book, and are not sent to the AI models; auditors can read but not change them.

## Later (not built in this pass)

- **AI meeting summary**: paste rough notes after a call, the assistant suggests the outcome, next step and follow-up date, the RM confirms. Needs care: notes are client data going to a model.
- **Morning digest through n8n**: an internal email to the RM with today's follow-ups and drafts waiting (to the RM, never to a client).
- **Option-exercise deadlines**: a post-termination countdown for each grant. The synthetic data has no grant records, so this waits for real data rather than being invented.
- **Review mode for drafts**: approve, edit or reject waiting drafts one after another with the keyboard.
- **Hand-off note to the licensed advisor** when escalating, so the client never repeats themselves.
- **Approved snippets library**: compliance-approved sentences for common questions.
