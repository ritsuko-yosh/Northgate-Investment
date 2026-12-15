// Runs before paint: decides between the 3D scene and the still version, so nothing flashes.
(function () {
  var d = document.documentElement;
  d.classList.add('js');
  // ?motion=on forces the scene for review; ?motion=off forces the still version.
  var force = (location.search.match(/[?&]motion=(on|off)/) || [])[1];
  var reduce = force === 'off' || (force !== 'on' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var small = window.matchMedia('(max-width: 900px)').matches;
  var gl = false;
  try {
    var c = document.createElement('canvas');
    gl = !!(window.WebGL2RenderingContext && c.getContext('webgl2'));
  } catch (e) { gl = false; }
  d.classList.add(!reduce && !small && gl ? 'webgl' : 'static');
})();
