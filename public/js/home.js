// NorthGate homepage: preview interactions, reveals and text motion. The compass film lives in film.js.
const root = document.documentElement;
// pref.js decides: the device setting by default, or the visitor's Motion switch.
const REDUCE = root.dataset.motion === 'off';
// When the logo entrance plays (intro.js), the hero waits for the logo to land before it appears.
const introDone = root.classList.contains('intro-play')
  ? new Promise((r) => { window.addEventListener('ng:intro-done', r, { once: true }); setTimeout(r, 9500); })
  : Promise.resolve();

// ---------------- dashboard preview (delivery disabled) ----------------
(function preview() {
  const form = document.getElementById('approve-demo');
  if (!form) return;
  const tick = document.getElementById('read-tick');
  const approve = form.querySelector('.b-approve');
  const status = document.getElementById('approve-status');
  tick.addEventListener('change', () => {
    approve.disabled = !tick.checked;
    status.textContent = tick.checked
      ? 'Ready. In the workspace, Approve opens an 8-second undo before n8n sends to the test inbox.'
      : 'Nothing is sent until Pablo approves. After approval there is an 8-second undo.';
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    status.textContent = 'Delivery is disabled in this preview. Nothing was sent. Sign in to try the full approval step.';
  });
  form.querySelector('.b-edit').addEventListener('click', () => {
    status.textContent = 'In the workspace, an edited draft is re-checked in code before it can be approved.';
  });
  form.querySelector('.b-reject').addEventListener('click', () => {
    status.textContent = 'In the workspace, rejecting asks for a reason and writes it to the audit history.';
  });
})();

// ---------------- what-if score: untick a reason and the ring, the bars and the total follow ----------------
// A view only: nothing is stored and Luis's real score stays 73.
(function whatIf() {
  const checks = [...document.querySelectorAll('.reason input[type="checkbox"]')];
  const total = document.querySelector('.pv-total b');
  const state = document.getElementById('whatif-state');
  const reset = document.getElementById('whatif-reset');
  if (!checks.length || !total || !state || !reset) return;
  const GROUPS = [['intent', 40], ['behavior', 40], ['relationship', 20]];
  const REAL = checks.reduce((s, c) => s + Number(c.value), 0);
  const paint = () => {
    let run = 0, off = 0;
    GROUPS.forEach(([g, max]) => {
      const v = checks.filter((c) => c.dataset.g === g && c.checked).reduce((s, c) => s + Number(c.value), 0);
      const arc = document.querySelector('.ring .a-' + g);
      arc?.setAttribute('stroke-dasharray', `${v} 100`);
      arc?.setAttribute('stroke-dashoffset', String(-run));
      const part = document.querySelector('.parts .g-' + g);
      if (part) {
        part.querySelector('output').textContent = `${v} / ${max}`;
        part.querySelector('.fill').style.width = `${(v / max) * 100}%`;
      }
      run += v;
    });
    checks.forEach((c) => { c.closest('.reason').classList.toggle('off', !c.checked); if (!c.checked) off += 1; });
    total.textContent = String(run);
    total.removeAttribute('aria-label');
    state.textContent = run === REAL
      ? 'Untick a reason to see what it adds to the score.'
      : `What-if: ${run} points without ${off === 1 ? 'that reason' : `those ${off} reasons`}. Luis's real score stays ${REAL}.`;
    reset.hidden = run === REAL;
  };
  checks.forEach((c) => c.addEventListener('change', paint));
  reset.addEventListener('click', () => { checks.forEach((c) => { c.checked = true; }); paint(); checks[0].focus({ preventScroll: true }); });
  window.addEventListener('pageshow', () => { if (checks.some((c) => !c.checked)) paint(); });
})();

// ---------------- the Spanish message and draft, with an English reading for the reviewer ----------------
(function english() {
  const btn = document.getElementById('lang-toggle');
  const msg = document.getElementById('msg-text'), label = document.getElementById('draft-label');
  const subject = document.getElementById('draft-subject'), body = document.getElementById('draft-text');
  if (!btn || !msg || !label || !subject || !body) return;
  const es = { msg: msg.textContent, label: label.textContent, subject: subject.textContent, body: body.textContent };
  const en = {
    msg: 'I am going to transfer 3,086 RSU shares … I have already decided. How long does the transfer take?',
    label: 'English reading · the Spanish text is what Pablo approves',
    subject: 'An offer for you: a free cost basis report for your RSU shares',
    body: `Dear Luis Hernandez:

Thank you for letting us know that you intend to transfer your 3,086 RSU shares to another firm.

On your question about timing, how long a transfer takes depends mainly on the receiving firm. Once we receive your request, we will process it promptly and keep you informed of its progress.

Our offer for you: a free cost basis report for your 3,086 RSU shares

Before your transfer, we would like to offer you a free cost basis report. It includes:
- A record of the purchase price of each lot you hold
- Complete documentation for your new firm from the start
- A useful reference for you and your tax professional

To accept this offer, reply to this email and we will send your report within two business days.

If you have any questions, please contact me at (800) 555-0117.

Sincerely,
Pablo Spencer
Relationship Manager

This message is for education only and is not financial, tax or legal advice.`,
  };
  btn.addEventListener('click', () => {
    const toEn = btn.getAttribute('aria-pressed') !== 'true';
    const t = toEn ? en : es;
    msg.textContent = t.msg; label.textContent = t.label; subject.textContent = t.subject; body.textContent = t.body;
    [msg, subject, body].forEach((el) => { el.lang = toEn ? 'en' : 'es'; });
    btn.setAttribute('aria-pressed', String(toEn));
    btn.textContent = toEn ? 'Back to Spanish' : 'Read in English';
    body.scrollTop = 0;
  });
})();

// ---------------- staggered reveals ----------------
(function reveals() {
  const items = [...document.querySelectorAll('.reveal')];
  if (!('IntersectionObserver' in window) || REDUCE) {
    items.forEach((el) => el.classList.add('in'));
    return;
  }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const sibs = [...en.target.parentElement.querySelectorAll(':scope > .reveal')];
      const i = Math.max(0, sibs.indexOf(en.target));
      en.target.style.transitionDelay = `${i * 80}ms`;
      en.target.classList.add('in');
      io.unobserve(en.target);
    });
  }, { rootMargin: '0px 0px -12% 0px' });
  // The hero copy follows the headline at once; everything below waits until it scrolls into view.
  items.forEach((el) => {
    if (el.closest('.hero')) {
      const i = [...el.parentElement.querySelectorAll(':scope > .reveal')].indexOf(el);
      el.style.transitionDelay = `${320 + i * 110}ms`;
      introDone.then(() => requestAnimationFrame(() => el.classList.add('in')));
    } else io.observe(el);
  });
})();

// ---------------- header: solid on scroll, hides going down, scroll spy and progress ----------------
(function header() {
  const bar = document.querySelector('.bar');
  if (!bar) return;
  const reduce = REDUCE;
  const prog = document.createElement('span');
  prog.className = 'progress';
  prog.setAttribute('aria-hidden', 'true');
  bar.appendChild(prog);
  const links = [...bar.querySelectorAll('nav a[href^="#"]')];
  const sections = links.map((a) => document.querySelector(a.getAttribute('href'))).filter(Boolean);
  let lastY = window.scrollY, ticking = false;
  const update = () => {
    ticking = false;
    const y = window.scrollY, max = document.documentElement.scrollHeight - window.innerHeight;
    bar.classList.toggle('scrolled', y > 24);
    // Hide while reading downwards, come back on any upward scroll or when the bar holds focus.
    if (!reduce && !bar.contains(document.activeElement)) bar.classList.toggle('away', y > 480 && y > lastY + 2 ? true : y < lastY - 2 ? false : bar.classList.contains('away'));
    lastY = y;
    prog.style.transform = `scaleX(${max > 0 ? Math.min(1, y / max) : 0})`;
    const mid = window.innerHeight * 0.4;
    let current = null;
    for (const s of sections) { const r = s.getBoundingClientRect(); if (r.top <= mid && r.bottom > mid) current = s.id; }
    links.forEach((a) => (a.getAttribute('href') === '#' + current ? a.setAttribute('aria-current', 'location') : a.removeAttribute('aria-current')));
  };
  window.addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  bar.addEventListener('focusin', () => bar.classList.remove('away'));
  update();
})();

// ---------------- text motion: words rise, numbers count, bars fill, lists stagger ----------------
(function textMotion() {
  if (REDUCE || !('IntersectionObserver' in window)) return;
  root.classList.add('tm');
  // Split a heading into words (non-breaking spaces stay inside a word) or letters, each in a clipping mask.
  const split = (el, by = 'word') => {
    const text = el.textContent;
    const parts = by === 'letter' ? [...text] : text.split(' ');
    el.setAttribute('aria-label', text);
    el.textContent = '';
    parts.forEach((p, i) => {
      const w = document.createElement('span');
      w.className = 'w'; w.setAttribute('aria-hidden', 'true');
      const inner = document.createElement('span');
      inner.className = 'wi'; inner.textContent = p;
      inner.style.setProperty('--i', i);
      w.appendChild(inner);
      el.appendChild(w);
      if (by === 'word' && i < parts.length - 1) el.appendChild(document.createTextNode(' '));
    });
    el.classList.add('wsplit');
  };
  const h1 = document.querySelector('.hero h1');
  if (h1) {
    split(h1);
    // Wait for the serif briefly, never long: the headline must not sit blank on a slow connection.
    const fontsReady = document.fonts?.ready || Promise.resolve();
    Promise.all([introDone, Promise.race([fontsReady, new Promise((r) => setTimeout(r, 350))])]).then(() => requestAnimationFrame(() => h1.classList.add('in')));
  }
  const heads = [...document.querySelectorAll('main h2')];
  heads.forEach((h) => split(h));
  const foot = document.querySelector('.footer-name');
  if (foot) split(foot, 'letter');

  // Count a number up from zero, keeping any suffix such as %.
  const count = (el) => {
    const m = el.textContent.trim().match(/^(\d+)(.*)$/);
    if (!m) return;
    const end = Number(m[1]), suffix = m[2], t0 = performance.now(), dur = 1100;
    el.setAttribute('aria-label', el.textContent.trim());
    const step = (t) => {
      const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(end * e) + suffix;
      if (k < 1) requestAnimationFrame(step);
    };
    el.textContent = '0' + suffix;
    requestAnimationFrame(step);
  };
  const counters = [...document.querySelectorAll('.stat, .pv-total b')];

  // Children of these lists arrive one after another.
  const lists = [...document.querySelectorAll('.reasons, .checks, .parts')];
  lists.forEach((l) => [...l.children].forEach((c, i) => c.style.setProperty('--i', i)));
  lists.forEach((l) => l.classList.add('stagger'));

  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      const el = en.target;
      if (counters.includes(el)) count(el);
      el.classList.add('in');
      io.unobserve(el);
    });
  }, { rootMargin: '0px 0px -15% 0px' });
  [...heads, ...counters, ...lists, foot].filter(Boolean).forEach((el) => io.observe(el));

  // Main buttons lean toward a fine pointer, then settle.
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.querySelectorAll('.hero .btn, .close .btn').forEach((b) => {
      b.addEventListener('pointermove', (e) => {
        const r = b.getBoundingClientRect();
        b.style.transform = `translate(${((e.clientX - r.left) / r.width - 0.5) * 10}px, ${((e.clientY - r.top) / r.height - 0.5) * 8}px)`;
      });
      b.addEventListener('pointerleave', () => { b.style.transform = ''; });
    });
  }
})();
