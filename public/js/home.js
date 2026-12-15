// NorthGate homepage: preview interactions, reveals, and the Three.js + GSAP scene.
const root = document.documentElement;
// Same rule as boot.js: reduced motion wins, except ?motion=on (review) and ?motion=off.
const FORCE = (location.search.match(/[?&]motion=(on|off)/) || [])[1];
const REDUCE = FORCE === 'off' || (FORCE !== 'on' && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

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

// ---------------- staggered reveals ----------------
(function reveals() {
  const items = [...document.querySelectorAll('.reveal')];
  if (!('IntersectionObserver' in window) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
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
  items.forEach((el) => io.observe(el));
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
  if (h1) { split(h1); (document.fonts?.ready || Promise.resolve()).then(() => requestAnimationFrame(() => h1.classList.add('in'))); }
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
  const lists = [...document.querySelectorAll('.how, .guard ul, .reasons, .checks, .parts')];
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

// ---------------- the scene ----------------
if (root.classList.contains('webgl')) {
  startScene().catch((err) => {
    console.warn('3D scene unavailable, showing the still version.', err);
    root.classList.replace('webgl', 'static');
  });
}

async function startScene() {
  const THREE = await import('/vendor/three.module.js');
  const { FontLoader } = await import('/vendor/FontLoader.js');
  const { TextGeometry } = await import('/vendor/TextGeometry.js');
  const { RoomEnvironment } = await import('/vendor/RoomEnvironment.js');
  const { TessellateModifier } = await import('/vendor/TessellateModifier.js');
  await waitFor(() => window.gsap && window.ScrollTrigger);
  const { gsap, ScrollTrigger } = window;
  gsap.registerPlugin(ScrollTrigger);

  const C = {
    obsidian: 0x071b16, deep: 0x103c2d, brand: 0x2e7d4f, digital: 0x47ad79, jade: 0x8ccb9b, lime: 0xb5db8a, mint: 0xe6f4e9,
  };

  const canvas = document.getElementById('stage');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setClearColor(C.obsidian, 1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.3;
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0, 0, 14);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  // Tint the studio: emerald bounce light so the metal reflects jade and lime instead of grey.
  room.traverse((o) => {
    if (o.isMesh && o.material?.color) {
      const m = o.material;
      if (m.emissive && m.emissiveIntensity > 1) m.emissive.lerp(new THREE.Color(C.mint), 0.25);
      else m.color.lerp(new THREE.Color(C.deep), 0.3);
    }
  });
  scene.environment = pmrem.fromScene(room, 0.03).texture;

  const key = new THREE.DirectionalLight(C.mint, 1.4);
  key.position.set(-4, 6, 8);
  scene.add(key);
  const rim = new THREE.DirectionalLight(C.lime, 1.2);
  rim.position.set(6, -2, -4);
  scene.add(rim);

  // ---------- layout helpers ----------
  let viewW = 1, viewH = 1;
  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    viewH = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.z;
    viewW = viewH * camera.aspect;
  }
  resize();
  window.addEventListener('resize', resize);

  // ---------- the liquid emerald dollar ----------
  const font = await new FontLoader().loadAsync('/vendor/fonts/droid_serif_bold.typeface.json');
  let geo = new TextGeometry('$', {
    font, size: 4.2, depth: 1.3, curveSegments: 28,
    bevelEnabled: true, bevelThickness: 0.38, bevelSize: 0.2, bevelSegments: 10,
  });
  geo.center();
  geo = new TessellateModifier(0.16, 7).modify(geo);
  geo.computeBoundingBox();
  const bb = geo.boundingBox;

  const uniforms = {
    uTime: { value: 0 },
    uPointer: { value: new THREE.Vector3(9, 9, 0) },
    uStrength: { value: 0 },
    uMelt: { value: 0 },
    uBottom: { value: bb.min.y },
    uTop: { value: bb.max.y },
  };

  const dollarMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(C.digital).lerp(new THREE.Color(C.jade), 0.15),
    metalness: 0.88, roughness: 0.09, clearcoat: 1, clearcoatRoughness: 0.04,
    envMapIntensity: 2.1, sheen: 0.4, sheenColor: new THREE.Color(C.lime),
    transparent: true,
  });
  dollarMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform float uTime, uStrength, uMelt, uBottom, uTop;
        uniform vec3 uPointer;
        vec3 liquid(vec3 p) {
          vec2 toP = p.xy - uPointer.xy;
          float d = length(toP);
          float wave = sin(d * 5.2 - uTime * 5.5) * exp(-d * 0.75) * uStrength;
          p.z += wave * 0.22;
          p.xy += (toP / (d + 1e-3)) * wave * 0.05;
          p.xy -= toP * 0.035 * exp(-d * 0.5) * uStrength;
          // slow breathing so the metal is never frozen
          p.z += sin(p.y * 1.7 + uTime * 0.9) * 0.025;
          // melt from the bottom up
          float span = uTop - uBottom;
          float h = mix(uBottom - 0.4, uTop + 0.6, uMelt);
          float m = clamp((h - p.y) / span, 0.0, 1.0);
          float drip = m * m * (2.4 + 1.6 * sin(p.x * 4.3 + p.z * 2.1) + 0.8 * sin(p.x * 11.0));
          p.y -= drip * 1.5 * uMelt;
          p.x *= 1.0 + m * 0.28 * uMelt;
          p.z *= 1.0 - m * 0.55 * uMelt;
          return p;
        }`)
      .replace('#include <beginnormal_vertex>', `
        vec3 objectNormal = vec3(normal);
        vec3 ngT = abs(objectNormal.y) < 0.95 ? normalize(cross(objectNormal, vec3(0.0, 1.0, 0.0))) : normalize(cross(objectNormal, vec3(1.0, 0.0, 0.0)));
        vec3 ngB = cross(objectNormal, ngT);
        vec3 ngP0 = liquid(position);
        vec3 ngP1 = liquid(position + ngT * 0.03);
        vec3 ngP2 = liquid(position + ngB * 0.03);
        vec3 ngN = normalize(cross(ngP1 - ngP0, ngP2 - ngP0));
        objectNormal = dot(ngN, objectNormal) < 0.0 ? -ngN : ngN;
        #ifdef USE_TANGENT
          vec3 objectTangent = vec3(tangent.xyz);
        #endif`)
      .replace('#include <begin_vertex>', 'vec3 transformed = ngP0;');
  };
  const dollar = new THREE.Mesh(geo, dollarMat);
  const dollarRig = new THREE.Group();
  dollarRig.add(dollar);
  scene.add(dollarRig);

  // ---------- droplets ----------
  const DROPS = 140;
  const dropGeo = new THREE.SphereGeometry(1, 24, 16);
  const dropMat = new THREE.MeshPhysicalMaterial({ color: C.digital, metalness: 0.9, roughness: 0.08, clearcoat: 1, envMapIntensity: 1.7 });
  const drops = new THREE.InstancedMesh(dropGeo, dropMat, DROPS);
  drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(drops);
  const D = Array.from({ length: DROPS }, () => ({ alive: false, p: new THREE.Vector3(), v: new THREE.Vector3(), r: 0, life: 0, home: new THREE.Vector3() }));
  const tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion(), tmpS = new THREE.Vector3();
  function spawn(pos, vel, r) {
    const d = D.find((x) => !x.alive);
    if (!d) return;
    d.alive = true; d.homed = false; d.p.copy(pos); d.v.copy(vel); d.r = r; d.life = 0;
  }

  // ---------- the N: two glass pillars, a diagonal ribbon, a north arrow ----------
  const N = new THREE.Group();
  scene.add(N);
  // Glass that refracts a near-black page reads as black, so the pillars are tinted, lit glass instead.
  const glass = new THREE.MeshPhysicalMaterial({
    color: C.brand, emissive: C.deep, emissiveIntensity: 0.6, metalness: 0.1, roughness: 0.05,
    clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 2.2, sheen: 0.6, sheenColor: new THREE.Color(C.jade),
    transparent: true, opacity: 0.78, depthWrite: false,
  });
  function roundedRect(w, h, r) {
    const s = new THREE.Shape();
    s.moveTo(-w / 2 + r, -h / 2); s.lineTo(w / 2 - r, -h / 2); s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    s.lineTo(w / 2, h / 2 - r); s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2); s.lineTo(-w / 2 + r, h / 2);
    s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); s.lineTo(-w / 2, -h / 2 + r); s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
    return s;
  }
  const ext = { depth: 0.9, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 6, curveSegments: 10 };
  // Units match the 64-unit logo grid scaled to ~6 world units tall.
  const U = 6 / 48;
  const pillarGeo = new THREE.ExtrudeGeometry(roundedRect(13 * U, 48 * U, 3 * U), ext);
  pillarGeo.translate(0, 24 * U, -0.45); // grow from the base
  const leftP = new THREE.Mesh(pillarGeo, glass);
  const rightP = new THREE.Mesh(pillarGeo, glass);
  leftP.position.set(-16.5 * U, -24 * U, 0);
  rightP.position.set(16.5 * U, -24 * U, 0);
  const ribShape = new THREE.Shape();
  ribShape.moveTo(-23 * U, 24 * U); ribShape.lineTo(-10 * U, 24 * U); ribShape.lineTo(23 * U, -24 * U); ribShape.lineTo(10 * U, -24 * U); ribShape.closePath();
  const ribbonMat = new THREE.MeshPhysicalMaterial({ color: C.digital, metalness: 0.35, roughness: 0.1, clearcoat: 1, envMapIntensity: 2, transparent: true, opacity: 0.92 });
  const ribbon = new THREE.Mesh(new THREE.ExtrudeGeometry(ribShape, { ...ext, depth: 0.5 }), ribbonMat);
  ribbon.position.z = 0.1;
  const arrowShape = new THREE.Shape();
  arrowShape.moveTo(4.5 * U, 22 * U); arrowShape.lineTo(9 * U, 14.5 * U); arrowShape.lineTo(5.6 * U, 14.5 * U); arrowShape.lineTo(5.6 * U, 7 * U);
  arrowShape.lineTo(3.4 * U, 7 * U); arrowShape.lineTo(3.4 * U, 14.5 * U); arrowShape.lineTo(0 * U, 14.5 * U); arrowShape.closePath();
  const arrowMat = new THREE.MeshStandardMaterial({ color: C.lime, emissive: C.lime, emissiveIntensity: 0.35, roughness: 0.3, metalness: 0.1, transparent: true });
  const arrow = new THREE.Mesh(new THREE.ExtrudeGeometry(arrowShape, { depth: 0.35, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.04, bevelSegments: 3 }), arrowMat);
  arrow.position.set(1.3 * U, 0, 0.2);
  // Lime highlight that runs along the ribbon's upper edge as the cursor passes.
  const glintMat = new THREE.MeshBasicMaterial({ color: C.lime, transparent: true, opacity: 0, toneMapped: false });
  const glint = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.9, 6, 12), glintMat);
  const ribDir = new THREE.Vector2(33 * U, -48 * U).normalize();
  glint.rotation.z = Math.atan2(ribDir.y, ribDir.x) + Math.PI / 2;
  N.add(leftP, rightP, ribbon, arrow, glint);

  // ---------- pointer ----------
  const ndc = new THREE.Vector2(0, 0);
  let pointerSeen = false;
  const ray = new THREE.Raycaster();
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const hit = new THREE.Vector3();
  let lastMove = 0, speed = 0, glintT = 0.5;
  const last = new THREE.Vector2();
  window.addEventListener('pointermove', (e) => {
    const x = (e.clientX / window.innerWidth) * 2 - 1, y = -(e.clientY / window.innerHeight) * 2 + 1;
    speed = Math.min(1, speed + Math.hypot(x - last.x, y - last.y) * 6);
    last.set(x, y); ndc.set(x, y); lastMove = performance.now(); pointerSeen = true;
  }, { passive: true });

  // ---------- scroll state ----------
  const S = { melt: 0, fall: 0, gather: 0, open: 0 };
  const st = (trigger, start, end, keyName) => ScrollTrigger.create({ trigger, start, end, scrub: true, onUpdate: (s) => { S[keyName] = s.progress; } });
  st('#top', 'top top', 'bottom 20%', 'melt');
  st('#signals', 'top 80%', 'bottom 40%', 'fall');
  st('#meet', 'top 85%', 'center 55%', 'gather');
  st('#see-why', 'top 95%', 'top 25%', 'open');

  // Reveal the three signals one at a time as the droplets pass them.
  document.querySelectorAll('.signal').forEach((el) => {
    ScrollTrigger.create({ trigger: el, start: 'top 70%', onEnter: () => el.classList.add('in') });
  });

  // ---------- loop ----------
  const clock = new THREE.Clock();
  let strength = 0, running = true;
  document.addEventListener('visibilitychange', () => { running = !document.hidden; if (running) clock.getDelta(); });

  function frame() {
    requestAnimationFrame(frame);
    if (!running) return;
    const dt = Math.min(clock.getDelta(), 1 / 30);
    const t = (uniforms.uTime.value += dt);

    // Positions follow the layout: dollar and N on the right, text on the left.
    const right = viewW * 0.24;
    // As it melts, the dollar drifts up with the page and right into the gutter, so its drips fall beside the signals.
    const drift = smooth(0, 1, S.melt);
    dollarRig.position.set(right + drift * viewW * 0.13, viewH * 0.02 + S.melt * viewH * 0.3, 0);
    const sc = Math.min(1, viewH / 9.5);
    dollarRig.scale.setScalar(sc);

    // Pointer in dollar space. The metal leans toward the cursor and settles when it stops.
    ray.setFromCamera(ndc, camera);
    ray.ray.intersectPlane(plane, hit);
    const local = dollar.worldToLocal(hit.clone());
    uniforms.uPointer.value.lerp(local, 0.18);
    const near = pointerSeen ? Math.exp(-Math.max(0, local.length() - 2.6) * 0.45) : 0;
    const idle = performance.now() - lastMove > 160;
    speed *= idle ? 0.9 : 0.96;
    strength += ((near * (0.35 + speed * 0.9)) - strength) * (idle ? 0.03 : 0.12);
    uniforms.uStrength.value = strength * (1 - S.melt);
    dollarRig.rotation.y += ((ndc.x * 0.22) - dollarRig.rotation.y) * 0.05;
    dollarRig.rotation.x += ((-ndc.y * 0.12) - dollarRig.rotation.x) * 0.05;

    uniforms.uMelt.value = S.melt;
    dollarMat.opacity = 1 - smooth(0.82, 1, S.melt);
    dollar.visible = dollarMat.opacity > 0.01;

    // Droplets: break away on a fast pass, rain from the melt, fall through the signals.
    // A few droplets break away only where the cursor is actually over the metal, and drift right, away from the text.
    const pl = uniforms.uPointer.value;
    const overMetal = pl.x > bb.min.x && pl.x < bb.max.x && pl.y > bb.min.y && pl.y < bb.max.y;
    if (S.melt < 0.85 && overMetal && strength > 0.45 && speed > 0.35 && Math.random() < 0.12) {
      const w = dollar.localToWorld(pl.clone());
      spawn(w.setZ(0.9), new THREE.Vector3(0.2 + Math.random() * 0.9, 0.6 + Math.random() * 1.2, 1.2), 0.05 + Math.random() * 0.06);
    }
    const meltRate = S.melt > 0.05 && S.gather < 0.05 ? (S.melt * 0.5 + S.fall * 0.6) : 0;
    if (Math.random() < meltRate) {
      const x = dollarRig.position.x + (Math.random() - 0.5) * 1.0 * sc;
      const y = dollarRig.position.y + bb.min.y * sc - S.melt * 1.5;
      spawn(new THREE.Vector3(x, y, (Math.random() - 0.5) * 0.6), new THREE.Vector3((Math.random() - 0.5) * 0.4, -0.5 - Math.random(), 0), 0.07 + Math.random() * 0.11);
    }
    // Gather: every droplet is drawn toward a point inside the pillars.
    const gather = smooth(0, 0.7, S.gather);
    if (gather > 0.01 && gather < 0.95) {
      for (let i = 0; i < 2; i++) {
        spawn(new THREE.Vector3(right + (Math.random() - 0.5) * viewW * 0.5, -viewH * 0.6, (Math.random() - 0.5)), new THREE.Vector3(0, 0, 0), 0.06 + Math.random() * 0.08);
      }
    }
    let n = 0;
    for (const d of D) {
      if (!d.alive) continue;
      d.life += dt;
      if (gather > 0.01) {
        if (!d.homed) {
          d.home.set((Math.random() < 0.5 ? -1 : 1) * 16.5 * U * N.scale.x + N.position.x, N.position.y + (Math.random() - 0.5) * 5 * N.scale.y, 0);
          d.homed = true;
        }
        d.p.lerp(d.home, 0.04 + gather * 0.06);
        d.r *= 0.985;
        if (d.p.distanceTo(d.home) < 0.08 || d.r < 0.01) d.alive = false;
      } else {
        d.v.y -= 9.8 * dt * 0.55;
        d.v.multiplyScalar(0.995);
        d.p.addScaledVector(d.v, dt);
        // Never let a droplet cross into the text column.
        const minX = S.melt > 0.3 ? viewW * 0.31 : right - viewW * 0.17;
        if (d.p.y < -viewH * 0.75 || d.life > 6 || d.p.x < minX) d.alive = false;
      }
      if (!d.alive) { d.homed = false; continue; }
      const stretch = 1 + Math.min(1.4, Math.abs(d.v.y) * 0.08);
      tmpS.set(d.r, d.r * stretch, d.r);
      tmpM.compose(d.p, tmpQ, tmpS);
      drops.setMatrixAt(n++, tmpM);
    }
    drops.count = n;
    drops.instanceMatrix.needsUpdate = true;

    // The N assembles: pillars rise, ribbon draws across, the arrow appears last.
    const g = S.gather, o = smooth(0, 1, S.open);
    // While opening, the N moves to the centre so its pillars can frame the dashboard preview.
    const cx = THREE.MathUtils.lerp(right, 0, o);
    N.position.set(cx, -viewH * 0.02 + o * viewH * 0.06, 0);
    N.scale.setScalar(Math.min(0.78, viewH / 11.5));
    const ns = N.scale.x, edge = viewW * 0.47;
    leftP.scale.y = Math.max(0.001, smooth(0.15, 0.6, g));
    rightP.scale.y = Math.max(0.001, smooth(0.25, 0.7, g));
    ribbon.scale.setScalar(Math.max(0.001, smooth(0.55, 0.85, g)));
    arrow.scale.setScalar(Math.max(0.001, smooth(0.8, 1, g)));
    N.visible = g > 0.01 && o < 0.999;
    // Open the pillars onto the dashboard preview.
    leftP.position.x = THREE.MathUtils.lerp(-16.5 * U, (-edge - cx) / ns, o);
    rightP.position.x = THREE.MathUtils.lerp(16.5 * U, (edge - cx) / ns, o);
    ribbon.position.y = o * 1.5;
    glass.opacity = 0.78 * (1 - smooth(0.6, 1, o));
    ribbonMat.opacity = 0.92 * (1 - smooth(0, 0.35, o));
    arrowMat.opacity = 1 - smooth(0, 0.3, o);
    ribbon.visible = ribbonMat.opacity > 0.01; arrow.visible = arrowMat.opacity > 0.01;
    N.rotation.y += ((ndc.x * 0.18 + Math.sin(t * 0.4) * 0.05) - N.rotation.y) * 0.05;

    // Lime glint travels the ribbon edge toward the cursor.
    const target = THREE.MathUtils.clamp((uniforms.uPointer.value.x + 1.5) / 3, 0, 1);
    glintT += (target - glintT) * 0.06;
    glint.position.set(-16.5 * U + glintT * 33 * U, 24 * U - glintT * 48 * U, 0.75);
    glintMat.opacity = smooth(0.9, 1, g) * (1 - o) * Math.min(1, speed * 3);

    renderer.render(scene, camera);
  }
  frame();
}

function smooth(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}
function waitFor(test, ms = 8000) {
  return new Promise((resolve, reject) => {
    const t0 = performance.now();
    (function poll() {
      if (test()) return resolve();
      if (performance.now() - t0 > ms) return reject(new Error('GSAP did not load'));
      setTimeout(poll, 30);
    })();
  });
}
