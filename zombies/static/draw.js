'use strict';
/* Blutnacht – Zeichnen: Boden, Blutspuren, Zombies, Spieler, Partikel, Licht, Minimap. */
const D = (() => {
  let TS = 48, MW = 0, MH = 0, ROWS = [], CARS = [];
  let ground = null, decal = null, dctx = null, mini = null, light = null, lctx = null;
  let solid = [];
  const parts = [], tracers = [], rings = [], flashes = [], texts = [];
  const staticLights = [];
  let shake = 0, lastFade = 0;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const PCOL = ['#ff5a62', '#4dabf7', '#ffd43b', '#69db7c', '#da77f2', '#ff922b', '#3bc9db', '#f8f9fa'];

  // ------------------------------------------------------------------ Aussehen
  const ZLOOK = {
    schlurfer: { skin: '#7d9468', dark: '#4e5e40', shirts: ['#4a4f63', '#6b3b3b', '#5a5340', '#3c4a3c', '#6d6d6d'], arms: 1, body: [9, 13], head: 6.5, ws: 3 },
    renner: { skin: '#a3ad8c', dark: '#6a7258', shirts: ['#2f2f35', '#5c2020', '#40405a'], arms: -1, body: [7, 11], head: 6, ws: 9 },
    spucker: { skin: '#9fb23e', dark: '#5f6d1c', shirts: ['#3b4a1a'], arms: 1, body: [11, 13], head: 7, ws: 2.5, glow: '#c6ff3a' },
    platzer: { skin: '#8a9a3c', dark: '#556020', shirts: ['#6a6a3a'], arms: 1, body: [15, 16], head: 6.5, ws: 2, boils: true },
    brocken: { skin: '#6b7a58', dark: '#3e4834', shirts: ['#3a2f2a'], arms: 1, body: [12, 17], head: 6, ws: 1.6 },
    schlachter: { skin: '#9a6b58', dark: '#5a3528', shirts: ['#4a3a30'], arms: 1, body: [12, 16], head: 7, ws: 1.8, butcher: true },
  };
  const CLOOK = {
    sturm: { body: '#8c2a24', vest: '#3b3f2c', helm: '#4a4f36' },
    panzer: { body: '#5f6669', vest: '#2f3436', helm: '#3a4245' },
    sani: { body: '#d9d9d2', vest: '#e8e8e0', helm: '#f2f2ea', cross: true },
    technik: { body: '#c96a1b', vest: '#3a3a3a', helm: '#f0a020' },
  };
  const WLOOK = {
    pistole: { l: 13, w: 4, c: '#1d1d1f' }, mp: { l: 19, w: 5, c: '#232326' }, schrot: { l: 26, w: 5, c: '#4a3220' },
    sturm: { l: 27, w: 5, c: '#2b2f25' }, flammen: { l: 25, w: 7, c: '#6b6b30' }, praezision: { l: 35, w: 4, c: '#2b2b20' },
    werfer: { l: 24, w: 9, c: '#3b4a2a' }, minigun: { l: 29, w: 10, c: '#2a2a2e' },
  };

  function ell(c, x, y, rx, ry, rot = 0) { c.beginPath(); c.ellipse(x, y, Math.max(.1, rx), Math.max(.1, ry), rot, 0, 6.2832); }
  function circ(c, x, y, r) { c.beginPath(); c.arc(x, y, Math.max(.1, r), 0, 6.2832); }
  function hash(n) { n = Math.sin(n * 127.1) * 43758.5453; return n - Math.floor(n); }

  // ------------------------------------------------------------------ Zombie
  function drawZombie(c, type, x, y, a, hpf, flags, id, t, dead) {
    const L = ZLOOK[type] || ZLOOK.schlurfer;
    const r = { schlurfer: 16, renner: 13, spucker: 15, platzer: 22, brocken: 28, schlachter: 40 }[type] || 16;
    const s = r / 16;
    c.save(); c.translate(x, y); c.rotate(a); c.scale(s, s);
    const wob = dead ? 0 : Math.sin(t * L.ws + id * 1.7);
    const wob2 = dead ? 0 : Math.cos(t * L.ws * .8 + id);
    const skin = dead ? L.dark : L.skin;
    const shirt = L.shirts[id % L.shirts.length];
    if (!dead) { c.fillStyle = 'rgba(0,0,0,.4)'; ell(c, 3, 3, L.body[0] + 3, L.body[1] + 2); c.fill(); }
    // Arme
    c.lineCap = 'round';
    const atk = flags & 4, charge = flags & 8;
    const reach = (atk ? 21 : 15) + (charge ? 4 : 0);
    const armW = type === 'brocken' ? 7 : type === 'renner' ? 4 : 5;
    c.strokeStyle = skin; c.lineWidth = armW;
    if (L.arms > 0) {
      c.beginPath(); c.moveTo(1, -L.body[1] + 4); c.lineTo(reach + wob * 3, -L.body[1] + 6 - wob2 * 2); c.stroke();
      c.beginPath(); c.moveTo(1, L.body[1] - 4); c.lineTo(reach - wob * 3, L.body[1] - 6 + wob2 * 2); c.stroke();
      c.fillStyle = L.dark;
      circ(c, reach + wob * 3, -L.body[1] + 6 - wob2 * 2, armW * .55); c.fill();
      circ(c, reach - wob * 3, L.body[1] - 6 + wob2 * 2, armW * .55); c.fill();
    } else { // Renner: Arme nach hinten
      c.beginPath(); c.moveTo(0, -L.body[1] + 3); c.lineTo(-10 + wob * 5, -L.body[1] - 2); c.stroke();
      c.beginPath(); c.moveTo(0, L.body[1] - 3); c.lineTo(-10 - wob * 5, L.body[1] + 2); c.stroke();
    }
    if (L.butcher) { // Hackbeil
      const hx = reach - wob * 3, hy = L.body[1] - 6 + wob2 * 2;
      c.fillStyle = '#5a3a20'; c.fillRect(hx - 2, hy - 2, 6, 4);
      c.fillStyle = dead ? '#555' : '#b8bcc0'; c.fillRect(hx + 3, hy - 6, 12, 9);
      c.fillStyle = '#6e0a10'; c.fillRect(hx + 9, hy - 6, 6, 9);
    }
    // Körper
    c.fillStyle = shirt; ell(c, 0, 0, L.body[0], L.body[1]); c.fill();
    if (L.butcher) { c.fillStyle = dead ? '#5a4a40' : '#8f8470'; ell(c, 3, 0, L.body[0] - 3, L.body[1] - 3); c.fill();
      c.fillStyle = 'rgba(120,8,14,.85)'; ell(c, 5, -3, 6, 4); c.fill(); ell(c, 2, 5, 4, 3); c.fill(); ell(c, 7, 3, 3, 5); c.fill(); }
    if (type === 'brocken') { c.fillStyle = skin; ell(c, 0, -L.body[1] + 3, 7, 6); c.fill(); ell(c, 0, L.body[1] - 3, 7, 6); c.fill(); }
    if (L.boils) {
      c.fillStyle = skin; ell(c, 0, 0, L.body[0] - 2, L.body[1] - 2); c.fill();
      for (let i = 0; i < 7; i++) {
        const bx = (hash(id + i) - .5) * L.body[0] * 1.4, by = (hash(id * 3 + i) - .5) * L.body[1] * 1.4;
        const pul = dead ? 0 : (Math.sin(t * 6 + i) + 1) * .8;
        c.fillStyle = dead ? '#3f4a18' : '#b8e04a'; circ(c, bx, by, 2.5 + hash(i + id) * 2 + pul); c.fill();
        c.fillStyle = 'rgba(255,255,180,.5)'; circ(c, bx - .7, by - .7, 1); c.fill();
      }
    }
    // zerrissene Stellen / Wunden
    const wounds = dead ? 4 : Math.floor((1 - hpf) * 5);
    for (let i = 0; i < wounds; i++) {
      c.fillStyle = i % 2 ? 'rgba(110,6,12,.9)' : 'rgba(70,4,8,.9)';
      ell(c, (hash(id + i * 7) - .5) * L.body[0] * 1.3, (hash(id * 5 + i) - .5) * L.body[1] * 1.4, 2 + hash(i) * 3, 2 + hash(i + 3) * 2); c.fill();
    }
    // Kopf
    const hx = type === 'brocken' ? 6 : 3;
    c.fillStyle = skin; circ(c, hx, 0, L.head); c.fill();
    c.fillStyle = L.dark; ell(c, hx - 2, -1, L.head * .6, L.head * .7); c.fill();         // Haarreste
    c.fillStyle = 'rgba(230,220,200,.7)'; ell(c, hx - 1, 2, 2.2, 1.6); c.fill();          // Schädel blank
    if (!dead) {
      c.fillStyle = L.glow || (type === 'schlachter' ? '#ff3020' : '#d8e040');
      circ(c, hx + L.head * .6, -2.3, 1.1); c.fill(); circ(c, hx + L.head * .6, 2.3, 1.1); c.fill();
    }
    if (L.glow && !dead) { c.fillStyle = 'rgba(190,255,60,.8)'; ell(c, hx + L.head + 1, 0, 2.5, 3); c.fill(); }
    if (flags & 2) { c.globalCompositeOperation = 'lighter'; c.fillStyle = 'rgba(255,230,230,.28)'; ell(c, 0, 0, L.body[0] + 1, L.body[1] + 1); c.fill(); }
    c.restore();
  }

  // ------------------------------------------------------------------ Spieler
  function drawPlayer(c, cls, wid, x, y, a, opt = {}) {
    const L = CLOOK[cls] || CLOOK.sturm, W = WLOOK[wid] || WLOOK.pistole;
    const big = cls === 'panzer' ? 1.12 : 1;
    c.save(); c.translate(x, y);
    if (opt.down) {
      c.rotate(a + 1.2);
      c.fillStyle = 'rgba(0,0,0,.35)'; ell(c, 2, 2, 17, 9); c.fill();
      c.fillStyle = L.body; ell(c, 0, 0, 14, 8); c.fill();
      c.fillStyle = 'rgba(120,8,14,.8)'; ell(c, -2, 2, 6, 4); c.fill();
      c.fillStyle = '#d9b48c'; circ(c, 13, 0, 5.5); c.fill();
      c.fillStyle = L.helm; ell(c, 12, 0, 5.5, 5.5); c.fill();
      c.strokeStyle = L.body; c.lineWidth = 4; c.lineCap = 'round';
      c.beginPath(); c.moveTo(4, -7); c.lineTo(10, -14); c.stroke();
      c.beginPath(); c.moveTo(-10, 4); c.lineTo(-18, 6); c.stroke();
      c.restore(); return;
    }
    c.rotate(a); c.scale(big, big);
    c.fillStyle = 'rgba(0,0,0,.4)'; ell(c, 3, 3, 12, 15); c.fill();
    // Rucksack
    c.fillStyle = cls === 'technik' ? '#5a4a30' : cls === 'sani' ? '#b02020' : '#3a3a2a';
    c.fillRect(-13, -7, 6, 14);
    // Waffe
    const gl = W.l, gw = W.w;
    c.fillStyle = W.c; c.fillRect(6, 4 - gw / 2 + 1, gl, gw);
    if (wid === 'minigun') {
      const sp = opt.spin || 0, rot = (opt.t || 0) * 40 * sp;
      c.fillStyle = '#444'; for (let i = 0; i < 3; i++) { const o = Math.sin(rot + i * 2.09) * 3; c.fillRect(16, 4 + o - 1, gl - 8, 2); }
    }
    if (wid === 'flammen') { c.fillStyle = '#8a2a10'; ell(c, -14, 0, 4, 9); c.fill(); }
    if (wid === 'praezision') { c.fillStyle = '#111'; c.fillRect(14, 1, 9, 3); }
    if (wid === 'schrot') { c.fillStyle = '#6a4a2a'; c.fillRect(12, 4, 8, gw - 1); }
    // Arme
    c.strokeStyle = L.body; c.lineWidth = 5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(0, -10); c.lineTo(12, 1); c.stroke();
    c.beginPath(); c.moveTo(0, 10); c.lineTo(7, 6); c.stroke();
    c.fillStyle = '#d9b48c'; circ(c, 12, 2, 2.6); c.fill(); circ(c, 7, 6, 2.6); c.fill();
    // Körper
    c.fillStyle = L.body; ell(c, 0, 0, 8.5, 13); c.fill();
    c.fillStyle = L.vest; ell(c, 0, 0, 6.5, 10); c.fill();
    if (L.cross) { c.fillStyle = '#d01c26'; c.fillRect(-4, -1.5, 8, 3); c.fillRect(-1.5, -4, 3, 8); }
    if (cls === 'panzer') { c.fillStyle = '#7d878a'; ell(c, 0, -11, 5, 4); c.fill(); ell(c, 0, 11, 5, 4); c.fill(); }
    // Kopf
    c.fillStyle = '#d9b48c'; circ(c, 1, 0, 6); c.fill();
    c.fillStyle = L.helm; ell(c, 0, 0, 6.2, 6); c.fill();
    c.fillStyle = 'rgba(255,255,255,.18)'; ell(c, -1.5, -2, 2.5, 2); c.fill();
    if (cls === 'sani') { c.fillStyle = '#d01c26'; c.fillRect(-2.5, -.8, 5, 1.6); c.fillRect(-.8, -2.5, 1.6, 5); }
    c.restore();
  }

  // ------------------------------------------------------------------ Boden
  function init(map) {
    TS = map.ts; MW = map.w; MH = map.h; ROWS = map.rows; CARS = map.cars;
    solid = ROWS.map(r => [...r].map(ch => '#cvwm'.includes(ch)));
    const W = MW * TS, H = MH * TS;
    ground = document.createElement('canvas'); ground.width = W; ground.height = H;
    const g = ground.getContext('2d');
    const at = (x, y) => (x < 0 || y < 0 || x >= MW || y >= MH) ? '#' : ROWS[y][x];
    // Grundflächen
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      const ch = at(x, y), px = x * TS, py = y * TS, h = hash(x * 91 + y * 7);
      if (ch === ',' || ch === 'v') {
        g.fillStyle = `rgb(${40 + h * 6},${40 + h * 6},${44 + h * 6})`;
      } else if (ch === ':' || ch === 'm') {
        g.fillStyle = '#3e3a33';
      } else {
        g.fillStyle = `rgb(${42 + h * 10},${52 + h * 8},${30 + h * 6})`;
      }
      g.fillRect(px, py, TS, TS);
    }
    // Textur-Sprenkel
    for (let i = 0; i < 70000; i++) {
      const x = Math.random() * W, y = Math.random() * H, ch = at(Math.floor(x / TS), Math.floor(y / TS));
      if (ch === '.' || ch === 'c' || ch === 'w') {
        g.fillStyle = Math.random() < .5 ? 'rgba(80,100,50,.35)' : 'rgba(20,26,12,.45)';
        if (Math.random() < .3) { g.fillRect(x, y, 1, 4); } else g.fillRect(x, y, 2, 2);
      } else if (ch === ',' || ch === 'v') {
        g.fillStyle = Math.random() < .5 ? 'rgba(90,90,95,.25)' : 'rgba(10,10,12,.35)';
        g.fillRect(x, y, 2, 2);
      }
    }
    // Erdflecken auf dem Gras
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * W, y = Math.random() * H;
      if (at(Math.floor(x / TS), Math.floor(y / TS)) !== '.') continue;
      g.fillStyle = 'rgba(60,48,32,.45)'; ell(g, x, y, rnd(10, 40), rnd(8, 24), rnd(0, 3)); g.fill();
    }
    // Platz: Pflastersteine
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      const ch = at(x, y); if (ch !== ':' && ch !== 'm') continue;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) {
        const h = hash(x * 13 + y * 31 + i * 3 + j * 7);
        g.fillStyle = `rgb(${66 + h * 18},${61 + h * 16},${54 + h * 14})`;
        g.fillRect(x * TS + i * 24 + 1, y * TS + j * 24 + 1, 22, 22);
        if (h > .85) { g.strokeStyle = 'rgba(0,0,0,.4)'; g.beginPath(); g.moveTo(x * TS + i * 24 + 3, y * TS + j * 24 + 4); g.lineTo(x * TS + i * 24 + 18, y * TS + j * 24 + 19); g.stroke(); }
      }
    }
    // Straßen: Bordsteine, Mittellinien, Risse, Gullis
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      const ch = at(x, y); if (ch !== ',' && ch !== 'v') continue;
      const px = x * TS, py = y * TS;
      g.fillStyle = '#5b5850';
      const grassy = c => c === '.' || c === 'c' || c === 'w';
      if (grassy(at(x, y - 1))) g.fillRect(px, py, TS, 4);
      if (grassy(at(x, y + 1))) g.fillRect(px, py + TS - 4, TS, 4);
      if (grassy(at(x - 1, y))) g.fillRect(px, py, 4, TS);
      if (grassy(at(x + 1, y))) g.fillRect(px + TS - 4, py, 4, TS);
      g.fillStyle = 'rgba(220,200,120,.55)';
      if ((y === 14 || y === 26) && x % 2 === 0 && at(x, y - 1) !== ':' && ![19, 20, 35, 36].includes(x)) g.fillRect(px + 4, py - 2, 30, 4);
      if ((x === 20 || x === 36) && y % 2 === 0 && ![13, 14, 25, 26].includes(y)) g.fillRect(px - 2, py + 4, 4, 30);
      if (hash(x * 3 + y * 17) > .93) { g.fillStyle = '#1e1e20'; circ(g, px + 24, py + 24, 10); g.fill(); g.strokeStyle = '#3a3a3c'; g.lineWidth = 2; g.stroke(); g.lineWidth = 1; }
    }
    for (let i = 0; i < 160; i++) {
      let x = Math.random() * W, y = Math.random() * H;
      if (at(Math.floor(x / TS), Math.floor(y / TS)) !== ',') continue;
      g.strokeStyle = 'rgba(10,10,10,.6)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y);
      for (let k = 0; k < 5; k++) { x += rnd(-12, 12); y += rnd(-12, 12); g.lineTo(x, y); } g.stroke();
    }
    // Pfützen
    for (let i = 0; i < 26; i++) {
      const x = Math.random() * W, y = Math.random() * H;
      if (at(Math.floor(x / TS), Math.floor(y / TS)) !== ',') continue;
      g.fillStyle = 'rgba(30,40,60,.55)'; ell(g, x, y, rnd(14, 34), rnd(8, 16), rnd(0, 3)); g.fill();
      g.fillStyle = 'rgba(140,160,200,.08)'; ell(g, x - 3, y - 2, 8, 3); g.fill();
    }
    // Alte Blutflecken
    for (let i = 0; i < 40; i++) { const x = Math.random() * W, y = Math.random() * H; splatOn(g, x, y, rnd(8, 22), 'rgba(70,6,10,.55)', 6); }
    // Schatten der festen Dinge
    g.fillStyle = 'rgba(0,0,0,.45)';
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      const ch = at(x, y);
      if (ch === '#' && x > 0 && y > 0 && x < MW - 1 && y < MH - 1) g.fillRect(x * TS + 14, y * TS + 14, TS, TS);
      if (ch === 'c') g.fillRect(x * TS + 10, y * TS + 10, 38, 38);
    }
    // Rand: Betonmauer mit Stacheldraht
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      if (at(x, y) !== '#' || (x > 0 && y > 0 && x < MW - 1 && y < MH - 1)) continue;
      const px = x * TS, py = y * TS;
      g.fillStyle = '#3d3c39'; g.fillRect(px, py, TS, TS);
      g.fillStyle = '#4a4945'; g.fillRect(px + 2, py + 2, TS - 4, TS - 4);
      g.strokeStyle = '#2a2927'; g.strokeRect(px + .5, py + .5, TS - 1, TS - 1);
      g.strokeStyle = '#777'; g.lineWidth = 1; g.beginPath();
      for (let k = 0; k <= 6; k++) { const hor = y === 0 || y === MH - 1; const ox = hor ? k * 8 : 24 + (k % 2 ? 5 : -5), oy = hor ? 24 + (k % 2 ? 5 : -5) : k * 8; k ? g.lineTo(px + ox, py + oy) : g.moveTo(px + ox, py + oy); }
      g.stroke();
    }
    // Häuser
    const seen = new Set();
    const roofCols = [['#5e2a22', '#4a1f19'], ['#3a3f47', '#2b2f35'], ['#4e3e2c', '#3b2e20'], ['#4a2f3a', '#38222b']];
    let hi = 0;
    for (let y = 1; y < MH - 1; y++) for (let x = 1; x < MW - 1; x++) {
      if (at(x, y) !== '#' || seen.has(x + ',' + y)) continue;
      let x2 = x, y2 = y;
      while (at(x2 + 1, y) === '#' && x2 + 1 < MW - 1) x2++;
      while (at(x, y2 + 1) === '#' && y2 + 1 < MH - 1) y2++;
      for (let yy = y; yy <= y2; yy++) for (let xx = x; xx <= x2; xx++) seen.add(xx + ',' + yy);
      drawHouse(g, x * TS, y * TS, (x2 - x + 1) * TS, (y2 - y + 1) * TS, roofCols[hi++ % roofCols.length], hi);
    }
    // Kisten, Zäune
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      const ch = at(x, y), px = x * TS, py = y * TS;
      if (ch === 'c') {
        g.fillStyle = '#6b4a28'; g.fillRect(px + 4, py + 4, 40, 40);
        g.strokeStyle = '#3e2a14'; g.lineWidth = 3; g.strokeRect(px + 5.5, py + 5.5, 37, 37);
        g.lineWidth = 2; g.beginPath(); g.moveTo(px + 7, py + 7); g.lineTo(px + 41, py + 41); g.moveTo(px + 41, py + 7); g.lineTo(px + 7, py + 41); g.stroke();
        g.fillStyle = 'rgba(255,220,160,.08)'; g.fillRect(px + 4, py + 4, 40, 6); g.lineWidth = 1;
      } else if (ch === 'w') {
        g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(px, py + 26, TS, 10);
        g.fillStyle = '#5a4128'; g.fillRect(px, py + 18, TS, 4); g.fillRect(px, py + 27, TS, 4);
        g.fillStyle = '#3b2a18'; g.fillRect(px + 2, py + 14, 6, 20); g.fillRect(px + 26, py + 14, 6, 20);
        if (hash(x + y * 9) > .6) { g.fillStyle = 'rgba(110,8,14,.7)'; ell(g, px + 20, py + 22, 6, 3); g.fill(); }
      }
    }
    // Autos
    for (const [cx, cy, horiz, col, burnt] of CARS) {
      const px = cx * TS, py = cy * TS;
      g.save();
      if (horiz) { g.translate(px + TS, py + TS / 2); } else { g.translate(px + TS / 2, py + TS); g.rotate(Math.PI / 2); }
      g.fillStyle = 'rgba(0,0,0,.5)'; roundRect(g, -42, -18, 92, 44, 10); g.fill();
      g.fillStyle = burnt ? '#1e1a18' : col; roundRect(g, -46, -20, 92, 40, 10); g.fill();
      g.fillStyle = burnt ? '#2a2420' : 'rgba(0,0,0,.25)'; roundRect(g, -20, -16, 40, 32, 6); g.fill();
      g.fillStyle = burnt ? '#0e0c0b' : '#1d2a38'; roundRect(g, 14, -15, 12, 30, 3); g.fill(); roundRect(g, -30, -14, 9, 28, 3); g.fill();
      if (burnt) { for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? 'rgba(120,50,20,.6)' : 'rgba(0,0,0,.6)'; circ(g, rnd(-40, 40), rnd(-16, 16), rnd(3, 8)); g.fill(); } }
      else { g.fillStyle = '#fff6c0'; g.fillRect(42, -16, 4, 7); g.fillRect(42, 9, 4, 7); g.fillStyle = '#900'; g.fillRect(-46, -16, 3, 7); g.fillRect(-46, 9, 3, 7);
        g.fillStyle = 'rgba(255,255,255,.12)'; roundRect(g, -44, -19, 88, 8, 6); g.fill(); }
      g.restore();
    }
    // Denkmal
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      if (at(x, y) !== 'm' || at(x - 1, y) === 'm' || at(x, y - 1) === 'm') continue;
      const cx = x * TS + TS, cy = y * TS + TS;
      g.fillStyle = 'rgba(0,0,0,.5)'; circ(g, cx + 10, cy + 10, 50); g.fill();
      g.fillStyle = '#5d5850'; circ(g, cx, cy, 48); g.fill();
      g.fillStyle = '#6e6960'; circ(g, cx, cy, 38); g.fill();
      g.fillStyle = '#7d776c'; circ(g, cx, cy, 26); g.fill();
      g.fillStyle = '#3b4a3e'; ell(g, cx, cy, 11, 16); g.fill(); circ(g, cx + 4, cy, 7); g.fill();
      g.strokeStyle = '#3b4a3e'; g.lineWidth = 4; g.beginPath(); g.moveTo(cx, cy - 10); g.lineTo(cx + 20, cy - 22); g.stroke(); g.lineWidth = 1;
      splatOn(g, cx - 20, cy + 30, 14, 'rgba(90,6,10,.7)', 8);
    }
    // Laternen um den Platz
    staticLights.length = 0;
    for (const [lx, ly] of [[22, 16], [34, 16], [22, 24], [34, 24], [8, 12], [48, 12], [8, 27], [48, 27]]) {
      const px = lx * TS, py = ly * TS;
      g.fillStyle = '#222'; circ(g, px, py, 6); g.fill(); g.fillStyle = '#ffe9a0'; circ(g, px, py, 3); g.fill();
      staticLights.push({ x: px, y: py, r: 230, i: .75, flick: hash(lx * ly) > .6 });
    }
    // Decals & Minimap
    decal = document.createElement('canvas'); decal.width = W; decal.height = H; dctx = decal.getContext('2d');
    mini = document.createElement('canvas'); mini.width = MW * 4; mini.height = MH * 4;
    const m = mini.getContext('2d');
    for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
      const ch = at(x, y);
      m.fillStyle = ch === '#' ? '#575250' : ch === ',' ? '#2b2b2e' : ch === ':' ? '#4a463f' : '.'.includes(ch) ? '#233018' : '#6b5a40';
      m.fillRect(x * 4, y * 4, 4, 4);
    }
    light = document.createElement('canvas'); lctx = light.getContext('2d');
  }

  function roundRect(c, x, y, w, h, r) {
    c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }

  function drawHouse(g, x, y, w, h, cols, seed) {
    const horiz = w >= h;
    g.save();
    // Dachhälften
    g.fillStyle = cols[0];
    if (horiz) { g.fillRect(x, y, w, h / 2); g.fillStyle = cols[1]; g.fillRect(x, y + h / 2, w, h / 2); }
    else { g.fillRect(x, y, w / 2, h); g.fillStyle = cols[1]; g.fillRect(x + w / 2, y, w / 2, h); }
    // Ziegelreihen
    g.strokeStyle = 'rgba(0,0,0,.3)'; g.lineWidth = 1;
    if (horiz) for (let yy = y + 10; yy < y + h; yy += 10) { g.beginPath(); g.moveTo(x, yy); g.lineTo(x + w, yy); g.stroke(); }
    else for (let xx = x + 10; xx < x + w; xx += 10) { g.beginPath(); g.moveTo(xx, y); g.lineTo(xx, y + h); g.stroke(); }
    for (let i = 0; i < w * h / 300; i++) { g.fillStyle = Math.random() < .5 ? 'rgba(255,255,255,.04)' : 'rgba(0,0,0,.12)'; g.fillRect(x + Math.random() * w, y + Math.random() * h, 8, 4); }
    // First
    g.fillStyle = 'rgba(255,255,255,.12)';
    if (horiz) g.fillRect(x, y + h / 2 - 2, w, 4); else g.fillRect(x + w / 2 - 2, y, 4, h);
    // Schornstein
    const cx = x + w * (.25 + hash(seed) * .5), cy = y + h * .25;
    g.fillStyle = 'rgba(0,0,0,.4)'; g.fillRect(cx + 6, cy + 6, 20, 20);
    g.fillStyle = '#5a4a40'; g.fillRect(cx, cy, 20, 20); g.fillStyle = '#111'; g.fillRect(cx + 4, cy + 4, 12, 12);
    // Loch im Dach
    const hx = x + w * (.2 + hash(seed + 5) * .6), hy = y + h * (.55 + hash(seed + 9) * .3);
    g.fillStyle = '#0b0807'; g.beginPath();
    for (let k = 0; k < 9; k++) { const a = k / 9 * 6.28, r = 14 + hash(seed + k) * 12; k ? g.lineTo(hx + Math.cos(a) * r, hy + Math.sin(a) * r) : g.moveTo(hx + r, hy); }
    g.closePath(); g.fill();
    g.strokeStyle = 'rgba(80,50,30,.9)'; g.lineWidth = 2; g.stroke();
    // Rand
    g.strokeStyle = 'rgba(0,0,0,.7)'; g.lineWidth = 3; g.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);
    // Blutspur über das Dach
    splatOn(g, x + w * hash(seed + 2), y + h * hash(seed + 3), 12, 'rgba(100,6,10,.7)', 6);
    g.restore();
  }

  // ------------------------------------------------------------------ Blut & Decals
  function splatOn(c, x, y, size, col, drops = 10, ang) {
    c.fillStyle = col;
    for (let i = 0; i < 5; i++) { circ(c, x + rnd(-size, size) * .4, y + rnd(-size, size) * .4, size * rnd(.35, .7)); c.fill(); }
    for (let i = 0; i < drops; i++) {
      const a = ang !== undefined ? ang + rnd(-.7, .7) : rnd(0, 6.28), d = size * rnd(.8, 2.6);
      circ(c, x + Math.cos(a) * d, y + Math.sin(a) * d, rnd(1, size * .22)); c.fill();
    }
  }
  const BLOOD = ['rgba(92,4,9,.8)', 'rgba(68,2,6,.85)', 'rgba(110,8,14,.75)'];
  const GOO = ['rgba(90,110,20,.8)', 'rgba(70,90,10,.85)'];
  function stamp(x, y, size, green, ang) {
    if (!dctx) return;
    splatOn(dctx, x, y, size, (green ? GOO : BLOOD)[Math.floor(Math.random() * 2)], Math.round(size * .8), ang);
  }
  function corpse(type, x, y, a, id) {
    if (!dctx) return;
    const r = { schlurfer: 16, renner: 13, spucker: 15, platzer: 22, brocken: 28, schlachter: 40 }[type] || 16;
    stamp(x, y, r * 1.2, type === 'platzer' || type === 'spucker');
    if (type !== 'platzer') { dctx.save(); dctx.globalAlpha = .85; drawZombie(dctx, type, x, y, a + rnd(-.6, .6), 0, 0, id, 0, true); dctx.restore(); }
  }
  function scorch(x, y, r, acid) {
    if (!dctx) return;
    const gr = dctx.createRadialGradient(x, y, 0, x, y, r);
    if (acid) { gr.addColorStop(0, 'rgba(120,160,20,.55)'); gr.addColorStop(.7, 'rgba(70,100,10,.35)'); gr.addColorStop(1, 'rgba(60,80,10,0)'); }
    else { gr.addColorStop(0, 'rgba(0,0,0,.8)'); gr.addColorStop(.6, 'rgba(15,10,8,.5)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); }
    dctx.fillStyle = gr; circ(dctx, x, y, r); dctx.fill();
  }
  function clearDecals() { if (dctx) dctx.clearRect(0, 0, decal.width, decal.height); parts.length = 0; tracers.length = 0; rings.length = 0; flashes.length = 0; }

  // ------------------------------------------------------------------ Effekte
  function add(p) { if (parts.length < 2200) parts.push(p); }
  const fx = {
    blood(x, y, a, n, green) {
      for (let i = 0; i < n * 3; i++) {
        const sp = rnd(80, 380), aa = a + rnd(-.6, .6);
        add({ k: 'blood', x, y, vx: Math.cos(aa) * sp, vy: Math.sin(aa) * sp, z: rnd(6, 16), vz: rnd(40, 160), life: 2, s: rnd(1.5, 3.5), g: green });
      }
      stamp(x + Math.cos(a) * 10, y + Math.sin(a) * 10, rnd(4, 9) + n, green, a);
    },
    gib(x, y, type, a, id) {
      const big = type === 'brocken' || type === 'schlachter';
      const green = type === 'platzer' || type === 'spucker';
      corpse(type, x, y, a, id);
      const n = big ? 22 : 10;
      for (let i = 0; i < n; i++) {
        const sp = rnd(60, big ? 420 : 300), aa = a + rnd(-1.4, 1.4);
        const bone = Math.random() < .25;
        add({ k: 'gib', x, y, vx: Math.cos(aa) * sp, vy: Math.sin(aa) * sp, z: rnd(8, 20), vz: rnd(80, 260), life: 3, s: rnd(2.5, big ? 7 : 5), rot: rnd(0, 6), vr: rnd(-12, 12),
          c: bone ? '#d8cfb8' : green && Math.random() < .5 ? '#6b7a20' : Math.random() < .5 ? '#7a0c12' : '#5a1a14', g: green });
      }
      for (let i = 0; i < n * 2; i++) {
        const sp = rnd(100, 500), aa = rnd(0, 6.28);
        add({ k: 'blood', x, y, vx: Math.cos(aa) * sp, vy: Math.sin(aa) * sp, z: rnd(4, 14), vz: rnd(60, 200), life: 2, s: rnd(1.5, 4), g: green });
      }
      if (big) shake = Math.max(shake, 6);
    },
    boom(x, y, r, kind) {
      const acid = kind === 'acid', small = kind === 'small';
      scorch(x, y, r * (acid ? 1 : .8), acid);
      rings.push({ x, y, r0: 10, r1: r * 1.1, life: .4, max: .4, c: acid ? '160,255,60' : '255,200,120' });
      flashes.push({ x, y, r: r * 3.2, life: .35, max: .35, c: acid ? '140,255,40' : '255,160,60' });
      const n = small ? 14 : 40;
      for (let i = 0; i < n; i++) {
        const aa = rnd(0, 6.28), sp = rnd(40, r * 3);
        add({ k: acid ? 'acid' : 'fire', x, y, vx: Math.cos(aa) * sp, vy: Math.sin(aa) * sp, life: rnd(.3, .8), max: .8, s: rnd(6, 18) });
      }
      for (let i = 0; i < n / 2; i++) {
        const aa = rnd(0, 6.28), sp = rnd(20, 120);
        add({ k: 'smoke', x, y, vx: Math.cos(aa) * sp, vy: Math.sin(aa) * sp, life: rnd(1.2, 2.4), max: 2.4, s: rnd(14, 34) });
      }
      if (!acid) for (let i = 0; i < 16; i++) { const aa = rnd(0, 6.28), sp = rnd(300, 700);
        add({ k: 'spark', x, y, vx: Math.cos(aa) * sp, vy: Math.sin(aa) * sp, life: rnd(.2, .5), s: 2 }); }
      shake = Math.max(shake, small ? 4 : acid ? 7 : 14);
    },
    shot(x, y, ends, w, a) {
      const thick = w === 'praezision' ? 3 : w === 'schrot' ? 1.2 : w === 'turm' ? 1.4 : 1.8;
      for (const [ex, ey] of ends) tracers.push({ x1: x, y1: y, x2: ex, y2: ey, life: w === 'praezision' ? .22 : .08, max: w === 'praezision' ? .22 : .08, w: thick });
      flashes.push({ x, y, r: w === 'turm' ? 120 : 220, life: .06, max: .06, c: '255,190,90' });
      add({ k: 'muzzle', x, y, a, life: .05, max: .05, s: w === 'schrot' || w === 'praezision' ? 16 : 10 });
      if (w !== 'werfer' && w !== 'turm') {
        const sa = a + 1.57 + rnd(-.3, .3), sp = rnd(80, 160);
        add({ k: 'shell', x: x - Math.cos(a) * 14, y: y - Math.sin(a) * 14, vx: Math.cos(sa) * sp, vy: Math.sin(sa) * sp, z: 10, vz: 120, life: 1.6, rot: rnd(0, 6), vr: rnd(-20, 20), s: w === 'schrot' ? 4 : 3, sh: w === 'schrot' });
      }
      for (const [ex, ey] of ends) if (Math.random() < .5) add({ k: 'spark', x: ex, y: ey, vx: rnd(-90, 90), vy: rnd(-90, 90), life: .15, s: 1.5 });
      if (w === 'praezision') shake = Math.max(shake, 3);
    },
    flame(x, y, a) {
      for (let i = 0; i < 4; i++) {
        const aa = a + rnd(-.3, .3), sp = rnd(450, 650);
        add({ k: 'flame', x: x + Math.cos(a) * 6, y: y + Math.sin(a) * 6, vx: Math.cos(aa) * sp, vy: Math.sin(aa) * sp, life: rnd(.3, .48), max: .48, s: rnd(6, 10) });
      }
      flashes.push({ x: x + Math.cos(a) * 120, y: y + Math.sin(a) * 120, r: 260, life: .05, max: .05, c: '255,120,30' });
    },
    burn(x, y, r) {
      if (Math.random() < .6) add({ k: 'fire', x: x + rnd(-r, r) * .6, y: y + rnd(-r, r) * .6, vx: rnd(-20, 20), vy: rnd(-60, -20), life: rnd(.3, .6), max: .6, s: rnd(5, 10) });
      if (Math.random() < .2) flashes.push({ x, y, r: 140, life: .1, max: .1, c: '255,120,30' });
    },
    acidTrail(x, y) { add({ k: 'acid', x: x + rnd(-3, 3), y: y + rnd(-3, 3), vx: 0, vy: 0, life: .3, max: .3, s: rnd(3, 6) }); },
    smoke(x, y) { add({ k: 'smoke', x, y, vx: rnd(-10, 10), vy: rnd(-10, 10), life: .7, max: .7, s: rnd(4, 8) }); },
    splash(x, y) {
      scorch(x, y, 34, true);
      for (let i = 0; i < 12; i++) { const aa = rnd(0, 6.28), sp = rnd(40, 160); add({ k: 'acid', x, y, vx: Math.cos(aa) * sp, vy: Math.sin(aa) * sp, life: .5, max: .5, s: rnd(3, 6) }); }
    },
    ring(x, y, r, c, dur = .6) { rings.push({ x, y, r0: 10, r1: r, life: dur, max: dur, c }); },
    text(x, y, s, col) { texts.push({ x, y, s, c: col, life: 1.4 }); },
    shake(v) { shake = Math.max(shake, v); },
  };

  function update(dt, t) {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.life -= dt;
      p.x += (p.vx || 0) * dt; p.y += (p.vy || 0) * dt;
      if (p.vz !== undefined) {
        p.vz -= 600 * dt; p.z += p.vz * dt;
        if (p.rot !== undefined) p.rot += p.vr * dt;
        if (p.z <= 0) {
          p.z = 0;
          if (p.k === 'blood') { if (dctx && Math.random() < .6) { dctx.fillStyle = (p.g ? GOO : BLOOD)[i & 1]; ell(dctx, p.x, p.y, p.s * 1.6, p.s * 1.1, Math.atan2(p.vy, p.vx)); dctx.fill(); } parts.splice(i, 1); continue; }
          if (p.k === 'gib') {
            if (Math.abs(p.vz) > 60) { p.vz = -p.vz * .3; p.vx *= .5; p.vy *= .5; stamp(p.x, p.y, p.s * 1.2, p.g); }
            else { p.vx *= .8; p.vy *= .8; p.vz = 0; p.vr *= .8; }
          }
          if (p.k === 'shell') { p.vz = Math.abs(p.vz) > 40 ? -p.vz * .4 : 0; p.vx *= .7; p.vy *= .7; }
        }
      } else if (p.k === 'flame' || p.k === 'fire' || p.k === 'acid' || p.k === 'smoke') {
        p.vx *= 1 - dt * 3; p.vy *= 1 - dt * 3;
        if (p.k === 'flame' && solidAt(p.x, p.y)) { p.vx = p.vy = 0; }
      }
      if (p.life <= 0) {
        if (p.k === 'gib' && dctx) { dctx.fillStyle = p.c; circ(dctx, p.x, p.y, p.s); dctx.fill(); }
        if (p.k === 'shell' && dctx && Math.random() < .5) { dctx.fillStyle = 'rgba(120,95,40,.7)'; dctx.fillRect(p.x, p.y, 2, 2); }
        if (p.k === 'flame' && Math.random() < .08) scorch(p.x, p.y, 10, false);
        parts.splice(i, 1);
      }
    }
    for (const arr of [tracers, rings, flashes, texts]) for (let i = arr.length - 1; i >= 0; i--) { arr[i].life -= dt; if (arr[i].life <= 0) arr.splice(i, 1); }
    for (const tx of texts) tx.y -= 30 * dt;
    shake *= Math.pow(.02, dt);
    if (dctx && t - lastFade > 3) { // alte Spuren verblassen langsam
      lastFade = t;
      dctx.globalCompositeOperation = 'destination-out'; dctx.fillStyle = 'rgba(0,0,0,.035)';
      dctx.fillRect(0, 0, decal.width, decal.height); dctx.globalCompositeOperation = 'source-over';
    }
  }

  function solidAt(x, y) {
    const tx = Math.floor(x / TS), ty = Math.floor(y / TS);
    if (tx < 0 || ty < 0 || tx >= MW || ty >= MH) return true;
    return solid[ty][tx];
  }

  function drawParts(c, layer) {
    for (const p of parts) {
      const f = p.max ? p.life / p.max : 1;
      if (layer === 0) { // am Boden / unter Figuren
        if (p.k === 'shell') { c.save(); c.translate(p.x, p.y - p.z); c.rotate(p.rot); c.fillStyle = p.sh ? '#a02a1a' : '#b08a38'; c.fillRect(-p.s / 2, -.8, p.s, 1.6); c.restore(); }
        else if (p.k === 'gib') {
          c.fillStyle = 'rgba(0,0,0,.3)'; circ(c, p.x + 2, p.y + 2, p.s); c.fill();
          c.save(); c.translate(p.x, p.y - p.z); c.rotate(p.rot); c.fillStyle = p.c; ell(c, 0, 0, p.s, p.s * .7); c.fill();
          c.fillStyle = 'rgba(60,0,0,.6)'; ell(c, p.s * .3, 0, p.s * .4, p.s * .3); c.fill(); c.restore();
        } else if (p.k === 'blood') { c.fillStyle = p.g ? '#7a9a20' : '#8a060e'; circ(c, p.x, p.y - p.z, p.s); c.fill(); }
      } else {
        if (p.k === 'smoke') { c.fillStyle = `rgba(40,36,34,${.45 * f})`; circ(c, p.x, p.y, p.s * (2 - f)); c.fill(); }
        else if (p.k === 'flame' || p.k === 'fire') {
          c.globalCompositeOperation = 'lighter';
          const g = Math.floor(80 + 140 * f);
          c.fillStyle = `rgba(255,${g},${Math.floor(30 * f)},${.55 * f})`; circ(c, p.x, p.y, p.s * (1.8 - f)); c.fill();
          c.globalCompositeOperation = 'source-over';
        } else if (p.k === 'acid') {
          c.globalCompositeOperation = 'lighter'; c.fillStyle = `rgba(150,255,40,${.5 * f})`; circ(c, p.x, p.y, p.s); c.fill(); c.globalCompositeOperation = 'source-over';
        } else if (p.k === 'spark') { c.fillStyle = '#ffd890'; c.fillRect(p.x, p.y, p.s, p.s); }
        else if (p.k === 'muzzle') {
          c.save(); c.translate(p.x, p.y); c.rotate(p.a); c.globalCompositeOperation = 'lighter';
          c.fillStyle = 'rgba(255,220,120,.95)'; c.beginPath(); c.moveTo(0, -p.s * .45); c.lineTo(p.s * 1.8, 0); c.lineTo(0, p.s * .45); c.fill();
          c.fillStyle = 'rgba(255,160,60,.7)'; circ(c, 0, 0, p.s * .6); c.fill(); c.restore();
        }
      }
    }
  }

  // ------------------------------------------------------------------ Szene
  // st: { cam:{x,y,s}, me, players:[], zombies:[], projs:[], picks:[], turrets:[], ztypes, t, aim }
  function render(c, st) {
    const cw = c.canvas.width, ch = c.canvas.height, s = st.cam.s;
    const sx = (Math.random() - .5) * shake, sy = (Math.random() - .5) * shake;
    const ox = st.cam.x - cw / 2 / s + sx, oy = st.cam.y - ch / 2 / s + sy;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#050404'; c.fillRect(0, 0, cw, ch);
    c.setTransform(s, 0, 0, s, -ox * s, -oy * s);
    const vw = cw / s, vh = ch / s;
    if (ground) {
      const x0 = Math.max(0, ox), y0 = Math.max(0, oy), x1 = Math.min(ground.width, ox + vw), y1 = Math.min(ground.height, oy + vh);
      if (x1 > x0 && y1 > y0) {
        c.drawImage(ground, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
        c.drawImage(decal, x0, y0, x1 - x0, y1 - y0, x0, y0, x1 - x0, y1 - y0);
      }
    }
    const vis = (x, y, m = 80) => x > ox - m && x < ox + vw + m && y > oy - m && y < oy + vh + m;
    const t = st.t;
    // Beute
    for (const k of st.picks) {
      if (!vis(k.x, k.y)) continue;
      if (k.left < 5 && Math.floor(t * 6) % 2) continue;
      const bob = Math.sin(t * 4 + k.id) * 2;
      c.fillStyle = 'rgba(0,0,0,.4)'; ell(c, k.x + 2, k.y + 6, 12, 5); c.fill();
      c.save(); c.translate(k.x, k.y + bob);
      if (k.kind === 'ammo') { c.fillStyle = '#4a5a2a'; c.fillRect(-11, -8, 22, 16); c.fillStyle = '#c9a040'; for (let i = 0; i < 4; i++) c.fillRect(-8 + i * 5, -5, 3, 9); }
      else if (k.kind === 'med') { c.fillStyle = '#eee'; c.fillRect(-10, -9, 20, 18); c.fillStyle = '#d01c26'; c.fillRect(-7, -2, 14, 4); c.fillRect(-2, -7, 4, 14); }
      else { c.fillStyle = '#2f8a3a'; c.fillRect(-11, -6, 22, 12); c.fillStyle = '#8fe39f'; c.font = 'bold 11px sans-serif'; c.textAlign = 'center'; c.fillText('$', 0, 4); }
      c.restore();
    }
    drawParts(c, 0);
    // Türme
    for (const u of st.turrets) {
      if (!vis(u.x, u.y)) continue;
      c.fillStyle = 'rgba(0,0,0,.4)'; circ(c, u.x + 3, u.y + 3, 18); c.fill();
      c.strokeStyle = '#333'; c.lineWidth = 4;
      for (let i = 0; i < 3; i++) { const a = i * 2.09 + .5; c.beginPath(); c.moveTo(u.x, u.y); c.lineTo(u.x + Math.cos(a) * 18, u.y + Math.sin(a) * 18); c.stroke(); }
      c.fillStyle = '#c96a1b'; circ(c, u.x, u.y, 11); c.fill();
      c.save(); c.translate(u.x, u.y); c.rotate(u.a); c.fillStyle = '#2a2a2e'; c.fillRect(0, -3, 24, 6); c.fillStyle = '#555'; c.fillRect(-7, -7, 14, 14); c.restore();
      c.fillStyle = '#ff3020'; circ(c, u.x, u.y, 2.5); c.fill();
      c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.6)'; c.beginPath(); c.arc(u.x, u.y, 22, 0, 6.28); c.stroke();
      c.strokeStyle = '#f0a020'; c.beginPath(); c.arc(u.x, u.y, 22, -1.57, -1.57 + 6.28 * Math.min(1, u.left / 25)); c.stroke();
      c.lineWidth = 1;
    }
    // Spieler (am Boden zuerst)
    for (const p of st.players) {
      if (p.s === 'dead' || !p.on || !vis(p.x, p.y)) continue;
      if (p.s === 'down') {
        drawPlayer(c, p.c, p.w, p.x, p.y, p.a, { down: true });
        c.lineWidth = 4; c.strokeStyle = 'rgba(0,0,0,.5)'; c.beginPath(); c.arc(p.x, p.y, 30, 0, 6.28); c.stroke();
        c.strokeStyle = '#f5c542'; c.beginPath(); c.arc(p.x, p.y, 30, -1.57, -1.57 + 6.28 * (p.bl / 25)); c.stroke();
        if (p.rv > 0) { c.strokeStyle = '#4cd964'; c.beginPath(); c.arc(p.x, p.y, 36, -1.57, -1.57 + 6.28 * Math.min(1, p.rv / 2.5)); c.stroke(); }
        c.lineWidth = 1;
      }
    }
    // Zombies
    for (const z of st.zombies) {
      if (!vis(z.x, z.y)) continue;
      drawZombie(c, st.ztypes[z.t], z.x, z.y, z.a, z.hp, z.f, z.id, t, false);
      if (z.f & 1) fx.burn(z.x, z.y, 14);
      const zt = st.ztypes[z.t];
      if ((zt === 'brocken' || zt === 'schlachter') && z.hp < 1) {
        const w = zt === 'schlachter' ? 80 : 50;
        c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(z.x - w / 2, z.y - 52, w, 6);
        c.fillStyle = zt === 'schlachter' ? '#ff2a35' : '#d06030'; c.fillRect(z.x - w / 2 + 1, z.y - 51, (w - 2) * z.hp, 4);
      }
      if (z.f & 8) { c.strokeStyle = 'rgba(255,40,40,.6)'; c.lineWidth = 3; c.beginPath(); c.arc(z.x, z.y, 46, 0, 6.28); c.stroke(); c.lineWidth = 1; }
    }
    // Lebende Spieler
    for (const p of st.players) {
      if (p.s !== 'alive' || !p.on || !vis(p.x, p.y)) continue;
      if (p.bf > 0) {
        const col = p.c === 'panzer' ? '120,180,255' : p.c === 'sturm' ? '255,90,60' : '255,255,255';
        c.strokeStyle = `rgba(${col},${.35 + .2 * Math.sin(t * 10)})`; c.lineWidth = 3; c.beginPath(); c.arc(p.x, p.y, 24, 0, 6.28); c.stroke(); c.lineWidth = 1;
      }
      drawPlayer(c, p.c, p.w, p.x, p.y, p.a, { spin: p.sp, t });
      if (p.w === 'flammen' && p.f) fx.flame(p.x + Math.cos(p.a) * 30, p.y + Math.sin(p.a) * 30, p.a);
    }
    // Geschosse
    for (const r of st.projs) {
      if (!vis(r.x, r.y)) continue;
      if (r.kind === 'acid') { fx.acidTrail(r.x, r.y); c.fillStyle = '#b6ff3a'; circ(c, r.x, r.y, 6); c.fill(); c.fillStyle = '#e8ffb0'; circ(c, r.x - 1.5, r.y - 1.5, 2); c.fill(); }
      else if (r.kind === 'gren') { c.fillStyle = 'rgba(0,0,0,.4)'; circ(c, r.x + 3, r.y + 3, 6); c.fill(); c.fillStyle = '#3b4a2a'; circ(c, r.x, r.y, 6); c.fill();
        c.fillStyle = Math.floor(t * 12) % 2 ? '#ff2020' : '#400'; circ(c, r.x + 1, r.y - 1, 2); c.fill(); }
      else { fx.smoke(r.x, r.y); c.fillStyle = '#5a6a3a'; circ(c, r.x, r.y, 5); c.fill(); }
    }
    drawParts(c, 1);
    // Leuchtspuren
    c.globalCompositeOperation = 'lighter';
    for (const tr of tracers) {
      const f = tr.life / tr.max;
      const gr = c.createLinearGradient(tr.x1, tr.y1, tr.x2, tr.y2);
      gr.addColorStop(0, `rgba(255,230,150,${.1 * f})`); gr.addColorStop(1, `rgba(255,240,180,${.9 * f})`);
      c.strokeStyle = gr; c.lineWidth = tr.w; c.beginPath(); c.moveTo(tr.x1, tr.y1); c.lineTo(tr.x2, tr.y2); c.stroke();
    }
    for (const r of rings) {
      const f = r.life / r.max, rr = r.r1 - (r.r1 - r.r0) * f;
      c.strokeStyle = `rgba(${r.c},${f * .8})`; c.lineWidth = 6 * f + 1; c.beginPath(); c.arc(r.x, r.y, rr, 0, 6.28); c.stroke();
    }
    c.globalCompositeOperation = 'source-over'; c.lineWidth = 1;

    // ---------------- Dunkelheit
    const lw = Math.ceil(cw / 2), lh = Math.ceil(ch / 2);
    if (light.width !== lw || light.height !== lh) { light.width = lw; light.height = lh; }
    const L = lctx, ls = s / 2;
    L.setTransform(1, 0, 0, 1, 0, 0);
    L.globalCompositeOperation = 'source-over';
    L.fillStyle = 'rgba(3,2,8,.86)'; L.fillRect(0, 0, lw, lh);
    L.globalCompositeOperation = 'destination-out';
    L.setTransform(ls, 0, 0, ls, -ox * ls, -oy * ls);
    const hole = (x, y, r, i) => {
      if (!vis(x, y, r)) return;
      const g = L.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, `rgba(0,0,0,${i})`); g.addColorStop(.6, `rgba(0,0,0,${i * .5})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      L.fillStyle = g; L.fillRect(x - r, y - r, r * 2, r * 2);
    };
    for (const sl of staticLights) hole(sl.x, sl.y, sl.r, sl.flick ? sl.i * (Math.sin(t * 23) > .7 ? .3 : 1) : sl.i);
    for (const p of st.players) {
      if (!p.on || p.s === 'dead') continue;
      hole(p.x, p.y, p.s === 'down' ? 110 : 170, .95);
      if (p.s === 'alive') { // Taschenlampe
        const r = 620, a = p.a;
        const g = L.createRadialGradient(p.x, p.y, 20, p.x, p.y, r);
        g.addColorStop(0, 'rgba(0,0,0,.95)'); g.addColorStop(.7, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,0)');
        L.fillStyle = g;
        for (const [wd, al] of [[.52, .35], [.4, .45], [.28, .6]]) {
          L.globalAlpha = al; L.beginPath(); L.moveTo(p.x, p.y); L.arc(p.x, p.y, r, a - wd, a + wd); L.closePath(); L.fill();
        }
        L.globalAlpha = 1;
      }
    }
    for (const fl of flashes) hole(fl.x, fl.y, fl.r * (.6 + .4 * fl.life / fl.max), Math.min(1, fl.life / fl.max + .2));
    for (const r of st.projs) if (r.kind === 'acid') hole(r.x, r.y, 70, .6);
    for (const u of st.turrets) hole(u.x, u.y, 90, .7);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.drawImage(light, 0, 0, lw, lh, 0, 0, cw, ch);
    // farbiges Leuchten
    c.setTransform(s, 0, 0, s, -ox * s, -oy * s);
    c.globalCompositeOperation = 'lighter';
    for (const fl of flashes) {
      if (!vis(fl.x, fl.y, fl.r)) continue;
      const f = fl.life / fl.max, r = fl.r * .7;
      const g = c.createRadialGradient(fl.x, fl.y, 0, fl.x, fl.y, r);
      g.addColorStop(0, `rgba(${fl.c},${.35 * f})`); g.addColorStop(1, `rgba(${fl.c},0)`);
      c.fillStyle = g; c.fillRect(fl.x - r, fl.y - r, r * 2, r * 2);
    }
    for (const sl of staticLights) {
      if (!vis(sl.x, sl.y, sl.r)) continue;
      const g = c.createRadialGradient(sl.x, sl.y, 0, sl.x, sl.y, sl.r * .8);
      g.addColorStop(0, 'rgba(255,200,120,.12)'); g.addColorStop(1, 'rgba(255,200,120,0)');
      c.fillStyle = g; c.fillRect(sl.x - sl.r, sl.y - sl.r, sl.r * 2, sl.r * 2);
    }
    c.globalCompositeOperation = 'source-over';

    // ---------------- Namen & Lebensbalken über der Dunkelheit
    c.textAlign = 'center'; c.font = 'bold 12px "Segoe UI", sans-serif';
    for (const p of st.players) {
      if (!p.on || p.s === 'dead' || !vis(p.x, p.y)) continue;
      const col = PCOL[p.id % PCOL.length];
      if (p.id !== st.me) {
        c.fillStyle = 'rgba(0,0,0,.7)'; c.fillText(p.n, p.x + 1, p.y - 31);
        c.fillStyle = col; c.fillText(p.n, p.x, p.y - 32);
      }
      c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(p.x - 18, p.y - 27, 36, 5);
      c.fillStyle = p.s === 'down' ? '#f5c542' : p.hp / p.mhp < .3 ? '#ff3a44' : '#4cd964';
      c.fillRect(p.x - 17, p.y - 26, 34 * (p.s === 'down' ? p.bl / 25 : p.hp / p.mhp), 3);
      if (p.s === 'down') { c.fillStyle = '#f5c542'; c.fillText(p.id === st.me ? 'HILFE!' : 'WIEDERBELEBEN!', p.x, p.y + 50); }
    }
    for (const tx of texts) {
      c.globalAlpha = Math.min(1, tx.life); c.font = 'bold 14px Impact, sans-serif';
      c.fillStyle = '#000'; c.fillText(tx.s, tx.x + 1, tx.y + 1); c.fillStyle = tx.c; c.fillText(tx.s, tx.x, tx.y);
    }
    c.globalAlpha = 1;
    // Fadenkreuz
    if (st.aim) {
      const { x, y } = st.aim; c.strokeStyle = 'rgba(255,90,98,.9)'; c.lineWidth = 2;
      c.beginPath(); c.arc(x, y, 9, 0, 6.28); c.moveTo(x - 15, y); c.lineTo(x - 5, y); c.moveTo(x + 5, y); c.lineTo(x + 15, y);
      c.moveTo(x, y - 15); c.lineTo(x, y - 5); c.moveTo(x, y + 5); c.lineTo(x, y + 15); c.stroke(); c.lineWidth = 1;
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    return { ox, oy };
  }

  function minimap(c, st) {
    const w = c.canvas.width, h = c.canvas.height;
    c.clearRect(0, 0, w, h);
    if (!mini) return;
    c.globalAlpha = .9; c.drawImage(mini, 0, 0, w, h); c.globalAlpha = 1;
    const kx = w / (MW * TS), ky = h / (MH * TS);
    c.fillStyle = '#ff2a35';
    for (const z of st.zombies) { const big = st.ztypes[z.t] === 'schlachter' || st.ztypes[z.t] === 'brocken'; c.fillRect(z.x * kx - (big ? 2 : 1), z.y * ky - (big ? 2 : 1), big ? 4 : 2, big ? 4 : 2); }
    for (const k of st.picks) { c.fillStyle = k.kind === 'med' ? '#fff' : k.kind === 'cash' ? '#4cd964' : '#f5c542'; c.fillRect(k.x * kx - 1, k.y * ky - 1, 2, 2); }
    for (const p of st.players) {
      if (!p.on || p.s === 'dead') continue;
      c.fillStyle = p.s === 'down' ? (Math.floor(st.t * 4) % 2 ? '#f5c542' : '#000') : PCOL[p.id % PCOL.length];
      circ(c, p.x * kx, p.y * ky, p.id === st.me ? 4 : 3); c.fill();
      if (p.id === st.me) { c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.stroke(); }
    }
    const vw = st.view.w * kx, vh = st.view.h * ky;
    c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1; c.strokeRect(st.cam.x * kx - vw / 2, st.cam.y * ky - vh / 2, vw, vh);
  }

  // ------------------------------------------------------------------ Lobby-Bilder
  function classPreview(cv, cls, wid, t) {
    const c = cv.getContext('2d'), w = cv.width, h = cv.height;
    c.clearRect(0, 0, w, h);
    const g = c.createRadialGradient(w / 2, h / 2, 5, w / 2, h / 2, h);
    g.addColorStop(0, 'rgba(120,20,20,.25)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    splatOn(c, w * .3, h * .7, 8, 'rgba(110,6,12,.6)', 5);
    c.save(); c.translate(w / 2, h / 2); c.scale(2.2, 2.2);
    drawPlayer(c, cls, wid, -4, 0, Math.sin(t * .8) * .35, { t, spin: 1 });
    c.restore();
  }
  function weaponIcon(cv, wid) {
    const c = cv.getContext('2d'), w = cv.width, h = cv.height;
    c.clearRect(0, 0, w, h);
    c.save(); c.translate(w / 2, h / 2);
    const k = Math.min(w / 120, h / 44);
    c.scale(k, k);
    const dark = '#1c1c1e', mid = '#3a3a3e', wood = '#6b4524';
    c.fillStyle = dark;
    const r = (x, y, ww, hh, col) => { c.fillStyle = col || dark; c.fillRect(x, y, ww, hh); };
    switch (wid) {
      case 'pistole': r(-20, -8, 34, 9); r(-16, 1, 10, 15, mid); r(-6, 1, 5, 6); break;
      case 'mp': r(-34, -7, 60, 10); r(26, -4, 10, 4); r(-10, 3, 8, 18, mid); r(4, 3, 7, 11); r(-46, -5, 14, 6, mid); break;
      case 'schrot': r(-56, -6, 40, 9, wood); r(-16, -7, 74, 7); r(-10, 0, 40, 5, wood); r(-26, 3, 8, 10, wood); break;
      case 'sturm': r(-54, -6, 24, 11, mid); r(-30, -7, 56, 11); r(26, -4, 30, 4); r(-6, 4, 9, 16, mid); r(-24, 4, 8, 12); r(-14, -12, 22, 5, mid); break;
      case 'flammen': r(-50, -10, 22, 20, '#8a2a10'); r(-28, -5, 60, 9, '#6b6b30'); r(32, -7, 14, 13, mid); r(-10, 4, 8, 14); c.fillStyle = '#ff9020'; c.fillRect(46, -3, 6, 5); break;
      case 'praezision': r(-60, -6, 30, 11, wood); r(-30, -6, 40, 9); r(10, -3, 52, 4); r(-24, -14, 34, 7, '#111'); r(-20, 3, 8, 12, wood); break;
      case 'werfer': r(-46, -6, 22, 10, mid); r(-24, -11, 54, 20, '#3b4a2a'); r(30, -9, 10, 16); r(-12, 9, 8, 14); break;
      case 'minigun': r(-40, -12, 30, 24, mid); for (let i = 0; i < 3; i++) r(-10, -9 + i * 7, 66, 4); r(-30, 12, 10, 10); r(52, -12, 6, 24, mid); break;
    }
    c.restore();
  }

  return {
    init, render, update, minimap, fx, clearDecals, classPreview, weaponIcon, drawZombie, drawPlayer, PCOL,
    get ready() { return !!ground; }, get size() { return { w: MW * TS, h: MH * TS, ts: TS }; }, solidTile: (tx, ty) => tx < 0 || ty < 0 || tx >= MW || ty >= MH || solid[ty][tx],
  };
})();
