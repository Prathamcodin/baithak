// Baithak crowd: women walking to the meeting, drawn on a canvas in the app's colours.
// Idea adapted from Skiper UI "Skiper 39" (skiper-ui.com), itself inspired by
// codepen.io/zadvorsky/pen/xxwbBQV and Open Peeps (openpeeps.com). The figures here are drawn in code.
//
// Usage: <canvas data-crowd="hover"> walks while the pointer is over (or focus is inside) the
// closest [data-crowd-host]; data-crowd="walk" always walks. Call BaithakCrowd.scan() after each render.
(function () {
  'use strict';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const canHover = matchMedia('(hover: hover) and (pointer: fine)');
  const SKIN = ['#8d5a3b', '#a86b45', '#6e4430', '#c08457', '#7a4a2f'];
  const HAIR = '#21170f';
  const PAIRS = [['--marigold', '--pink'], ['--teal', '--marigold'], ['--pink', '--violet'], ['--violet', '--marigold'],
    ['--leaf', '--orange'], ['--orange', '--teal'], ['--sky', '--pink'], ['--pink', '--leaf']];
  const mounted = new Set();
  let raf = 0;
  let last = 0;

  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (arr) => arr[(Math.random() * arr.length) | 0];

  function colours(canvas) {
    const cs = getComputedStyle(canvas);
    const v = (name) => cs.getPropertyValue(name).trim() || '#888';
    return { line: v('--line'), pairs: PAIRS.map(([a, b]) => [v(a), v(b)]) };
  }

  function makePeep(c, w, h, fromEdge) {
    const dir = Math.random() < 0.5 ? 1 : -1;
    const depth = Math.random(); // 0 far, 1 near
    const child = Math.random() < 0.14;
    const scale = (0.78 + depth * 0.3) * (child ? 0.68 : 1) * (h / 110);
    const [sari, pallu] = pick(c.pairs);
    const p = {
      dir, depth, scale, sari, pallu, child,
      skin: pick(SKIN),
      carry: child ? 'none' : pick(['none', 'none', 'none', 'pot', 'book']),
      speed: rand(26, 44) * (child ? 1.25 : 1) * (0.8 + depth * 0.35), // px per second at full walk
      phase: Math.random() * Math.PI * 2,
      x: 0,
    };
    const bodyW = 30 * scale;
    p.x = fromEdge ? (dir === 1 ? -bodyW - rand(0, 60) : w + bodyW + rand(0, 60)) : rand(-bodyW, w + bodyW);
    return p;
  }

  // One figure facing right; the canvas is mirrored for those walking left.
  function drawPeep(ctx, p, line, groundY) {
    const s = p.scale;
    const stride = Math.sin(p.phase);
    const bob = -Math.abs(Math.sin(p.phase)) * 2.2 * s;
    ctx.save();
    ctx.translate(p.x, groundY - (1 - p.depth) * 10 + bob);
    ctx.scale(p.dir * s, s);
    ctx.rotate(stride * 0.025);
    ctx.lineWidth = 2 / s > 2.6 ? 2.6 : 2 / s;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = line;

    // feet, peeking out under the sari hem
    ctx.fillStyle = p.skin;
    for (const k of [1, -1]) {
      ctx.beginPath();
      ctx.ellipse(stride * 5 * k + 1, -2, 4.6, 2.6, 0, 0, Math.PI * 2);
      ctx.fill(); ctx.stroke();
    }
    // back arm, behind the body
    const swing = stride * 0.45;
    ctx.save();
    ctx.translate(0, -66);
    ctx.rotate(swing);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, 26);
    ctx.lineWidth = 6; ctx.strokeStyle = line; ctx.stroke();
    ctx.lineWidth = 3.6; ctx.strokeStyle = p.skin; ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = line;
    ctx.lineWidth = 2 / s > 2.6 ? 2.6 : 2 / s;

    // sari: narrow at the shoulders, flaring to the hem
    ctx.fillStyle = p.sari;
    ctx.beginPath();
    ctx.moveTo(-7, -70);
    ctx.quadraticCurveTo(-9, -40, -15 - stride * 1.5, -4);
    ctx.lineTo(15 - stride * 1.5, -4);
    ctx.quadraticCurveTo(9, -40, 8, -70);
    ctx.quadraticCurveTo(0.5, -74, -7, -70);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    // pallu: the end of the sari over the shoulder, falling down the back
    ctx.fillStyle = p.pallu;
    ctx.beginPath();
    ctx.moveTo(6, -71);
    ctx.lineTo(-6, -30);
    ctx.quadraticCurveTo(-12, -24, -16 - stride * 2, -30);
    ctx.lineTo(-8, -72);
    ctx.closePath();
    ctx.fill(); ctx.stroke();
    // border stripe along the hem
    ctx.beginPath();
    ctx.moveTo(-14.4 - stride * 1.5, -9); ctx.lineTo(14.4 - stride * 1.5, -9);
    ctx.strokeStyle = p.pallu; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = line; ctx.lineWidth = 2 / s > 2.6 ? 2.6 : 2 / s;

    // neck and head
    ctx.fillStyle = p.skin;
    ctx.beginPath(); ctx.rect(-2.2, -77, 4.4, 6); ctx.fill();
    ctx.beginPath(); ctx.arc(1, -84, 7.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    // hair, with a bun at the back (or a plait for girls)
    ctx.fillStyle = HAIR;
    ctx.beginPath(); ctx.arc(0, -85.5, 7.6, Math.PI * 0.95, Math.PI * 1.95); ctx.closePath(); ctx.fill();
    if (p.child) { ctx.beginPath(); ctx.ellipse(-7, -74, 2.2, 7, 0.25, 0, Math.PI * 2); ctx.fill(); }
    else { ctx.beginPath(); ctx.arc(-7.5, -83, 4, 0, Math.PI * 2); ctx.fill(); }
    // bindi
    ctx.fillStyle = '#e5383b';
    ctx.beginPath(); ctx.arc(7.6, -86.5, 1.1, 0, Math.PI * 2); ctx.fill();

    // things carried: a brass pot on the head, or the group register under the arm
    if (p.carry === 'pot') {
      ctx.fillStyle = '#e0a526';
      ctx.beginPath(); ctx.ellipse(0.5, -96, 8, 6.5, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.rect(-3, -105, 7, 4); ctx.fill(); ctx.stroke();
    } else if (p.carry === 'book') {
      ctx.fillStyle = '#fff6e4';
      ctx.save(); ctx.translate(4, -52); ctx.rotate(-0.15);
      ctx.beginPath(); ctx.rect(-1, -9, 11, 14); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
    // front arm
    ctx.save();
    ctx.translate(2, -66);
    ctx.rotate(-swing * (p.carry === 'book' ? 0.15 : 1));
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(1, 25);
    ctx.lineWidth = 6; ctx.strokeStyle = line; ctx.stroke();
    ctx.lineWidth = 3.6; ctx.strokeStyle = p.skin; ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  function mount(canvas) {
    const always = canvas.dataset.crowd === 'walk';
    const host = canvas.closest('[data-crowd-host]') || canvas.parentElement;
    const ctx = canvas.getContext('2d');
    const c = colours(canvas);
    const m = { canvas, ctx, host, peeps: [], w: 0, h: 0, pace: 0, target: 0, visible: true, c };
    const want = () => {
      if (always) return 1;
      if (!canHover.matches) return 0.55; // touch: no hover, so they walk gently
      return m.hovered || m.focused ? 1 : 0;
    };
    m.want = want;
    m.size = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (!r.width || !r.height) return;
      const resized = Math.round(r.width) !== m.w;
      m.w = Math.round(r.width); m.h = Math.round(r.height);
      canvas.width = m.w * dpr; canvas.height = m.h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (resized || !m.peeps.length) {
        const n = Math.max(4, Math.min(16, Math.round(m.w / 52)));
        m.peeps = Array.from({ length: n }, () => makePeep(c, m.w, m.h, false));
      }
    };
    m.draw = () => {
      ctx.clearRect(0, 0, m.w, m.h);
      ctx.strokeStyle = c.line;
      ctx.globalAlpha = 0.25;
      ctx.lineWidth = 2;
      ctx.setLineDash([2, 7]);
      ctx.beginPath(); ctx.moveTo(0, m.h - 3); ctx.lineTo(m.w, m.h - 3); ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 1;
      const order = m.peeps.slice().sort((a, b) => a.depth - b.depth);
      for (const p of order) drawPeep(ctx, p, c.line, m.h - 4);
    };
    m.step = (dt) => {
      // the walk eases in and out (critically damped), so a quick hover never jerks them into a run
      m.pace += (m.target - m.pace) * (1 - Math.exp(-dt * 5));
      if (m.pace < 0.002 && m.target === 0) m.pace = 0;
      for (const p of m.peeps) {
        const v = p.speed * m.pace;
        p.x += p.dir * v * dt;
        p.phase += (v / (9 * p.scale)) * dt; // feet keep time with the ground speed
        const pad = 40 * p.scale;
        if (p.x > m.w + pad || p.x < -pad) Object.assign(p, makePeep(c, m.w, m.h, true));
      }
    };
    const update = () => { m.target = want(); kick(); };
    m.on = [
      ['pointerenter', () => { m.hovered = true; update(); }],
      ['pointerleave', () => { m.hovered = false; update(); }],
      ['focusin', () => { m.focused = true; update(); }],
      ['focusout', () => { m.focused = host.contains(document.activeElement) && document.activeElement !== host; update(); }],
    ];
    for (const [ev, fn] of m.on) host.addEventListener(ev, fn);
    m.io = new IntersectionObserver(([e]) => { m.visible = e.isIntersecting; kick(); });
    m.io.observe(canvas);
    m.ro = new ResizeObserver(() => { m.size(); m.draw(); });
    m.ro.observe(canvas);
    m.size();
    m.target = want();
    m.pace = reduce.matches ? 0 : m.target;
    m.draw();
    mounted.add(m);
    canvas._crowd = m;
    kick();
  }

  function unmount(m) {
    for (const [ev, fn] of m.on) m.host.removeEventListener(ev, fn);
    m.io.disconnect();
    m.ro.disconnect();
    mounted.delete(m);
  }

  function frame(t) {
    raf = 0;
    const dt = Math.min(0.05, (t - (last || t)) / 1000);
    last = t;
    let busy = false;
    for (const m of mounted) {
      if (!m.canvas.isConnected) { unmount(m); continue; }
      if (!m.visible || reduce.matches) continue;
      if (m.pace === 0 && m.target === 0) continue;
      m.step(dt);
      m.draw();
      busy = true;
    }
    if (busy && !document.hidden) raf = requestAnimationFrame(frame);
    else last = 0;
  }
  function kick() { if (!raf && !reduce.matches && !document.hidden) raf = requestAnimationFrame(frame); }
  document.addEventListener('visibilitychange', kick);
  reduce.addEventListener('change', () => { for (const m of mounted) { m.target = m.want(); m.draw(); } kick(); });

  // Mounts every new crowd canvas and lets go of ones a re-render removed.
  function scan(root) {
    for (const m of [...mounted]) if (!m.canvas.isConnected) unmount(m);
    for (const canvas of (root || document).querySelectorAll('canvas[data-crowd]')) if (!canvas._crowd) mount(canvas);
  }

  window.BaithakCrowd = { scan };
})();
