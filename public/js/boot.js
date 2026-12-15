// Runs before paint: decides between the 3D scene and the still version, so nothing flashes.
(function () {
  var d = document.documentElement;
  d.classList.add('js');
  // pref.js has already decided (device setting, saved choice or ?motion=).
  var reduce = d.dataset.motion === 'off';
  var small = window.matchMedia('(max-width: 900px)').matches;
  var gl = false;
  try {
    var c = document.createElement('canvas');
    gl = !!(window.WebGL2RenderingContext && c.getContext('webgl2'));
  } catch (e) { gl = false; }
  d.classList.add(!reduce && !small && gl ? 'webgl' : 'static');
})();
