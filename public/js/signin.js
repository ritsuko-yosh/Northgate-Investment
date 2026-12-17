// Sign-in: pick who you are, passcode, six-digit code, then the workspace.
// Motion follows pref.js (device setting or the Motion switch).
const root = document.documentElement;
const MOTION = root.dataset.motion === 'on';
root.classList.toggle('motion', MOTION);
const $ = (id) => document.getElementById(id);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let challenge = null;
let timer = null;

async function post(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'northgate' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Something went wrong.');
  return j;
}

// Already signed in? Go straight to the workspace.
fetch('/api/me').then((r) => (r.ok ? r.json() : null)).then((j) => { if (j) location.replace(j.user.role === 'client' ? '/portal/' : '/app/'); }).catch(() => {});

// ---------- headline rises word by word ----------
if (MOTION) {
  const h = document.querySelector('.si-copy h1');
  const text = h.textContent.trim();
  h.setAttribute('aria-label', text);
  h.textContent = '';
  text.split(/\s+/).forEach((word, i) => {
    const w = document.createElement('span'); w.className = 'w'; w.setAttribute('aria-hidden', 'true');
    const wi = document.createElement('span'); wi.className = 'wi'; wi.textContent = word;
    wi.style.setProperty('--i', i);
    w.append(wi); h.append(w, ' ');
  });
}

// ---------- the compass: its needle swings and settles, and it leans toward the pointer ----------
const compass = $('compass');
if (MOTION && compass) {
  const v = document.createElement('video');
  v.muted = true; v.loop = true; v.playsInline = true; v.preload = 'auto';
  v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true');
  const body = compass.querySelector('.si-c-body');
  // Only once a frame is really on screen does the clip replace the still (never both needles at once).
  v.addEventListener('playing', () => { v.classList.add('on'); body.classList.add('playing'); }, { once: true });
  v.addEventListener('error', () => { v.classList.remove('on'); body.classList.remove('playing'); });
  v.src = '/assets/film/loop.mp4';
  body.append(v);
  v.play().catch(() => { /* the still stays */ });
}
if (MOTION && compass && matchMedia('(pointer: fine)').matches) {
  let raf = 0;
  addEventListener('pointermove', (e) => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      const x = e.clientX / innerWidth - 0.5, y = e.clientY / innerHeight - 0.5;
      compass.style.translate = `${(x * 18).toFixed(1)}px ${(y * 14).toFixed(1)}px`;
      compass.style.rotate = `${(x * 5).toFixed(2)}deg`;
    });
  });
}

// ---------- steps ----------
const steps = [...document.querySelectorAll('.si-steps li')];
function setStep(n) {
  steps.forEach((li, i) => {
    li.classList.toggle('done', i + 1 < n);
    if (i + 1 === n) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
  });
}
async function show(from, to) {
  if (MOTION) { from.classList.add('leave'); await wait(200); from.classList.remove('leave'); }
  from.hidden = true;
  to.hidden = false;
  if (MOTION) { to.classList.remove('enter'); void to.offsetWidth; to.classList.add('enter'); }
}
function shake() {
  if (!MOTION) return;
  const c = $('card'); c.classList.remove('shake'); void c.offsetWidth; c.classList.add('shake');
}
function busy(btn, on) { btn.disabled = on; btn.classList.toggle('busy', on); }

// ---------- step 1: who you are and the passcode ----------
const pw = $('passcode');
$('pw-show').addEventListener('click', (e) => {
  const showing = pw.type === 'text';
  pw.type = showing ? 'password' : 'text';
  e.currentTarget.textContent = showing ? 'Show' : 'Hide';
  e.currentTarget.setAttribute('aria-pressed', String(!showing));
  pw.focus();
});
const caps = (e) => { if (e.getModifierState) $('caps').hidden = !e.getModifierState('CapsLock'); };
pw.addEventListener('keydown', caps);
pw.addEventListener('keyup', caps);
pw.addEventListener('blur', () => { $('caps').hidden = true; });

$('step-1').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('err-1').textContent = '';
  const picked = document.querySelector('input[name="user"]:checked');
  if (!pw.value) { $('err-1').textContent = 'Enter the demo passcode.'; shake(); pw.focus(); return; }
  const btn = e.submitter || e.target.querySelector('button[type="submit"]');
  busy(btn, true);
  try {
    const r = await post('/api/auth/start', { username: picked.value, passcode: pw.value });
    if (r.user) {
      // The server recognised the grader passcode: no one-time code, signed in as the person picked.
      pw.value = '';
      setStep(3); steps[1].classList.add('done'); steps[2].classList.add('done');
      await show($('step-1'), $('step-3'));
      $('step-3').focus();
      await wait(MOTION ? 900 : 200);
      return location.replace(r.user.role === 'client' ? '/portal/' : '/app/');
    }
    challenge = r.challenge;
    $('code-where').textContent = r.delivery === 'email'
      ? `We emailed a six-digit code to ${r.sent_to}. Check your inbox (and spam).`
      : 'Simulated second factor: the six-digit code is printed in the server console, standing in for an authenticator app.';
    pw.value = '';
    $('who-name').textContent = picked.closest('label').querySelector('b').textContent;
    setStep(2);
    await show($('step-1'), $('step-2'));
    resetOtp();
    startTimer(5 * 60);
  } catch (err) { $('err-1').textContent = err.message; shake(); } finally { busy(btn, false); }
});

// ---------- step 2: six boxes for the code ----------
const boxes = [...document.querySelectorAll('.otp-row input')];
const code = () => boxes.map((b) => b.value).join('');
function paint() { boxes.forEach((b) => b.classList.toggle('filled', b.value !== '')); }
function resetOtp() { boxes.forEach((b) => { b.value = ''; }); paint(); $('otp').classList.remove('bad'); boxes[0].focus(); }
function fill(from, digits) {
  let i = from;
  for (const d of digits) { if (i >= boxes.length) break; boxes[i].value = d; i += 1; }
  paint();
  boxes[Math.min(i, boxes.length - 1)].focus();
  if (code().length === 6) $('step-2').requestSubmit();
}
boxes.forEach((box, i) => {
  box.addEventListener('input', () => {
    $('otp').classList.remove('bad');
    const digits = box.value.replace(/\D/g, '');
    box.value = '';
    if (digits) fill(i, digits.slice(0, 6 - i)); else paint();
  });
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Backspace' && !box.value && i > 0) { e.preventDefault(); boxes[i - 1].value = ''; paint(); boxes[i - 1].focus(); }
    else if (e.key === 'ArrowLeft' && i > 0) { e.preventDefault(); boxes[i - 1].focus(); }
    else if (e.key === 'ArrowRight' && i < boxes.length - 1) { e.preventDefault(); boxes[i + 1].focus(); }
  });
  box.addEventListener('paste', (e) => {
    const digits = (e.clipboardData?.getData('text') || '').replace(/\D/g, '');
    if (!digits) return;
    e.preventDefault();
    fill(i, digits.slice(0, 6 - i));
  });
  box.addEventListener('focus', () => box.select());
});

function startTimer(seconds) {
  clearInterval(timer);
  const end = Date.now() + seconds * 1000;
  const ring = $('ttl-ring'), label = $('ttl'), wrap = label.closest('.ttl');
  const tick = () => {
    const left = Math.max(0, Math.round((end - Date.now()) / 1000));
    label.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
    ring.style.strokeDashoffset = String(94.25 * (1 - left / seconds));
    wrap.classList.toggle('low', left <= 60);
    if (!left) { clearInterval(timer); $('err-2').textContent = 'That code has expired. Choose "Use a different account" to get a new one.'; }
  };
  tick();
  timer = setInterval(tick, 1000);
}

$('step-2').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('err-2').textContent = '';
  const btn = $('step-2').querySelector('button[type="submit"]');
  if (code().length !== 6) { $('err-2').textContent = 'Enter all six digits.'; $('otp').classList.add('bad'); shake(); return; }
  if (btn.disabled) return;
  busy(btn, true);
  try {
    const signed = await post('/api/auth/verify', { challenge, code: code() });
    clearInterval(timer);
    setStep(3);
    steps[2].classList.add('done');
    await show($('step-2'), $('step-3'));
    $('step-3').focus();
    const next = new URLSearchParams(location.search).get('next');
    await wait(MOTION ? 900 : 200);
    if (signed.user.role === 'client') location.replace('/portal/');
    else location.replace(next && next.startsWith('/app/') ? next : '/app/');
  } catch (err) {
    $('err-2').textContent = err.message;
    $('otp').classList.add('bad');
    shake();
    busy(btn, false);
    boxes.forEach((b) => { b.value = ''; }); paint(); boxes[0].focus();
  }
});

$('restart').addEventListener('click', async () => {
  clearInterval(timer);
  challenge = null;
  $('err-2').textContent = '';
  setStep(1);
  await show($('step-2'), $('step-1'));
  document.querySelector('input[name="user"]:checked').focus();
});
