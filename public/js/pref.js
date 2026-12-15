// Motion preference, shared by the home page, sign-in and the workspace. Runs in <head> before paint.
// Default: follow the device (Reduce Motion means motion off). A visitor can turn motion on or off
// with any [data-motion-toggle] button; the choice is kept in localStorage. ?motion=on|off overrides for review.
(function () {
  var d = document.documentElement, saved = null;
  try { saved = localStorage.getItem('ng_motion'); } catch (e) { saved = null; }
  var forced = (location.search.match(/[?&]motion=(on|off)/) || [])[1];
  var system = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var on = forced ? forced === 'on' : saved ? saved === 'on' : !system;
  d.dataset.motion = on ? 'on' : 'off';
  d.classList.toggle('rm', !on);

  function paint() {
    var els = document.querySelectorAll('[data-motion-toggle]');
    for (var i = 0; i < els.length; i++) {
      var b = els[i];
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.textContent = on ? 'Motion on' : 'Motion off';
      b.title = system
        ? (on ? 'Your device asks for reduced motion. Turn motion off again.' : 'Your device asks for reduced motion, so motion is off. Turn it on for this site.')
        : (on ? 'Turn animations off.' : 'Turn animations on.');
    }
  }
  function set(value) {
    try { localStorage.setItem('ng_motion', value); } catch (e) { /* private mode: nothing to keep */ }
    // Drop a ?motion= override so the saved choice takes effect.
    var url = location.pathname + location.search.replace(/([?&])motion=(on|off)&?/, '$1').replace(/[?&]$/, '') + location.hash;
    location.replace(url);
  }
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-motion-toggle]');
    if (b) set(on ? 'off' : 'on');
  });
  document.addEventListener('DOMContentLoaded', paint);
  window.ngMotion = { on: on, system: system, paint: paint, set: set };
})();
