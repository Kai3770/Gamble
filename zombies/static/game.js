'use strict';
/* Blutnacht – Client: Verbindung, Lobby, Eingabe, Vorhersage, HUD. */
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cv = $('game'), ctx = cv.getContext('2d');

let ws = null, INFO = null, PROFILE = null, LOBBY = null, MYID = null;
let phase = 'login', loggedIn = false;
let snaps = [], lastSnap = null, lastArrive = 0;
const local = { x: 0, y: 0, a: 0, tp: -1, ready: false };
const keys = {}; const mouse = { x: 0, y: 0, down: false };
let chatOpen = false, scoreOpen = false, specIdx = 0;
let camX = 0, camY = 0, camS = 1;
let lastHp = null, heartT = 0, lastFrame = performance.now(), gameT = 0;
let flameOn = false;

// ------------------------------------------------------------------ Verbindung
function connect() {
  ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws');
  ws.onopen = () => {
    const name = localStorage.getItem('bn_name'), token = localStorage.getItem('bn_token');
    if (loggedIn || (name && token)) send({ t: 'hello', name: name || $('nameIn').value, token: token || '' });
  };
  ws.onmessage = ev => { let m; try { m = JSON.parse(ev.data); } catch { return; } onMsg(m); };
  ws.onclose = () => { if (loggedIn) toast('Verbindung verloren – verbinde neu…'); setTimeout(connect, 1500); };
}
function send(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }

function onMsg(m) {
  switch (m.t) {
    case 'welcome':
      INFO = m; MYID = m.id; PROFILE = m.profile; loggedIn = true;
      localStorage.setItem('bn_name', m.profile.name); localStorage.setItem('bn_token', m.token);
      if (!D.ready) D.init(m.map);
      local.tp = -1;
      renderLobby();
      if (phase === 'login') setPhase('lobby');
      break;
    case 'error':
      if (!loggedIn) { $('loginErr').textContent = m.msg; localStorage.removeItem('bn_token'); }
      else toast(m.msg);
      break;
    case 'profile':
      PROFILE = m.profile; if (m.sfx) SFX.buy(); renderLobby(); break;
    case 'lobby':
      LOBBY = m;
      if (m.ph !== 'running') setPhase(m.ph);
      renderLobby();
      if (m.ph === 'over') renderOver();
      break;
    case 'chat': addLobbyChat(m.name, m.text); break;
    case 'snap': onSnap(m); break;
  }
}

function setPhase(p) {
  if (!loggedIn) p = 'login';
  if (p === phase) return;
  const prev = phase;
  phase = p;
  $('login').classList.toggle('show', p === 'login');
  $('lobby').classList.toggle('show', p === 'lobby');
  $('over').classList.toggle('show', p === 'over');
  $('hud').classList.toggle('hidden', p !== 'running');
  if (p === 'running' && prev !== 'running') { D.clearDecals(); snaps = []; local.tp = -1; $('feed').innerHTML = ''; }
  if (p !== 'running') { SFX.flame(false); flameOn = false; $('lowhp').classList.remove('on'); mouse.down = false; }
  if (p === 'over') SFX.down();
}

// ------------------------------------------------------------------ Login
$('nameIn').value = localStorage.getItem('bn_name') || '';
function doLogin() {
  const n = $('nameIn').value.trim();
  if (!n) { $('loginErr').textContent = 'Bitte einen Namen eingeben.'; return; }
  if (n !== localStorage.getItem('bn_name')) localStorage.removeItem('bn_token');
  localStorage.setItem('bn_name', n);
  SFX.unlock();
  send({ t: 'hello', name: n, token: localStorage.getItem('bn_token') || '' });
}
$('loginBtn').onclick = doLogin;
$('nameIn').onkeydown = e => { if (e.key === 'Enter') doLogin(); };

// ------------------------------------------------------------------ Lobby
let lobbyBuilt = false;
function buildLobbyStatic() {
  if (lobbyBuilt || !INFO) return;
  lobbyBuilt = true;
  const cl = $('classes'); cl.innerHTML = '';
  for (const [id, c] of Object.entries(INFO.classes)) {
    const d = document.createElement('div'); d.className = 'cls'; d.dataset.id = id;
    d.innerHTML = `<canvas width="220" height="110"></canvas><b>${esc(c.name)}</b><small>${esc(c.passive)}</small>
      <small class="ab"><b style="font-size:11px">Q: ${esc(c.ability)}</b> – ${esc(c.adesc)}</small><small>${c.hp} Leben · ${c.cd} s Abklingzeit</small>`;
    d.onclick = () => { SFX.click(); send({ t: 'setup', cls: id }); };
    cl.appendChild(d);
  }
}
function lobbyPreviewLoop() {
  if (phase === 'lobby' && INFO && PROFILE) {
    const t = performance.now() / 1000;
    document.querySelectorAll('.cls').forEach(d => D.classPreview(d.querySelector('canvas'), d.dataset.id, PROFILE.primary, t));
  }
  setTimeout(lobbyPreviewLoop, 50);
}
lobbyPreviewLoop();

function renderLobby() {
  if (!INFO || !PROFILE) return;
  buildLobbyStatic();
  const P = PROFILE;
  $('meLvl').textContent = P.level; $('meName').textContent = P.name;
  $('xpFill').style.width = Math.min(100, (P.xp - P.cur) / Math.max(1, P.next - P.cur) * 100) + '%';
  $('xpText').textContent = `${P.xp - P.cur} / ${P.next - P.cur} XP bis Level ${P.level + 1} · Beste Welle ${P.best_wave} · ${P.kills} Kills`;
  $('meCash').textContent = P.cash.toLocaleString('de-DE') + ' $';
  document.querySelectorAll('.cls').forEach(d => d.classList.toggle('on', d.dataset.id === P.cls));
  // Waffenkammer
  const ar = $('armory');
  const maxDmg = 200, W = INFO.weapons;
  ar.innerHTML = '';
  for (const [id, w] of Object.entries(W)) {
    const owned = P.owned.includes(id), up = P.upg[id] || 0, locked = !owned && P.level < w.lvl;
    const d = document.createElement('div');
    d.className = 'wpn' + (P.primary === id ? ' equipped' : '') + (locked ? ' locked' : '');
    const dps = w.dmg * w.pellets * w.rate;
    const bar = (v, m) => `<i><b style="width:${Math.min(100, v / m * 100)}%"></b></i>`;
    let stars = ''; for (let i = 0; i < INFO.max_upg; i++) stars += i < up ? '★' : '<em>★</em>';
    let acts = '';
    if (owned) {
      if (id === 'pistole') acts += `<small class="hint">Immer dabei</small>`;
      else acts += P.primary === id ? `<span class="hint">Ausgerüstet</span>` : `<button class="btn small" data-eq="${id}">Ausrüsten</button>`;
      if (up < INFO.max_upg) acts += `<button class="btn small gold" data-up="${id}" ${P.cash < w.upg_costs[up] ? 'disabled' : ''}>⬆ ${w.upg_costs[up]} $</button>`;
    } else if (locked) acts = `<span class="hint">🔒 Ab Level ${w.lvl}</span>`;
    else acts = `<button class="btn small green" data-buy="${id}" ${P.cash < w.price ? 'disabled' : ''}>Kaufen ${w.price.toLocaleString('de-DE')} $</button>`;
    d.innerHTML = `<canvas width="220" height="80"></canvas>
      <div class="nm"><b>${esc(w.name)}</b><small>${owned ? '<span class="stars">' + stars + '</span>' : 'Level ' + w.lvl}</small></div>
      <div class="stats">Schaden ${bar(w.dmg * w.pellets * (1 + .12 * up), maxDmg)}Tempo ${bar(w.rate, 22)}Magazin ${bar(w.mag, 220)}DPS ${bar(dps, 450)}</div>
      <div class="acts">${acts}</div>`;
    D.weaponIcon(d.querySelector('canvas'), id);
    ar.appendChild(d);
  }
  ar.querySelectorAll('[data-eq]').forEach(b => b.onclick = () => { SFX.click(); send({ t: 'setup', primary: b.dataset.eq }); });
  ar.querySelectorAll('[data-up]').forEach(b => b.onclick = () => send({ t: 'upgrade', w: b.dataset.up }));
  ar.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => send({ t: 'buy', w: b.dataset.buy }));
  // Team
  if (LOBBY) {
    const ul = $('lobbyTeam'); ul.innerHTML = '';
    for (const p of LOBBY.players) {
      const c = INFO.classes[p.cls];
      const li = document.createElement('li');
      li.innerHTML = `<span class="dot" style="background:${c.color}"></span><b>${esc(p.name)}</b><small class="hint">Lv ${p.level} · ${esc(c.name)} · ${esc(INFO.weapons[p.primary]?.name || '')}</small>
        <span class="rdy ${p.ready ? 'ok' : ''}">${p.ready ? '✔ BEREIT' : 'wartet'}</span>`;
      ul.appendChild(li);
      if (p.name === P.name) local.ready = p.ready;
    }
    $('teamCount').textContent = `(${LOBBY.players.length}/8)`;
    $('readyBtn').textContent = local.ready ? 'Doch nicht' : 'Bereit';
    $('readyBtn').className = 'btn big ' + (local.ready ? '' : 'green');
    const r = LOBBY.results, rb = $('results');
    if (r && LOBBY.ph === 'lobby') { rb.classList.remove('hidden'); rb.innerHTML = `<h3>Letzte Nacht: Welle ${r.wave}</h3>` + resultTable(r); }
    else rb.classList.add('hidden');
  }
}
function resultTable(r) {
  let h = `<table class="rtable"><tr><th>Name</th><th>Kills</th><th>Schaden</th><th>Rettungen</th><th>XP</th><th>$</th></tr>`;
  for (const p of r.players)
    h += `<tr><td>${esc(p.name)} ${p.levelup ? `<span class="levelup">▲ Lv ${p.level}</span>` : ''}</td><td class="n">${p.kills}</td><td class="n">${p.dmg.toLocaleString('de-DE')}</td>
      <td class="n">${p.revives}</td><td class="n">+${p.xp}</td><td class="n">+${p.cash}</td></tr>`;
  return h + '</table>';
}
function renderOver() {
  const r = LOBBY.results;
  if (!r) return;
  const m = Math.floor(r.time / 60), s = r.time % 60;
  $('overReason').innerHTML = `${esc(r.reason)}<br>Ihr habt <b style="color:#ff5a62">${r.wave} ${r.wave === 1 ? 'Welle' : 'Wellen'}</b> in ${m}:${String(s).padStart(2, '0')} min überlebt.`;
  $('overTable').innerHTML = resultTable(r);

}
$('readyBtn').onclick = () => { SFX.unlock(); SFX.click(); send({ t: 'setup', ready: !local.ready }); };
$('startBtn').onclick = () => { SFX.unlock(); SFX.click(); send({ t: 'start' }); };
$('lobbyChatIn').onkeydown = e => { if (e.key === 'Enter' && e.target.value.trim()) { send({ t: 'chat', text: e.target.value }); e.target.value = ''; } };
function addLobbyChat(n, t) {
  const d = document.createElement('div'); d.innerHTML = `<b>${esc(n)}:</b> ${esc(t)}`;
  const box = $('lobbyChat'); box.appendChild(d); box.scrollTop = 1e9;
  while (box.children.length > 60) box.firstChild.remove();
}

// ------------------------------------------------------------------ Snapshots
function onSnap(m) {
  if (phase !== 'running') setPhase('running');
  m.pi = {}; for (const p of m.p) m.pi[p.id] = p;
  snaps.push(m); if (snaps.length > 12) snaps.shift();
  lastSnap = m; lastArrive = performance.now();
  const me = m.pi[MYID];
  if (me && me.tp !== local.tp) { local.tp = me.tp; local.x = me.x; local.y = me.y; }
  for (const e of m.ev) onEvent(e, m);
}

function meP() { return lastSnap && lastSnap.pi[MYID]; }

function onEvent(e, m) {
  const me = meP();
  switch (e.e) {
    case 'shot': {
      const p = m.pi[e.p], a = e.to.length ? Math.atan2(e.to[0][1] - e.y, e.to[0][0] - e.x) : (p ? p.a : 0);
      D.fx.shot(e.x, e.y, e.to, e.w, a);
      SFX.shot(e.w, e.x, e.y);
      if (e.p === MYID && e.w !== 'turm') D.fx.shake(e.w === 'schrot' ? 4 : e.w === 'praezision' ? 5 : 1.2);
      break;
    }
    case 'blood': D.fx.blood(e.x, e.y, e.a, e.n, e.g); SFX.hit(e.x, e.y); break;
    case 'gib': D.fx.gib(e.x, e.y, e.t, e.a, Math.floor(Math.random() * 1000)); SFX.splat(e.x, e.y, e.t === 'brocken' || e.t === 'schlachter'); break;
    case 'boom':
      D.fx.boom(e.x, e.y, e.r, e.k);
      if (e.k === 'acid') SFX.acid(e.x, e.y); else SFX.boom(e.x, e.y, e.k !== 'small');
      break;
    case 'bite': D.fx.blood(e.x, e.y, e.a, 3, false); SFX.bite(e.x, e.y); break;
    case 'hurt':
      if (e.p === MYID) { const v = $('vignette'); v.classList.add('hit'); requestAnimationFrame(() => requestAnimationFrame(() => v.classList.remove('hit'))); SFX.hurt(); D.fx.shake(5); }
      break;
    case 'spit': SFX.spit(e.x, e.y); break;
    case 'splash': D.fx.splash(e.x, e.y); SFX.acid(e.x, e.y); break;
    case 'roar': SFX.roar(e.x, e.y); D.fx.shake(8); feed('Der Schlachter stürmt los!', 'bad'); break;
    case 'groan': SFX.groan(e.x, e.y, e.t === 'brocken' || e.t === 'schlachter'); break;
    case 'down':
      feed(`${e.name} ist gefallen!`, 'bad');
      if (e.p === MYID) SFX.down();
      D.fx.blood(e.x, e.y, Math.random() * 6.28, 8, false);
      break;
    case 'dead': feed(`☠ ${e.name} ist verblutet`, 'bad'); break;
    case 'revive': feed(`✚ ${e.by} hat ${e.name} gerettet`, 'good'); if (e.p === MYID) SFX.cleared(); break;
    case 'pick':
      if (e.p === MYID) { SFX.pick(e.k); D.fx.text(e.x, e.y - 10, e.k === 'med' ? '+40 Leben' : e.k === 'cash' ? '+80 $' : '+Munition', e.k === 'cash' ? '#4cd964' : e.k === 'med' ? '#ff8a8f' : '#f5c542'); }
      break;
    case 'ability': {
      const p = m.pi[e.p];
      const col = { sturm: '255,90,60', panzer: '140,190,255', sani: '90,255,130', technik: '255,170,40' }[e.c];
      D.fx.ring(e.x, e.y, e.c === 'panzer' ? 175 : e.c === 'sani' ? 330 : 80, col, e.c === 'sani' ? .9 : .5);
      if (e.c === 'panzer') D.fx.shake(10);
      if (e.p === MYID || (me && Math.hypot(e.x - me.x, e.y - me.y) < 900)) SFX.ability(e.c);
      if (p && e.p !== MYID) feed(`${p.n}: ${INFO.classes[e.c].ability}!`, '');
      break;
    }
    case 'throw': if (e.p === MYID) SFX.throwG(); break;
    case 'reload': if (e.p === MYID) SFX.reload(); break;
    case 'wave':
      banner(e.boss ? 'DER SCHLACHTER' : `WELLE ${e.n}`, e.boss ? `Welle ${e.n} – er hat Hunger.` : 'Sie kommen…');
      SFX.wave(e.boss); break;
    case 'cleared': banner('ÜBERLEBT', `Welle ${e.n} geschafft · +${e.bonus} XP · +${Math.floor(e.bonus / 2)} $`); SFX.cleared(); break;
    case 'kill': { const p = m.pi[e.p]; if (p) feed(`${p.n} hat ${INFO.zombies[e.t].name} zerlegt`, 'gold'); break; }
    case 'msg': feed(e.text, ''); break;
    case 'chat': { const d = document.createElement('div'); d.innerHTML = `<b>${esc(e.name)}:</b> ${esc(e.text)}`; $('chatLog').appendChild(d);
      setTimeout(() => d.remove(), 9000); addLobbyChat(e.name, e.text); break; }
  }
}

function feed(text, cls) {
  const d = document.createElement('div'); d.textContent = text; if (cls) d.className = cls;
  const f = $('feed'); f.appendChild(d); while (f.children.length > 7) f.firstChild.remove();
  setTimeout(() => d.remove(), 7000);
}
function toast(text) {
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = text; $('toasts').appendChild(d);
  setTimeout(() => d.remove(), 3500);
}
function banner(text, sub) {
  const b = $('banner'); b.textContent = text; b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
  $('subBanner').textContent = sub || ''; clearTimeout(banner.t); banner.t = setTimeout(() => $('subBanner').textContent = '', 3200);
}

// ------------------------------------------------------------------ Interpolation
function lerpA(a, b, t) { let d = b - a; while (d > Math.PI) d -= 6.2832; while (d < -Math.PI) d += 6.2832; return a + d * t; }
function interp() {
  if (!lastSnap) return null;
  const tickMs = 1000 / (INFO ? INFO.tick : 30);
  const rt = lastSnap.tick + Math.min(1.5, (performance.now() - lastArrive) / tickMs) - 2.2;
  let s0 = snaps[0], s1 = snaps[snaps.length - 1];
  for (let i = snaps.length - 1; i > 0; i--) if (snaps[i - 1].tick <= rt) { s0 = snaps[i - 1]; s1 = snaps[i]; break; }
  const f = s1.tick === s0.tick ? 1 : Math.max(0, Math.min(1, (rt - s0.tick) / (s1.tick - s0.tick)));
  const zm = new Map(); for (const z of s0.z) zm.set(z[0], z);
  const zombies = s1.z.map(z => {
    const o = zm.get(z[0]);
    return o ? { id: z[0], t: z[1], x: o[2] + (z[2] - o[2]) * f, y: o[3] + (z[3] - o[3]) * f, a: lerpA(o[4], z[4], f), hp: z[5], f: z[6] }
      : { id: z[0], t: z[1], x: z[2], y: z[3], a: z[4], hp: z[5], f: z[6] };
  });
  const players = lastSnap.p.map(p => {
    const q = Object.assign({}, p);
    if (p.id === MYID) { if (p.s !== 'dead') { q.x = local.x; q.y = local.y; } if (p.s === 'alive') q.a = local.a; return q; }
    const a0 = s0.pi[p.id], a1 = s1.pi[p.id];
    if (a0 && a1) { q.x = a0.x + (a1.x - a0.x) * f; q.y = a0.y + (a1.y - a0.y) * f; q.a = lerpA(a0.a, a1.a, f); }
    return q;
  });
  const pm = new Map(); for (const r of s0.pr) pm.set(r[0], r);
  const projs = s1.pr.map(r => { const o = pm.get(r[0]); return { id: r[0], kind: r[1], x: o ? o[2] + (r[2] - o[2]) * f : r[2], y: o ? o[3] + (r[3] - o[3]) * f : r[3] }; });
  const picks = lastSnap.pk.map(k => ({ id: k[0], kind: k[1], x: k[2], y: k[3], left: k[4] }));
  const turrets = s1.tu.map(u => ({ id: u[0], x: u[1], y: u[2], a: u[3], hp: u[4], left: u[5], owner: u[6] }));
  return { zombies, players, projs, picks, turrets };
}

// ------------------------------------------------------------------ Bewegung (wie Server)
function collide(x, y, r) {
  const TS = INFO.map.ts;
  for (let k = 0; k < 2; k++)
    for (let ty = Math.floor((y - r) / TS); ty <= Math.floor((y + r) / TS); ty++)
      for (let tx = Math.floor((x - r) / TS); tx <= Math.floor((x + r) / TS); tx++) {
        if (!D.solidTile(tx, ty)) continue;
        const cx = Math.min(Math.max(x, tx * TS), tx * TS + TS), cy = Math.min(Math.max(y, ty * TS), ty * TS + TS);
        const dx = x - cx, dy = y - cy, d2 = dx * dx + dy * dy;
        if (d2 < r * r) {
          if (d2 < 1e-6) { y = ty * TS - r; continue; }
          const d = Math.sqrt(d2), push = r - d; x += dx / d * push; y += dy / d * push;
        }
      }
  return [x, y];
}
function moveLocal(dt, me) {
  if (!me || me.s === 'dead' || chatOpen) return;
  let mx = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  let my = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
  if (!mx && !my) return;
  const l = Math.hypot(mx, my); mx /= l; my /= l;
  let sp;
  if (me.s === 'down') sp = 40;
  else {
    sp = INFO.classes[me.c].speed;
    if (me.c === 'sturm' && me.bf > 0) sp *= 1.25;
    if (me.w === 'minigun' && mouse.down) sp *= .55;
    if (me.w === 'flammen' && mouse.down) sp *= .85;
  }
  dt = Math.min(dt, .05);
  // in zwei Schritten gegen Tunneln
  for (let i = 0; i < 2; i++) [local.x, local.y] = collide(local.x + mx * sp * dt / 2, local.y + my * sp * dt / 2, 16);
}

// ------------------------------------------------------------------ Eingabe
function worldMouse() { return { x: camX + (mouse.x - cv.width / 2) / camS, y: camY + (mouse.y - cv.height / 2) / camS }; }
addEventListener('mousemove', e => { mouse.x = e.clientX; mouse.y = e.clientY; });
cv.addEventListener('mousedown', e => { SFX.unlock(); if (e.button === 0) mouse.down = true; });
addEventListener('mouseup', e => { if (e.button === 0) mouse.down = false; });
addEventListener('blur', () => { mouse.down = false; for (const k in keys) keys[k] = false; });
cv.addEventListener('contextmenu', e => e.preventDefault());
cv.addEventListener('wheel', e => { if (phase !== 'running') return; const me = meP(); if (!me || me.lo.length < 2) return; send({ t: 'act', k: 'switch', i: (me.lo.indexOf(me.w) + 1) % me.lo.length }); });
addEventListener('keydown', e => {
  if (phase !== 'running') return;
  if (chatOpen) {
    if (e.key === 'Enter') { const v = $('chatIn').value.trim(); if (v) send({ t: 'chat', text: v }); closeChat(); }
    else if (e.key === 'Escape') closeChat();
    return;
  }
  if (e.code === 'Tab') { e.preventDefault(); scoreOpen = true; $('scoreboard').classList.remove('hidden'); return; }
  if (e.key === 'Enter') { chatOpen = true; for (const k in keys) keys[k] = false; mouse.down = false; $('chatIn').classList.remove('hidden'); $('chatIn').focus(); e.preventDefault(); return; }
  if (e.code === 'Space') e.preventDefault();
  if (e.repeat) { keys[e.code] = true; return; }
  keys[e.code] = true;
  const me = meP();
  if (e.code === 'KeyR') send({ t: 'act', k: 'reload' });
  else if (e.code === 'KeyQ' || e.code === 'Space') {
    if (me && me.s === 'dead') specIdx++; else send({ t: 'act', k: 'ability' });
  }
  else if (e.code === 'KeyG') { const w = worldMouse(); send({ t: 'act', k: 'gren', x: w.x, y: w.y }); }
  else if (e.code === 'Digit1') send({ t: 'act', k: 'switch', i: 0 });
  else if (e.code === 'Digit2') send({ t: 'act', k: 'switch', i: 1 });
  else if (e.code === 'KeyM') { $('muteBtn').click(); }
});
addEventListener('keyup', e => {
  keys[e.code] = false;
  if (e.code === 'Tab') { scoreOpen = false; $('scoreboard').classList.add('hidden'); }
});
function closeChat() { chatOpen = false; $('chatIn').value = ''; $('chatIn').classList.add('hidden'); $('chatIn').blur(); }
$('muteBtn').onclick = () => { const on = SFX.toggle(); $('muteBtn').textContent = on ? '🔊' : '🔇'; if (!on) SFX.flame(false); };
$('muteBtn').textContent = SFX.on ? '🔊' : '🔇';

setInterval(() => {
  if (phase !== 'running' || !lastSnap) return;
  const me = meP(); if (!me) return;
  send({ t: 'in', x: +local.x.toFixed(1), y: +local.y.toFixed(1), a: +local.a.toFixed(3), f: mouse.down && !chatOpen && me.s === 'alive' ? 1 : 0, tp: local.tp });
}, 33);

// ------------------------------------------------------------------ HUD
const hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }
function setHTML(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).innerHTML = v; } }
function updateHud(me, players) {
  const S = lastSnap;
  setText('waveNo', S.wave);
  setText('zLeft', S.ws === 'break' ? `Pause ${Math.ceil(S.brk)} s` : S.left);
  // Team
  let th = '';
  for (const p of S.p) {
    const col = D.PCOL[p.id % D.PCOL.length];
    const w = p.s === 'down' ? p.bl / 25 * 100 : p.s === 'dead' ? 0 : p.hp / p.mhp * 100;
    th += `<div class="tm ${p.on ? p.s : 'off'}"><span class="dot" style="background:${col}"></span><span>${esc(p.n)}${p.s === 'down' ? ' ⚠' : p.s === 'dead' ? ' ☠' : ''}</span><div class="bar"><div style="width:${w.toFixed(0)}%"></div></div></div>`;
  }
  setHTML('team', th);
  if (!me) return;
  const hpPct = me.s === 'alive' ? me.hp / me.mhp * 100 : 0;
  $('hpFill').style.width = hpPct + '%';
  if (lastHp === null || hpPct > lastHp) $('hpGhost').style.width = hpPct + '%';
  else if (hpPct < lastHp) setTimeout(() => $('hpGhost').style.width = hpPct + '%', 0);
  lastHp = hpPct;
  setText('hpText', `${me.hp} / ${me.mhp}`);
  const low = me.s === 'alive' && me.hp / me.mhp < .3;
  $('lowhp').classList.toggle('on', low);
  if (low && gameT - heartT > 1) { heartT = gameT; SFX.heart(); }
  const C = INFO.classes[me.c];
  setText('abilName', C.ability);
  setText('abilState', me.ab > 0 ? `bereit in ${Math.ceil(me.ab)} s` : (me.bf > 0 ? `aktiv ${Math.ceil(me.bf)} s` : 'BEREIT – Q drücken'));
  $('abilCd').style.height = (me.ab / C.cd * 100) + '%';
  $('abilIcon').classList.toggle('ready', me.ab <= 0 && me.s === 'alive');
  setText('gren', '💣'.repeat(me.g) || '–');
  const W = INFO.weapons[me.w];
  const up = PROFILE && PROFILE.upg[me.w] ? ' ' + '★'.repeat(PROFILE.upg[me.w]) : '';
  setText('wName', W.name + up);
  setText('ammoMag', me.am);
  $('ammoMag').classList.toggle('low', me.am <= me.cap * .25);
  setText('ammoRes', me.res < 0 ? '/ ∞' : '/ ' + me.res);
  $('reloadFill').style.width = me.rl > 0 ? ((1 - me.rl / me.rlt) * 100) + '%' : '0%';
  setHTML('slots', me.lo.map((w, i) => `<div class="${w === me.w ? 'on' : ''}">${i + 1} ${esc(INFO.weapons[w].name)}</div>`).join(''));
  // Gefallen / tot
  $('downBox').classList.toggle('hidden', me.s !== 'down');
  if (me.s === 'down') {
    setText('downText', me.rv > 0 ? 'Du wirst wiederbelebt…' : `Noch ${Math.ceil(me.bl)} s – kriech zu deinem Team!`);
    $('downFill').style.width = Math.min(100, me.rv / 2.5 * 100) + '%';
  }
  const sp = $('spectate');
  if (me.s === 'dead') {
    const alive = players.filter(p => p.s !== 'dead' && p.on && p.id !== MYID);
    const t = alive.length ? alive[specIdx % alive.length] : null;
    sp.classList.remove('hidden');
    setText('spectate', `☠ Du bist tot. Zurück zur nächsten Welle.${t ? ' Zuschauen: ' + t.n + ' (Leertaste wechselt)' : ''}`);
  } else sp.classList.add('hidden');
  if (scoreOpen) {
    let h = `<table class="rtable"><tr><th>Name</th><th>Klasse</th><th>Kills</th><th>Schaden</th><th>XP</th><th>$</th></tr>`;
    for (const p of [...S.p].sort((a, b) => b.k - a.k))
      h += `<tr><td style="color:${D.PCOL[p.id % D.PCOL.length]}">${esc(p.n)}</td><td>${esc(INFO.classes[p.c].name)}</td><td class="n">${p.k}</td><td class="n">${p.dmg}</td><td class="n">${p.xp}</td><td class="n">${p.$}</td></tr>`;
    setHTML('scoreboard', `<h3 style="margin:0 0 8px;font-family:Impact">Welle ${S.wave}</h3>` + h + '</table>');
  }
}

// ------------------------------------------------------------------ Hauptschleife
function resize() { cv.width = innerWidth; cv.height = innerHeight; }
addEventListener('resize', resize); resize();

function frame() {
  const now = performance.now(), dt = Math.min(.1, (now - lastFrame) / 1000);
  lastFrame = now; gameT += dt;
  if ((phase === 'running' || phase === 'over') && D.ready && lastSnap) {
    const me = meP();
    if (phase === 'running') {
      moveLocal(dt, me);
      if (me && me.s === 'alive') {
        const wm = worldMouse();
        local.a = Math.atan2(wm.y - local.y, wm.x - local.x);
      }
    }
    const st = interp();
    camS = Math.max(.6, Math.min(1.35, Math.min(cv.height / 950, cv.width / 1500)));
    let fx = local.x, fy = local.y;
    if (me && me.s === 'dead') {
      const alive = st.players.filter(p => p.s !== 'dead' && p.on && p.id !== MYID);
      const t = alive.length ? alive[specIdx % alive.length] : null;
      if (t) { fx = t.x; fy = t.y; } else if (me) { fx = me.x; fy = me.y; }
    }
    const look = me && me.s === 'alive' ? .22 : 0;
    const tx = fx + (mouse.x - cv.width / 2) / camS * look, ty = fy + (mouse.y - cv.height / 2) / camS * look;
    camX += (tx - camX) * Math.min(1, dt * 10); camY += (ty - camY) * Math.min(1, dt * 10);
    if (Math.hypot(tx - camX, ty - camY) > 900) { camX = tx; camY = ty; }
    SFX.setListener(fx, fy);
    const wantFlame = st.players.some(p => p.s === 'alive' && p.w === 'flammen' && p.f && Math.hypot(p.x - fx, p.y - fy) < 900);
    if (wantFlame !== flameOn) { flameOn = wantFlame; SFX.flame(wantFlame); }
    D.update(dt, gameT);
    D.render(ctx, { cam: { x: camX, y: camY, s: camS }, me: MYID, t: gameT, ztypes: INFO.ztypes,
      aim: me && me.s === 'alive' && !chatOpen ? worldMouse() : null, ...st });
    D.minimap($('minimap').getContext('2d'), { ...st, ztypes: INFO.ztypes, me: MYID, t: gameT, cam: { x: camX, y: camY }, view: { w: cv.width / camS, h: cv.height / camS } });
    updateHud(me, st.players);
  } else if (phase !== 'running') {
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#050404'; ctx.fillRect(0, 0, cv.width, cv.height);
  }
  if (phase === 'over' && LOBBY) renderOverLeft();
  requestAnimationFrame(frame);
}
function renderOverLeft() { setText('overLeft', `Zurück zur Lobby in ${Math.max(0, Math.ceil(LOBBY.over_left))} s…`); }
requestAnimationFrame(frame);
connect();
