// NorthGate home: the gold compass film.
//   loop : the needle swings and settles (plays by itself while nothing else is happening)
//   melt : the compass liquefies and leaves the dollar coin behind it (scrubbed by scroll out of the hero)
//   mark : the coin shrinks into a pivot, the two pillars rise one after the other and the needle
//          swings round like a compass and locks across them: the N assembles (scrubbed down to Meet NorthGate)
// Pointer: the object wobbles like jelly (springy squash and stretch from the cursor's speed, and a liquid
// ripple that swells on arrival and settles). Over the compass a soft lens also shows the coin behind it.
// On phones a tap opens the lens and sets off the wobble.
// Clips load as blobs, so seeking works on any host. Motion off shows the stills only.
const root = document.documentElement;
const REDUCE = root.dataset.motion === 'off';
const film = document.querySelector('.film');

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
    R = {
      vh,
      meltFrom: vh * 0.05,
      meltTo: vh * 0.75,
      formFrom: top(signals) + vh * 0.2,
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
      film.style.opacity = y > R.fadeTo ? 0 : 1;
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
    Object.assign(c, { v, ready: false, cur: 0, shown: 0 });
    fetch(c.url).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(r.status))))
      .then((b) => {
        v.src = URL.createObjectURL(b);
        v.addEventListener('loadeddata', () => { c.ready = true; if (c.loop) v.play().catch(() => {}); }, { once: true });
      })
      .catch(() => { /* the stills stay */ });
  }

  // iOS paints a muted video only after it has played once: prime the scrubbed clips on first touch.
  const prime = () => ['melt'].forEach((k) => {
    const v = clips[k].v;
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
      seen();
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

  let y = window.scrollY, ys = y, last = performance.now();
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

    const sMelt = clamp((ys - R.meltFrom) / (R.meltTo - R.meltFrom));
    const pMelt = sMelt;
    const pForm = clamp((ys - R.formFrom) / (R.formTo - R.formFrom));
    const out = ease((ys - R.fadeFrom) / (R.fadeTo - R.fadeFrom));
    if (sMelt > 0.3) seen();

    // Which clip is on screen: the loop at rest, the melt while the compass opens, the form past the coin.
    const which = pMelt > 0.001 || pForm > 0 ? 'melt' : 'loop';
    for (const [name, c] of Object.entries(clips)) {
      const want = name === which && c.ready ? 1 : 0;
      c.shown += (want - c.shown) * (1 - Math.exp(-dt * 14));
      c.v.style.opacity = c.shown.toFixed(3);
    }
    // Stills stand in until a clip has a frame to show.
    const anyClip = Object.values(clips).some((c) => c.ready);
    stillA.style.opacity = anyClip || pForm > 0.001 ? 0 : 1;
    stillB.style.opacity = 0;
    assemble(pForm);

    // The loop rests while it is hidden and picks up again when the compass is back.
    const loop = clips.loop;
    if (loop.ready) {
      if (which === 'loop' && loop.v.paused) loop.v.play().catch(() => {});
      if (which !== 'loop' && !loop.v.paused && loop.shown < 0.02) { loop.v.pause(); loop.v.currentTime = 0; }
    }
    scrub(clips.melt, pMelt, dt);

    root.classList.toggle('film-dim', ys > R.heroEnd - R.vh * 0.7 && matchMedia('(max-width: 900px)').matches);
    film.style.opacity = (1 - out).toFixed(3);
    film.classList.toggle('solid', pForm > 0.34);
    film.style.visibility = out > 0.995 ? 'hidden' : 'visible';
    // A slow drift keeps the object alive between moves.
    const t = now / 1000;
    film.style.setProperty('--drift', `${(Math.sin(t * 0.7) * 6).toFixed(2)}px`);
    hint?.style.setProperty('opacity', String(hinted ? 0 : clamp(1 - ys / (R.vh * 0.2))));
    // The lens only works on the whole compass, so it closes as soon as the melt starts.
    const lr = which === 'loop' ? lens.r : 0;
    peek.style.setProperty('--lx', (lens.u * 100).toFixed(2) + '%');
    peek.style.setProperty('--ly', (lens.v * 100).toFixed(2) + '%');
    peek.style.setProperty('--lr', (lr * 100).toFixed(2) + '%');
    peek.style.visibility = lr > 0.002 ? 'visible' : 'hidden';
  }

  // The N assembles from its parts: the coin closes into the pivot, the pillars rise, the needle swings and locks.
  function assemble(p) {
    markEl.style.visibility = p > 0.001 ? 'visible' : 'hidden';
    const melt = clips.melt.v;
    const c = ease(p / 0.3);
    melt.style.transformOrigin = '49.9% 47.95%';
    melt.style.transform = p > 0.001 ? `scale(${(1 - c * 0.86).toFixed(4)})` : '';
    if (p > 0.001) melt.style.opacity = String(clips.melt.shown * (1 - ease((p - 0.18) / 0.14)));
    const rise = (el, from) => {
      const a = clamp((p - from) / 0.3), e = 1 - (1 - a) ** 3;
      el.style.opacity = ease(a * 1.6).toFixed(3);
      el.style.transform = `translate3d(0, ${((1 - e) * 55).toFixed(2)}%, 0) scaleY(${(0.7 + 0.3 * e).toFixed(4)})`;
    };
    rise(pl, 0.12); rise(pr, 0.24);
    const b = clamp((p - 0.4) / 0.5);
    // A compass needle finding north: a big swing that overshoots twice and locks.
    const swing = b >= 1 ? 0 : 200 * Math.exp(-4.2 * b) * Math.cos(9.5 * b);
    nd.style.opacity = ease(b * 4).toFixed(3);
    nd.style.transform = `rotate(${swing.toFixed(2)}deg) scale(${(0.55 + 0.45 * (1 - (1 - b) ** 3)).toFixed(4)})`;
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
