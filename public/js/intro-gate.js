// Runs in <head> before paint: decides whether this visit opens with the logo entrance.
// Once per browser session, only with motion on. ?intro=1 forces it for review, ?intro=0 skips it.
(function () {
  var d = document.documentElement;
  if (d.dataset.motion === 'off') return;
  var q = (location.search.match(/[?&]intro=([01])/) || [])[1];
  var seen = false;
  try { seen = sessionStorage.getItem('ng_intro') === '1'; } catch (e) { seen = false; }
  if (q === '0' || (seen && q !== '1')) return;
  d.classList.add('intro-play');
})();
