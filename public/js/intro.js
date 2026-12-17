// The entrance: "NorthGate" rises in, large, in the middle of a dark screen. Then the gold compass spins in
// from the centre and lands exactly where it lives in the hero, while the name glides up into the header.
// The dark screen lifts as they land. A click, key, wheel or touch hurries it to the end.
// Review switches: ?intro=1 plays it again, ?introslow=N plays it N times slower, ?introat=ms holds a frame.
const root = document.documentElement;
const intro = document.querySelector('.intro');
if (intro && root.classList.contains('intro-play')) run();
else intro?.remove();

function run() {
  const brand = intro.querySelector('.intro-brand');
  const word = intro.querySelector('.ib-word');
  const mark = intro.querySelector('.ib-mark');
  const compass = intro.querySelector('.intro-compass');
  const target = document.querySelector('.bar .brand');
  const film = document.querySelector('.film');
  root.classList.add('intro-fly');   // the live compass waits out of sight until the flying one lands on it

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const inOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const out = (t) => 1 - (1 - t) ** 3;
  const back = (t) => { const c = 1.5; return 1 + (c + 1) * (t - 1) ** 3 + c * (t - 1) ** 2; };
  const seg = (t, a, b) => clamp((t - a) / (b - a));

  // The name's letters, each in its own clipping mask so they can rise.
  const letters = [...word.textContent].map((ch) => {
    const w = document.createElement('span'); w.className = 'ib-l';
    const i = document.createElement('span'); i.textContent = ch;
    w.appendChild(i); return i;
  });
  word.textContent = '';
  letters.forEach((i) => word.appendChild(i.parentNode));

  const NAME = 1000, SPIN_A = 900, LAND = 2350, HANDOFF = 2700;
  const FREEZE = +((location.search.match(/[?&]introat=(\d+)/) || [])[1] ?? -1);
  let speed = 1 / (+(location.search.match(/[?&]introslow=(\d+)/) || [])[1] || 1), tl = 0, last = 0, done = false;
  const hurry = () => { if (tl < SPIN_A) tl = SPIN_A; speed = 2.6; };
  ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((e) => window.addEventListener(e, hurry, { passive: true, once: true }));

  // Measured once at the start: where the name sits now, where the header logo is, where the compass lives.
  let from, to, home;
  const measure = () => {
    brand.style.transform = 'none';
    from = brand.getBoundingClientRect();
    to = target.getBoundingClientRect();
    // The compass lands where it stands on arrival: the film in the gate's doorway on the lake stage,
    // or the compass in the lake picture on a phone (same square frame, so the two match).
    const inPic = document.querySelector('.scn-compass');
    const f = (inPic && inPic.offsetWidth ? inPic : film).getBoundingClientRect();
    home = { x: f.left + f.width / 2, y: f.top + f.height / 2, s: f.width };
  };

  const finish = () => {
    if (done) return;
    done = true;
    root.classList.remove('intro-play', 'intro-fly', 'gate-rise');
    intro.remove();
    window.dispatchEvent(new Event('ng:intro-done'));
  };

  function frame(now) {
    if (done) return;
    if (!last) last = now;
    tl += (now - last) * speed; last = now;
    const t = FREEZE >= 0 ? FREEZE : tl;
    const vw = innerWidth, vh = innerHeight;

    // 1. The name rises letter by letter, the mark fades up beside it.
    letters.forEach((l, i) => {
      const k = out(seg(t, 80 + i * 45, 620 + i * 45));
      l.style.transform = `translate3d(0, ${((1 - k) * 105).toFixed(1)}%, 0)`;
    });
    mark.style.opacity = out(seg(t, 0, 520)).toFixed(3);
    mark.style.transform = `scale(${(0.8 + 0.2 * out(seg(t, 0, 620))).toFixed(4)})`;

    // 2. The name glides up into the header, shrinking to the logo's size.
    const g = inOut(seg(t, NAME + 150, LAND - 100));
    const k = 1 + (to.width / from.width - 1) * g;
    brand.style.transform = `translate3d(${((to.left - from.left) * g).toFixed(2)}px, ${((to.top - from.top) * g).toFixed(2)}px, 0) scale(${k.toFixed(5)})`;

    // 3. The compass spins in from the middle and lands on its place in the hero.
    const c = seg(t, SPIN_A, LAND);
    const p = inOut(c);
    const size = home.s * (0.18 + 0.82 * back(clamp(c * 1.02)));
    const cx = vw / 2 + (home.x - vw / 2) * p;
    const cy = vh * 0.9 + (home.y - vh * 0.9) * p - Math.sin(Math.PI * p) * vh * 0.1;   // rises from below the name in a gentle arc
    const spin = -720 * (1 - out(c));
    const tilt = 28 * Math.sin(Math.PI * c) * (1 - c);
    compass.style.width = compass.style.height = `${home.s}px`;
    compass.style.opacity = (t < SPIN_A ? 0 : out(seg(t, SPIN_A, SPIN_A + 260)) * (1 - seg(t, LAND + 60, HANDOFF))).toFixed(3);
    compass.style.transform = `translate3d(${(cx - home.s / 2).toFixed(2)}px, ${(cy - home.s / 2).toFixed(2)}px, 0) perspective(1200px) rotateX(${tilt.toFixed(2)}deg) rotate(${spin.toFixed(2)}deg) scale(${(size / home.s).toFixed(5)})`;

    // The dark screen lifts as everything lands; the live compass takes over underneath.
    intro.style.setProperty('--veil', (1 - out(seg(t, NAME + 500, LAND + 100))).toFixed(3));

    if (t >= NAME + 250) root.classList.add('gate-rise');   // the gate builds up as the compass flies to it
    if (t >= LAND) root.classList.remove('intro-fly');
    if (FREEZE >= 0) return;
    if (t >= HANDOFF) { finish(); return; }
    requestAnimationFrame(frame);
  }

  const imgs = [mark, compass];
  const ready = Promise.all(imgs.map((i) => (i.decode ? i.decode().catch(() => {}) : Promise.resolve())));
  const fonts = document.fonts?.ready || Promise.resolve();
  Promise.race([Promise.all([ready, fonts]), new Promise((r) => setTimeout(r, 1500))]).then(() => requestAnimationFrame(() => requestAnimationFrame(() => { measure(); requestAnimationFrame(frame); })));   // two frames, so chapters.js has placed the compass
  if (FREEZE < 0) setTimeout(finish, 9000); // never trap the page behind the entrance
}
