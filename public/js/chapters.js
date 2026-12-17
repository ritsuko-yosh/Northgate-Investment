// The home page as six chapters: the page colour follows the story (obsidian, deep emerald, ivory paper,
// obsidian), a rail on the left names where you are, the page opens on the lake stage (a camera move
// through the gate to the compass), Luis's score adds up beside his signals, and the five steps of the
// monthly run fill a gold track.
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

// ---- the hero figures count up once: after the entrance where they sit under the words, or one at a
// time as each appears beside the compass on the lake stage
const countEls = [...document.querySelectorAll('.figures b[data-count]')];
function countUp(els, dur = 1400) {
  const t0 = performance.now();
  const step = (t) => {
    const k = ease(clamp((t - t0) / dur));
    els.forEach((el) => { el.textContent = Math.round(Number(el.dataset.count) * k).toLocaleString('en-US'); });
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function figures() {
  if (REDUCE || !countEls.length) return;
  countEls.forEach((el) => { el.setAttribute('aria-label', Number(el.dataset.count).toLocaleString('en-US')); el.textContent = '0'; });
  if (!live) introDone.then(() => setTimeout(() => countUp(countEls), 500));
}

// ---- the lake stage ---------------------------------------------------------------------------
// The page opens on a lake: a travertine gate on the shore, the gold compass in its doorway. On a
// desktop with motion on, the first screens of scrolling are one camera move. The view pushes in on
// the doorway and the gate passes around the camera. Then it keeps going: a film that starts on the
// very same view flies across the lake, over the ridge and down into the city, to the lit offices
// that stay as the picture behind the signals. Once through the gate the compass moves to the right
// and melts to its coin as the flight goes on (film.js), while three figures appear on the left.
// At the landing the coin, small, takes its place at the left of the signals. The pointer gives the
// picture a little depth.
// Phones, short windows and Motion off get the same picture as a still at the top of the page.
const scn = document.querySelector('.scn');
const view = scn?.querySelector('.scn-view');
const lakeL = scn?.querySelector('.scn-lake'), gateL = scn?.querySelector('.scn-gate');
const shade = scn?.querySelector('.scn-shade'), pic = scn?.querySelector('.scn-compass');
const dusk = scn?.querySelector('.scn-dusk'), veil = scn?.querySelector('.scn-veil');
const film = document.querySelector('.film');
const stage = document.getElementById('top');
const copy = stage?.querySelector('.hero-copy'), cue = stage?.querySelector('.scroll-cue');
const beats = stage ? [...stage.querySelectorAll('.figures li')] : [];
const sigEl = document.getElementById('signals'), meetEl = document.getElementById('meet');
// The compass inside the lake picture (centre and width, as parts of the picture) and inside the
// film's square frame (width and centre). Keep in step with .scn-compass in site.css.
const AX = 0.3138, AY = 0.5456, CW = 0.08333, CF = 0.6445, FX = 0.4863, FY = 0.4771;
// Beside the signals the coin is small: .3 of the film (the signals column in site.css).
const COIN = 0.3;
// The camera move, as parts of the pinned scroll: at the gate, handing over to the flight, landing.
// SIDE0 to SIDE1 the compass moves over to the right. The melt (M0 to M1) is film.js's.
const GATE = 0.20, HAND = 0.25, LAND = 0.90, SIDE0 = 0.21, SIDE1 = 0.33;
const BEATS = [[0.33, 0.38, 0.47, 0.51], [0.51, 0.56, 0.66, 0.70], [0.70, 0.75, 0.86, 0.90]];
// Where the lake picture stands when the flight takes over: the flight's first frame is this exact crop.
const ZL = 1.18, LTX = 0.05, LTY = 0;
const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
const px = (v) => `${v.toFixed(1)}px`;
let live = false;
function mode() {
  const was = live;
  live = !REDUCE && !!scn && !!film && matchMedia('(min-width: 901px) and (min-height: 560px)').matches;
  root.classList.toggle('stage-live', live);
  if (was && !live) [scn, lakeL, gateL, shade, dusk, veil, fly.v, copy, cue, ...beats].forEach((el) => el?.removeAttribute('style'));   // back to the still picture
  if (live) setTimeout(loadFly, 400);
}
// The flight: fetched as a blob so every frame can be reached, and only where the stage runs.
const fly = { v: null, ready: false, cur: 0 };
function loadFly() {
  if (fly.v || !live || !view || navigator.connection?.saveData) return;
  const v = document.createElement('video');
  v.className = 'scn-fly';
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true');
  view.insertBefore(v, gateL);
  fly.v = v;
  fetch('/assets/scene/fly.mp4').then((r) => (r.ok ? r.blob() : Promise.reject(new Error(r.status))))
    .then((b) => {
      v.src = URL.createObjectURL(b);
      v.addEventListener('loadeddata', () => { fly.ready = true; }, { once: true });
    })
    .catch(() => { /* the lake picture carries the stage on its own */ });
  // A tablet paints a muted film only after it has played once.
  window.addEventListener('pointerdown', () => { const p = v.play(); if (p && p.then) p.then(() => v.pause()).catch(() => {}); }, { once: true, passive: true });
}
mode();
const beatLit = beats.map(() => false);
const P = { x: 0, y: 0, tx: 0, ty: 0 };
if (!REDUCE) {
  addEventListener('pointermove', (ev) => {
    if (ev.pointerType !== 'mouse') return;
    P.tx = ev.clientX / innerWidth * 2 - 1; P.ty = ev.clientY / innerHeight * 2 - 1;
  }, { passive: true });
  document.addEventListener('mouseleave', () => { P.tx = P.ty = 0; });
}
let seenPhoto = null;
function setPhoto(on) { if (on !== seenPhoto) { seenPhoto = on; root.classList.toggle('on-photo', on); } }
function stageFrame(dt) {
  if (!scn || !film || !stage) return;
  const y = scrollY, W = film.offsetWidth;
  const hx = film.offsetLeft + W / 2, hy = film.offsetTop + W / 2;   // the film's own box, before any move
  // Growth into the N, over the first part of the same range film.js uses to assemble it.
  // On a desktop the coin stays small for the whole of the signals and grows as Meet NorthGate comes up.
  const fFrom = phone() ? sigEl.getBoundingClientRect().top + y + vh * 0.2 : meetEl.getBoundingClientRect().top + y - vh * 0.85;
  const fTo = meetEl.getBoundingClientRect().top + y + vh * 0.1;
  let f = clamp((y - fFrom) / ((fTo - fFrom) * 0.6));
  f = REDUCE ? (y > (fFrom + fTo) / 2 ? 1 : 0) : f * f * (3 - 2 * f);
  const full = COIN + (1 - COIN) * f;
  const homeX = film.offsetLeft + full * W / 2;   // small, it keeps the film's left edge, leaving room for words

  if (!live) {
    setPhoto(false);
    if (phone()) {                                 // the compass keeps its corner; the one in the picture hands over to it
      if (film.style.scale) { film.style.scale = ''; film.style.translate = ''; }
      const k = REDUCE ? 0 : smooth((y - vh * 0.05) / (vh * 0.25));
      if (pic) pic.style.opacity = (1 - k).toFixed(3);
      return;
    }
    if (pic) pic.style.opacity = '';
    film.style.scale = full.toFixed(4);            // desktop, Motion off: the compass waits in its own place
    film.style.translate = `${px(homeX - hx)} ${px(vh / 2 - hy)}`;
    return;
  }

  const vw = root.clientWidth;
  const r = view.getBoundingClientRect();          // the picture's box, before the camera moves
  const pin = Math.max(1, stage.offsetHeight - vh);
  const p = y / pin;
  const a = smooth(p / GATE);
  const base = CW * r.width / (CF * W);            // film scale at which its compass is the one in the picture
  const mid = Math.min(vh * 0.21, vw * 0.14) / (CF * W);   // the compass once it is through: small, a guide
  const zf = Math.exp(Math.log(mid / base) * a);
  const x2 = clamp((p - GATE * 0.5) / (HAND - GATE * 0.5));
  const z = zf * Math.exp(Math.log(14 / Math.max(1, mid / base)) * x2 * x2);   // the gate keeps coming and passes the camera

  // The pointer shifts the layers by different amounts, nearest most. It settles as the camera moves in.
  const still = root.classList.contains('intro-play');
  const g = 1 - Math.exp(-dt * 4);
  P.x += ((still ? 0 : P.tx) - P.x) * g; P.y += ((still ? 0 : P.ty) - P.y) * g;
  const calm = 1 - a;
  const mx = -P.x * 18 * calm, my = -P.y * 11 * calm;

  const ax = r.left + r.width * AX, ay = r.top + r.height * AY;   // the compass in the picture, at rest
  const dx = (vw / 2 - ax) * a, dy = (vh / 2 - ay) * a;           // how far the camera has carried it
  const gone = smooth((x2 - 0.78) / 0.22);
  gateL.style.transform = `translate3d(${px(dx + mx)}, ${px(dy + my)}, 0) scale(${z.toFixed(4)})`;
  gateL.style.opacity = (1 - gone).toFixed(3);
  gateL.style.visibility = gone > 0.998 ? 'hidden' : 'visible';

  // The flight, 0 to 1. The lake is far away, so until then it only settles into the flight's first frame.
  const fl = clamp((p - HAND) / (LAND - HAND));
  const a2 = smooth(p / (HAND - 0.03));   // in place before the film fades in over it
  const has = fly.ready;
  const zl = (1.04 + (ZL - 1.04) * a2) * (has ? 1 : 1 + 0.4 * fl);   // without the film, the lake itself drifts on
  lakeL.style.transform = `translate3d(${px(r.width * LTX * a2 + mx * 0.4)}, ${px(r.height * LTY * a2 + my * 0.4)}, 0) scale(${zl.toFixed(4)})`;
  if (fly.v) {
    const on = has ? smooth((p - (HAND - 0.025)) / 0.02) : 0;
    fly.v.style.opacity = on.toFixed(3);
    lakeL.style.visibility = on > 0.999 ? 'hidden' : 'visible';
    if (has && !fly.v.seeking) {
      fly.cur += (fl - fly.cur) * (1 - Math.exp(-dt * 12));
      if (Math.abs(fl - fly.cur) < 0.0004) fly.cur = fl;
      const t = clamp(fly.cur, 0, 0.999) * (fly.v.duration || 1);
      if (Math.abs(fly.v.currentTime - t) > 0.012) { try { fly.v.currentTime = t; } catch (e) { /* not seekable yet */ } }
    }
    // Once it is flying the film has a little room to move: the pointer leans it, and it drifts on behind the signals.
    const room = smooth((p - HAND) / 0.08);
    const sr = sigEl.getBoundingClientRect();
    const after = clamp((vh - sr.top) / (vh + sr.height));
    fly.v.style.transform = `translate3d(${px(-P.x * 10 * room)}, ${px(-P.y * 6 * room)}, 0) scale(${(1 + 0.035 * room + 0.05 * after).toFixed(4)})`;
  }

  // Landing: the last frame dims to the picture behind the signals (or, with no film, the lake leaves).
  const d = smooth((y - pin * LAND) / (pin * (1 - LAND) + vh * 0.3));
  const kOut = smooth((sigEl.getBoundingClientRect().bottom - vh * 0.72) / (vh * 0.28));
  const o = has ? (1 - 0.6 * d) * kOut : 1 - d;
  scn.style.opacity = o.toFixed(3);
  scn.style.visibility = o < 0.002 ? 'hidden' : 'visible';
  if (shade) shade.style.opacity = (1 - smooth(p / 0.1)).toFixed(3);
  if (dusk) dusk.style.opacity = (smooth((p - 0.16) / 0.1) * (1 - d)).toFixed(3);
  if (veil) veil.style.opacity = (has ? d : 0).toFixed(3);
  setPhoto(d < 0.5);

  // The compass in the doorway, then on the right, still small, where it melts as the flight goes
  // on; at the landing the coin goes small to its place at the left of the signals.
  const side = Math.min(vh * 0.27, vw * 0.17) / (CF * W);
  const k = smooth((p - SIDE0) / (SIDE1 - SIDE0));
  const e = smooth((y - pin * LAND) / (pin * (1 - LAND) + vh * 0.45));
  const s0 = base * zf;
  const s1 = s0 + (side - s0) * k;
  const s = s1 + (full - s1) * e;
  const px0 = ax + dx + mx * 1.3, py0 = ay + dy + my * 1.3;        // the compass itself, as the camera has carried it
  const pxc = px0 + (vw * 0.735 - px0) * k, pyc = py0 + (vh * 0.5 - py0) * k;
  let cx = pxc + (0.5 - FX) * s1 * W, cy = pyc + (0.5 - FY) * s1 * W;   // the film's centre that puts the compass there
  cx += (homeX - cx) * e; cy += (vh / 2 - cy) * e;
  film.style.scale = s.toFixed(4);
  film.style.translate = `${px(cx - hx)} ${px(cy - hy)}`;

  // The words leave as the camera starts; the three figures arrive on the left one at a time.
  if (copy) {
    const co = 1 - smooth((p - 0.01) / 0.07);
    copy.style.opacity = co.toFixed(3);
    copy.style.transform = `translate3d(0, ${px(-Math.min(p, 0.14) * vh)}, 0)`;
    copy.style.visibility = co < 0.002 ? 'hidden' : 'visible';
  }
  if (cue) cue.style.opacity = (1 - smooth(p / 0.025)).toFixed(3);
  beats.forEach((li, i) => {
    const [i0, i1, o0, o1] = BEATS[i] || BEATS[BEATS.length - 1];
    const kin = smooth((p - i0) / (i1 - i0)), kout = smooth((p - o0) / (o1 - o0));
    li.style.opacity = (kin * (1 - kout)).toFixed(3);
    li.style.transform = `translate3d(0, calc(-50% + ${px((1 - kin) * 36 - kout * 36)}), 0)`;
    if (kin > 0.1 && !beatLit[i]) { beatLit[i] = true; const b = li.querySelector('b[data-count]'); if (b) countUp([b], 1100); }
  });
}
// ---- the pictures behind the later chapters ---------------------------------------------------
// One photograph per chapter, fixed behind the words. Each fades in as its chapter arrives and out
// as it leaves, so neighbours dissolve into each other while the page colour changes, and it drifts
// and settles slowly while the chapter scrolls by. Motion off: no drift, a plain fade.
const pics = [...document.querySelectorAll('.bd-pic')].map((el) => (
  { el, img: el.querySelector('img'), sec: document.getElementById(el.dataset.for), toEnd: !!el.dataset.end, o: -1 }
)).filter((b) => b.sec && b.img);
function picsFrame() {
  for (const b of pics) {
    const r = b.sec.getBoundingClientRect();
    const bottom = b.toEnd ? vh * 9 : r.bottom;
    if (b.img.dataset.src && r.top < vh * 2.5 && bottom > -vh * 1.5) { b.img.src = b.img.dataset.src; delete b.img.dataset.src; }
    // In once the page colour has turned for this chapter; out before it turns for the next one.
    let k = smooth((vh * 0.74 - r.top) / (vh * 0.5)) * smooth((bottom - vh * 0.72) / (vh * 0.28));
    if (b.sec === sigEl && live && fly.ready) k = 0;   // on the stage the flight's last frame is this picture
    if (REDUCE) k = k > 0.5 ? 1 : 0;
    if (Math.abs(k - b.o) > 0.0015 || (k === 0) !== (b.o === 0)) {
      b.o = k;
      b.el.style.opacity = k.toFixed(3);
      if (REDUCE) b.el.classList.toggle('on', k > 0);
      b.el.style.visibility = k > 0 ? 'visible' : '';
    }
    if (k > 0 && !REDUCE) {
      const q = clamp((vh - r.top) / (vh + r.height));   // 0 as the chapter arrives, 1 as it has gone
      const w = b.el.offsetWidth, h = b.el.offsetHeight;
      b.img.style.transform = `translate3d(${px(-P.x * 12 + (q - 0.5) * w * 0.05)}, ${px(-P.y * 8 + (0.5 - q) * h * 0.09)}, 0) scale(${(1.1 - q * 0.08).toFixed(4)})`;
    }
  }
}
if (!REDUCE) {
  root.classList.add('ch-live');
  if (tally) { shown = 0; setLit(0); totalEl.textContent = '0'; }
}
measure();
figures();
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  field(scrollY);
  spy();
  tallyFrame(dt);
  trackFrame();
  stageFrame(dt);
  picsFrame();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
let lastW = innerWidth;
window.addEventListener('resize', () => { mode(); if (innerWidth !== lastW || !matchMedia('(hover: none)').matches) { lastW = innerWidth; measure(); } });
window.addEventListener('load', measure);
document.fonts?.ready.then(measure);
