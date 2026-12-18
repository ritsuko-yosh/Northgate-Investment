// Reading notes for the grader. Sent only to a session opened with the grader passcode (see /api/me in server.mjs),
// so a normal user's pages are exactly as before. Plain words, no secrets, no client figures: they explain what
// each number on a page means and how the two demo clients differ.
//
// Why they exist (professor's feedback, Dec 2026): the offer was not a product a client can hold, and the offer
// page puts the risk score, the expected value and the approval on one screen. Two demo clients now show both
// kinds of offer, and these notes say which number answers which question.

// What each demo person shows, for the fold-out guide in the grader bar.
export const GRADER_GUIDE = [
  { role: 'manager', who: 'Pablo, Jun, Nikhil, Pooja or Pamela', what: 'The main workspace. A ranked list of former employees who may move their shares, why each one is on it, a drafted email or call script to approve, edit, reject or escalate, follow-ups, the monthly report and Ask NorthGate.' },
  { role: 'advisor', who: 'Avery Brooks', what: 'Referrals from the relationship managers and the Offers page. Approving Vikram Cook\'s offer here is what makes the note appear on his Transfer page.' },
  { role: 'auditor', who: 'Rowan Ellis', what: 'Read-only oversight: every book, every case and the full audit log of who did what and when. Nothing can be approved or changed.' },
  { role: 'admin', who: 'Casey Morgan', what: 'Users and integrations, AI connections (the firm\'s own Claude, ChatGPT or Gemini key) and the admin log. No client data, on purpose.' },
  { role: 'client', user: 'vikram.cook', who: 'Vikram Cook', what: 'Client portal with an advice offer: planning with a private Northgate advisor. It is a service, not an account. Only a licensed advisor may approve it, so sign in as Avery Brooks and approve it first, then open his Transfer page.' },
  { role: 'client', user: 'lorena.vargas', who: 'Lorena Vargas', what: 'Client portal with a product offer: a personal Northgate brokerage account, a real account she can open and hold. Her own relationship manager approves it, so sign in as Nikhil Bailey and approve it first, then open her Transfer page.' },
];

// The difference between the two demo clients, in one paragraph. Shown in the grader bar and above the offers table.
export const TWO_OFFERS = 'Two kinds of offer are shown on purpose. Lorena Vargas is offered a product: a personal brokerage account, which needs no licence, so her relationship manager Nikhil Bailey approves it. Vikram Cook is offered advice: planning with a private advisor, which only a licensed advisor (Avery Brooks) may approve. Either note reaches the client\'s Transfer page only after that approval.';

export const KIND = {
  product: { tag: 'Product', line: 'This offer is a product: an account the client can open and hold. It needs no licence, so the client\'s own relationship manager approves it.' },
  advice: { tag: 'Advice', line: 'This offer is advice: a planning service from an advisor, not an account. Only a licensed advisor (Series 7 or 66) may approve it.' },
};
// A few accounts (a Rollover IRA) are products that still need a licensed approver. The line says so.
export const kindLine = (kind, approver) => (kind === 'product' && approver === 'advisor'
  ? 'This offer is a product: an account the client can open and hold. This one touches tax rules, so a licensed advisor (Series 7 or 66) approves it.'
  : KIND[kind]?.line || null);

// Page notes: a title and [term, meaning] pairs. The page keeps its layout; the note is one box added on top.
const NOTES = {
  list: {
    title: 'How to read the priority list',
    items: [
      ['Rank', 'The order to work in. #1 is the client most at risk of moving their shares away.'],
      ['Points', 'The risk score, from 0 to 100. Python adds it up; the AI plays no part. 59 or more puts a client on this month\'s list (44 clients). Points are not a probability.'],
      ['Three small bars', 'Where the points come from: Intent, what the client said (up to 40); Behavior, what they did (up to 40); Relationship, contact with us (up to 20).'],
      ['Status', 'Where the outreach stands: a draft waiting for approval, held, contacted, or escalated to a person.'],
      ['Not on this page', 'The account balance is never scored. Expected value is not here either: it belongs to the product offer, not to the risk score.'],
    ],
  },
  client: {
    title: 'How to read this client page',
    items: [
      ['Two different numbers', 'Points answer "who do we contact first?" Expected value answers "is this offer worth making?" They are worked out separately, and neither feeds the other.'],
      ['1 · Why this client is on the list', 'The risk score. Each line is one reason, the points it adds and the exact message it came from. Intent up to 40, Behavior up to 40, Relationship up to 20.'],
      ['2 · Draft', 'The email or call script the AI wrote. The relationship manager approves, edits, rejects or escalates it; nothing is sent without a person. The second check is an automatic check of the wording.'],
      ['3 · Product offer', 'What NorthGate would offer, its expected value (staff only) and who must approve it. The client sees nothing until it is approved.'],
      ['4 · Work log and timeline', 'Calls, follow-ups and the audit record of every action on this client.'],
    ],
  },
  offers: {
    title: 'How to read the offers table',
    items: [
      ['Rank', 'The client\'s place on the priority list, by risk score. It is not a ranking of the offers.'],
      ['Product', 'The one offer the plan chose for this client. The tag shows its kind: Product is an account the client can open; Advice is a service from an advisor.'],
      ['EV / yr', 'Expected value: the estimated dollars NorthGate keeps in one year by making this offer, after its cost. For staff only; no client ever sees it.'],
      ['Approver', 'Advice, and accounts that touch tax rules, need a licensed advisor (Series 7 or 66). Plain accounts are approved by the client\'s relationship manager.'],
      ['Status', 'Waiting, approved or rejected. Nothing is shown to the client before approval.'],
    ],
  },
  offer: {
    title: 'How to read this offer',
    items: [
      ['Expected value', 'Assets that stay × revenue rate × lift, minus the cost of the offer and of staff time, for one year. An estimate for staff; the client never sees it.'],
      ['Lift', 'How many more clients out of 100 stay because of the offer. "Pilot" was measured in the September 2026 pilot; "assumption" is a planning guess still to be tested.'],
      ['Break-even', 'The lift at which the offer only pays for itself. An offer is worth making when its lift is above break-even.'],
      ['Second check', 'An automatic check of the note\'s wording before a person approves it: no urgency, no links, no dollar figures, and Continue transfer always as visible as the offer.'],
      ['Holdout group', 'Clients who get no offer on purpose, so results can be compared later. This month nobody is in it.'],
    ],
  },
};

// Notes for one signed-in person. Only roles that open those pages get them; the admin sees no client pages.
export function notesFor(role) {
  if (role === 'manager' || role === 'auditor') return { list: NOTES.list, client: NOTES.client, offers: NOTES.offers, offer: NOTES.offer };
  if (role === 'advisor') return { offers: NOTES.offers, offer: NOTES.offer };
  return {};
}
