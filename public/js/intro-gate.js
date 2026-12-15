// Runs in <head> before paint: decides whether this visit opens with the logo entrance.
// It plays on every load of the home page while motion is on (phone, Mac and Windows alike), and
// skips only when motion is off, on Back/Forward, or when a link points at a section further down.
// ?intro=1 forces it for review, ?intro=0 skips it.
(function () {
  var d = document.documentElement;
  if (d.dataset.motion === 'off') return;
  var q = (location.search.match(/[?&]intro=([01])/) || [])[1];
  if (q === '0') return;
  if (q !== '1') {
    var nav = null;
    try { nav = performance.getEntriesByType('navigation')[0]; } catch (e) { nav = null; }
    if (nav && nav.type === 'back_forward') return;
    if (location.hash && location.hash !== '#top') return;
  }
  d.classList.add('intro-play');
  // Open at the top so the compass lands in the hero, not wherever a reload left the page.
  try { history.scrollRestoration = 'manual'; } catch (e) { /* older browsers */ }
  window.scrollTo(0, 0);
})();
