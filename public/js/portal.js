// The client portal (demo client sign-in). The client sees only their own account: holdings, key dates, products,
// their messages and RM, the Transfer page and free guides. Each part shows only what the client has.
// On the Transfer page an approved offer appears as a small banner above the form, decided by the six checks in
// code on the server. The Transfer button is never interrupted: it always submits at once. This page never
// receives checks, scores, reasons, expected value or staff notes.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = (n) => (n == null ? '—' : `${n < 0 ? '−' : ''}$${Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
const int = (n) => (n == null ? '—' : Number(n).toLocaleString('en-US'));
const day = (d) => (d ? new Date(d.slice(0, 10) + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—');
// An item with a full time shows the client's own local date; plain dates are shown as they are.
const when = (x) => (x.ts ? new Date(x.ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : day(x.date));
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
let NOTE = null;
let RM = null; // the client's own relationship manager, as shown on the Transfer page
const pct = (n, t) => (t ? Math.round((n / t) * 100) : 0);
const daysBetween = (a, b) => Math.round((new Date(b.slice(0, 10) + 'T12:00:00') - new Date(a.slice(0, 10) + 'T12:00:00')) / 864e5);
const motionOn = () => !document.documentElement.classList.contains('rm');

// Every page: the portal bar, a dark band with the page title, then the page. Parts rise in one after another.
const greet = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
// One picture per page, from the same set as the RM workspace. Decorative, so alt="".
const ART = { accounts: ['equity-review', 'wide'], dates: ['key-dates', ''], messages: ['advisor', ''], transfer: ['transfer', ''], guides: ['portfolio', ''], done: ['approval', ''] };
function frame(page, band, body, artKey = page) {
  const [art, shape] = ART[artKey] || [];
  screen.innerHTML = `<header class="cv-head"><b>Northgate</b><nav aria-label="Portal">${PAGES.map(([k, n]) => `<a href="#${k}"${k === page ? ' class="on" aria-current="page"' : ''}>${esc(n)}</a>`).join('')}</nav><span class="cv-who">Hi, ${esc(ME.first_name)}</span></header>
    <section class="pt-band pt-band-${page}"><div class="pt-wrap${art ? ' pt-has-art' : ''}"><div class="pt-bandtext">${band}</div>${art ? `<span class="pt-art ${shape}"><img src="/assets/art/${art}.webp" alt="" width="${shape ? 360 : 240}" height="240"></span>` : ''}</div></section><main class="cv-main" id="pt-main">${body}</main>`;
  screen.querySelectorAll('[data-rise]').forEach((el, i) => el.style.setProperty('--i', Math.min(i, 8)));
  screen.querySelectorAll('[data-w]').forEach((el) => el.style.setProperty('--w', `${el.dataset.w}%`));
  screen.querySelectorAll('[data-count]').forEach(countUp);
  window.scrollTo(0, 0);
}
function countUp(el) {
  const end = Number(el.dataset.count);
  if (!motionOn() || !Number.isFinite(end)) return;
  const t0 = performance.now(), dur = 900;
  const step = (t) => { const k = Math.min(1, (t - t0) / dur), e = 1 - (1 - k) ** 3; el.textContent = usd(end * e); if (k < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
const sec = (h, inner, cls = '') => `<section class="pt-sec ${cls}" data-rise><h2>${h}</h2>${inner}</section>`;

async function accounts() {
  const a = await api('/api/portal/accounts');
  const s = a.summary || {};
  const parts = [
    s.rsu_value_usd ? ['RSU shares', s.rsu_value_usd, `${int(s.rsu_shares)} shares`, 'rsu'] : null,
    s.espp_value_usd ? ['ESPP shares', s.espp_value_usd, `${int(s.espp_shares)} shares`, 'espp'] : null,
    s.cash_usd ? ['Cash', s.cash_usd, 'ready to use', 'cash'] : null,
  ].filter(Boolean);
  const tot = parts.reduce((n, x) => n + x[1], 0);
  const band = `<h1>${greet()}, ${esc(ME.first_name)}.</h1><p class="pt-sub">Here is your Northgate stock plan account.</p><div class="pt-total"><span>Total account value</span><b data-count="${s.total_usd}">${usd(s.total_usd)}</b>
    <small>${s.price_usd ? `${esc(s.employer_name || 'Employer')} shares at ${usd(s.price_usd)} · ` : ''}Values as of ${day(a.as_of)}</small></div>`;
  const mix = parts.length ? sec('What makes up your account', `<div class="pt-bar" role="img" aria-label="${parts.map((x) => `${x[0]} ${pct(x[1], tot)}%`).join(', ')}">${parts.map((x) => `<span class="${x[3]}" data-w="${((x[1] / tot) * 100).toFixed(2)}"></span>`).join('')}</div>
    <ul class="pt-legend">${parts.map((x) => `<li><i class="${x[3]}" aria-hidden="true"></i><span>${esc(x[0])}</span><b>${usd(x[1])}</b><small>${esc(x[2])} · ${pct(x[1], tot)}%</small></li>`).join('')}</ul>`) : '';
  const facts = [
    s.cost_basis_usd != null ? ['What you paid in total (cost basis)', usd(s.cost_basis_usd)] : null,
    s.unrealized_gain_usd != null ? ['Gain not yet realized', usd(s.unrealized_gain_usd)] : null,
    s.next_espp_qualifying_date ? ['Next ESPP qualifying date', day(s.next_espp_qualifying_date)] : null,
    (s.rsu_shares || s.espp_shares) ? ['Shares held', int((s.rsu_shares || 0) + (s.espp_shares || 0))] : null,
  ].filter(Boolean);
  const accts = a.accounts.length ? sec('Your accounts with us', `<ul class="pt-accts">${a.accounts.map((x) => `<li><div><b>${esc(x.product_name)}</b><span>Opened ${day(x.open_date)}</span></div><b class="num">${usd(x.balance_usd)}</b></li>`).join('')}</ul>
    ${facts.length ? `<dl class="pt-facts pt-tiles2">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>` : ''}`) : '';
  const types = [...new Set(a.lots.map((l) => l.type))];
  const lots = a.lots.length ? sec('What you hold', `${types.length > 1 ? `<div class="pt-filter" role="group" aria-label="Show">${['All', ...types].map((t, i) => `<button type="button" data-f="${esc(t)}" aria-pressed="${i === 0}">${esc(t === 'All' ? `All (${a.lots.length})` : `${t} (${a.lots.filter((l) => l.type === t).length})`)}</button>`).join('')}</div>` : ''}
    <div class="pt-table"><table><thead><tr><th>Award</th><th>Granted or bought</th><th class="num">Shares</th><th class="num">Cost basis per share</th><th class="num">Market value</th><th>ESPP qualifying date</th></tr></thead><tbody>
    ${a.lots.map((l) => `<tr data-t="${esc(l.type)}"><td><span class="pt-tag ${esc(String(l.type).toLowerCase())}">${esc(l.type)}</span></td><td>${day(l.date)}</td><td class="num">${int(l.shares)}</td><td class="num">${usd(l.cost_basis_per_share_usd)}</td><td class="num">${usd(l.market_value_usd)}</td><td>${l.qualifying_date ? day(l.qualifying_date) : '—'}</td></tr>`).join('')}
    </tbody></table></div>`) : '';
  const acts = a.activity.length ? sec('Recent activity', `<ol class="pt-time">${a.activity.slice(0, 8).map((x) => `<li><span>${when(x)}</span><b>${esc(x.text)}</b></li>`).join('')}</ol>`) : '';
  const pr = a.products || { has: [], not_held: [] };
  const prod = (k, have) => { const [n, d] = PRODUCT[k] || [k.replace(/_/g, ' '), '']; return `<li${have ? ' class="have"' : ''}>${have ? '<i aria-hidden="true">✓</i>' : ''}<div><b>${esc(n)}</b><span>${esc(d)}</span></div></li>`; };
  const products = sec('Products', `<div class="pt-two"><div><h3>You have</h3><ul class="pt-prods">${pr.has.map((k) => prod(k, true)).join('')}</ul></div>
    ${pr.not_held.length ? `<div><h3>Other accounts we offer</h3><ul class="pt-prods">${pr.not_held.map((k) => prod(k, false)).join('')}</ul></div>` : ''}</div>
    <p class="pt-small">Plain descriptions for your information. Your relationship manager can answer questions about any of them.</p>`);
  frame('accounts', band, `${mix}<div class="pt-cols">${accts}${acts}</div>${lots}${products}`);
}

async function dates() {
  const [d, a] = await Promise.all([api('/api/portal/dates'), api('/api/portal/accounts').catch(() => null)]);
  const asOf = d.as_of || new Date().toISOString();
  const cards = d.key_dates.map((x) => {
    const [title, more] = String(x.what).split(/ \((.*)\)$/);
    const n = daysBetween(asOf, x.date), dt = new Date(x.date.slice(0, 10) + 'T12:00:00');
    return `<li data-rise><div class="pt-cal" aria-hidden="true"><span>${dt.toLocaleDateString('en-US', { month: 'short' })}</span><b>${dt.getDate()}</b><small>${dt.getFullYear()}</small></div>
      <div><h2>${esc(title)}</h2>${more ? `<p>${esc(more[0].toUpperCase() + more.slice(1))}</p>` : ''}<p class="pt-when">${day(x.date)} · ${n > 1 ? `in ${n} days` : n === 1 ? 'tomorrow' : n === 0 ? 'today' : `${-n} days ago`}</p></div></li>`;
  }).join('');
  const all = d.key_dates.map((x) => x.what).join(' ');
  const help = GUIDES.filter(([h]) => (/ESPP/.test(all) && /ESPP/.test(h)) || (/SAR|option/i.test(all) && /leaving/.test(h)) || (/vest/i.test(all) && /taxed/.test(h)));
  frame('dates', `<h1>Key dates</h1><p class="pt-sub">Dates on your own plan, counted from ${day(asOf)}. Your plan documents are the final word.</p>`,
    `<div class="pt-split"><div>${cards ? `<ul class="pt-dates">${cards}</ul>` : '<p data-rise>No upcoming dates on your plan.</p>'}${qualTable(a, asOf)}</div>
    ${help.length ? `<aside class="pt-aside" data-rise><h2>What this means</h2>${help.map(([h, ps]) => `<h3>${esc(h)}</h3>${ps.map((x) => `<p>${esc(x)}</p>`).join('')}`).join('')}<p class="pt-small">${esc(DISCLAIMER)}</p></aside>` : ''}</div>`);
}

// Every ESPP lot with its qualifying date: which have qualified and which have not yet. From the client's own lots.
function qualTable(a, asOf) {
  const lots = (a?.lots || []).filter((l) => l.qualifying_date).sort((x, y) => (x.qualifying_date < y.qualifying_date ? 1 : -1));
  if (!lots.length) return '';
  return `<section class="pt-sec pt-qual" data-rise><h2>Your ESPP lots</h2><div class="pt-table"><table><thead><tr><th>Bought</th><th class="num">Shares</th><th>Qualifying date</th><th>Status</th></tr></thead><tbody>
    ${lots.map((l) => { const n = daysBetween(asOf, l.qualifying_date); return `<tr><td>${day(l.date)}</td><td class="num">${int(l.shares)}</td><td>${day(l.qualifying_date)}</td><td>${n > 0 ? `<span class="pt-tag espp">In ${n} days</span>` : '<span class="pt-ok">Qualified</span>'}</td></tr>`; }).join('')}
    </tbody></table></div></section>`;
}

const initials = (n) => String(n || '').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
const tel = (p) => `<a class="pt-call" href="tel:${esc(p.replace(/[^\d+]/g, ''))}">Call ${esc(p)}</a>`;
async function messages() {
  const m = await api('/api/portal/messages');
  const list = [...m.messages].reverse();
  const rm = m.rm?.name ? `<aside class="pt-rm" data-rise><span class="pt-av" aria-hidden="true">${esc(initials(m.rm.name))}</span><span>Your relationship manager</span><b>${esc(m.rm.name)}</b>
    ${m.rm.phone ? tel(m.rm.phone) : ''}<p class="pt-small">Messages are read-only in this demo portal.</p></aside>` : '';
  frame('messages', `<h1>Messages</h1><p class="pt-sub">Your conversations with Northgate, oldest first.</p>`,
    `<div class="pt-split pt-split-r"><div>${list.length ? `<ol class="pt-msgs">${list.map((x) => `<li class="${x.dir === 'inbound' ? 'me' : 'us'}" data-rise><span>${esc(x.dir === 'inbound' ? 'You' : x.who)} · ${esc(x.channel)} · ${day(x.ts)}</span>${x.subject ? `<b>${esc(x.subject)}</b>` : ''}<p>${esc(x.body)}</p></li>`).join('')}</ol>` : '<p>No messages yet.</p>'}</div>${rm}</div>`);
}

function guides() {
  frame('guides', `<h1>Guides</h1><p class="pt-sub">Free information about taxes and deadlines, for every client.</p>`,
    `<div class="pt-guides">${GUIDES.map(([h, ps]) => `<section data-rise><h2>${esc(h)}</h2>${ps.map((x) => `<p>${esc(x)}</p>`).join('')}</section>`).join('')}</div>
    <p class="pt-small">${esc(DISCLAIMER)} A tax professional can help with your own situation.</p>`);
}

// ---- Transfer ----
// The approved note as a banner: its title on a dark stub, the note word for word, two equal buttons.
function noteBox(id, h, title, product, lines, btns, lang, extra = '') {
  return `<aside class="pt-note${product ? '' : ' no-prod'}" id="${id}" aria-labelledby="${id}-t" lang="${esc(lang)}"><${h} class="pt-nt" id="${id}-t">${esc(title)}</${h}>
    ${product ? `<p class="pt-prod">${esc(product)}</p>` : ''}<div class="pt-nb">${lines.map((l, i) => `<p${lines.length > 1 && i === lines.length - 1 ? ' class="pt-fine"' : ''}>${esc(l)}</p>`).join('')}${extra}</div>
    <div class="cv-btns">${btns.map(([k, n]) => `<button class="cv-b" type="button" data-cv="${k}">${esc(n)}</button>`).join('')}</div></aside>`;
}
function banner(note) {
  const [title, ...rest] = note.text.split('\n');
  // Continue transfer is always first; the second button is the offer ("Meet my advisor", or "Learn more" on older notes).
  const html = noteBox('pt-note', 'h2', title, note.product, rest, [['continue', note.buttons[0]], [note.buttons[1] === 'Meet my advisor' ? 'meet_advisor' : 'learn_more', note.buttons[1]]], note.language);
  // Entrance: once per visit the banner waits half a second, then slides down and fades in (CSS .pt-enter). Its
  // space is kept from the start, so the form below never moves. Skipped when motion is off.
  let seen = true;
  try { seen = !!sessionStorage.getItem('pt_note_in'); if (!seen) sessionStorage.setItem('pt_note_in', '1'); } catch { /* no storage: no entrance */ }
  return seen || !motionOn() ? html : html.replace('class="pt-note', 'class="pt-note pt-enter');
}
const CHOICES = (s) => [
  ['all', 'All shares and cash'],
  s.rsu_shares ? ['rsu', `RSU shares only (${int(s.rsu_shares)})`] : null,
  s.espp_shares ? ['espp', `ESPP shares only (${int(s.espp_shares)})`] : null,
  s.cash_usd ? ['cash', `Cash only (${usd(s.cash_usd)})`] : null,
].filter(Boolean);
function transferSide(a) {
  const s = a?.summary || {};
  const rows = [
    s.rsu_shares ? ['RSU shares', `${int(s.rsu_shares)} shares`, usd(s.rsu_value_usd)] : null,
    s.espp_shares ? ['ESPP shares', `${int(s.espp_shares)} shares`, usd(s.espp_value_usd)] : null,
    s.cash_usd ? ['Cash', '', usd(s.cash_usd)] : null,
  ].filter(Boolean);
  return `<aside class="pt-tx-side">
    ${rows.length ? `<section class="pt-aside" data-rise><h2>What you could move</h2><ul class="pt-move">${rows.map(([k, n, v]) => `<li><span>${esc(k)}${n ? `<small>${esc(n)}</small>` : ''}</span><b>${v}</b></li>`).join('')}<li class="tot"><span>Total</span><b>${usd(s.total_usd)}</b></li></ul></section>` : ''}
    <section class="pt-aside" data-rise><h2>Good to know</h2><ul class="pt-know">
      <li>Moving shares does not sell them, so a transfer on its own is generally not a taxable sale.</li>
      ${s.next_espp_qualifying_date ? `<li>Your ESPP lots keep their purchase dates, so their qualifying dates stay the same. The next one is ${day(s.next_espp_qualifying_date)}.</li>` : ''}
      <li>You can still call your relationship manager with any question, before or after you move.</li></ul>
      <p class="pt-small">${esc(DISCLAIMER)}</p></section></aside>`;
}
// How a transfer works sits under the form, in a 2 by 2 grid, so the form column is as full as the side column.
const HOW_TX = `<section class="pt-how" data-rise><h2>How a transfer works</h2><ol class="pt-steps pt-steps-grid">
      <li><b>Open an account at the other firm.</b><span>It needs to be able to hold shares.</span></li>
      <li><b>The other firm sends the request.</b><span>It asks for your Northgate account number and a recent statement.</span></li>
      <li><b>Northgate moves your shares and cash.</b><span>Most transfers between firms finish within about a week.</span></li>
      <li><b>Your records go with them.</b><span>Cost basis and purchase dates move with the shares.</span></li></ol></section>`;
const BAND_TX = '<h1>Transfer shares to another firm</h1><p class="pt-sub">Move shares and cash from your Northgate stock plan account to an account at another firm.</p>';
// The client's own relationship manager, under the steps: someone to ask before moving.
const askRm = (rm) => (rm?.name ? `<section class="pt-ask" data-rise><span class="pt-av" aria-hidden="true">${esc(initials(rm.name))}</span>
    <div><b>Questions before you move?</b><span>${esc(rm.name)}, your relationship manager, can talk it through with you.</span></div>${rm.phone ? tel(rm.phone) : ''}</section>` : '');
function transferForm(a, note, rm) {
  const s = a?.summary || {};
  // The banner spans the page above the form, so the Transfer button stays on the first screen.
  return `${note}<div class="pt-tx"><div class="pt-tx-main">
    <form class="cv-form pt-form" id="cv-form" novalidate><h2 data-rise>Your transfer details</h2>
    <div class="cv-fields" data-rise><label>Receiving firm<input type="text" id="pt-firm" maxlength="60" autocomplete="off" placeholder="Name of the other firm"></label>
    <label>What to move<select id="pt-what">${CHOICES(s).map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join('')}</select></label></div>
    <div class="pt-go" data-rise><button class="cv-go" type="submit">Transfer</button><span class="pt-small">Demo: nothing is sent to any firm.</span></div></form>
    ${HOW_TX}${askRm(rm)}</div>${transferSide(a)}</div>`;
}
function transferDone(a) {
  const s = a?.summary || {};
  let req = {};
  try { req = JSON.parse(sessionStorage.getItem('pt_tx') || '{}'); } catch { req = {}; }
  const what = (CHOICES(s).find(([k]) => k === req.what) || CHOICES(s)[0])[1];
  const sub = (a?.activity || []).find((x) => /^Transfer of shares/.test(x.text));
  frame('transfer', '<h1>Your transfer request is in</h1><p class="pt-sub">You can follow it under Recent activity on your Accounts page.</p>',
    `<div class="pt-done" data-rise><span class="pt-check" aria-hidden="true">✓</span><div>
      <dl class="pt-facts"><div><dt>Requested</dt><dd>${sub ? when(sub) : 'Today'}</dd></div><div><dt>To</dt><dd>${esc(req.firm || 'The other firm')}</dd></div><div><dt>What</dt><dd>${esc(what)}</dd></div><div><dt>Status</dt><dd>Requested</dd></div></dl>
      <h2>What happens next</h2><ol class="pt-steps pt-steps-row"><li><b>The other firm confirms your details.</b></li><li><b>Northgate moves your shares and cash.</b><span>Most transfers finish within about a week.</span></li><li><b>The shares appear in your new account.</b></li></ol>
      <div class="pt-actions"><a class="btn btn-dark" href="#accounts">Go to Accounts</a><button class="btn" type="button" data-act="restart">Restart the demo</button></div></div></div>`, 'done');
}
async function transfer() {
  ME = await api('/api/portal');
  const [a, m] = await Promise.all([api('/api/portal/accounts').catch(() => null), api('/api/portal/messages').catch(() => null)]);
  if (ME.continued) return transferDone(a);
  // Ask first, then paint the banner and the form together, so nothing moves under the client's finger.
  // If the check fails for any reason, the form shows on its own: the note never holds up a transfer.
  let r = { show: false };
  try { r = await post('/api/portal/open'); } catch { /* form only */ }
  if (location.hash.replace('#', '') !== 'transfer') return;
  NOTE = r.show ? r.note : null;
  RM = m?.rm || null;
  frame('transfer', BAND_TX, transferForm(a, NOTE ? banner(NOTE) : '', m?.rm));
}
async function restartDemo() {
  try { await post('/api/portal/demo', { reset: true }); sessionStorage.removeItem('pt_tx'); sessionStorage.removeItem('pt_note_in'); toast('Demo restarted.'); } catch (x) { return toast(x.message); }
  if (location.hash === '#transfer') route(); else location.hash = 'transfer';
}

screen.addEventListener('submit', async (e) => {
  e.preventDefault();
  // The firm name stays in this browser tab only. It is never sent to the server.
  sessionStorage.setItem('pt_tx', JSON.stringify({ firm: document.getElementById('pt-firm')?.value.trim().slice(0, 60) || '', what: document.getElementById('pt-what')?.value || 'all' }));
  try { await post('/api/portal/event', { event: 'submit' }); ME.continued = true; transferDone(await api('/api/portal/accounts').catch(() => null)); } catch (x) { toast(x.message); }
});
screen.addEventListener('click', async (e) => {
  const f = e.target.closest('[data-f]');
  if (f) {
    screen.querySelectorAll('[data-f]').forEach((b) => b.setAttribute('aria-pressed', String(b === f)));
    screen.querySelectorAll('tr[data-t]').forEach((tr) => { tr.hidden = f.dataset.f !== 'All' && tr.dataset.t !== f.dataset.f; });
    return;
  }
  if (e.target.closest('[data-act="restart"]')) return restartDemo();
  const k = e.target.closest('[data-cv]')?.dataset.cv; if (!k) return;
  const note = document.getElementById('pt-note');
  try {
    if (k === 'ok') { note?.remove(); return; }
    await post('/api/portal/event', { event: k });
    if (k === 'learn_more') {
      // Learn more is the button on an account offer (no licence needed), so the client's own relationship manager follows up.
      const next = RM?.name ? `${RM.name}, your relationship manager, will reach out to explain how it works.` : 'Your relationship manager will reach out to explain how it works.';
      note.outerHTML = noteBox('pt-note', 'h2', 'Thank you', NOTE?.product, [`${next} Your transfer is not changed or delayed.`], [['ok', 'OK']], 'en', RM?.phone ? `<p class="pt-meet">${tel(RM.phone)}</p>` : '');
      document.querySelector('#pt-note .cv-b').focus(); return;
    }
    if (k === 'meet_advisor') {
      // There is no booking page, so the button leads to the person who sets the meeting up: the client's own
      // relationship manager, the same contact shown lower on this page. Nothing is sent on the client's behalf.
      const who = RM?.name ? [`${RM.name}, your relationship manager, will introduce you to your private advisor and set up a time that suits you.`, 'Your transfer is not changed or delayed.'] : ['Your relationship manager will introduce you to your private advisor. Your transfer is not changed or delayed.'];
      note.outerHTML = noteBox('pt-note', 'h2', 'Meet your advisor', NOTE?.product, who, [['ok', 'OK']], 'en', RM?.phone ? `<p class="pt-meet">${tel(RM.phone)}</p>` : '');
      document.querySelector('#pt-note .cv-b').focus(); return;
    }
    note?.remove();
    document.getElementById('pt-firm')?.focus();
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
document.getElementById('pt-restart').addEventListener('click', restartDemo);
document.getElementById('pt-out').addEventListener('click', async () => { try { await post('/api/auth/signout'); } finally { location.replace('/signin/'); } });

api('/api/me').then(async (me) => {
  if (me.user.role !== 'client') return location.replace('/app/');
  ME = await api('/api/portal');
  if (me.notice && me.grader) {
    // Grader session: the same bar as in the staff workspace, above the portal.
    const g = me.grader, bar = document.createElement('div');
    bar.className = 'grader-bar pt-grader'; bar.setAttribute('role', 'status');
    bar.innerHTML = `<span class="gb-tag">Grader</span><span class="gb-msg">${esc(me.notice)}</span><span class="gb-ro">Signed in as ${esc(g.as)} · ${esc(g.role)}</span><details class="gb-guide"><summary>What each sign-in shows</summary><ul>${g.guide.map((x) => `<li${(x.user ? x.user === me.user.username : x.role === 'client') ? ' class="on"' : ''}><b>${esc(x.who)}</b><span>${esc(x.what)}</span></li>`).join('')}</ul>${g.two_offers ? `<p>${esc(g.two_offers)}</p>` : ''}<p>To see another one: sign out, pick that person and type the grader passcode again.</p></details>${g.here ? `<p class="gb-here">${esc(g.here)}</p>` : ''}`;
    document.body.prepend(bar);
  }
  return route();
}).catch((x) => { if (x.message !== 'signed out') toast(x.message); });
