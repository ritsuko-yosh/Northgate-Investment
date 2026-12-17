// NorthGate home: the gold compass, the coin behind it, and the needle that becomes the N.
//   still : the compass as a picture with a clear background
//   melt  : the compass liquefies and leaves the dollar coin behind it (scrubbed by scroll)
//   mark  : at Meet NorthGate the coin closes to the heart of the needle, the blades open out from it,
//           the pillars rise beside it and it finds north and locks across them: the N
// On the lake stage (a desktop with motion on, chapters.js) all of this happens over the photograph and
// the flight, so the melt is drawn from frames with a clear background (four sheets, on a canvas).
// Everywhere else the page is dark behind it and the melt is the film clip itself.
// Pointer: the object wobbles like jelly (springy squash and stretch from the cursor's speed, and a liquid
// ripple that swells on arrival and settles). Over the compass a soft lens also shows the coin behind it.
// On phones a tap opens the lens and sets off the wobble.
// Clips load as blobs, so seeking works on any host. Motion off shows the stills only.
const root = document.documentElement;
const REDUCE = root.dataset.motion === 'off';
const film = document.querySelector('.film');

// On the lake stage the melt runs the length of the flight, as parts of the pinned scroll (chapters.js).
const M0 = 0.33, M1 = 0.87;
// The compass inside the film frame (centre and width), and the coin the melt ends on. The needle's
// coin is smaller and sits at the needle's pivot (the same numbers as .fm-needle in site.css).
const FX = 0.4863, FY = 0.4771, CF = 0.6445;
const COIN = { x: 0.489, y: 0.475, d: 0.616 }, PIVOT = { x: 0.4985, y: 0.4812, d: 0.1445 };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };

if (film) start();

function start() {
  const stillA = film.querySelector('.film-still-a');
  const stillB = film.querySelector('.film-still-b');
  const hint = document.querySelector('.film-hint');
  const sec = (id) => document.getElementById(id);
  const hero = sec('top'), signals = sec('signals'), meet = sec('meet'), why = sec('see-why');

  // Scroll ranges, in page pixels, measured from the sections themselves.
  let R = {};
  function measure() {
    const vh = window.innerHeight;
    const top = (el) => el.getBoundingClientRect().top + window.scrollY;
    // On the lake stage (chapters.js pins the first screen) the melt waits until the camera is through
    // the gate. Elsewhere the compass appears in its corner once the picture has started to leave.
    const pinned = root.classList.contains('stage-live');
    const pin = Math.max(1, hero.offsetHeight - vh);
    const small = matchMedia('(max-width: 900px)').matches;
    R = {
      vh, pinned, pin,
      showFrom: small ? vh * 0.05 : vh * 0.6,
      showTo: small ? vh * 0.3 : vh * 0.9,
      meltFrom: pinned ? pin * M0 : (small ? vh * 0.3 : vh * 0.9),
      meltTo: pinned ? pin * M1 : (small ? vh * 1.05 : vh * 1.6),
      // On a desktop the coin stays small beside the signals and the N forms as Meet NorthGate comes up.
      formFrom: small ? top(signals) + vh * 0.2 : top(meet) - vh * 0.85,
      formTo: top(meet) + vh * 0.1,
      fadeFrom: top(why) - vh * 0.85,
      fadeTo: top(why) - vh * 0.3,
      heroEnd: top(hero) + hero.offsetHeight,
    };
    if (R.formFrom < R.meltTo + vh * 0.2) R.formFrom = R.meltTo + vh * 0.2;
  }

  // Motion off: two stills, the compass and then the mark, nothing plays.
  if (REDUCE) {
    measure();
    const paint = () => {
      const y = window.scrollY;
      stillB.style.opacity = y > (R.formFrom + R.formTo) / 2 ? 1 : 0;
      stillA.style.opacity = y > (R.formFrom + R.formTo) / 2 ? 0 : 1;
      // The lake picture has its own compass, so this one waits until the picture has gone.
      film.style.opacity = y > R.fadeTo || y < R.showTo ? 0 : 1;
    };
    window.addEventListener('scroll', paint, { passive: true });
    window.addEventListener('resize', () => { measure(); paint(); });
    paint();
    return;
  }

  root.classList.add('film-on');
  const clips = {
    loop: { url: '/assets/film/loop.mp4', loop: true },
    melt: { url: '/assets/film/melt.mp4' },
  };
  const body = film.querySelector('.film-body');
  const markEl = film.querySelector('.film-mark');
  const pl = film.querySelector('.fm-left'), pr = film.querySelector('.fm-right'), nd = film.querySelector('.fm-needle');
  const disp = document.querySelector('#jelly feDisplacementMap');
  const turb = document.querySelector('#jelly feTurbulence');
  for (const [name, c] of Object.entries(clips)) {
    const v = document.createElement('video');
    v.className = 'film-clip film-' + name;
    v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true');
    if (c.loop) v.loop = true;
    body.insertBefore(v, markEl);
    Object.assign(c, { v, ready: false, asked: false, cur: 0, shown: 0 });
  }
  // Each kind of page fetches only what it shows: the clips off the stage, the cut-out frames on it.
  function ask(c) {
    if (c.asked) return;
    c.asked = true;
    fetch(c.url).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(r.status))))
      .then((b) => {
        c.v.src = URL.createObjectURL(b);
        c.v.addEventListener('loadeddata', () => { c.ready = true; if (c.loop) c.v.play().catch(() => {}); }, { once: true });
      })
      .catch(() => { /* the stills stay */ });
  }
  // The melt with a clear background: 61 frames, 16 to a sheet, 448px each.
  const SEQ = { n: 61, per: 16, cols: 4, px: 448, sheets: [], asked: false, cur: 0, drawn: -1, shown: 0 };
  const cv = document.createElement('canvas');
  cv.className = 'film-seq'; cv.width = cv.height = SEQ.px; cv.setAttribute('aria-hidden', 'true');
  body.insertBefore(cv, markEl);
  const ctx = cv.getContext('2d');
  function askSeq() {
    if (SEQ.asked) return;
    SEQ.asked = true;
    for (let i = 0; i < Math.ceil(SEQ.n / SEQ.per); i++) {
      const im = new Image();
      im.decoding = 'async';
      im.onload = () => { SEQ.sheets[i] = im; SEQ.drawn = -1; };
      im.src = `/assets/film/melt-a-${i}.webp`;
    }
  }
  // Draws the frame for p (0 to 1). False until that frame's sheet has arrived.
  function drawSeq(p, dt) {
    SEQ.cur += (p - SEQ.cur) * (1 - Math.exp(-dt * 16));
    if (Math.abs(p - SEQ.cur) < 0.0005) SEQ.cur = p;
    const k = Math.round(clamp(SEQ.cur) * (SEQ.n - 1));
    const sheet = SEQ.sheets[Math.floor(k / SEQ.per)];
    if (!sheet) return false;
    if (k !== SEQ.drawn) {
      const j = k % SEQ.per;
      ctx.clearRect(0, 0, SEQ.px, SEQ.px);
      ctx.drawImage(sheet, (j % SEQ.cols) * SEQ.px, Math.floor(j / SEQ.cols) * SEQ.px, SEQ.px, SEQ.px, 0, 0, SEQ.px, SEQ.px);
      SEQ.drawn = k;
    }
    return true;
  }

  // iOS paints a muted video only after it has played once: prime the scrubbed clips on first touch.
  const prime = () => ['melt'].forEach((k) => {
    const v = clips[k].v;
    if (!v.src) return;
    const p = v.play();
    if (p && p.then) p.then(() => v.pause()).catch(() => {});
  });
  window.addEventListener('touchstart', prime, { once: true, passive: true });
  window.addEventListener('pointerdown', prime, { once: true, passive: true });

  measure();
  let lastW = window.innerWidth;
  window.addEventListener('resize', () => {
    // Phones fire resize when the address bar slides; only re-measure on a real width change.
    if (window.innerWidth !== lastW || !matchMedia('(pointer: coarse)').matches) { lastW = window.innerWidth; measure(); }
  });
  window.addEventListener('load', measure);

  // ---- the pointer: a lens over the compass shows the coin behind ----
  // The film sits under the page (it never blocks a click), so we test the pointer against its circle.
  const peek = film.querySelector('.film-peek');
  const local = (x, y) => {
    const r = film.getBoundingClientRect();
    return { u: (x - r.left) / r.width, v: (y - r.top) / r.height };
  };
  const onCompass = (x, y) => { const { u, v } = local(x, y); return (u - 0.5) ** 2 + (v - 0.5) ** 2 < 0.36 * 0.36; };
  const lens = { u: 0.5, v: 0.5, tu: 0.5, tv: 0.5, r: 0, want: 0 };

  let hinted = false, tapTimer = 0;
  const seen = () => { if (!hinted) { hinted = true; hint?.classList.add('done'); } };
  // Jelly: three springs, loose enough to wobble. sx/sy lean the body along the pointer's motion,
  // sq squashes it, rip drives the liquid ripple.
  const J = { x: 0, vx: 0, y: 0, vy: 0, sq: 0, vsq: 0, rip: 0, vrip: 0, tx: 0, ty: 0, over: false };
  let lastPt = null;
  const kick = (n) => { J.vsq += n * 1.4; J.vrip += n * 42; };
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const over = onCompass(e.clientX, e.clientY);
    const { u, v } = local(e.clientX, e.clientY);
    if (over && !lens.want) { lens.u = u; lens.v = v; }   // open where the pointer enters
    lens.tu = u; lens.tv = v; lens.want = over ? 1 : 0;
    const now = performance.now();
    if (over) {
      if (lensOpen) seen();
      if (!J.over) kick(2.4);                               // arriving squishes it
      if (lastPt) {
        const dtm = Math.max(8, now - lastPt.t) / 1000;
        const pvx = (e.clientX - lastPt.x) / dtm, pvy = (e.clientY - lastPt.y) / dtm;
        J.tx = clamp(pvx / 1700, -1, 1);
        J.ty = clamp(pvy / 1700, -1, 1);
        J.vrip += Math.hypot(J.tx, J.ty) * 6;
      }
    } else if (J.over) kick(-1.2);                          // leaving lets it spring back
    J.over = over;
    lastPt = { x: e.clientX, y: e.clientY, t: now };
  }, { passive: true });
  document.addEventListener('mouseleave', () => { lens.want = 0; J.over = false; J.tx = J.ty = 0; });
  // Touch: a tap on the compass (not on a link or button) opens the lens there for a moment.
  window.addEventListener('pointerup', (e) => {
    if (e.pointerType === 'mouse' || e.target.closest('a, button, input, label, select, textarea')) return;
    if (!onCompass(e.clientX, e.clientY)) return;
    const { u, v } = local(e.clientX, e.clientY);
    lens.u = lens.tu = u; lens.v = lens.tv = v; lens.want = 1; seen(); kick(2.4);
    clearTimeout(tapTimer); tapTimer = setTimeout(() => { lens.want = 0; }, 2200);
  }, { passive: true });

  let y = window.scrollY, ys = y, last = performance.now(), lensOpen = false;
  window.addEventListener('scroll', () => { y = window.scrollY; }, { passive: true });

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    // Ease the scroll position so a trackpad flick or a wheel notch never jumps a frame.
    ys += (y - ys) * (1 - Math.exp(-dt * 10));
    if (Math.abs(y - ys) < 0.5) ys = y;
    // The lens glides after the pointer and opens or closes softly.
    const k = 1 - Math.exp(-dt * 12);
    lens.u += (lens.tu - lens.u) * k; lens.v += (lens.tv - lens.v) * k;
    lens.r += ((lens.want ? 0.24 : 0) - lens.r) * (1 - Math.exp(-dt * (lens.want ? 9 : 7)));

    // Jelly springs: low damping, so it overshoots and wobbles a few times before it settles.
    J.tx *= Math.exp(-dt * 6); J.ty *= Math.exp(-dt * 6);   // the lean fades when the pointer stops
    J.vx += (-90 * (J.x - J.tx) - 7 * J.vx) * dt; J.x += J.vx * dt;
    J.vy += (-90 * (J.y - J.ty) - 7 * J.vy) * dt; J.y += J.vy * dt;
    J.vsq += (-140 * J.sq - 6 * J.vsq) * dt; J.sq += J.vsq * dt;
    J.vrip += (-30 * J.rip - 7 * J.vrip) * dt; J.rip += J.vrip * dt;
    const sq = clamp(J.sq * 0.06, -0.11, 0.11);
    const jx = clamp(J.x, -1.2, 1.2), jy = clamp(J.y, -1.2, 1.2);
    body.style.transform = `translate3d(${(jx * 14).toFixed(2)}px, ${(jy * 14).toFixed(2)}px, 0) skew(${(-jx * 10).toFixed(2)}deg, ${(-jy * 6).toFixed(2)}deg) scale(${(1 + sq + Math.abs(jx) * 0.04).toFixed(4)}, ${(1 - sq * 0.8 + Math.abs(jy) * 0.04).toFixed(4)})`;
    const rip = clamp(Math.abs(J.rip) + (J.over ? 6 : 0), 0, 46);
    if (rip > 0.4) {
      body.classList.add('jelly');
      disp.setAttribute('scale', rip.toFixed(1));
      const tt = now / 1000;
      turb.setAttribute('baseFrequency', `${(0.009 + Math.sin(tt * 1.3) * 0.002).toFixed(4)} ${(0.012 + Math.cos(tt * 1.1) * 0.002).toFixed(4)}`);
    } else body.classList.remove('jelly');

    const pinned = R.pinned;
    const pMelt = clamp((ys - R.meltFrom) / (R.meltTo - R.meltFrom));
    const pForm = clamp((ys - R.formFrom) / (R.formTo - R.formFrom));
    const out = ease((ys - R.fadeFrom) / (R.fadeTo - R.fadeFrom));
    // Past the signals the coin becomes the needle (pN), then the N forms around it (q).
    const pN = clamp(pForm / 0.35);
    const q = clamp((pForm - 0.35) / 0.65);
    if (pMelt > 0.3) seen();
    // Off the stage, only the still is shown over the lake photograph (chapters.js sets .on-photo).
    const photo = root.classList.contains('on-photo');
    const appear = pinned ? 1 : ease((ys - R.showFrom) / (R.showTo - R.showFrom));
    // The compass, then the coin, give way as the needle opens.
    const coinO = 1 - ease((pN - 0.18) / 0.3);
    // The coin closes to the needle's heart: it shrinks to the size of the needle's own coin, at the pivot.
    const cz = ease(pN / 0.55);
    const heart = pN > 0.001
      ? `translate(${((PIVOT.x - COIN.x) * 100 * cz).toFixed(3)}%, ${((PIVOT.y - COIN.y) * 100 * cz).toFixed(3)}%) scale(${(1 - (1 - PIVOT.d / COIN.d) * cz).toFixed(4)})`
      : '';

    let which, bodyShown = 0;
    if (pinned) {
      askSeq();
      which = pMelt > 0.001 ? 'seq' : 'still';
      const has = drawSeq(pMelt, dt);
      SEQ.shown += ((which === 'seq' && has ? 1 : 0) - SEQ.shown) * (1 - Math.exp(-dt * 16));
      if (SEQ.shown < 0.01) SEQ.shown = 0;
      cv.style.opacity = (SEQ.shown * coinO).toFixed(3);
      cv.style.transform = heart;
      bodyShown = SEQ.shown;
      for (const c of Object.values(clips)) { c.shown = 0; c.v.style.opacity = 0; if (c.ready && !c.v.paused) c.v.pause(); }
    } else {
      ask(clips.loop); ask(clips.melt);
      // Which clip is on screen: the loop at rest, the melt while the compass opens.
      which = photo ? 'still' : pMelt > 0.001 || pForm > 0 ? 'melt' : 'loop';
      for (const [name, c] of Object.entries(clips)) {
        const want = name === which && c.ready ? 1 : 0;
        c.shown += (want - c.shown) * (1 - Math.exp(-dt * (photo ? 30 : 9)));
        if (photo && c.shown < 0.02) c.shown = 0;
        c.v.style.opacity = (c.shown * (name === 'melt' ? coinO : 1)).toFixed(3);
        bodyShown = Math.max(bodyShown, c.shown);
      }
      const melt = clips.melt.v;
      melt.style.transformOrigin = `${COIN.x * 100}% ${COIN.y * 100}%`;
      melt.style.transform = heart;
      cv.style.opacity = 0;
      // The loop rests while it is hidden and picks up again when the compass is back.
      const loop = clips.loop;
      if (loop.ready) {
        if (which === 'loop' && loop.v.paused) loop.v.play().catch(() => {});
        if (which !== 'loop' && !loop.v.paused && loop.shown < 0.02) { loop.v.pause(); loop.v.currentTime = 0; }
      }
      scrub(clips.melt, pMelt, dt);
    }
    // The still stands in until a clip or a frame is there to show, and hands over to it softly.
    stillA.style.opacity = ((1 - bodyShown) * coinO).toFixed(3);
    stillA.style.transformOrigin = `${COIN.x * 100}% ${COIN.y * 100}%`;
    stillA.style.transform = heart;
    assemble(pN, q, now / 1000);

    root.classList.toggle('film-dim', ys > R.heroEnd - R.vh * 0.7 && matchMedia('(max-width: 900px)').matches);
    film.style.opacity = ((1 - out) * appear).toFixed(3);
    // A clip has a dark background and blends into the dark page; pictures and frames are cut out.
    film.classList.toggle('solid', pinned || photo || pForm > 0.34);
    film.style.visibility = out > 0.995 ? 'hidden' : 'visible';
    // A slow drift keeps the object alive between moves.
    const t = now / 1000;
    film.style.setProperty('--drift', `${(Math.sin(t * 0.7) * 6).toFixed(2)}px`);
    // The lens only works on the whole compass, so it closes as soon as the melt starts.
    lensOpen = pinned ? pMelt < 0.001 && pN === 0 : which === 'loop';
    // The hint shows while the compass can be played with. On the stage it sits under the compass,
    // wherever the camera has taken it.
    let hintOn;
    if (pinned) {
      hintOn = root.classList.contains('intro-play') ? 0 : 1 - ease((ys - R.meltFrom + R.pin * 0.04) / (R.pin * 0.03));
      if (hint && hintOn > 0 && !hinted) {
        const r = film.getBoundingClientRect();
        hint.style.transform = `translate3d(${(r.left + r.width * FX - 140).toFixed(1)}px, ${(r.top + r.height * (FY + CF / 2) + 14).toFixed(1)}px, 0)`;
      }
    } else {
      if (hint && hint.style.transform) hint.style.transform = '';
      hintOn = clamp(1 - ys / (R.vh * 0.2)) * appear;
    }
    hint?.style.setProperty('opacity', String(hinted ? 0 : hintOn.toFixed(3)));
    const lr = lensOpen ? lens.r : 0;
    peek.style.setProperty('--lx', (lens.u * 100).toFixed(2) + '%');
    peek.style.setProperty('--ly', (lens.v * 100).toFixed(2) + '%');
    peek.style.setProperty('--lr', (lr * 100).toFixed(2) + '%');
    peek.style.visibility = lr > 0.002 ? 'visible' : 'hidden';
  }

  // The needle opens from the coin (n), then the N forms around it (q): the pillars rise one after the
  // other, and the needle hunts for north and locks across them.
  function assemble(n, q, t) {
    const on = n > 0.001;
    markEl.style.visibility = on ? 'visible' : 'hidden';
    if (!on) { stillB.style.opacity = 0; return; }
    const rise = (el, from) => {
      const a = clamp((q - from) / 0.34), e = 1 - (1 - a) ** 3;
      el.style.opacity = ease(a * 1.6).toFixed(3);
      el.style.transform = `translate3d(0, ${((1 - e) * 55).toFixed(2)}%, 0) scaleY(${(0.7 + 0.3 * e).toFixed(4)})`;
    };
    rise(pl, 0.06); rise(pr, 0.2);
    // Opening: the blades grow out of the coin while the needle spins down to rest, like a compass let go.
    const grow = 1 - (1 - n) ** 3;
    const spin = n >= 1 ? 0 : 150 * Math.exp(-3.6 * n) * Math.cos(9.5 * n) * (1 - n);
    // At rest it is never quite still: a slow sway, and it leans with the pointer.
    const rest = ease((n - 0.85) / 0.15) * (1 - ease(q / 0.12));
    const sway = rest * (Math.sin(t * 0.9) * 2.2 + clamp(J.x, -1, 1) * 5);
    // Finding north: a wobble that dies away as it locks.
    const b = clamp((q - 0.44) / 0.42);
    const hunt = b <= 0 || b >= 1 ? 0 : 40 * Math.exp(-3 * b) * Math.sin(11 * b) * (1 - b);
    nd.style.opacity = ease(n / 0.3).toFixed(3);
    nd.style.setProperty('--nr', `${(5 + 82 * ease((n - 0.04) / 0.8)).toFixed(2)}%`);
    nd.style.transform = `rotate(${(spin + sway + hunt).toFixed(2)}deg) scale(${(0.62 + 0.38 * grow).toFixed(4)})`;
    // The N stays as built: these same pieces at rest (Motion off shows them as one picture).
  }

  function scrub(c, p, dt) {
    if (!c.ready || c.v.seeking) return;      // never queue a seek while the decoder is busy
    c.cur += (p - c.cur) * (1 - Math.exp(-dt * 16));
    if (Math.abs(p - c.cur) < 0.0005) c.cur = p;
    const t = clamp(c.cur, 0, 0.999) * (c.v.duration || 1);
    if (Math.abs(c.v.currentTime - t) > 0.01) { try { c.v.currentTime = t; } catch (e) { /* not seekable yet */ } }
  }

  requestAnimationFrame(frame);
}
