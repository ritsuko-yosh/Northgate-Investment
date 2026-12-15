document.documentElement.classList.toggle('motion', !matchMedia('(prefers-reduced-motion: reduce)').matches);
const $ = (id) => document.getElementById(id);
let challenge = null;

async function post(url, body) {
  const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', 'x-requested-with': 'northgate' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Something went wrong.');
  return j;
}

// Already signed in? Go straight to the workspace.
fetch('/api/me').then((r) => { if (r.ok) location.replace('/app/'); });

$('step-1').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('err-1').textContent = '';
  const btn = e.submitter; btn.disabled = true;
  try {
    const r = await post('/api/auth/start', { username: $('username').value, passcode: $('passcode').value });
    challenge = r.challenge;
    $('step-1').hidden = true; $('step-2').hidden = false; $('code').focus();
    $('scene').src = '/assets/art/two-step-verification.webp';
  } catch (err) { $('err-1').textContent = err.message; } finally { btn.disabled = false; }
});

$('step-2').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('err-2').textContent = '';
  const btn = e.submitter; btn.disabled = true;
  try {
    await post('/api/auth/verify', { challenge, code: $('code').value.trim() });
    const next = new URLSearchParams(location.search).get('next');
    location.replace(next && next.startsWith('/app/') ? next : '/app/');
  } catch (err) { $('err-2').textContent = err.message; btn.disabled = false; }
});
