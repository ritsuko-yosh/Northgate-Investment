// The client portal (demo client sign-in). The client sees their own Transfer page. Clicking Transfer asks the
// server; the in-app note appears only when the six checks in code pass, and it arrives as text and two buttons.
// This page never receives checks, scores, offers or expected value.
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const T = {
  en: { nav: ['Accounts', 'Activity', 'Transfer', 'Documents'], hi: 'Hi', title: 'Transfer shares to another firm', lead: 'Move shares from your Northgate stock plan account to an account at another firm.', firm: 'Receiving firm', firmPh: 'Name of the other firm', acct: 'Account number at the other firm', shares: 'Shares to move', all: 'All shares', btn: 'Transfer', done: 'Your transfer has started.', doneSub: 'You can follow it under Activity.', thanks: 'Thank you', learn: 'A Northgate advisor will reach out to explain the options. Your transfer is not changed or delayed.', ok: 'OK', close: 'Close' },
  es: { nav: ['Cuentas', 'Actividad', 'Transferir', 'Documentos'], hi: 'Hola', title: 'Transferir acciones a otra firma', lead: 'Mueva las acciones de su cuenta del plan de acciones de Northgate a una cuenta en otra firma.', firm: 'Firma que recibe', firmPh: 'Nombre de la otra firma', acct: 'Número de cuenta en la otra firma', shares: 'Acciones a mover', all: 'Todas las acciones', btn: 'Transferir', done: 'Su transferencia ha comenzado.', doneSub: 'Puede seguirla en Actividad.', thanks: 'Gracias', learn: 'Un asesor de Northgate se comunicará con usted para explicarle las opciones. Su transferencia no cambia ni se retrasa.', ok: 'Entendido', close: 'Cerrar' },
};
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

async function render() {
  const v = await api('/api/portal');
  const t = T[v.language] || T.en;
  document.documentElement.lang = v.language;
  const body = v.continued
    ? `<div class="cv-done" role="status"><b aria-hidden="true">✓</b><h1>${esc(t.done)}</h1><p>${esc(t.doneSub)}</p></div>`
    : `<form class="cv-form" id="cv-form" novalidate><h1>${esc(t.title)}</h1><p>${esc(t.lead)}</p>
        <div class="cv-fields"><label>${esc(t.firm)}<input type="text" placeholder="${esc(t.firmPh)}" disabled></label>
        <label>${esc(t.acct)}<input type="text" placeholder="••••••" disabled></label>
        <label>${esc(t.shares)}<select disabled><option>${esc(t.all)}</option></select></label></div>
        <button class="cv-go" type="submit">${esc(t.btn)}</button></form>`;
  screen.innerHTML = `<header class="cv-head"><b>Northgate</b><nav>${t.nav.map((n, i) => `<span${i === 2 ? ' class="on"' : ''}>${esc(n)}</span>`).join('')}</nav><span class="cv-who">${esc(t.hi)}, ${esc(v.first_name)}</span></header><main class="cv-main">${body}</main>`;
  return t;
}
let t = T.en;
const popup = (note) => {
  const [title, ...rest] = note.text.split('\n');
  screen.insertAdjacentHTML('beforeend', `<div class="cv-pop" role="dialog" aria-modal="true" aria-labelledby="cv-pt" lang="${esc(note.language)}"><div class="cv-sheet">
    <button class="cv-x" type="button" data-cv="dismiss" aria-label="${esc(t.close)}">×</button>
    <h2 id="cv-pt">${esc(title)}</h2><div class="cv-body">${rest.map((l) => `<p>${esc(l)}</p>`).join('')}</div>
    <div class="cv-btns"><button class="cv-b" type="button" data-cv="continue">${esc(note.buttons[0])}</button><button class="cv-b" type="button" data-cv="learn_more">${esc(note.buttons[1])}</button></div></div></div>`);
  screen.querySelector('.cv-b').focus();
};
screen.addEventListener('submit', async (e) => {
  e.preventDefault();
  try {
    const r = await post('/api/portal/transfer');
    if (r.show) popup(r.note);
    else { await post('/api/portal/event', { event: 'continue' }); t = await render(); }
  } catch (x) { toast(x.message); }
});
screen.addEventListener('click', async (e) => {
  const k = e.target.closest('[data-cv]')?.dataset.cv; if (!k) return;
  try {
    if (k === 'ok') { t = await render(); return; }
    await post('/api/portal/event', { event: k });
    if (k === 'learn_more') { screen.querySelector('.cv-sheet').innerHTML = `<h2>${esc(t.thanks)}</h2><p>${esc(t.learn)}</p><div class="cv-btns"><button class="cv-b" type="button" data-cv="ok">${esc(t.ok)}</button></div>`; screen.querySelector('.cv-b').focus(); return; }
    t = await render();
  } catch (x) { toast(x.message); }
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && screen.querySelector('.cv-pop')) screen.querySelector('[data-cv="dismiss"], [data-cv="ok"]')?.click(); });
document.getElementById('pt-out').addEventListener('click', async () => { try { await post('/api/auth/signout'); } finally { location.replace('/signin/'); } });

api('/api/me').then((me) => {
  if (me.user.role !== 'client') return location.replace('/app/');
  return render().then((x) => { t = x; });
}).catch((x) => { if (x.message !== 'signed out') toast(x.message); });
