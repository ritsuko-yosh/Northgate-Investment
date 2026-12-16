// The client portal (demo client sign-in). The client sees only their own account: holdings, key dates, products,
// their messages and RM, the Transfer page and free guides. Each part shows only what the client has.
// On the Transfer page an approved offer appears as a small banner above the form, decided by the six checks in
// code on the server. The Transfer button is never interrupted: it always submits at once. This page never
// receives checks, scores, reasons, expected value or staff notes.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = (n) => (n == null ? '—' : `${n < 0 ? '−' : ''}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const int = (n) => (n == null ? '—' : Number(n).toLocaleString('en-US'));
const day = (d) => (d ? new Date(d.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—');
const DISCLAIMER = 'This is general information for education only and is not financial, tax or legal advice.';

const PAGES = [['accounts', 'Accounts'], ['dates', 'Key dates'], ['messages', 'Messages'], ['transfer', 'Transfer'], ['guides', 'Guides']];
const PRODUCT = {
  stock_plan: ['Stock Plan Services account', 'Holds the shares and cash from your former employer\'s equity plan.'],
  '401k': ['401(k)', 'An employer retirement savings plan.'],
  rollover_ira: ['Rollover IRA', 'An individual retirement account that can receive money from a former employer\'s retirement plan.'],
  roth_ira: ['Roth IRA', 'An individual retirement account funded with money that has already been taxed.'],
  brokerage: ['Brokerage account', 'An everyday account for buying, selling and holding investments.'],
  hsa: ['Health savings account (HSA)', 'Sets money aside for qualified medical costs.'],
  529: ['529 plan', 'Sets money aside for education costs.'],
  cash_mgmt: ['Cash management account', 'For everyday cash, payments and transfers.'],
  credit_card: ['Credit card', 'A card for everyday spending.'],
};
// Free information for every client: general guides only, never advice about the client's own choices.
const GUIDES = [
  ['When plan shares are taxed', [
    'Restricted stock units (RSUs) are generally taxed as ordinary income when they vest. The value at vesting usually becomes your cost basis.',
    'Shares bought through an employee stock purchase plan (ESPP) are taxed when you sell them. How they are taxed depends on whether the sale is a qualifying or a disqualifying disposition.',
    'Selling shares can create a capital gain or loss: the difference between the sale price and your cost basis.',
  ]],
  ['ESPP qualifying dates', [
    'A sale of ESPP shares is a qualifying disposition when it happens at least two years after the offering start date and at least one year after the purchase date.',
    'Each ESPP lot has its own qualifying date. Your Accounts page lists the date for every lot you hold.',
  ]],
  ['Deadlines after leaving an employer', [
    'Vested stock appreciation rights (SARs) and stock options usually have to be exercised within a set window after you leave, often about 90 days. Your plan documents set the exact date.',
    'Awards that had not vested when you left are usually forfeited, unless your plan says otherwise.',
    'Your Key dates page shows the dates on your own plan.',
  ]],
  ['Moving shares to another firm', [
    'There is no legal 60 day deadline to move stock plan shares. The 60 day rule applies to indirect rollovers from 401(k) plans and IRAs. Your real deadlines depend on your plan.',
    'A transfer is usually started by the firm you are moving to. They will ask for your Northgate account number and a recent statement.',
    'Cost basis records for your shares go to the new firm with the transfer. It is still a good idea to keep your own copy.',
  ]],
];

async function api(url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { 'content-type': 'application/json', 'x-requested-with': 'northgate' } });
  if (r.status === 401) { location.replace('/signin/?next=/portal/'); throw new Error('signed out'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Something went wrong.');
  return j;
}
const post = (url, body = {}) => api(url, { method: 'POST', body: JSON.stringify(body) });
function toast(msg) { const t = document.getElementById('toast'); t.textContent = msg; t.hidden = false; setTimeout(() => (t.hidden = true), 5000); }
const screen = document.getElementById('cv-screen');
let ME = null;

function frame(page, inner) {
  screen.innerHTML = `<header class="cv-head"><b>Northgate</b><nav aria-label="Portal">${PAGES.map(([k, n]) => `<a href="#${k}"${k === page ? ' class="on" aria-current="page"' : ''}>${esc(n)}</a>`).join('')}</nav><span class="cv-who">Hi, ${esc(ME.first_name)}</span></header><main class="cv-main" id="pt-main">${inner}</main>`;
}

async function accounts() {
  const a = await api('/api/portal/accounts');
  const s = a.summary || {};
  const tiles = [
    ['Total account value', usd(s.total_usd), s.price_usd ? `${esc(s.employer_name || 'Employer')} shares at ${usd(s.price_usd)}` : ''],
    s.rsu_shares ? ['RSU shares', int(s.rsu_shares), usd(s.rsu_value_usd)] : null,
    s.espp_shares ? ['ESPP shares', int(s.espp_shares), usd(s.espp_value_usd)] : null,
    s.cash_usd ? ['Cash', usd(s.cash_usd), 'available in the account'] : null,
  ].filter(Boolean);
  const lots = a.lots.length ? `<section class="pt-sec"><h2>What you hold</h2><div class="pt-table"><table><thead><tr><th>Award</th><th>Granted or bought</th><th class="num">Shares</th><th class="num">Cost basis per share</th><th class="num">Market value</th><th>ESPP qualifying date</th></tr></thead><tbody>
      ${a.lots.map((l) => `<tr><td>${esc(l.type)}</td><td>${day(l.date)}</td><td class="num">${int(l.shares)}</td><td class="num">${usd(l.cost_basis_per_share_usd)}</td><td class="num">${usd(l.market_value_usd)}</td><td>${l.qualifying_date ? day(l.qualifying_date) : '—'}</td></tr>`).join('')}
      </tbody></table></div><p class="pt-small">Cost basis in total ${usd(s.cost_basis_usd)} · gain not yet realized ${usd(s.unrealized_gain_usd)}</p></section>` : '';
  const accts = a.accounts.length ? `<section class="pt-sec"><h2>Your accounts with us</h2><ul class="pt-list">${a.accounts.map((x) => `<li><b>${esc(x.product_name)}</b><span>Opened ${day(x.open_date)}</span><span class="num">${usd(x.balance_usd)}</span></li>`).join('')}</ul></section>` : '';
  const acts = a.activity.length ? `<section class="pt-sec"><h2>Recent activity</h2><ul class="pt-list">${a.activity.slice(0, 8).map((x) => `<li><span>${day(x.date)}</span><b>${esc(x.text)}</b></li>`).join('')}</ul></section>` : '';
  const p = a.products || { has: [], not_held: [] };
  const prod = (k) => { const [n, d] = PRODUCT[k] || [k.replace(/_/g, ' '), '']; return `<li><b>${esc(n)}</b><span>${esc(d)}</span></li>`; };
  const products = `<section class="pt-sec"><h2>Products</h2><div class="pt-two"><div><h3>You have</h3><ul class="pt-plain">${p.has.map(prod).join('')}</ul></div>
      ${p.not_held.length ? `<div><h3>You don't have</h3><ul class="pt-plain">${p.not_held.map(prod).join('')}</ul></div>` : ''}</div><p class="pt-small">Plain descriptions for your information. Your relationship manager can answer questions about any of them.</p></section>`;
  frame('accounts', `<h1>Your accounts</h1><div class="pt-tiles">${tiles.map(([k, v, sub]) => `<div><span>${esc(k)}</span><b>${v}</b><small>${sub}</small></div>`).join('')}</div>${accts}${lots}${acts}${products}`);
}

async function dates() {
  const d = await api('/api/portal/dates');
  frame('dates', `<h1>Key dates</h1><p class="pt-lead">Dates on your own plan. Your plan documents are the final word.</p>
    ${d.key_dates.length ? `<ul class="pt-dates">${d.key_dates.map((x) => `<li><b>${day(x.date)}</b><span>${esc(x.what)}</span></li>`).join('')}</ul>` : '<p>No upcoming dates on your plan.</p>'}
    <p class="pt-small">See Guides for what these dates mean. ${esc(DISCLAIMER)}</p>`);
}

async function messages() {
  const m = await api('/api/portal/messages');
  const list = [...m.messages].reverse();
  frame('messages', `<h1>Messages</h1>
    ${m.rm?.name ? `<section class="pt-rm"><span>Your relationship manager</span><b>${esc(m.rm.name)}</b>${m.rm.phone ? `<a href="tel:${esc(m.rm.phone.replace(/[^\d+]/g, ''))}">${esc(m.rm.phone)}</a>` : ''}</section>` : ''}
    ${list.length ? `<ol class="pt-msgs">${list.map((x) => `<li class="${x.dir === 'inbound' ? 'me' : 'us'}"><span>${esc(x.dir === 'inbound' ? 'You' : x.who)} · ${esc(x.channel)} · ${day(x.ts)}</span>${x.subject ? `<b>${esc(x.subject)}</b>` : ''}<p>${esc(x.body)}</p></li>`).join('')}</ol>` : '<p>No messages yet.</p>'}`);
}

function guides() {
  frame('guides', `<h1>Guides</h1><p class="pt-lead">Free information about taxes and deadlines, for every client.</p>
    <div class="pt-guides">${GUIDES.map(([h, ps]) => `<section><h2>${esc(h)}</h2>${ps.map((x) => `<p>${esc(x)}</p>`).join('')}</section>`).join('')}</div>
    <p class="pt-small">${esc(DISCLAIMER)} A tax professional can help with your own situation.</p>`);
}

// The banner sits under the page title and above the fields: the page is plainly the Transfer page first.
const FORM = (note = '') => `<form class="cv-form" id="cv-form" novalidate><h1>Transfer shares to another firm</h1><p>Move shares from your Northgate stock plan account to an account at another firm.</p>
  ${note}<div class="cv-fields"><label>Receiving firm<input type="text" placeholder="Name of the other firm" disabled></label>
  <label>Account number at the other firm<input type="text" placeholder="••••••" disabled></label>
  <label>Shares to move<select disabled><option>All shares</option></select></label></div>
  <button class="cv-go" type="submit">Transfer</button></form>`;
const DONE = '<div class="cv-done" role="status"><b aria-hidden="true">✓</b><h1>Your transfer has started.</h1><p>You can follow it under Recent activity on your Accounts page.</p></div>';
// The approved note as a banner: the matched product on a dark stub, the note word for word, two equal buttons.
function noteBox(id, h, title, product, lines, btns, lang) {
  return `<aside class="pt-note${product ? '' : ' no-prod'}" id="${id}" aria-labelledby="${id}-t" lang="${esc(lang)}"><${h} class="pt-nt" id="${id}-t">${esc(title)}</${h}>
    ${product ? `<p class="pt-prod">${esc(product)}</p>` : ''}<div class="pt-nb">${lines.map((l, i) => `<p${lines.length > 1 && i === lines.length - 1 ? ' class="pt-fine"' : ''}>${esc(l)}</p>`).join('')}</div>
    <div class="cv-btns">${btns.map(([k, n]) => `<button class="cv-b" type="button" data-cv="${k}">${esc(n)}</button>`).join('')}</div></aside>`;
}
let NOTE = null;
function banner(note) {
  const [title, ...rest] = note.text.split('\n');
  return noteBox('pt-note', 'h2', title, note.product, rest, [['continue', note.buttons[0]], ['learn_more', note.buttons[1]]], note.language);
}
async function transfer() {
  ME = await api('/api/portal');
  if (ME.continued) return frame('transfer', DONE);
  // Ask first, then paint the banner and the form together, so nothing moves under the client's finger.
  // If the check fails for any reason, the form shows on its own: the note never holds up a transfer.
  let r = { show: false };
  try { r = await post('/api/portal/open'); } catch { /* form only */ }
  if (location.hash.replace('#', '') !== 'transfer') return;
  NOTE = r.show ? r.note : null;
  frame('transfer', FORM(NOTE ? banner(NOTE) : ''));
}

screen.addEventListener('submit', async (e) => {
  e.preventDefault();
  try { await post('/api/portal/event', { event: 'submit' }); ME.continued = true; frame('transfer', DONE); } catch (x) { toast(x.message); }
});
screen.addEventListener('click', async (e) => {
  const k = e.target.closest('[data-cv]')?.dataset.cv; if (!k) return;
  const note = document.getElementById('pt-note');
  try {
    if (k === 'ok') { note?.remove(); return; }
    await post('/api/portal/event', { event: k });
    if (k === 'learn_more') {
      note.outerHTML = noteBox('pt-note', 'h2', 'Thank you', NOTE?.product, ['A Northgate advisor will reach out to explain the options. Your transfer is not changed or delayed.'], [['ok', 'OK']], 'en');
      document.querySelector('#pt-note .cv-b').focus(); return;
    }
    note?.remove();
    document.querySelector('.cv-go')?.focus();
  } catch (x) { toast(x.message); }
});

async function route() {
  const page = location.hash.replace('#', '') || 'accounts';
  try {
    if (page === 'dates') await dates();
    else if (page === 'messages') await messages();
    else if (page === 'transfer') await transfer();
    else if (page === 'guides') guides();
    else await accounts();
    document.title = `${(PAGES.find(([k]) => k === page) || PAGES[0])[1]} · Northgate client portal (demo)`;
  } catch (x) { if (x.message !== 'signed out') toast(x.message); }
}
window.addEventListener('hashchange', route);
document.getElementById('pt-out').addEventListener('click', async () => { try { await post('/api/auth/signout'); } finally { location.replace('/signin/'); } });

api('/api/me').then(async (me) => {
  if (me.user.role !== 'client') return location.replace('/app/');
  ME = await api('/api/portal');
  return route();
}).catch((x) => { if (x.message !== 'signed out') toast(x.message); });
