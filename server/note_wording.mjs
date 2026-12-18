// NorthGate's own wording for the in-app note on the client's Transfer page.
//
// THIS TEXT IS OURS. The advisor note was written by Ray (Suggestion pt3, 16 Dec 2026); the brokerage account note was
// added on 17 Dec 2026 at Ray's request so the product offer reads like the advice offer. Both on purpose differ from the note text in
// the teammate's Outputs/in_app_notes.csv, which still arrives untouched in server/data/offers.json. Nothing in that
// zip or its derived files is edited: where a product has an entry here, the server shows this wording in English
// instead, and falls back to the teammate's text for every other product, for Spanish, and when a client's share
// counts are unknown. The six checks that decide WHETHER a note shows are not changed by this file.
//
// Placeholders are filled from the client's own records: first name and share counts with thousands separators.
// A share type the client does not hold is left out, so the note never shows a zero.
const WORDING = {
  NG_CONCENTRATED_STOCK_PLAN: {
    title: 'A private advisor, just for you',
    heading: 'Before you go, {first_name}',
    holdings: "Most of what you hold with us, {shares}, is in one company's stock.",
    offer: "We'd like to offer you a private Northgate advisor who can build a plan with you to diversify in stages, at your pace.",
    choice: 'The choice is yours. This note does not change or delay your transfer.',
    // Equal buttons, Continue transfer first: continuing must stay as easy as the offer.
    buttons: ['Continue transfer', 'Meet my advisor'],
  },
  // The product offer: a personal brokerage account. It says what the plan's own note says (the shares can stay with
  // us in an account in the client's name; the relationship manager explains) and promises nothing more: no price,
  // no deadline, no advice. No licence is needed, so the second button is "Learn more", not an advisor.
  NG_BROKERAGE: {
    title: 'An account in your own name',
    heading: 'Before you go, {first_name}',
    holdings: 'You hold {shares} with us in your stock plan account.',
    offer: "If you'd like to keep them with us, we can move them into a personal Northgate brokerage account in your own name. Your relationship manager can explain how it works.",
    choice: 'The choice is yours. This note does not change or delay your transfer.',
    buttons: ['Continue transfer', 'Learn more'],
  },
};

const count = (n) => Math.round(n).toLocaleString('en-US');

export function composeNote(productId, { first_name, rsu = 0, espp = 0 }, disclaimer) {
  const w = WORDING[productId];
  const name = String(first_name || '').trim();
  const held = [rsu > 0 ? `${count(rsu)} RSU shares` : null, espp > 0 ? `${count(espp)} ESPP shares` : null].filter(Boolean);
  if (!w || !name || !held.length) return null;
  return {
    title: w.title,
    text: [w.heading.replace('{first_name}', name), w.holdings.replace('{shares}', held.join(' and ')), w.offer, w.choice, disclaimer].join('\n'),
    buttons: [...w.buttons],
  };
}
