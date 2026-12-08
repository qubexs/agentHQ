/* AgentHQ game renderer.
 * One 2:1 isometric projection and one unit scale for room, furniture and
 * characters. World units are floor pixels; z is height above the floor. */
(function () {
  'use strict';

  const W = 1056, H = 768, WALL_H = 150, K = 0.7, INK = 'rgba(24,22,34,0.55)';
  const view = { angle: 0, top: false, scale: 1, ox: 0, oy: 0, zoom: 1, panX: 0, panY: 0 };
  let ctx = null;

  // ---------------------------------------------------------------- projection
  function rot(x, y) {
    const c = Math.cos(view.angle), s = Math.sin(view.angle);
    const dx = x - W / 2, dy = y - H / 2;
    return { x: dx * c - dy * s, y: dx * s + dy * c };
  }
  function project(x, y, z = 0) {
    const r = rot(x, y);
    if (view.top) return { x: r.x, y: r.y * 0.82 - z * 0.55 };
    return { x: (r.x - r.y) * K, y: (r.x + r.y) * K * 0.5 - z };
  }
  function unproject(sx, sy) {
    let rx, ry;
    if (view.top) { rx = sx; ry = sy / 0.82; }
    else { const A = sx / K, B = sy / (K * 0.5); rx = (A + B) / 2; ry = (B - A) / 2; }
    const c = Math.cos(view.angle), s = Math.sin(view.angle);
    return { x: rx * c + ry * s + W / 2, y: -rx * s + ry * c + H / 2 };
  }
  const depthOf = (x, y) => { const r = rot(x, y); return view.top ? r.y : r.x + r.y; };

  // ---------------------------------------------------------------- colour
  const shadeCache = new Map();
  function shade(hex, f) {
    const key = hex + f;
    let v = shadeCache.get(key);
    if (v) return v;
    let s = String(hex || '#888888').replace('#', '');
    if (s.length === 3) s = s.split('').map((c) => c + c).join('');
    const n = parseInt(s.slice(0, 6), 16) || 0;
    const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255]
      .map((c) => Math.round(f >= 1 ? c + (255 - c) * (f - 1) : c * f));
    v = `rgb(${ch.join(',')})`;
    shadeCache.set(key, v);
    return v;
  }

  // ---------------------------------------------------------------- primitives
  function path(pts) {
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.closePath();
  }
  function poly(pts, fill, stroke, lw = 1) {
    path(pts);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.lineJoin = 'round'; ctx.stroke(); }
  }
  const floorRect = (x0, y0, x1, y1, fill, stroke, z = 0) =>
    poly([project(x0, y0, z), project(x1, y0, z), project(x1, y1, z), project(x0, y1, z)], fill, stroke);

  const FACES = [
    { id: 'n', n: [0, -1] }, { id: 's', n: [0, 1] }, { id: 'w', n: [-1, 0] }, { id: 'e', n: [1, 0] }
  ];
  function faceView(nx, ny) {
    const c = Math.cos(view.angle), s = Math.sin(view.angle);
    const rx = nx * c - ny * s, ry = nx * s + ny * c;
    return { visible: view.top ? ry > 0.02 : rx + ry > 0.02, light: rx > ry ? 0.68 : 0.86 };
  }
  // Axis-aligned lit box. o.decor(faceId, at) paints on a visible face using at(u, v).
  function box(x, y, w, d, h, color, o = {}) {
    const z0 = o.z || 0, z1 = z0 + h;
    const corners = { n: [[x, y], [x + w, y]], s: [[x + w, y + d], [x, y + d]], w: [[x, y + d], [x, y]], e: [[x + w, y], [x + w, y + d]] };
    FACES.forEach((f) => {
      const fv = faceView(f.n[0], f.n[1]);
      if (!fv.visible) return;
      const [a, b] = corners[f.id];
      poly([project(a[0], a[1], z1), project(b[0], b[1], z1), project(b[0], b[1], z0), project(a[0], a[1], z0)],
        shade(color, fv.light), o.line === false ? null : INK);
      if (o.decor) {
        o.decor(f.id, (u, v) => project(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, z1 - (z1 - z0) * v));
      }
    });
    poly([project(x, y, z1), project(x + w, y, z1), project(x + w, y + d, z1), project(x, y + d, z1)],
      o.top || shade(color, 1.12), o.line === false ? null : INK);
  }
  const quad = (at, u0, v0, u1, v1, fill) => poly([at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], fill);

  function disc(cx, cy, z, r, fill, stroke) {
    ctx.beginPath();
    for (let i = 0; i <= 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const p = project(cx + Math.cos(a) * r, cy + Math.sin(a) * r, z);
      if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
    }
    ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
  }
  function cylinder(cx, cy, r, h, color, o = {}) {
    const z = o.z || 0, rr = o.topR === undefined ? r : o.topR;
    const b = project(cx, cy, z), t = project(cx, cy, z + h);
    const sx = view.top ? 1 : K * Math.SQRT2, sy = view.top ? 0.82 : K * Math.SQRT1_2;
    ctx.beginPath();
    ctx.moveTo(t.x - rr * sx, t.y);
    ctx.lineTo(b.x - r * sx, b.y);
    ctx.ellipse(b.x, b.y, r * sx, r * sy, 0, Math.PI, 0, true);
    ctx.lineTo(t.x + rr * sx, t.y);
    ctx.closePath();
    const g = ctx.createLinearGradient(b.x - r * sx, 0, b.x + r * sx, 0);
    g.addColorStop(0, shade(color, 1.05)); g.addColorStop(0.55, shade(color, 0.85)); g.addColorStop(1, shade(color, 0.6));
    ctx.fillStyle = g; ctx.fill(); ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.stroke();
    disc(cx, cy, z + h, rr, o.top || shade(color, 1.15), INK);
  }
  function ball(x, y, z, r, color) {
    const p = project(x, y, z);
    const g = ctx.createRadialGradient(p.x - r * 0.35, p.y - r * 0.4, r * 0.1, p.x, p.y, r);
    g.addColorStop(0, shade(color, 1.35)); g.addColorStop(0.6, color); g.addColorStop(1, shade(color, 0.6));
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fill();
  }
  function shadow(x0, y0, x1, y1, a = 0.18) {
    floorRect(x0 + 5, y0 + 5, x1 + 7, y1 + 7, `rgba(20,16,30,${a})`);
  }

  // ---------------------------------------------------------------- furniture
  // Every model is authored around its footprint centre, facing +y (south).
  // `f` = quarter turns. L() places a local box into the world.
  function turn(lx, ly, f) {
    if (f === 1) return [-ly, lx];
    if (f === 2) return [-lx, -ly];
    if (f === 3) return [ly, -lx];
    return [lx, ly];
  }
  function Local(cx, cy, f) {
    const parts = [];
    return {
      box(lx, ly, w, d, h, color, o = {}) {
        const a = turn(lx, ly, f), b = turn(lx + w, ly + d, f);
        const x = cx + Math.min(a[0], b[0]), y = cy + Math.min(a[1], b[1]);
        const bw = Math.abs(a[0] - b[0]), bd = Math.abs(a[1] - b[1]);
        // remap face ids so decorations stay on the model's front
        const ring = ['s', 'w', 'n', 'e'];
        const decor = o.decor && ((id, at) => o.decor(ring[(ring.indexOf(id) - f + 4) % 4], at));
        parts.push({ key: () => depthOf(x + bw / 2, y + bd / 2), z: o.z || 0, draw: () => box(x, y, bw, bd, h, color, { ...o, decor }) });
      },
      cyl(lx, ly, r, h, color, o = {}) {
        const a = turn(lx, ly, f);
        parts.push({ key: () => depthOf(cx + a[0], cy + a[1]), z: o.z || 0, draw: () => cylinder(cx + a[0], cy + a[1], r, h, color, o) });
      },
      ball(lx, ly, z, r, color) {
        const a = turn(lx, ly, f);
        parts.push({ key: () => depthOf(cx + a[0], cy + a[1]), z, draw: () => ball(cx + a[0], cy + a[1], z, r, color) });
      },
      flush() {
        // paint low parts first, then back-to-front inside each height band
        parts.sort((p, q) => (Math.abs(p.z - q.z) > 6 ? p.z - q.z : p.key() - q.key()));
        parts.forEach((p) => p.draw());
      }
    };
  }

  const WOOD = '#c98f55', METAL = '#4a5468', DARK = '#252b3a';

  function monitor(m, lx, ly, w, z, screen, now, live, seed) {
    m.box(lx + w / 2 - 5, ly - 1, 10, 7, 2, DARK, { z });
    m.box(lx + w / 2 - 2, ly + 1, 4, 3, 8, DARK, { z: z + 2 });
    m.box(lx, ly, w, 4, 24, DARK, {
      z: z + 8,
      decor: (id, at) => {
        if (id !== 's') return;
        quad(at, 0.06, 0.08, 0.94, 0.9, live ? shade(screen, 0.35) : '#182238');
        if (!live) return;
        for (let r = 0; r < 4; r++) {
          const n = (Math.floor(now / 180) + seed + r * 3) % 5;
          quad(at, 0.13, 0.17 + r * 0.18, 0.35 + n * 0.1, 0.25 + r * 0.18, r % 2 ? '#e2e8f0' : screen);
        }
      }
    });
  }

  const MODELS = {
    // Generic stand-in for imported/AI-generated objects that have no hand
    // drawn model in this file. Rendered as a shaded crate so they stay
    // visible, selectable and collidable in the office.
    custom(m) {
      m.box(-18, -14, 36, 28, 34, '#5b6b82');
      m.box(-18, -14, 36, 28, 4, '#8fa0b8', { z: 34 });
      m.box(-13, -15, 26, 2, 16, '#3f4c5f', { z: 9 });
    },
    desk(m, o) {
      m.box(-54, -18, 6, 36, 28, METAL); m.box(48, -18, 6, 36, 28, METAL);
      m.box(-48, -16, 96, 4, 18, shade('#4a5468', 0.9), { z: 8 });
      m.box(-58, -22, 116, 44, 5, WOOD, { z: 28 });
    },
    workstation(m, o, now) {
      MODELS.desk(m, o);
      monitor(m, -38, -14, 40, 33, o.screen, now, o.live, 1);
      monitor(m, 8, -14, 30, 33, o.screen, now, o.live, 4);
      m.box(-24, 4, 36, 11, 2, '#d9dee8', { z: 33 });
      m.box(18, 6, 7, 10, 3, '#d9dee8', { z: 33 });
      m.cyl(44, 4, 4.5, 9, o.screen, { z: 33, top: '#4a2c1d' });
      m.box(-52, -4, 13, 17, 2, '#f1f5f9', { z: 33 });
    },
    chair(m, o) {
      const c = o.color || '#3d7a80';
      m.box(-14, -2, 28, 4, 3, DARK); m.box(-2, -14, 4, 28, 3, DARK);
      m.cyl(0, 0, 3, 14, METAL, { z: 3 });
      m.box(-14, -13, 28, 26, 6, c, { z: 16 });
      m.box(-13, 11, 26, 5, 28, c, { z: 24 });
    },
    plant(m) {
      m.cyl(0, 0, 11, 20, '#c66a45', { topR: 15, top: '#4a3326' });
      [[0, 0, 56, 16], [-10, 3, 42, 13], [11, -3, 44, 13], [2, 9, 36, 11], [-3, -9, 62, 11]]
        .forEach(([x, y, z, r], i) => m.ball(x, y, z, r * K * 1.2, i % 2 ? '#3f9a54' : '#4fb35f'));
    },
    monitor(m, o, now) { monitor(m, -21, -2, 42, 0, '#38bdf8', now, true, 2); },
    tower(m) {
      m.box(-10, -16, 20, 32, 40, DARK, { decor: (id, at) => { if (id !== 's') return; quad(at, 0.2, 0.1, 0.8, 0.18, METAL); quad(at, 0.2, 0.25, 0.8, 0.33, METAL); quad(at, 0.4, 0.5, 0.6, 0.58, '#4ade80'); } });
    },
    lamp(m) {
      m.cyl(0, 0, 9, 3, DARK);
      m.box(-1.5, -1.5, 3, 3, 34, METAL, { z: 3 });
      m.cyl(0, 5, 11, 12, '#f2b441', { z: 34, topR: 5 });
    },
    phone(m) {
      m.box(-12, -9, 24, 18, 6, DARK);
      m.box(-12, -9, 7, 18, 4, METAL, { z: 6 });
      m.box(-1, -4, 10, 10, 1, '#9fb4c9', { z: 6 });
    },
    cabinet(m) {
      m.box(-22, -18, 44, 36, 72, '#8794ab', {
        decor: (id, at) => {
          if (id !== 's') return;
          for (let i = 0; i < 3; i++) { quad(at, 0.08, 0.06 + i * 0.31, 0.92, 0.32 + i * 0.31, 'rgba(255,255,255,0.16)'); quad(at, 0.36, 0.12 + i * 0.31, 0.64, 0.16 + i * 0.31, DARK); }
        }
      });
    },
    keyboard(m) {
      m.box(-20, -8, 40, 16, 3, '#d9dee8');
      for (let r = 0; r < 3; r++) m.box(-17, -6 + r * 4.4, 34, 3, 1, '#8794ab', { z: 3, line: false });
    },
    mouse(m) { m.box(-5, -7, 10, 14, 5, '#d9dee8'); m.box(-1, -5, 2, 5, 1, DARK, { z: 5 }); },
    mug(m) { m.box(5, -2, 5, 4, 7, '#d9534f', { z: 3 }); m.cyl(0, 0, 7, 14, '#d9534f', { top: '#4a2c1d' }); },
    paper(m) { [0, 3, 6].forEach((z, i) => m.box(-11 + i, -14, 22, 28, 3, '#f1f5f9', { z })); },
    bin(m) { m.cyl(0, 0, 10, 26, '#5b667c', { topR: 13, top: '#1b2130' }); },
    clock(m, o) {
      m.box(-2, -2, 4, 4, 70, METAL);
      m.box(-16, -3, 32, 6, 32, DARK, {
        z: 66,
        decor: (id, at) => {
          if (id !== 's') return;
          quad(at, 0.1, 0.1, 0.9, 0.9, '#f8fafc');
          const d = new Date(), c = at(0.5, 0.5);
          [[((d.getHours() % 12) + d.getMinutes() / 60) / 12, 0.22], [d.getMinutes() / 60, 0.34]].forEach(([t, len]) => {
            const a = t * Math.PI * 2, tip = at(0.5 + Math.sin(a) * len, 0.5 - Math.cos(a) * len);
            ctx.strokeStyle = DARK; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(tip.x, tip.y); ctx.stroke();
          });
        }
      });
    },
    cooler(m) {
      m.box(-13, -13, 26, 26, 42, '#e6ebf2', { decor: (id, at) => { if (id !== 's') return; quad(at, 0.2, 0.15, 0.8, 0.5, '#b8c2d1'); quad(at, 0.32, 0.22, 0.42, 0.32, '#3b82f6'); quad(at, 0.58, 0.22, 0.68, 0.32, '#ef4444'); } });
      m.cyl(0, 0, 11, 28, '#7cc8f0', { z: 42 });
    },
    floor(m) {
      m.box(-60, -40, 120, 80, 2, '#7d8ba3');
      m.box(-54, -34, 108, 68, 1, '#8f9db5', { z: 2, line: false });
    },
    wall(m) {
      m.box(-60, -6, 120, 12, 90, '#d8cdb8');
      m.box(-61, -7, 122, 14, 6, '#8a6a4c', { z: 90 });
    },
    // fixed room pieces
    sofa(m, o) {
      const c = o.color || '#c4564a';
      m.box(-72, -22, 144, 44, 16, c);
      m.box(-60, -14, 58, 34, 7, shade(c, 1.12), { z: 16 }); m.box(2, -14, 58, 34, 7, shade(c, 1.12), { z: 16 });
      m.box(-72, -22, 144, 12, 30, c, { z: 16 });
      m.box(-72, -22, 11, 44, 16, c, { z: 16 }); m.box(61, -22, 11, 44, 16, c, { z: 16 });
    },
    table(m, o) {
      const w = o.w || 96, d = o.d || 48, h = o.h || 24;
      m.box(-w / 2 + 6, -d / 2 + 6, 6, d - 12, h, METAL); m.box(w / 2 - 12, -d / 2 + 6, 6, d - 12, h, METAL);
      m.box(-w / 2, -d / 2, w, d, 5, WOOD, { z: h });
      m.box(-18, -9, 22, 16, 2, '#f1f5f9', { z: h + 5 });
      m.cyl(22, 2, 4.5, 9, '#d9534f', { z: h + 5, top: '#4a2c1d' });
    },
    stool(m) { m.cyl(0, 0, 3, 14, METAL); m.cyl(0, 0, 12, 6, '#e0a13c', { z: 14 }); },
    counter(m) {
      m.box(-96, -22, 192, 44, 34, '#8a6a4c', { decor: (id, at) => { if (id !== 's') return; for (let i = 0; i < 4; i++) { quad(at, 0.02 + i * 0.25, 0.12, 0.23 + i * 0.25, 0.9, 'rgba(255,255,255,0.12)'); quad(at, 0.1 + i * 0.25, 0.22, 0.15 + i * 0.25, 0.3, '#f2d27a'); } } });
      m.box(-98, -24, 196, 48, 5, '#eae6df', { z: 34 });
      m.box(-70, -16, 34, 28, 30, '#3a4152', { z: 39, decor: (id, at) => { if (id !== 's') return; quad(at, 0.15, 0.12, 0.85, 0.34, '#0f172a'); quad(at, 0.42, 0.5, 0.58, 0.9, '#cbd5e1'); quad(at, 0.68, 0.18, 0.76, 0.26, '#4ade80'); } });
      m.cyl(8, 0, 5, 10, '#f8fafc', { z: 39 }); m.cyl(22, 4, 5, 10, '#38bdf8', { z: 39 });
      m.box(48, -14, 36, 26, 20, '#b8c2d1', { z: 39, decor: (id, at) => { if (id === 's') quad(at, 0.08, 0.15, 0.68, 0.85, '#1b2130'); } });
    },
    fridge(m) {
      m.box(-24, -22, 48, 44, 96, '#dfe5ee', { decor: (id, at) => { if (id !== 's') return; quad(at, 0.02, 0.36, 0.98, 0.38, 'rgba(0,0,0,0.35)'); quad(at, 0.8, 0.12, 0.87, 0.3, METAL); quad(at, 0.8, 0.46, 0.87, 0.74, METAL); } });
    },
    rack(m, o, now) {
      m.box(-32, -22, 64, 44, 104, '#2c3446', {
        decor: (id, at) => {
          if (id !== 's') return;
          for (let u = 0; u < 8; u++) {
            const v = 0.06 + u * 0.114;
            quad(at, 0.08, v, 0.92, v + 0.085, '#131826');
            for (let l = 0; l < 4; l++) {
              const on = (Math.floor(now / (240 + l * 70)) + u * 3 + l + (o.seed || 0)) % 4 < 2;
              quad(at, 0.14 + l * 0.1, v + 0.028, 0.2 + l * 0.1, v + 0.058, on ? (l % 2 ? '#4ade80' : '#38bdf8') : '#283044');
            }
          }
        }
      });
    },
    arcade(m, o, now) {
      m.box(-22, -22, 44, 40, 44, '#6d3fc4');
      m.box(-22, -22, 44, 24, 48, '#6d3fc4', {
        z: 44,
        decor: (id, at) => {
          if (id !== 's') return;
          quad(at, 0.1, 0.12, 0.9, 0.85, '#10142a');
          const s = Math.floor(now / 220) % 5;
          quad(at, 0.18 + s * 0.12, 0.55 - s * 0.06, 0.3 + s * 0.12, 0.68 - s * 0.06, '#fbbf24');
          quad(at, 0.38, 0.74, 0.62, 0.8, '#4ade80');
        }
      });
      m.box(-24, -24, 48, 28, 13, '#f2619c', { z: 92 });
      m.box(-20, 2, 40, 16, 4, DARK, { z: 44 });
      m.cyl(-9, 10, 2, 7, '#ef4444', { z: 48 }); m.cyl(6, 10, 3, 3, '#fbbf24', { z: 48 }); m.cyl(14, 10, 3, 3, '#38bdf8', { z: 48 });
    },
    reception(m, o, now) {
      m.box(-80, -20, 160, 40, 40, '#3d7a80', { decor: (id, at) => { if (id === 's' || id === 'n') quad(at, 0.04, 0.7, 0.96, 0.82, '#f2b441'); } });
      m.box(-84, -24, 168, 48, 5, WOOD, { z: 40 });
      monitor(m, -46, -6, 36, 45, '#38bdf8', now, true, 7);
      m.cyl(42, 2, 7, 6, '#f2b441', { z: 45 });
    },
    printer(m) {
      m.box(-24, -20, 48, 40, 30, '#8794ab');
      m.box(-26, -22, 52, 44, 18, '#e6ebf2', { z: 30, decor: (id, at) => { if (id === 's') { quad(at, 0.1, 0.35, 0.6, 0.65, '#1b2130'); quad(at, 0.74, 0.3, 0.86, 0.55, '#4ade80'); } } });
      m.box(-16, -14, 32, 24, 2, '#f8fafc', { z: 48 });
    },
    shelf(m) {
      const books = ['#c4564a', '#3d7a80', '#e0a13c', '#5b6fb5'];
      m.box(-48, -14, 96, 28, 82, '#8a6a4c', {
        decor: (id, at) => {
          if (id !== 's') return;
          for (let r = 0; r < 3; r++) {
            quad(at, 0.05, 0.07 + r * 0.31, 0.95, 0.32 + r * 0.31, '#4e3a2a');
            for (let b = 0; b < 9; b++) quad(at, 0.08 + b * 0.093, 0.11 + r * 0.31 + ((b * 7 + r) % 3) * 0.015, 0.15 + b * 0.093, 0.31 + r * 0.31, books[(b + r * 2) % 4]);
          }
        }
      });
    }
  };

  // ---------------------------------------------------------------- room layout
  const DESK_SPOTS = [[384, 360], [552, 360], [720, 360], [384, 528], [552, 528], [720, 528]];
  const SCREEN_COLORS = ['#f59e0b', '#10b981', '#38bdf8', '#ec4899', '#a855f7', '#fb923c'];
  const DESKS = DESK_SPOTS.map(([x, y], id) => ({ id, x, y, seatX: x, seatY: y + 46, monitorColor: SCREEN_COLORS[id] }));

  const WAYPOINTS = {
    door: { x: 540, y: 732 },
    coffeeSpots: [{ x: 84, y: 96 }, { x: 132, y: 96 }, { x: 180, y: 96 }, { x: 84, y: 192 }, { x: 204, y: 156 }, { x: 240, y: 108 }],
    whiteboard: { x: 480, y: 60 },
    standupSpots: [{ x: 360, y: 144 }, { x: 600, y: 144 }, { x: 408, y: 240 }, { x: 552, y: 240 }, { x: 360, y: 60 }, { x: 600, y: 60 }],
    serverRoom: { x: 900, y: 120 },
    warRoom: { x: 936, y: 456 },
    loungeArcade: { x: 108, y: 540 }
  };

  // [model, centreX, centreY, footprintW, footprintD, options]
  const FIXED = [
    ['fridge', 36, 30, 48, 44], ['counter', 168, 32, 196, 48],
    ['table', 144, 144, 72, 56, { w: 72, d: 56 }], ['stool', 90, 144, 24, 24], ['stool', 144, 192, 24, 24],
    ['table', 480, 144, 168, 72, { w: 168, d: 72 }], ['stool', 426, 90, 24, 24], ['stool', 534, 90, 24, 24], ['stool', 426, 192, 24, 24], ['stool', 534, 192, 24, 24],
    ['rack', 804, 36, 64, 44, { seed: 0 }], ['rack', 888, 36, 64, 44, { seed: 5 }], ['rack', 972, 36, 64, 44, { seed: 9 }],
    ['plant', 288, 28, 32, 32], ['plant', 690, 28, 32, 32],
    ['reception', 126, 336, 168, 48],
    ['arcade', 40, 540, 40, 48, { f: 3 }],
    ['sofa', 156, 696, 144, 44, { f: 2 }], ['table', 156, 624, 88, 44, { w: 88, d: 44, h: 14 }], ['plant', 36, 732, 32, 32], ['plant', 276, 732, 32, 32],
    ['shelf', 1038, 336, 28, 96, { f: 1 }], ['printer', 1024, 444, 44, 52, { f: 1 }], ['cooler', 1032, 516, 28, 28, { f: 1 }],
    ['sofa', 960, 696, 144, 44, { f: 2, color: '#4f6fb0' }], ['table', 960, 624, 88, 44, { w: 88, d: 44, h: 14 }],
    ['plant', 1028, 732, 32, 32], ['plant', 864, 732, 32, 32], ['plant', 1028, 252, 32, 32]
  ];
  const GLASS = [];
  for (let y = 0; y < 192; y += 48) GLASS.push([744, y, 744, y + 48]);
  [[744, 800], [800, 852], [948, 1000], [1000, 1056]].forEach(([a, b]) => GLASS.push([a, 216, b, 216]));

  const ZONES = [
    { id: 'coffee', x0: 0, y0: 0, x1: 276, y1: 60 },
    { id: 'whiteboard', x0: 360, y0: 0, x1: 600, y1: 40 },
    { id: 'arcade', x0: 12, y0: 510, x1: 72, y1: 570 },
    { id: 'server', x0: 756, y0: 0, x1: 1056, y1: 210 },
    { id: 'meeting', x0: 392, y0: 100, x1: 568, y1: 188 }
  ];
  const zoneAt = (x, y) => (ZONES.find((z) => x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1) || {}).id || null;

  const FOOT = { desk: [116, 44], chair: [28, 30], plant: [32, 32], monitor: [42, 8], tower: [20, 32], lamp: [22, 22], phone: [24, 18], cabinet: [44, 36], keyboard: [40, 16], mouse: [10, 14], mug: [16, 14], paper: [24, 28], bin: [26, 26], clock: [32, 8], cooler: [26, 26], floor: [120, 80], wall: [120, 12] };
  const quarter = (deg) => ((Math.round((Number(deg) || 0) / 90) % 4) + 4) % 4;
  function footprint(obj) {
    const custom = [Math.max(20, (Number(obj.width) || 48) * 0.42), Math.max(20, (Number(obj.width) || 48) * 0.42)];
    const base = FOOT[obj.type] || custom, f = quarter(obj.rotation);
    const [w, d] = f % 2 ? [base[1], base[0]] : base;
    return { x0: obj.x - w / 2, y0: obj.y - d / 2, x1: obj.x + w / 2, y1: obj.y + d / 2 };
  }
  const SOLID = new Set(['desk', 'plant', 'cabinet', 'cooler', 'wall', 'bin']);
  const isSolid = (type) => SOLID.has(type) || !FOOT[type];

  // ---------------------------------------------------------------- pathfinding
  const CELL = 24, COLS = W / CELL, ROWS = H / CELL;
  function buildGrid(opts) {
    const rects = [];
    if (!opts.cleared) {
      DESKS.forEach((d) => rects.push([d.x - 58, d.y - 22, d.x + 58, d.y + 22]));
      FIXED.forEach(([, x, y, w, d]) => rects.push([x - w / 2, y - d / 2, x + w / 2, y + d / 2]));
    }
    if (!opts.glassHidden) GLASS.forEach(([x0, y0, x1, y1]) => rects.push([x0 - 3, y0 - 3, x1 + 3, y1 + 3]));
    (opts.objects || []).filter((o) => isSolid(o.type)).forEach((o) => { const f = footprint(o); rects.push([f.x0, f.y0, f.x1, f.y1]); });
    const grid = new Uint8Array(COLS * ROWS), pad = 9;
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
      const x = i * CELL + CELL / 2, y = j * CELL + CELL / 2;
      if (rects.some((r) => x > r[0] - pad && x < r[2] + pad && y > r[1] - pad && y < r[3] + pad)) grid[j * COLS + i] = 1;
    }
    return grid;
  }
  const cellOf = (x, y) => [Math.max(0, Math.min(COLS - 1, Math.floor(x / CELL))), Math.max(0, Math.min(ROWS - 1, Math.floor(y / CELL)))];
  function nearestFree(grid, i, j) {
    for (let r = 0; r < 12; r++) {
      let best = null;
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        const x = i + di, y = j + dj;
        if (x < 0 || y < 0 || x >= COLS || y >= ROWS || grid[y * COLS + x]) continue;
        const d = di * di + dj * dj;
        if (!best || d < best[2]) best = [x, y, d];
      }
      if (best) return best;
    }
    return [i, j];
  }
  function clearLine(grid, a, b) {
    const n = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 6);
    for (let k = 1; k < n; k++) {
      const [i, j] = cellOf(a.x + ((b.x - a.x) * k) / n, a.y + ((b.y - a.y) * k) / n);
      if (grid[j * COLS + i]) return false;
    }
    return true;
  }
  function findPath(from, to, opts = {}) {
    const grid = buildGrid(opts);
    const goalRaw = { x: Math.max(14, Math.min(W - 14, to.x)), y: Math.max(14, Math.min(H - 14, to.y)) };
    const [si, sj] = nearestFree(grid, ...cellOf(from.x, from.y));
    const gc = cellOf(goalRaw.x, goalRaw.y);
    const goalBlocked = grid[gc[1] * COLS + gc[0]];
    const [gi, gj] = nearestFree(grid, ...gc);
    const start = sj * COLS + si, goal = gj * COLS + gi;
    const cost = new Map([[start, 0]]), prev = new Map(), open = [[0, start]];
    while (open.length) {
      let best = 0;
      for (let k = 1; k < open.length; k++) if (open[k][0] < open[best][0]) best = k;
      const [, cur] = open.splice(best, 1)[0];
      if (cur === goal) break;
      const ci = cur % COLS, cj = (cur - ci) / COLS;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue;
        const x = ci + di, y = cj + dj;
        if (x < 0 || y < 0 || x >= COLS || y >= ROWS || grid[y * COLS + x]) continue;
        if (di && dj && (grid[cj * COLS + x] || grid[y * COLS + ci])) continue;
        const next = y * COLS + x, c = cost.get(cur) + (di && dj ? 1.414 : 1);
        if (cost.has(next) && cost.get(next) <= c) continue;
        cost.set(next, c); prev.set(next, cur);
        open.push([c + Math.hypot(gi - x, gj - y), next]);
      }
    }
    const end = goalBlocked ? { x: gi * CELL + 12, y: gj * CELL + 12 } : goalRaw;
    if (!prev.has(goal) && start !== goal) return [end];
    const cells = [];
    for (let c = goal; c !== undefined && c !== start; c = prev.get(c)) cells.unshift({ x: (c % COLS) * CELL + 12, y: Math.floor(c / COLS) * CELL + 12 });
    cells.pop(); cells.push(end);
    const out = [];
    let anchor = from, k = 0;
    while (k < cells.length) {
      let far = k;
      for (let n = cells.length - 1; n > k; n--) if (clearLine(grid, anchor, cells[n])) { far = n; break; }
      out.push(cells[far]); anchor = cells[far]; k = far + 1;
    }
    return out;
  }

  // ---------------------------------------------------------------- characters
  // Original vinyl-toy figures: oversized head, small body, four iso facings.
  const HAIR_STYLES = ['short', 'swoop', 'curly', 'bob', 'long', 'bun', 'spiky'];
  const hash = (s) => String(s || '').split('').reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

  function blob(g, x, y, rx, ry, color, line = true) {
    const gr = g.createRadialGradient(x - rx * 0.35, y - ry * 0.45, 1, x, y, Math.max(rx, ry) * 1.15);
    gr.addColorStop(0, shade(color, 1.18)); gr.addColorStop(0.6, color); gr.addColorStop(1, shade(color, 0.74));
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    g.fillStyle = gr; g.fill();
    if (line) { g.strokeStyle = INK; g.lineWidth = 1.2; g.stroke(); }
  }
  function pill(g, x, y, w, h, r, color) {
    g.beginPath(); g.roundRect(x, y, w, h, r);
    g.fillStyle = color; g.fill();
    g.strokeStyle = INK; g.lineWidth = 1.2; g.stroke();
  }
  function limb(g, x0, y0, x1, y1, width, color) {
    g.lineCap = 'round';
    g.strokeStyle = INK; g.lineWidth = width + 2.2; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    g.strokeStyle = color; g.lineWidth = width; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
  }

  function hairBack(g, style, c, hy, front) {
    if (style === 'long') pill(g, -21, hy - 8, 42, 40, 14, shade(c, 0.85));
    if (style === 'bob') pill(g, -22, hy - 8, 44, 28, 13, shade(c, 0.85));
    if (style === 'bun') blob(g, front ? -6 : 0, hy - 22, 9, 8, c);
    if (style === 'curly') [-19, -10, 0, 10, 19].forEach((x, i) => blob(g, x, hy - (i % 2 ? 17 : 6) + (Math.abs(x) > 15 ? 8 : 0), 9, 9, c));
  }
  function hairFront(g, style, c, hy) {
    g.save();
    g.beginPath(); g.moveTo(-20.5, hy + 2);
    g.bezierCurveTo(-23, hy - 28, 23, hy - 28, 20.5, hy + 2);
    if (style === 'swoop') g.bezierCurveTo(14, hy - 14, 0, hy - 4, -16, hy - 6);
    else if (style === 'bob' || style === 'long') { g.quadraticCurveTo(12, hy - 14, 2, hy - 12); g.quadraticCurveTo(-8, hy - 4, -20.5, hy + 2); }
    else if (style === 'spiky') { [[15, -8], [10, -14], [5, -6], [0, -14], [-5, -7], [-10, -14], [-15, -6]].forEach(([x, y]) => g.lineTo(x, hy + y)); }
    else g.quadraticCurveTo(0, hy - 16, -20.5, hy + 2);
    g.closePath();
    g.fillStyle = c; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.2; g.stroke();
    g.restore();
    if (style === 'spiky') [-10, 0, 10].forEach((x) => { g.beginPath(); g.moveTo(x - 5, hy - 17); g.lineTo(x + 3, hy - 27); g.lineTo(x + 5, hy - 17); g.fillStyle = c; g.fill(); });
    if (style === 'curly') [-14, -5, 5, 14].forEach((x) => blob(g, x, hy - 13, 6.5, 6.5, c, false));
    g.strokeStyle = shade(c, 1.3); g.lineWidth = 2; g.beginPath(); g.arc(-2, hy - 6, 13, Math.PI * 1.18, Math.PI * 1.5); g.stroke();
  }
  function accessory(g, acc, hy, front) {
    const fx = 3;
    if (acc === 'glasses' && front) {
      g.strokeStyle = '#8a5a12'; g.lineWidth = 2;
      [-6.5, 8].forEach((x) => { g.beginPath(); g.roundRect(fx + x - 6, hy - 1, 11, 10, 3); g.stroke(); });
      g.beginPath(); g.moveTo(fx - 1.5, hy + 3); g.lineTo(fx + 2, hy + 3); g.stroke();
    } else if (acc === 'monocle' && front) {
      g.strokeStyle = '#d97706'; g.lineWidth = 2; g.beginPath(); g.arc(fx + 7.5, hy + 4, 6, 0, Math.PI * 2); g.stroke();
      g.lineWidth = 1; g.beginPath(); g.moveTo(fx + 13, hy + 7); g.quadraticCurveTo(18, hy + 18, 10, hy + 28); g.stroke();
    } else if (acc === 'visor' && front) {
      pill(g, fx - 17, hy - 1, 34, 9, 4, 'rgba(56,222,240,0.82)');
    } else if (acc === 'headset') {
      g.strokeStyle = '#1f2937'; g.lineWidth = 3.5; g.beginPath(); g.arc(0, hy - 1, 22, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
      pill(g, -25, hy - 2, 8, 13, 3, '#06b6d4'); pill(g, 17, hy - 2, 8, 13, 3, '#06b6d4');
      if (front) { g.strokeStyle = '#1f2937'; g.lineWidth = 2; g.beginPath(); g.moveTo(20, hy + 8); g.quadraticCurveTo(19, hy + 18, 9, hy + 16); g.stroke(); }
    } else if (acc === 'cap' || acc === 'beanie' || acc === 'beret') {
      const c = acc === 'cap' ? '#0284c7' : acc === 'beret' ? '#7e22ce' : '#f97316';
      if (acc === 'beret') blob(g, -3, hy - 18, 21, 8, c);
      else {
        g.beginPath(); g.ellipse(0, hy - 8, 21.5, 17, 0, Math.PI, Math.PI * 2); g.closePath();
        g.fillStyle = c; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.2; g.stroke();
        if (acc === 'cap' && front) pill(g, -4, hy - 11, 29, 6, 3, shade(c, 0.8));
        if (acc === 'beanie') { pill(g, -22, hy - 12, 44, 7, 3, shade(c, 0.8)); blob(g, 0, hy - 26, 6, 6, '#fed7aa'); }
      }
    } else if (acc === 'crown') {
      g.beginPath();
      [[-13, -17], [-14, -31], [-7, -24], [0, -34], [7, -24], [14, -31], [13, -17]].forEach(([x, y], i) => (i ? g.lineTo(x, hy + y) : g.moveTo(x, hy + y)));
      g.closePath(); g.fillStyle = '#f7b928'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.2; g.stroke();
    }
  }

  // Draws one figure with its feet at (x, y). o: {front, flip, pose, now, scale}
  function drawCharacter(g, ag, x, y, o = {}) {
    const now = o.now || 0, pose = o.pose || 'idle', front = o.front !== false;
    const seed = hash(ag.id || ag.name);
    const style = ag.hairStyle || HAIR_STYLES[hash(ag.name || ag.id) % HAIR_STYLES.length];
    const skin = ag.skinColor || '#fed7aa', hair = ag.hairColor || '#3b2f2f', shirt = ag.primaryColor || '#3b82f6';
    const trim = ag.secondaryColor || '#f8fafc', pants = '#39415c', shoe = '#23273a';
    const walk = pose === 'walk', sit = pose === 'sit' || pose === 'type';
    const ph = walk ? ((now + seed) / 120) % (Math.PI * 2) : 0;
    const swing = walk ? Math.sin(ph) : 0;
    const bob = walk ? -Math.abs(Math.cos(ph)) * 2.5 : Math.sin(now / 520 + seed) * 0.7;

    g.save();
    g.translate(x, y);
    g.scale((o.scale || 1) * (o.flip ? -1 : 1), o.scale || 1);
    g.lineJoin = 'round';

    const hip = sit ? -16 : -18;
    // legs and shoes
    if (sit) {
      const dir = front ? 1 : -1;
      [-6, 6].forEach((lx) => { limb(g, lx, hip, lx + 7, hip + 3 * dir, 8, pants); limb(g, lx + 7, hip + 3 * dir, lx + 8, hip + 12, 7, pants); pill(g, lx + 3, hip + 11, 11, 6, 3, shoe); });
    } else {
      [[-6, swing], [6, -swing]].forEach(([lx, s]) => {
        const fx = lx + s * 6, lift = walk ? Math.max(0, s) * 4 : 0;
        limb(g, lx, hip, fx, -5 - lift, 8, pants);
        pill(g, fx - 5, -7 - lift, 12, 7, 3.5, shoe);
      });
    }

    const top = hip - 22 + bob;
    const typing = pose === 'type' ? Math.sin(now / 70 + seed) * 2 : 0;
    const wave = pose === 'meet' ? Math.max(0, Math.sin(now / 320 + seed)) : 0;
    const sip = pose === 'coffee' ? Math.max(0, Math.sin(now / 600 + seed)) : 0;
    const sleeve = shade(shirt, 0.86);
    const arm = (side, hx, hy) => { limb(g, side * 11, top + 6, hx, hy, 6.5, sleeve); blob(g, hx, hy + 1, 3.8, 3.8, skin); };
    const armPose = (side) => {
      if (pose === 'type') return arm(side, side * 8 + 5, top + 14 + (front ? 3 : -4) + typing * side);
      if (pose === 'meet' && side === 1) return arm(side, 20, top + 8 - wave * 18);
      if (pose === 'coffee' && side === 1) {
        const hx = 15 - sip * 7, hy = top + 13 - sip * 12;
        arm(side, hx, hy);
        pill(g, hx - 3, hy - 7, 8, 9, 2, '#f8fafc');
        return null;
      }
      return arm(side, side * 15 + (walk ? -swing * side * 3 : 0), top + 18 - (walk ? Math.abs(swing) * 2 : 0));
    };
    armPose(-1);
    // torso
    pill(g, -12, top, 24, 23, 8, shirt);
    g.fillStyle = 'rgba(0,0,0,0.14)'; g.beginPath(); g.roundRect(3, top + 2, 8, 19, 5); g.fill();
    if (front) {
      g.fillStyle = trim; g.beginPath(); g.moveTo(-3, top + 1); g.lineTo(3, top + 11); g.lineTo(8, top + 1); g.closePath(); g.fill();
    }
    armPose(1);

    // head
    const hy = top - 17;
    hairBack(g, style, hair, hy, front);
    if (front) {
      blob(g, -17, hy + 5, 4, 5, skin);
      blob(g, 0, hy, 20, 19.5, skin);
      hairFront(g, style, hair, hy);
      const blink = (now + seed) % 3700 < 130;
      const fx = 3;
      [-6.5, 8].forEach((ex) => {
        if (blink) { g.strokeStyle = '#2a2233'; g.lineWidth = 1.8; g.beginPath(); g.moveTo(fx + ex - 3, hy + 4); g.lineTo(fx + ex + 2, hy + 4); g.stroke(); return; }
        g.fillStyle = '#2a2233'; g.beginPath(); g.ellipse(fx + ex - 0.5, hy + 4, 2.7, 3.8, 0, 0, Math.PI * 2); g.fill();
        g.fillStyle = '#fff'; g.beginPath(); g.arc(fx + ex - 1.4, hy + 2.6, 1.1, 0, Math.PI * 2); g.fill();
      });
      g.strokeStyle = shade(hair, 0.85); g.lineWidth = 1.8;
      [-7, 7.5].forEach((ex) => { g.beginPath(); g.moveTo(fx + ex - 3.5, hy - 2); g.quadraticCurveTo(fx + ex, hy - 4, fx + ex + 3, hy - 2.5); g.stroke(); });
      g.fillStyle = 'rgba(240,110,120,0.34)';
      [-10, 12].forEach((ex) => { g.beginPath(); g.ellipse(fx + ex, hy + 10, 3.4, 2.2, 0, 0, Math.PI * 2); g.fill(); });
      g.strokeStyle = '#8a3a36'; g.lineWidth = 1.6; g.beginPath(); g.arc(fx + 1, hy + 9, 3.5, 0.25, Math.PI - 0.25); g.stroke();
    } else {
      blob(g, 17, hy + 5, 4, 5, skin);
      blob(g, 0, hy, 20, 19.5, skin);
      g.beginPath(); g.ellipse(0, hy - 2, 21, 19.5, 0, Math.PI * 0.86, Math.PI * 2.14); g.quadraticCurveTo(0, hy + 19, -19, hy + 6.4); g.closePath();
      g.fillStyle = hair; g.fill(); g.strokeStyle = INK; g.lineWidth = 1.2; g.stroke();
      if (style === 'long') pill(g, -17, hy + 2, 34, 28, 12, hair);
      if (style === 'bun') blob(g, 0, hy - 18, 9, 8, hair);
      g.strokeStyle = shade(hair, 1.3); g.lineWidth = 2; g.beginPath(); g.arc(-2, hy - 4, 13, Math.PI * 1.15, Math.PI * 1.55); g.stroke();
    }
    accessory(g, ag.accessory, hy, front);
    g.restore();
    return { top: y + (hy - 34) * (o.scale || 1) };
  }

  // World direction -> which of the four iso views to show.
  function facing(vx, vy) {
    const a = project(W / 2, H / 2), b = project(W / 2 + vx, H / 2 + vy);
    const dx = b.x - a.x, dy = b.y - a.y;
    return { front: dy >= -0.01, flip: dx < -0.01 };
  }

  function agentLook(ag, now, seat) {
    let dir = ag.lastDir || { x: 0, y: 1 };
    if (ag.status === 'walking') {
      const vx = ag.targetX - ag.x, vy = ag.targetY - ag.y, len = Math.hypot(vx, vy);
      if (len > 1) dir = ag.lastDir = { x: vx / len, y: vy / len };
    } else if (seat) dir = { x: 0, y: -1 };
    else dir = { x: 0.7, y: 0.7 };
    let pose = 'idle';
    if (ag.status === 'walking') pose = 'walk';
    else if (seat) pose = ag.status === 'working' ? 'type' : 'sit';
    else if (ag.status === 'coffee' || ag.status === 'meeting') pose = ag.status === 'meeting' ? 'meet' : 'coffee';
    return { ...facing(dir.x, dir.y), pose, now };
  }

  // ---------------------------------------------------------------- shell
  function drawFloor(opts) {
    box(0, 0, W, H, 18, '#6b5545', { z: -18, top: '#c9a273' });
    if (opts.plain) return;
    // wood planks
    for (let j = 0, y = 0; y < H; y += 32, j++) {
      for (let i = 0, x = (j % 3) * 64 - 128; x < W; x += 192, i++) {
        const x0 = Math.max(0, x), x1 = Math.min(W, x + 192);
        if (x1 > x0) floorRect(x0, y, x1, y + 32, ['#c9a273', '#c29a6b', '#d0aa7b'][(i + j * 2) % 3], 'rgba(90,60,35,0.18)');
      }
    }
    const tiles = (x0, y0, x1, y1, a, b, s) => {
      for (let j = 0, y = y0; y < y1; y += s, j++) for (let i = 0, x = x0; x < x1; x += s, i++) {
        floorRect(x, y, Math.min(x1, x + s), Math.min(y1, y + s), (i + j) % 2 ? a : b, 'rgba(0,0,0,0.12)');
      }
    };
    tiles(0, 0, 264, 216, '#e8e4dc', '#cfd6d8', 33);
    tiles(744, 0, 1056, 216, '#59647a', '#4f596e', 24);
    const rug = (x0, y0, x1, y1, c) => { floorRect(x0, y0, x1, y1, shade(c, 0.8), INK); floorRect(x0 + 8, y0 + 8, x1 - 8, y1 - 8, c); floorRect(x0 + 16, y0 + 16, x1 - 16, y1 - 16, null, 'rgba(255,255,255,0.28)'); };
    rug(336, 48, 624, 240, '#4f6d8f');
    rug(48, 576, 264, 750, '#a9574c');
    rug(852, 576, 1032, 750, '#5d7a5a');
    rug(480, 696, 600, 756, '#4a4f5e');
  }

  const WALLS = [
    { id: 'n', a: [0, 0], b: [W, 0], inward: [0, 1] },
    { id: 'e', a: [W, 0], b: [W, H], inward: [-1, 0] },
    { id: 's', a: [W, H], b: [0, H], inward: [0, -1] },
    { id: 'w', a: [0, H], b: [0, 0], inward: [1, 0] }
  ];
  function wallAt(wall) {
    const len = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
    return (s, z) => project(wall.a[0] + ((wall.b[0] - wall.a[0]) * s) / len, wall.a[1] + ((wall.b[1] - wall.a[1]) * s) / len, z);
  }
  function drawWalls(opts) {
    const mood = opts.mood || {};
    WALLS.forEach((wall) => {
      const fv = faceView(wall.inward[0], wall.inward[1]);
      if (!fv.visible) return;
      const len = Math.hypot(wall.b[0] - wall.a[0], wall.b[1] - wall.a[1]);
      const at = wallAt(wall);
      const rect = (s0, z0, s1, z1, fill, stroke) => poly([at(s0, z1), at(s1, z1), at(s1, z0), at(s0, z0)], fill, stroke);
      rect(0, 0, len, WALL_H, shade('#e8dcc4', fv.light + 0.1), INK);
      rect(0, 0, len, 36, shade('#8fa89a', fv.light + 0.05));
      rect(0, 34, len, 39, shade('#6e5442', fv.light));
      rect(0, 0, len, 8, shade('#6e5442', fv.light));
      rect(0, WALL_H, len, WALL_H + 8, '#4a3d38', INK);
      const win = (s0) => {
        rect(s0 - 5, 55, s0 + 101, 131, '#6e5442', INK);
        const g = ctx.createLinearGradient(0, at(s0, 126).y, 0, at(s0, 60).y);
        g.addColorStop(0, mood.skyTop || '#38bdf8'); g.addColorStop(1, mood.skyBottom || '#bae6fd');
        rect(s0, 60, s0 + 96, 126, g);
        [[8, 24], [28, 38], [52, 18], [72, 30]].forEach(([dx, h], i) => rect(s0 + dx, 60, s0 + dx + 16, 60 + h, i % 2 ? 'rgba(60,80,120,0.55)' : 'rgba(80,100,140,0.45)'));
        rect(s0 + 46, 60, s0 + 50, 126, '#f2ead8'); rect(s0, 91, s0 + 96, 95, '#f2ead8');
        rect(s0 - 8, 50, s0 + 104, 56, '#f2ead8', INK);
      };
      // north wall runs with x; west wall runs from the front (s=0) to the back
      if (wall.id === 'n' && !opts.cleared) {
        win(70); win(210 - 26);
        rect(360, 48, 600, 134, '#8794ab', INK); rect(366, 54, 594, 128, '#f8fafc');
        ['#7dd3fc', '#fcd34d', '#86efac', '#f9a8d4'].forEach((c, i) => {
          rect(378 + i * 54, 92, 416 + i * 54, 118, c);
          rect(383 + i * 54, 106, 410 + i * 54, 109, 'rgba(15,23,42,0.4)'); rect(383 + i * 54, 99, 402 + i * 54, 102, 'rgba(15,23,42,0.3)');
        });
        rect(378, 66, 582, 74, '#cbd5e1'); rect(378, 66, 378 + 204 * Math.min(1, opts.progress || 0.45), 74, '#34d399');
        const c = at(668, 108), d = new Date();
        ctx.fillStyle = '#f8fafc'; ctx.strokeStyle = '#2a2f40'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(c.x, c.y, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.lineWidth = 1.6;
        [[((d.getHours() % 12) + d.getMinutes() / 60) / 12, 6], [d.getMinutes() / 60, 10]].forEach(([t, l]) => { ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(c.x + Math.sin(t * 6.283) * l, c.y - Math.cos(t * 6.283) * l); ctx.stroke(); });
        rect(792, 114, 1008, 138, '#1b2130', INK);
        for (let i = 0; i < 12; i++) rect(804 + i * 16, 121, 813 + i * 16, 131, (Math.floor(opts.now / 300) + i) % 5 ? '#14532d' : '#4ade80');
      } else if (wall.id === 'w' && !opts.cleared) {
        [90, 250, 600].forEach(win);
        [[420, '#3d7a80', '#f2b441'], [492, '#c4564a', '#f8fafc']].forEach(([s, bg, fg]) => {
          rect(s, 66, s + 52, 126, '#2a2f40', INK); rect(s + 5, 71, s + 47, 121, bg);
          rect(s + 15, 84, s + 37, 106, fg); rect(s + 11, 76, s + 41, 80, fg);
        });
      } else if (!opts.cleared) {
        for (let s = 110; s + 120 < len; s += 220) win(s);
      }
    });
  }

  function zoneSign(x, y, text, color) {
    const p = project(x, y, 0);
    ctx.save();
    ctx.font = 'bold 10px "JetBrains Mono", monospace';
    const w = ctx.measureText(text).width + 16;
    ctx.fillStyle = 'rgba(30,26,40,0.72)'; ctx.beginPath(); ctx.roundRect(p.x - w / 2, p.y - 8, w, 16, 4); ctx.fill();
    ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, p.x, p.y + 1);
    ctx.restore();
  }

  // ---------------------------------------------------------------- depth sort
  // Items are ordered by floor footprint, so long furniture occludes correctly.
  function viewRect(it) {
    const a = rot(it.x0, it.y0), b = rot(it.x1, it.y1);
    return { x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), y0: Math.min(a.y, b.y), y1: Math.max(a.y, b.y) };
  }
  function sortItems(items) {
    items.forEach((it) => { it.r = viewRect(it); it.d = (it.r.x0 + it.r.x1 + it.r.y0 + it.r.y1) / 2; it.after = 0; it.next = []; });
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j], A = a.r, B = b.r, e = 0.5;
        const ab = A.x1 <= B.x0 + e || A.y1 <= B.y0 + e;
        const ba = B.x1 <= A.x0 + e || B.y1 <= A.y0 + e;
        let first;
        if (ab && !ba) first = a;
        else if (ba && !ab) first = b;
        else if (!ab && !ba) first = a.d <= b.d ? a : b;
        else continue;
        const second = first === a ? b : a;
        first.next.push(second); second.after++;
      }
    }
    const ready = items.filter((it) => !it.after), out = [], left = new Set(items);
    while (left.size) {
      if (!ready.length) ready.push([...left].sort((a, b) => a.d - b.d)[0]);
      ready.sort((a, b) => b.d - a.d);
      const it = ready.pop();
      if (!left.delete(it)) continue;
      out.push(it);
      it.next.forEach((n) => { if (--n.after === 0 && left.has(n)) ready.push(n); });
    }
    return out;
  }

  // ---------------------------------------------------------------- scene
  let lastHits = [];
  let lastAgents = [];

  function model(name, x, y, f, o, now) {
    const m = Local(x, y, f);
    MODELS[name](m, o || {}, now);
    m.flush();
  }

  function render(g, opts) {
    ctx = g;
    const now = opts.now;
    drawFloor({ plain: opts.floorCleared });
    drawWalls(opts);

    // editable floor tiles lie flat, so they are painted before everything else
    const objects = (opts.objects || []).filter((o) => o && o.type);
    const items = [];
    const hits = [];
    const addObject = (obj) => {
      const f = footprint(obj);
      const draw = () => {
        const active = obj.id === opts.selectedId, hover = obj.id === opts.hoveredId;
        if (obj.type !== 'floor') shadow(f.x0, f.y0, f.x1, f.y1);
        if (active || hover) floorRect(f.x0 - 5, f.y0 - 5, f.x1 + 5, f.y1 + 5, active ? 'rgba(251,191,36,0.35)' : 'rgba(56,189,248,0.28)', active ? '#fbbf24' : '#38bdf8', 1);
        model(MODELS[obj.type] ? obj.type : 'custom', obj.x, obj.y, quarter(obj.rotation), { screen: '#38bdf8', live: true }, now);
      };
      const tall = { floor: 4, wall: 96, clock: 98, plant: 76, cabinet: 72, cooler: 70, lamp: 46 }[obj.type] || 44;
      const pts = [];
      [[f.x0, f.y0], [f.x1, f.y0], [f.x1, f.y1], [f.x0, f.y1]].forEach(([px, py]) => pts.push(project(px, py, 0), project(px, py, tall)));
      hits.push({ id: obj.id, x0: Math.min(...pts.map((p) => p.x)), x1: Math.max(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), y1: Math.max(...pts.map((p) => p.y)), d: depthOf(obj.x, obj.y) - (obj.type === 'floor' ? 1e5 : 0) });
      if (obj.type === 'floor') { draw(); return; }
      items.push({ ...f, draw });
    };
    objects.filter((o) => o.type === 'floor').forEach(addObject);

    const seats = new Map();
    (opts.agents || []).forEach((ag) => {
      if (ag.status === 'walking') return;
      const desk = opts.cleared ? null : DESKS.find((d) => Math.hypot(ag.x - d.seatX, ag.y - d.seatY) < 8);
      if (desk && !seats.has(desk.id) && ag.status !== 'coffee' && ag.status !== 'meeting') seats.set(desk.id, ag);
    });

    const heads = [];
    const figure = (ag, seat) => {
      const look = agentLook(ag, now, seat);
      const base = project(ag.x, ag.y, 0);
      const lift = (seat ? 8 : 0) - (ag.jumpOffset || 0);
      if (!seat) { ctx.fillStyle = 'rgba(20,16,30,0.28)'; ctx.beginPath(); ctx.ellipse(base.x, base.y, 17, 8, 0, 0, Math.PI * 2); ctx.fill(); }
      let top;
      // 3D GLB character renderer (Three.js) takes priority. It has its own
      // behaviour animations per pose and falls back to sprites/vector art.
      let img = null;
      try { img = window.AHQ3D && window.AHQ3D.ready ? window.AHQ3D.frame(ag, look) : null; } catch (e) { img = null; }
      const is3d = !!img;
      if (!img) img = opts.sprite && opts.sprite(ag, look);
      if (img) {
        const h = is3d ? 108 : 96, w = h * (img.width / (img.height || 1));
        ctx.drawImage(img, base.x - w / 2, base.y - h - lift, w, h);
        top = base.y - h - lift;
      } else {
        top = drawCharacter(ctx, ag, base.x, base.y - lift, { ...look, scale: 1.14 }).top;
      }
      heads.push({ ag, x: base.x, y: base.y, top });
    };
    const ring = (ag) => {
      if (ag.id !== opts.selectedAgentId) return;
      const pulse = 0.5 + 0.5 * Math.sin(now / 200);
      disc(ag.x, ag.y, 1, 23 + pulse * 3, 'rgba(251,191,36,0.22)', '#fbbf24');
    };

    if (!opts.cleared) {
      DESKS.forEach((desk) => {
        const ag = seats.get(desk.id);
        items.push({
          x0: desk.x - 58, y0: desk.y - 22, x1: desk.x + 58, y1: desk.y + 22,
          draw: () => { shadow(desk.x - 54, desk.y - 18, desk.x + 54, desk.y + 18); model('workstation', desk.x, desk.y, 0, { screen: desk.monitorColor, live: !!(ag && ag.status === 'working') }, now); }
        });
        items.push({
          x0: desk.seatX - 14, y0: desk.seatY - 13, x1: desk.seatX + 14, y1: desk.seatY + 17,
          draw: () => {
            shadow(desk.seatX - 12, desk.seatY - 10, desk.seatX + 12, desk.seatY + 12);
            if (ag) ring(ag);
            const backInFront = faceView(0, 1).visible;
            const seatPart = () => { const m = Local(desk.seatX, desk.seatY, 0); m.box(-14, -2, 28, 4, 3, DARK); m.box(-2, -14, 4, 28, 3, DARK); m.cyl(0, 0, 3, 14, METAL, { z: 3 }); m.box(-14, -13, 28, 26, 6, '#3d7a80', { z: 16 }); m.flush(); };
            const backPart = () => box(desk.seatX - 13, desk.seatY + 11, 26, 5, 22, '#3d7a80', { z: 22 });
            if (!backInFront) backPart();
            seatPart();
            if (ag) figure(ag, true);
            if (backInFront) backPart();
          }
        });
      });
      FIXED.forEach(([name, x, y, w, d, o]) => {
        items.push({ x0: x - w / 2, y0: y - d / 2, x1: x + w / 2, y1: y + d / 2, draw: () => { shadow(x - w / 2, y - d / 2, x + w / 2, y + d / 2); model(name, x, y, (o && o.f) || 0, o, now); } });
      });
    }
    objects.filter((o) => o.type !== 'floor').forEach(addObject);

    if (!opts.glassHidden) {
      GLASS.forEach(([x0, y0, x1, y1]) => {
        items.push({
          x0: Math.min(x0, x1) - 1, y0: Math.min(y0, y1) - 1, x1: Math.max(x0, x1) + 1, y1: Math.max(y0, y1) + 1,
          draw: () => {
            const A = project(x0, y0, 78), B = project(x1, y1, 78), C = project(x1, y1, 0), D = project(x0, y0, 0);
            poly([A, B, C, D], 'rgba(170,215,255,0.2)', 'rgba(235,248,255,0.75)', 1);
            poly([project(x0, y0, 6), project(x1, y1, 6), C, D], '#6b7890');
            ctx.strokeStyle = '#6b7890'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.moveTo(A.x, A.y); ctx.lineTo(D.x, D.y); ctx.stroke();
          }
        });
      });
    }

    const seated = new Set([...seats.values()]);
    (opts.agents || []).filter((a) => !seated.has(a)).forEach((ag) => {
      items.push({ x0: ag.x - 9, y0: ag.y - 9, x1: ag.x + 9, y1: ag.y + 9, draw: () => { ring(ag); figure(ag, false); } });
    });

    sortItems(items).forEach((it) => it.draw());

    if (!opts.cleared) {
      zoneSign(216, 216, 'KITCHEN', '#fcd34d');
      zoneSign(480, 252, 'MEETING', '#93c5fd');
      zoneSign(900, 240, 'SERVER ROOM', '#c4b5fd');
      zoneSign(126, 390, 'RECEPTION', '#5eead4');
      zoneSign(156, 560, 'LOUNGE', '#fda4af');
      zoneSign(552, 612, 'WORKSPACE', '#86efac');
    }

    // name tags and speech bubbles sit above all geometry
    lastAgents = heads.slice().sort((a, b) => a.y - b.y);
    lastAgents.forEach((h) => {
      opts.nameplate(ctx, h.ag.name, h.x, h.y + 10, h.ag.id === opts.selectedAgentId, h.ag.primaryColor);
    });
    const placed = [];
    lastAgents.forEach((h) => {
      if (!h.ag.bubble) return;
      let y = h.top - 22;
      // stack bubbles upward instead of letting neighbours cover each other
      while (placed.some((p) => Math.abs(p.x - h.x) < 110 && Math.abs(p.y - y) < 25)) y -= 26;
      placed.push({ x: h.x, y });
      opts.bubble(ctx, h.ag.bubble, h.x, y, h.ag.status === 'working' ? h.ag.primaryColor : '#475569', now, -2000, 2000);
    });
    lastHits = hits;
  }

  // ---------------------------------------------------------------- camera
  // Fits the whole room into the canvas, then applies the player's zoom and pan.
  function fit(width, height) {
    const angle = view.angle;
    view.angle = Math.round(angle / (Math.PI / 2)) * (Math.PI / 2);
    const pts = [];
    [[0, 0], [W, 0], [W, H], [0, H]].forEach(([x, y]) => pts.push(project(x, y, -18), project(x, y, WALL_H + 8)));
    view.angle = angle;
    const x0 = Math.min(...pts.map((p) => p.x)), x1 = Math.max(...pts.map((p) => p.x));
    const y0 = Math.min(...pts.map((p) => p.y)), y1 = Math.max(...pts.map((p) => p.y));
    const base = Math.min(width / (x1 - x0), height / (y1 - y0)) * 0.96;
    view.scale = base * view.zoom;
    view.ox = width / 2 - ((x0 + x1) / 2) * view.scale + view.panX;
    view.oy = height / 2 - ((y0 + y1) / 2) * view.scale + view.panY;
  }
  const toScene = (px, py) => ({ x: (px - view.ox) / view.scale, y: (py - view.oy) / view.scale });
  function zoomAt(px, py, factor) {
    const before = toScene(px, py);
    const next = Math.max(0.8, Math.min(4, view.zoom * factor));
    const ratio = next / view.zoom;
    view.zoom = next;
    view.scale *= ratio;
    view.panX += px - (before.x * view.scale + view.ox);
    view.panY += py - (before.y * view.scale + view.oy);
    view.ox = px - before.x * view.scale;
    view.oy = py - before.y * view.scale;
  }
  function resetCamera() { view.zoom = 1; view.panX = 0; view.panY = 0; }

  const agentAt = (sx, sy) => {
    const hit = lastAgents.slice().reverse().find((h) => Math.abs(sx - h.x) < 22 && sy >= h.top - 4 && sy <= h.y + 8);
    return hit ? hit.ag : null;
  };
  const objectAt = (sx, sy) => {
    const hit = lastHits.filter((h) => sx >= h.x0 - 4 && sx <= h.x1 + 4 && sy >= h.y0 - 4 && sy <= h.y1 + 4).sort((a, b) => b.d - a.d)[0];
    return hit ? hit.id : null;
  };

  window.AHQGame = {
    W, H, DESKS, WAYPOINTS, GLASS, view,
    project, unproject, depthOf, render, fit, toScene, zoomAt, resetCamera,
    agentAt, objectAt, zoneAt, findPath, drawCharacter
  };
})();
