// The guide's interactive demos. Each <figure class="demo" data-demo="name"> gets wired to one of the
// functions below. Plain canvas 2D and Web Audio, no libraries. The maths mirrors the game's own code
// (shared/sim.ts, src/audio.ts, src/gamepad.ts) so what you play with here is what the game does.

(() => {
  'use strict';

  const C = {
    bg: '#0f0d14', grid: 'rgba(247,241,227,0.08)', axis: 'rgba(247,241,227,0.35)', text: 'rgba(247,241,227,0.75)',
    yellow: '#ffd23f', cyan: '#2ee6ff', pink: '#ff3fa8', lime: '#8cff2e', orange: '#ff8a1f', purple: '#b45cff', ink: '#0b0a10',
  };
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** a canvas drawn at the device's pixel ratio, in CSS-pixel coordinates */
  function setup(canvas) {
    const ctx = canvas.getContext('2d');
    const w = Number(canvas.getAttribute('width'));
    const h = Number(canvas.getAttribute('height'));
    const fit = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    canvas.style.aspectRatio = `${w} / ${h}`;
    return { ctx, w, h };
  }

  /** read a figure's sliders / checkboxes into an object, and call onChange when any moves */
  function controls(fig, onChange, fmt = {}) {
    const vals = {};
    for (const el of fig.querySelectorAll('[data-k]')) {
      const k = el.dataset.k;
      const read = () => {
        vals[k] = el.type === 'checkbox' ? el.checked : Number(el.value);
        const out = fig.querySelector(`[data-o="${k}"]`);
        if (out) out.textContent = fmt[k] ? fmt[k](vals[k]) : String(vals[k]);
      };
      read();
      el.addEventListener('input', () => {
        read();
        onChange(vals);
      });
    }
    return vals;
  }

  function clear(ctx, w, h) {
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, w, h);
  }

  function label(ctx, text, x, y, color = C.text, align = 'left') {
    ctx.fillStyle = color;
    ctx.font = '12px system-ui, sans-serif';
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
  }

  /** run draw() every frame while the figure is on screen */
  function animate(fig, draw) {
    let on = false;
    let raf = 0;
    let last = 0;
    const loop = (t) => {
      const dt = last ? Math.min(0.1, (t - last) / 1000) : 0;
      last = t;
      draw(dt, t / 1000);
      if (on) raf = requestAnimationFrame(loop);
    };
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !on) {
        on = true;
        last = 0;
        raf = requestAnimationFrame(loop);
      } else if (!e.isIntersecting) {
        on = false;
        cancelAnimationFrame(raf);
      }
    }).observe(fig);
  }

  // ---- the game loop: variable vs fixed step --------------------------------------------------------

  function timestep(fig) {
    const { ctx, w, h } = setup(fig.querySelector('canvas'));
    const G = 9.81;
    const V = 30;
    const A = (30 * Math.PI) / 180;
    // world: 0..100 m across, 0..30 m up
    const sx = (x) => 40 + (x / 100) * (w - 60);
    const sy = (y) => h - 30 - (y / 30) * (h - 50);

    function simulate(fps, fixed) {
      // frames with a little jitter, like a real browser; seeded so the picture is stable
      let seed = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      let x = 0, y = 0, vx = V * Math.cos(A), vy = V * Math.sin(A), acc = 0;
      const pts = [[x, y]];
      const STEP = 1 / 120;
      for (let i = 0; i < 20000 && y >= 0; i++) {
        const dt = (1 / fps) * (0.8 + rnd() * 0.4);
        if (fixed) {
          acc += dt;
          while (acc >= STEP && y >= 0) {
            vy -= G * STEP; x += vx * STEP; y += vy * STEP; // semi-implicit Euler, like the game
            acc -= STEP;
          }
        } else {
          x += vx * dt; y += vy * dt; vy -= G * dt; // the naive version: move, then accelerate
        }
        pts.push([x, Math.max(0, y)]);
      }
      return pts;
    }

    function draw(v) {
      clear(ctx, w, h);
      ctx.strokeStyle = C.grid;
      ctx.lineWidth = 1;
      for (let m = 0; m <= 100; m += 10) {
        ctx.beginPath(); ctx.moveTo(sx(m), sy(0)); ctx.lineTo(sx(m), sy(30)); ctx.stroke();
        label(ctx, `${m} m`, sx(m), h - 12, C.text, 'center');
      }
      ctx.strokeStyle = C.axis;
      ctx.beginPath(); ctx.moveTo(sx(0), sy(0)); ctx.lineTo(sx(100), sy(0)); ctx.stroke();
      // the exact answer
      const range = (V * V * Math.sin(2 * A)) / G;
      ctx.strokeStyle = C.cyan;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      for (let i = 0; i <= 100; i++) {
        const t = (i / 100) * ((2 * V * Math.sin(A)) / G);
        const x = V * Math.cos(A) * t;
        const y = V * Math.sin(A) * t - 0.5 * G * t * t;
        i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y));
      }
      ctx.stroke();
      ctx.setLineDash([]);
      // this frame rate
      const pts = simulate(v.fps, v.fixed);
      ctx.strokeStyle = C.yellow;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))));
      ctx.stroke();
      ctx.fillStyle = C.yellow;
      for (const [x, y] of pts) if (pts.length < 200) ctx.fillRect(sx(x) - 2, sy(y) - 2, 4, 4);
      const land = pts[pts.length - 1][0];
      const off = land - range;
      label(ctx, `lands at ${land.toFixed(1)} m  (${off >= 0 ? '+' : ''}${off.toFixed(2)} m from exact)`, w - 16, 22, C.yellow, 'right');
      label(ctx, `exact: ${range.toFixed(1)} m`, w - 16, 40, C.cyan, 'right');
    }
    const v = controls(fig, draw, { fps: (x) => `${x} fps` });
    draw(v);
  }

  // ---- physics: paintball flight with drag ----------------------------------------------------------

  function drag(fig) {
    const { ctx, w, h } = setup(fig.querySelector('canvas'));
    const G = 9.81;
    const DT = 1 / 120;
    const EYE = 1.68;
    const sx = (x) => 40 + (x / 70) * (w - 60);
    const sy = (y) => h - 30 - (y / 8) * (h - 50);

    function fly(angleDeg, k, speed) {
      const a = (angleDeg * Math.PI) / 180;
      let x = 0, y = EYE, vx = speed * Math.cos(a), vy = speed * Math.sin(a);
      const pts = [[x, y]];
      for (let t = 0; t < 2.5 && y > 0 && x < 70; t += DT) {
        // advanceBall from shared/sim.ts
        vy -= G * DT;
        const f = Math.max(0, 1 - k * DT);
        vx *= f; vy *= f;
        x += vx * DT; y += vy * DT;
        pts.push([x, y]);
      }
      return pts;
    }

    function draw(v) {
      clear(ctx, w, h);
      ctx.strokeStyle = C.grid;
      for (let m = 0; m <= 70; m += 10) {
        ctx.beginPath(); ctx.moveTo(sx(m), sy(0)); ctx.lineTo(sx(m), sy(8)); ctx.stroke();
        label(ctx, `${m} m`, sx(m), h - 12, C.text, 'center');
      }
      for (let m = 2; m <= 8; m += 2) label(ctx, `${m}`, 22, sy(m) + 4, C.text, 'center');
      ctx.strokeStyle = C.axis;
      ctx.beginPath(); ctx.moveTo(sx(0), sy(0)); ctx.lineTo(sx(70), sy(0)); ctx.stroke();
      // players at 25 and 50 m
      for (const px of [25, 50]) {
        ctx.fillStyle = 'rgba(255,63,168,0.35)';
        ctx.strokeStyle = C.pink;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(sx(px) - 5, sy(1.8), 10, sy(0) - sy(1.8), 5);
        ctx.fill(); ctx.stroke();
      }
      const paths = [[fly(v.angle, 0, v.speed), C.cyan, [6, 5]], [fly(v.angle, v.drag, v.speed), C.yellow, []]];
      for (const [pts, col, dash] of paths) {
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.5;
        ctx.setLineDash(dash);
        ctx.beginPath();
        pts.forEach(([x, y], i) => (i ? ctx.lineTo(sx(x), sy(y)) : ctx.moveTo(sx(x), sy(y))));
        ctx.stroke();
      }
      ctx.setLineDash([]);
      const withDrag = paths[1][0];
      const end = withDrag[withDrag.length - 1];
      const at = (d) => withDrag.find(([x]) => x >= d);
      const a25 = at(25), a50 = at(50);
      label(ctx, `with drag: ${end[1] <= 0 ? `lands at ${end[0].toFixed(0)} m` : 'still flying at 70 m'}`, w - 16, 22, C.yellow, 'right');
      if (a25) label(ctx, `height at 25 m: ${a25[1].toFixed(2)} m`, w - 16, 40, C.text, 'right');
      if (a50) label(ctx, `height at 50 m: ${a50[1].toFixed(2)} m`, w - 16, 58, C.text, 'right');
    }
    const v = controls(fig, draw, { angle: (x) => `${x}°`, drag: (x) => x.toFixed(2), speed: (x) => `${Math.round(x)} m/s` });
    draw(v);
  }

  // ---- physics: bounce odds -------------------------------------------------------------------------

  function bounce(fig) {
    const { ctx, w, h } = setup(fig.querySelector('canvas'));
    const clamp01 = (x) => Math.max(0, Math.min(1, x));
    const bunker = (cos) => clamp01((0.5 - cos) / 0.38) * 0.9;
    const player = (cos, speed) => Math.min(0.75, 0.03 + clamp01((0.5 - cos) / 0.38) * 0.6 + clamp01((40 - speed) / 40) * 0.2);
    const cw = w * 0.58;
    const px = (deg) => 46 + (deg / 90) * (cw - 70);
    const py = (p) => h - 34 - p * (h - 64);

    function draw(v) {
      clear(ctx, w, h);
      ctx.strokeStyle = C.grid;
      for (let d = 0; d <= 90; d += 15) {
        ctx.beginPath(); ctx.moveTo(px(d), py(0)); ctx.lineTo(px(d), py(1)); ctx.stroke();
        label(ctx, `${d}°`, px(d), h - 16, C.text, 'center');
      }
      for (let p = 0; p <= 1; p += 0.25) label(ctx, `${Math.round(p * 100)}%`, 30, py(p) + 4, C.text, 'right');
      label(ctx, 'angle to the surface', px(45), h - 2, C.text, 'center');
      const curve = (f, col) => {
        ctx.strokeStyle = col;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        for (let d = 0; d <= 90; d += 0.5) {
          const cos = Math.sin((d * Math.PI) / 180); // angle to the surface → cos of angle to the normal
          const y = py(f(cos));
          d ? ctx.lineTo(px(d), y) : ctx.moveTo(px(d), y);
        }
        ctx.stroke();
      };
      curve(bunker, C.yellow);
      curve((c) => player(c, 85), C.pink);
      const cos = Math.sin((v.angle * Math.PI) / 180);
      ctx.strokeStyle = C.axis;
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(px(v.angle), py(0)); ctx.lineTo(px(v.angle), py(1)); ctx.stroke();
      ctx.setLineDash([]);
      label(ctx, `bunker: ${Math.round(bunker(cos) * 100)}%`, px(90), 18, C.yellow, 'right');
      label(ctx, `player: ${Math.round(player(cos, 85) * 100)}%`, px(90), 36, C.pink, 'right');

      // right: the ball's path in and out
      const ox = cw + (w - cw) / 2;
      const oy = h * 0.62;
      ctx.fillStyle = C.orange;
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 3;
      ctx.fillRect(cw + 20, oy, w - cw - 40, 26);
      ctx.strokeRect(cw + 20, oy, w - cw - 40, 26);
      const a = (v.angle * Math.PI) / 180;
      const L = Math.min(130, (w - cw) / 2 - 10);
      const inX = ox - Math.cos(a) * L, inY = oy - Math.sin(a) * L;
      ctx.strokeStyle = C.cyan;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(inX, inY); ctx.lineTo(ox, oy); ctx.stroke();
      // the bounce: 72% of the speed along, 30% of the speed into the surface, reversed
      const along = Math.cos(a) * 0.72, out = Math.sin(a) * 0.3;
      const s = Math.hypot(along, out);
      ctx.strokeStyle = bunker(cos) > 0 ? C.yellow : 'rgba(255,210,63,0.25)';
      ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(ox + (along / s) * L * s, oy - (out / s) * L * s); ctx.stroke();
      ctx.setLineDash([]);
      label(ctx, bunker(cos) > 0 ? 'if it bounces: slower, flatter' : 'too square: it always breaks', ox, 22, C.text, 'center');
    }
    const v = controls(fig, draw, { angle: (x) => `${x}°` });
    draw(v);
  }

  // ---- netcode: snapshots vs interpolation ----------------------------------------------------------

  function interp(fig) {
    const { ctx, w, h } = setup(fig.querySelector('canvas'));
    const v = controls(fig, () => {}, { hz: (x) => `${x} /s`, delay: (x) => `${x} ms`, loss: (x) => `${x}%` });
    const truth = (t) => {
      const a = t * 1.1;
      return [w / 2 + Math.sin(a) * w * 0.36, h / 2 + Math.sin(a * 2) * h * 0.3];
    };
    let snaps = [];
    let nextSnap = 0;
    let now = 0;
    const lag = 0.04; // one-way network delay, seconds
    const trail = [];

    function sample(list, at) {
      // sampleRemote from src/net.ts, over the snapshots that have arrived
      if (!list.length) return null;
      if (at <= list[0].t) return list[0].p;
      for (let i = list.length - 1; i >= 0; i--) {
        if (list[i].t > at) continue;
        const a = list[i], b = list[i + 1];
        if (!b) return a.p;
        const k = (at - a.t) / (b.t - a.t);
        return [a.p[0] + (b.p[0] - a.p[0]) * k, a.p[1] + (b.p[1] - a.p[1]) * k];
      }
      return list[list.length - 1].p;
    }

    function dot([x, y], col, r) {
      ctx.fillStyle = col;
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    animate(fig, (dt) => {
      now += reduced ? dt * 0.4 : dt;
      // the server sends a snapshot of the true position; it arrives `lag` later, unless it's lost
      while (nextSnap <= now) {
        if (Math.random() * 100 >= v.loss) snaps.push({ t: nextSnap + lag, p: truth(nextSnap), sentAt: nextSnap });
        nextSnap += 1 / v.hz;
      }
      const arrived = snaps.filter((s) => s.t <= now);
      snaps = snaps.filter((s) => s.t > now - 2);
      clear(ctx, w, h);
      // the path
      ctx.strokeStyle = C.grid;
      ctx.lineWidth = 14;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (let i = 0; i <= 120; i++) {
        const p = truth((i / 120) * ((Math.PI * 2) / 1.1));
        i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]);
      }
      ctx.stroke();
      // interpolated: blend between snapshots, `delay` behind (by arrival time)
      const p = sample(arrived, now - v.delay / 1000);
      const last = arrived[arrived.length - 1];
      dot(truth(now), C.cyan, 9);
      if (last) dot(last.p, C.pink, 8);
      if (p) {
        trail.push(p);
        if (trail.length > 40) trail.shift();
        ctx.strokeStyle = 'rgba(255,210,63,0.4)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        trail.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
        ctx.stroke();
        dot(p, C.yellow, 10);
      }
      // is the buffer dry? (the newest snapshot is older than the time we're drawing)
      const dry = !last || last.t < now - v.delay / 1000;
      label(ctx, dry ? 'buffer ran dry: the yellow dot is holding still' : 'buffer has a snapshot ahead: smooth', 14, 22, dry ? C.orange : C.lime);
      label(ctx, `gap between snapshots: ${Math.round(1000 / v.hz)} ms`, w - 14, 22, C.text, 'right');
    });
  }

  // ---- rendering: banded light ----------------------------------------------------------------------

  function toon(fig) {
    const canvas = fig.querySelector('canvas');
    const { ctx, w, h } = setup(canvas);
    let light = [-0.5, -0.6, 0.62];
    const R = Math.min(h * 0.38, w * 0.2);
    const N = 2 * Math.round(R);
    const smooth = document.createElement('canvas');
    const banded = document.createElement('canvas');
    smooth.width = smooth.height = banded.width = banded.height = N;
    const base = [255, 63, 168];

    function shade(cv, bands) {
      const c = cv.getContext('2d');
      const img = c.createImageData(N, N);
      const L = Math.hypot(...light);
      const [lx, ly, lz] = light.map((x) => x / L);
      for (let j = 0; j < N; j++) {
        for (let i = 0; i < N; i++) {
          const x = (i + 0.5) / (N / 2) - 1;
          const y = (j + 0.5) / (N / 2) - 1;
          const r2 = x * x + y * y;
          const o = (j * N + i) * 4;
          if (r2 > 1) { img.data[o + 3] = 0; continue; }
          const z = Math.sqrt(1 - r2);
          let d = Math.max(0, x * lx + y * ly + z * lz); // Lambert: how much the surface faces the light
          let k = 0.18 + 0.82 * d;
          if (bands) {
            // a gradient map with `bands` steps, nearest filtering: like toon.ts's [70, 150, 235, 255]
            const step = Math.min(bands - 1, Math.floor(d * bands));
            k = 0.28 + 0.72 * (bands === 1 ? 1 : step / (bands - 1));
          }
          img.data[o] = base[0] * k;
          img.data[o + 1] = base[1] * k;
          img.data[o + 2] = base[2] * k;
          img.data[o + 3] = 255;
        }
      }
      c.putImageData(img, 0, 0);
    }

    function draw(v) {
      clear(ctx, w, h);
      shade(smooth, 0);
      shade(banded, v.bands);
      const cy = h / 2;
      const spots = [[w * 0.27, smooth, 'smooth'], [w * 0.73, banded, `${v.bands} bands`]];
      for (const [cx, cv, name] of spots) {
        ctx.drawImage(cv, cx - R, cy - R, 2 * R, 2 * R);
        if (v.ink && cv === banded) {
          ctx.strokeStyle = C.ink;
          ctx.lineWidth = 6;
          ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.stroke();
        }
        label(ctx, name, cx, h - 12, C.text, 'center');
      }
    }
    const v = controls(fig, draw);
    let dragging = false;
    const move = (e) => {
      if (!dragging) return;
      const r = canvas.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * 2 - 1;
      const y = ((e.clientY - r.top) / r.height) * 2 - 1;
      light = [x * 1.4, y * 1.4, 0.7];
      draw(v);
    };
    canvas.addEventListener('pointerdown', (e) => { dragging = true; canvas.setPointerCapture(e.pointerId); move(e); });
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', () => (dragging = false));
    draw(v);
  }

  // ---- sound: the game's synthesised effects --------------------------------------------------------

  const TAU = Math.PI * 2;
  // copied from src/audio.ts (buildSounds): each fills a buffer, sample by sample
  const SYNTH = {
    shot: [0.2, (d, sr) => {
      let lp = 0, phase = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, n = Math.random() * 2 - 1;
        lp += (n - lp) * 0.3;
        phase += (TAU * (55 + 150 * Math.exp(-t * 32))) / sr;
        d[i] = Math.sin(phase) * Math.exp(-t * 26) * 0.9 + lp * Math.exp(-t * 38) * 0.7 + (n - lp) * Math.exp(-t * 140) * 0.45;
      }
    }],
    splat: [0.3, (d, sr) => {
      let lp = 0, phase = 0;
      const drops = Array.from({ length: 4 }, () => 0.05 + Math.random() * 0.2);
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, n = Math.random() * 2 - 1;
        lp += (n - lp) * 0.12;
        const body = lp * Math.min(1, t / 0.003) * Math.exp(-t * 16);
        phase += (TAU * (130 + 320 * Math.exp(-t * 28))) / sr;
        let drip = 0;
        for (const t0 of drops) if (t > t0) drip += Math.sin(TAU * 900 * (t - t0)) * Math.exp(-(t - t0) * 90) * 0.12;
        d[i] = body * 1.6 + Math.sin(phase) * Math.exp(-t * 30) * 0.35 + drip;
      }
    }],
    whizz: [0.22, (d, sr) => {
      let lp = 0, bp = 0, phase = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, n = Math.random() * 2 - 1;
        const f = 2600 - 1700 * Math.min(1, t / 0.2);
        const k = Math.min(0.9, (TAU * f) / sr);
        lp += (n - lp) * k;
        bp += (lp - bp) * k * 0.5;
        phase += (TAU * f * 0.5) / sr;
        const env = Math.exp(-(((t - 0.07) / 0.045) ** 2));
        d[i] = ((lp - bp) * 1.4 + Math.sin(phase) * 0.12) * env;
      }
    }],
    bounce: [0.09, (d, sr) => {
      let phase = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        phase += (TAU * (420 + 520 * Math.exp(-t * 90))) / sr;
        d[i] = Math.sin(phase) * Math.exp(-t * 55) + (Math.random() * 2 - 1) * Math.exp(-t * 400) * 0.35;
      }
    }],
    hit: [0.16, (d, sr) => {
      let lp = 0;
      for (let i = 0; i < d.length; i++) {
        const t = i / sr, n = Math.random() * 2 - 1;
        lp += (n - lp) * 0.25;
        d[i] = lp * Math.exp(-t * 40) * 1.2 + Math.sin(TAU * 170 * t) * Math.exp(-t * 22) * 0.8;
      }
    }],
    confirm: [0.34, (d, sr) => {
      for (let i = 0; i < d.length; i++) {
        const t = i / sr;
        let s = 0;
        for (const [t0, f] of [[0, 880], [0.08, 1318.5]]) {
          if (t < t0) continue;
          const u = t - t0;
          s += (Math.sin(TAU * f * u) + Math.sin(TAU * f * 2 * u) * 0.25) * Math.exp(-u * 18) * Math.min(1, u / 0.004);
        }
        d[i] = s;
      }
    }],
  };

  function sounds(fig) {
    const { ctx, w, h } = setup(fig.querySelector('canvas'));
    let audio = null;
    const idle = () => {
      clear(ctx, w, h);
      label(ctx, 'press a button to build and play a sound', w / 2, h / 2, C.text, 'center');
    };
    idle();
    for (const b of fig.querySelectorAll('[data-sound]')) {
      b.addEventListener('click', () => {
        audio ??= new (window.AudioContext || window.webkitAudioContext)(); // created on a click, as browsers require
        void audio.resume();
        const name = b.dataset.sound;
        const [secs, fill] = SYNTH[name];
        const sr = audio.sampleRate;
        const buf = audio.createBuffer(1, Math.ceil(secs * sr), sr);
        const d = buf.getChannelData(0);
        fill(d, sr);
        let peak = 0;
        for (const x of d) peak = Math.max(peak, Math.abs(x));
        for (let i = 0; i < d.length; i++) d[i] = (d[i] / (peak || 1)) * 0.9; // normalise, like the game
        const src = audio.createBufferSource();
        const gain = audio.createGain();
        gain.gain.value = 0.5;
        src.buffer = buf;
        src.playbackRate.value = 0.94 + Math.random() * 0.12; // the game's random pitch
        src.connect(gain).connect(audio.destination);
        src.start();
        // waveform
        clear(ctx, w, h);
        ctx.strokeStyle = C.grid;
        ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
        ctx.strokeStyle = C.yellow;
        ctx.lineWidth = 1;
        ctx.beginPath();
        const per = d.length / (w - 20);
        for (let x = 0; x < w - 20; x++) {
          let lo = 1, hi = -1;
          for (let i = Math.floor(x * per); i < Math.floor((x + 1) * per); i++) { lo = Math.min(lo, d[i]); hi = Math.max(hi, d[i]); }
          ctx.moveTo(10 + x, h / 2 - hi * (h / 2 - 16));
          ctx.lineTo(10 + x, h / 2 - lo * (h / 2 - 16));
        }
        ctx.stroke();
        label(ctx, `${name}: ${Math.round(secs * 1000)} ms, ${d.length.toLocaleString()} samples`, 12, 18, C.text);
      });
    }
  }

  // ---- controls: a thumbstick -----------------------------------------------------------------------

  function stick(fig) {
    const canvas = fig.querySelector('canvas');
    const { ctx, w, h } = setup(canvas);
    const R = h * 0.36;
    const cx = R + 40, cy = h / 2;
    let sx = 0.45, sy = -0.2;
    const gx = (m) => w * 0.48 + m * (w * 0.46);
    const gy = (s) => h - 36 - s * (h - 70);

    // radialDeadzone + the response curve from src/gamepad.ts
    const out = (mag, dz, exp) => (mag <= dz ? 0 : Math.pow(Math.min(1, (mag - dz) / (1 - dz)), exp));

    function draw(v) {
      clear(ctx, w, h);
      // stick
      ctx.fillStyle = '#1f1b27';
      ctx.strokeStyle = C.axis;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,138,31,0.25)';
      ctx.beginPath(); ctx.arc(cx, cy, R * v.dz, 0, TAU); ctx.fill();
      const mag = Math.min(1, Math.hypot(sx, sy));
      ctx.fillStyle = C.yellow;
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx + sx * R, cy + sy * R, R * 0.28, 0, TAU); ctx.fill(); ctx.stroke();
      // graph
      ctx.strokeStyle = C.grid;
      ctx.lineWidth = 1;
      for (let m = 0; m <= 1.001; m += 0.25) {
        ctx.beginPath(); ctx.moveTo(gx(m), gy(0)); ctx.lineTo(gx(m), gy(1)); ctx.stroke();
        label(ctx, `${Math.round(m * 100)}%`, gx(m), h - 16, C.text, 'center');
      }
      label(ctx, 'tilt', gx(0.5), h - 2, C.text, 'center');
      label(ctx, 'turn speed', gx(0) - 8, gy(1) + 4, C.text, 'right');
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = C.cyan;
      ctx.beginPath(); ctx.moveTo(gx(0), gy(0)); ctx.lineTo(gx(1), gy(1)); ctx.stroke();
      ctx.strokeStyle = C.yellow;
      ctx.beginPath();
      for (let i = 0; i <= 100; i++) {
        const m = i / 100;
        i ? ctx.lineTo(gx(m), gy(out(m, v.dz, v.exp))) : ctx.moveTo(gx(m), gy(out(m, v.dz, v.exp)));
      }
      ctx.stroke();
      const o = out(mag, v.dz, v.exp);
      ctx.fillStyle = C.yellow;
      ctx.beginPath(); ctx.arc(gx(mag), gy(o), 6, 0, TAU); ctx.fill();
      label(ctx, `tilt ${Math.round(mag * 100)}% → ${Math.round(o * 100)}% speed`, w - 14, 20, C.yellow, 'right');
    }
    const v = controls(fig, () => draw(v), { dz: (x) => x.toFixed(2), exp: (x) => x.toFixed(1) });
    let dragging = false;
    const move = (e) => {
      if (!dragging) return;
      const r = canvas.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * w;
      const y = ((e.clientY - r.top) / r.height) * h;
      sx = (x - cx) / R;
      sy = (y - cy) / R;
      const m = Math.hypot(sx, sy);
      if (m > 1) { sx /= m; sy /= m; }
      draw(v);
    };
    canvas.addEventListener('pointerdown', (e) => { dragging = true; canvas.setPointerCapture(e.pointerId); move(e); });
    canvas.addEventListener('pointermove', move);
    const release = () => {
      dragging = false;
      // springs back to the middle, like a real stick
      const back = () => {
        sx *= 0.7; sy *= 0.7;
        draw(v);
        if (!dragging && Math.hypot(sx, sy) > 0.01) requestAnimationFrame(back);
      };
      if (!reduced) requestAnimationFrame(back);
    };
    canvas.addEventListener('pointerup', release);
    canvas.addEventListener('pointercancel', release);
    draw(v);
  }

  // ---- learning from other games: a .glb inspector --------------------------------------------------

  function glb(fig) {
    const input = fig.querySelector('input[type=file]');
    const out = fig.querySelector('.glb-out');
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      if (!file) return;
      try {
        const buf = await file.arrayBuffer();
        const v = new DataView(buf);
        if (buf.byteLength < 20 || v.getUint32(0, true) !== 0x46546c67) throw new Error('This is not a binary glTF (.glb) file.');
        const len = v.getUint32(12, true);
        const j = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 20, len)));
        const names = (list) => (list || []).map((x, i) => x.name || `#${i}`);
        const lines = [
          `${file.name}: ${(buf.byteLength / 1024).toFixed(1)} KB, glTF ${j.asset?.version ?? '?'}${j.asset?.generator ? ` (made with ${j.asset.generator})` : ''}`,
          `extensions: ${(j.extensionsUsed || []).join(', ') || 'none'}`,
          `nodes (${(j.nodes || []).length}): ${names(j.nodes).join(', ')}`,
          `meshes: ${(j.meshes || []).length}   skins: ${(j.skins || []).length}${j.skins?.length ? ` (${j.skins.map((s) => s.joints.length).join(', ')} joints)` : ''}`,
          `materials: ${names(j.materials).join(', ') || 'none'}`,
          `animations: ${names(j.animations).join(', ') || 'none'}`,
        ];
        out.textContent = lines.join('\n');
      } catch (e) {
        out.textContent = String(e instanceof Error ? e.message : e);
      }
    });
  }

  const DEMOS = { timestep, drag, bounce, interp, toon, sounds, stick, glb };
  for (const fig of document.querySelectorAll('figure.demo[data-demo]')) {
    const fn = DEMOS[fig.dataset.demo];
    if (fn) fn(fig);
  }
})();
