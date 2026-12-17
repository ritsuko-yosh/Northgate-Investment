// The home page as six chapters: the page colour follows the story (obsidian, deep emerald, ivory paper,
// obsidian), a rail on the left names where you are, the hero figures count up once, Luis's score adds up
// beside his signals, and the five steps of the monthly run fill a gold track.
const root = document.documentElement;
const REDUCE = root.dataset.motion === 'off';
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const ease = (t) => 1 - (1 - t) ** 3;
const phone = () => matchMedia('(max-width: 900px)').matches;
const introDone = root.classList.contains('intro-play')
  ? new Promise((r) => { window.addEventListener('ng:intro-done', r, { once: true }); setTimeout(r, 9500); })
  : Promise.resolve();

const FIELDS = { obsidian: [7, 27, 22], emerald: [14, 58, 43], ivory: [243, 235, 216], gold: [201, 162, 74] };
const chapters = [...document.querySelectorAll('main > [data-field]')];
const rail = [...document.querySelectorAll('.rail a')];
const signals = [...document.querySelectorAll('.signals .signal')];
const tally = document.querySelector('.tally');
const meet = document.getElementById('meet');
const track = document.querySelector('.steps');
const steps = track ? [...track.children] : [];

let edges = [], vh = innerHeight, current = -1;
const pill = document.querySelector('.chap-pill');
const pillName = pill?.querySelector('.cp-name');
const railNav = document.getElementById('chapters-rail');
const themeMeta = document.querySelector('meta[name="theme-color"]');
let themeNow = '';

// ---- phones and tablets: the pill opens the chapter list as a small sheet
function sheet(open) {
  if (!pill || !railNav) return;
  railNav.classList.toggle('open', open);
  pill.setAttribute('aria-expanded', String(open));
  if (open) railNav.querySelector('[aria-current]')?.focus({ preventScroll: true });
}
pill?.addEventListener('click', (e) => { e.stopPropagation(); sheet(!railNav.classList.contains('open')); });
railNav?.addEventListener('click', (e) => { if (e.target.closest('a')) sheet(false); });
document.addEventListener('click', (e) => { if (railNav?.classList.contains('open') && !railNav.contains(e.target)) sheet(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && railNav?.classList.contains('open')) { sheet(false); pill.focus(); } });
window.addEventListener('scroll', () => { if (railNav?.classList.contains('open') && !railNav.matches(':focus-within')) sheet(false); }, { passive: true });
const top = (el) => el.getBoundingClientRect().top + scrollY;
function measure() {
  vh = innerHeight;
  edges = [];
  chapters.forEach((c, i) => {
    if (i && c.dataset.field !== chapters[i - 1].dataset.field) edges.push({ y: top(c), to: FIELDS[c.dataset.field] });
  });
}

// ---- the page colour: each change happens while the new chapter's top rises from 90% to 70% of the screen
function field(y) {
  let c = FIELDS[chapters[0]?.dataset.field || 'obsidian'].slice();
  for (const e of edges) {
    const k = clamp((y - (e.y - vh * 0.9)) / (vh * 0.2));
    const t = k * k * (3 - 2 * k);                 // smoothstep: through the in-between colour quickly
    if (t > 0) c = c.map((v, k) => v + (e.to[k] - v) * t);
  }
  const rgb = `rgb(${c.map(Math.round).join(',')})`;
  root.style.setProperty('--field', rgb);
  if (themeMeta && rgb !== themeNow) { themeNow = rgb; themeMeta.setAttribute('content', rgb); }
  root.classList.toggle('on-light', c[0] > 140);
}

// ---- the rail: the chapter whose top has passed 45% of the screen
function spy() {
  let k = 0;
  chapters.forEach((c, i) => { if (c.getBoundingClientRect().top < vh * 0.45) k = i; });
  rail.forEach((a, i) => (i === k ? a.setAttribute('aria-current', 'step') : a.removeAttribute('aria-current')));
  if (k !== current) { current = k; if (pillName) pillName.textContent = rail[k]?.textContent.trim() || ''; }
  root.classList.toggle('pill-on', scrollY > vh * 0.5);
  root.classList.toggle('in-signals', rail[k]?.getAttribute('href') === '#signals');
}

// ---- the tally: Luis's points add up group by group as each signal reaches the middle of the screen
const parts = tally ? [...tally.querySelectorAll('.tally-parts li')] : [];
const totalEl = tally?.querySelector('.tally-total b');
let shown = 73, want = 73, lit = -1;
function setLit(n) {
  if (n === lit) return;
  lit = n;
  want = parts.slice(0, n).reduce((s, li) => s + Number(li.dataset.pts), 0);
  parts.forEach((li, i) => li.classList.toggle('lit', i < n));
  signals.forEach((s, i) => s.classList.toggle('lit', i < n));
}
function tallyFrame(dt) {
  if (!tally || REDUCE) return;
  // Phones pin a compact tally to the bottom of the screen, so the same rule works everywhere.
  let n = 0;
  const line = phone() ? 0.5 : 0.62;
  signals.forEach((s) => { const r = s.getBoundingClientRect(); if (r.top + r.height * 0.3 < vh * line) n++; });
  setLit(n);
  shown += (want - shown) * (1 - Math.exp(-dt * 9));
  if (Math.abs(want - shown) < 0.4) shown = want;
  totalEl.textContent = String(Math.round(shown));
}

// ---- the track: on wide screens Meet NorthGate holds for a screen while the five steps fill in
function trackFrame() {
  if (!track || REDUCE) return;
  let p;
  if (!phone()) p = clamp((scrollY - (top(meet) - vh * 0.15)) / (meet.offsetHeight - vh * 0.85));
  else p = clamp((vh * 0.85 - track.getBoundingClientRect().top) / (vh * 0.55));
  track.style.setProperty('--p', p.toFixed(4));
  steps.forEach((li, i) => li.classList.toggle('on', p >= i / steps.length + 0.02 || p > 0.995));
}

// ---- the hero figures count up once, after the entrance
function figures() {
  const els = [...document.querySelectorAll('.figures b[data-count]')];
  if (REDUCE || !els.length) return;
  introDone.then(() => setTimeout(() => {
    const t0 = performance.now(), dur = 1400;
    const step = (t) => {
      const k = ease(clamp((t - t0) / dur));
      els.forEach((el) => { el.textContent = Math.round(Number(el.dataset.count) * k).toLocaleString('en-US'); });
      if (k < 1) requestAnimationFrame(step);
    };
    els.forEach((el) => { el.setAttribute('aria-label', Number(el.dataset.count).toLocaleString('en-US')); el.textContent = '0'; });
    requestAnimationFrame(step);
  }, 500));
}

if (!REDUCE) {
  root.classList.add('ch-live');
  if (tally) { shown = 0; setLit(0); totalEl.textContent = '0'; }
}
measure();
figures();
// The gate: on arrival the compass stands in the doorway of the gate picture. As the page
// scrolls it grows back to its own place while it melts (Motion off: it stays in the doorway
// and scrolls away with the gate). Phones have no gate; the compass keeps its corner there.
const gate = document.querySelector('.gate');
const door = gate?.querySelector('.gate-door');
const film = document.querySelector('.film');
const gatePic = gate?.querySelector('.gate-pic');
const DOOR_FILL = 1.32;
// The dollar coin is the quiet middle of the story: the compass grows out of the doorway only to
// COIN of its full size, melts into a small coin beside the signals, and reaches full size again only
// as the coin closes into the N for Meet NorthGate.
const COIN = 0.42;   // keep in step with the signals column in site.css (.42 of the film's width)
const sigEl = document.getElementById('signals'), meetEl = document.getElementById('meet');   // the compass is a little wider than the doorway, so its rim rests on the jambs
// The pointer moves the gate a little, like a scene with depth; the compass rides in its doorway.
const P = { x: 0, y: 0, tx: 0, ty: 0 };
if (!REDUCE) {
  addEventListener('pointermove', (ev) => {
    if (ev.pointerType !== 'mouse') return;
    P.tx = ev.clientX / innerWidth * 2 - 1; P.ty = ev.clientY / innerHeight * 2 - 1;
  }, { passive: true });
  document.addEventListener('mouseleave', () => { P.tx = P.ty = 0; });
}
function gateFrame(dt) {
  if (!gate || !door || !film) return;
  const on = getComputedStyle(gate).display !== 'none';
  root.classList.toggle('gate-on', on);
  if (!on) { if (film.style.scale) { film.style.scale = ''; film.style.translate = ''; } return; }
  const y = scrollY;
  let e;
  if (REDUCE) e = y > vh * 0.8 ? 1 : 0;      // Motion off: no travel; it stands in the doorway, then in its own place
  else { const k = Math.min(1, Math.max(0, y / (vh * 0.5))); e = k * k * (3 - 2 * k); }
  if (!REDUCE && gatePic) {
    const still = root.classList.contains('intro-play');   // hold still while the entrance lands the compass
    const f = 1 - Math.exp(-dt * 4);
    P.x += ((still ? 0 : P.tx) - P.x) * f; P.y += ((still ? 0 : P.ty) - P.y) * f;
    gatePic.style.translate = `${(-P.x * 18).toFixed(1)}px ${(y * 0.22 - P.y * 10).toFixed(1)}px`;
    const g = Math.min(1, y / (vh * 0.75)), o = 1 - g * g * (3 - 2 * g);
    gate.style.opacity = o.toFixed(3);
    gate.style.visibility = o < 0.002 ? 'hidden' : 'visible';
  }
  const d = door.getBoundingClientRect();
  const W = film.offsetWidth;
  const nx0 = film.offsetLeft + W / 2;         // layout centre: ignores the translate and scale set here
  const ny = vh / 2;
  const s0 = Math.min(d.width * DOOR_FILL, d.height * 0.96) / W;
  if (phone()) {
    // Half-screen windows and tablets: from the doorway to the compass's own corner (the phone layout below the hero).
    const ny0 = film.offsetTop + W / 2;
    const cx0 = d.left + d.width / 2, cy0 = d.top + d.height * 0.5;
    film.style.scale = (s0 + (1 - s0) * e).toFixed(4);
    film.style.translate = `${((cx0 - nx0) * (1 - e)).toFixed(1)}px ${((cy0 - ny0) * (1 - e)).toFixed(1)}px`;
    return;
  }
  // Growth into the N, over the first part of the same range film.js uses to assemble it.
  const fFrom = sigEl.getBoundingClientRect().top + y + vh * 0.2;
  const fTo = meetEl.getBoundingClientRect().top + y + vh * 0.1;
  let f = Math.min(1, Math.max(0, (y - fFrom) / ((fTo - fFrom) * 0.6)));
  f = REDUCE ? (y > (fFrom + fTo) / 2 ? 1 : 0) : f * f * (3 - 2 * f);
  const full = COIN + (1 - COIN) * f;
  const s = s0 + (full - s0) * e;
  const nx = film.offsetLeft + full * W / 2;   // the small coin keeps the film's left edge, leaving room for words
  const dx = d.left + d.width / 2, dy = d.top + d.height * 0.5;
  const cx = dx + (nx - dx) * e, cy = dy + (ny - dy) * e;
  film.style.scale = s.toFixed(4);
  // .film is placed with top:50% and translateY(-50%), which the scale shrinks too; undo that here.
  film.style.translate = `${(cx - nx0).toFixed(1)}px ${(cy - (vh / 2 + W / 2 - s * W / 2)).toFixed(1)}px`;
}
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  field(scrollY);
  spy();
  tallyFrame(dt);
  trackFrame();
  gateFrame(dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
let lastW = innerWidth;
window.addEventListener('resize', () => { if (innerWidth !== lastW || !matchMedia('(hover: none)').matches) { lastW = innerWidth; measure(); } });
window.addEventListener('load', measure);
document.fonts?.ready.then(measure);
