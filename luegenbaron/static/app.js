'use strict';
/* =========================================================== Grundlagen */
const $ = id => document.getElementById(id);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const AVATARS = ['🤠', '🦹', '🧔', '👩‍🦰', '🕵️', '🧙', '👨‍🌾', '🧛', '🥷', '👳', '🤡', '🧝'];
const SUIT = {
  stern: { icon: '⭐', name: 'Stern', pl: 'Sterne' },
  mond: { icon: '🌙', name: 'Mond', pl: 'Monde' },
  sonne: { icon: '☀️', name: 'Sonne', pl: 'Sonnen' },
  joker: { icon: '🃏', name: 'Joker', pl: 'Joker' },
};
let me = localStorage.getItem('lb_name') || '';
let token = localStorage.getItem('lb_token') || '';
let myAvatar = localStorage.getItem('lb_avatar') || AVATARS[0];
let soundOn = localStorage.getItem('lb_sound') !== '0';
let S = null;
let lastLog = 0, lastPlayId = 0, lastRevealKey = '', lastShotKey = '', lastRound = -1, lastTable = '', lastTurn = null;
let selected = new Set();
let turnDeadline = 0, turnTotal = 30;
let pendingFly = 0;
let gunBusy = false;
let joined = false;
let rejoining = false;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function toast(msg) {
  const t = el('div', 'toast', msg);
  $('toasts').append(t);
  setTimeout(() => t.remove(), 3500);
}
async function post(path, body) {
  try {
    const r = await fetch(path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ name: me, token }, body)),
    });
    const j = await r.json();
    if (!r.ok) {
      if (j.error === 'Bitte neu beitreten.') { joined = false; $('join').classList.add('show'); }
      toast(j.error || 'Fehler');
      return null;
    }
    return j;
  } catch (e) { toast('Saloon nicht erreichbar'); return null; }
}
const act = (action, extra) => post('/api/action', Object.assign({ action }, extra || {}));

/* =========================================================== Sound (WebAudio, ohne Dateien) */
let AC = null;
function ac() {
  if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
  if (AC.state === 'suspended') AC.resume();
  return AC;
}
function noise(dur, gain, freq, type = 'lowpass') {
  if (!soundOn) return;
  const a = ac(), len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource(); src.buffer = buf;
  const f = a.createBiquadFilter(); f.type = type; f.frequency.value = freq;
  const g = a.createGain();
  g.gain.setValueAtTime(gain, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur);
  src.connect(f).connect(g).connect(a.destination);
  src.start();
}
function tone(freq, dur, type = 'sine', gain = .2, slide) {
  if (!soundOn) return;
  const a = ac(), o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, a.currentTime);
  if (slide) o.frequency.exponentialRampToValueAtTime(slide, a.currentTime + dur);
  g.gain.setValueAtTime(gain, a.currentTime);
  g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + dur);
  o.connect(g).connect(a.destination);
  o.start(); o.stop(a.currentTime + dur);
}
const SFX = {
  card: () => noise(.07, .25, 2500, 'highpass'),
  tick: () => tone(2600, .015, 'square', .06),
  cock: () => { tone(420, .04, 'square', .3); setTimeout(() => tone(260, .06, 'square', .25), 80); },
  click: () => { tone(1700, .02, 'square', .35); setTimeout(() => tone(700, .05, 'square', .2), 25); },
  bang: () => { noise(1.2, 1.2, 1200); tone(90, .6, 'sine', .9, 30); setTimeout(() => noise(1.5, .25, 400), 120); },
  stamp: () => { noise(.18, .7, 600); tone(110, .2, 'square', .3, 60); },
  turn: () => { tone(660, .12, 'sine', .15); setTimeout(() => tone(990, .18, 'sine', .15), 130); },
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => tone(f, .3, 'triangle', .2), i * 140)),
  gasp: () => tone(300, .5, 'sawtooth', .05, 180),
  heart: () => { tone(55, .16, 'sine', .9, 40); setTimeout(() => tone(50, .2, 'sine', .7, 35), 190); },
};

/* =========================================================== Karten */
function cardFace(s) {
  const c = el('div', 'card ' + s);
  c.innerHTML = cardSVG(s);   // eigene SVG-Grafik aus art.js
  return c;
}
function cardBack() {
  const c = el('div', 'cb');
  c.innerHTML = cardBackSVG();
  return c;
}
function setPortrait(node, av, mood) {
  const key = av + mood;
  if (node.dataset.key === key) return;
  node.dataset.key = key;
  node.innerHTML = portrait(av, mood);
}

/* =========================================================== Sitzplätze */
function seatOrder(players) {
  const names = players.map(p => p.name);
  const i = names.indexOf(me);
  if (i < 0) return players;
  return players.slice(i).concat(players.slice(0, i));
}
function seatEl(name) { return document.querySelector(`.seat[data-name="${CSS.escape(name)}"]`); }

function renderSeats(s) {
  const wrap = $('seats');
  const players = seatOrder(s.players);
  const keep = new Set(players.map(p => p.name));
  [...wrap.children].forEach(c => { if (!keep.has(c.dataset.name)) c.remove(); });
  const n = players.length;
  players.forEach((p, i) => {
    let st = seatEl(p.name);
    if (!st) {
      st = el('div', 'seat');
      st.dataset.name = p.name;
      const ring = el('div', 'av-ring');
      const avEl = el('div', 'av');
      avEl.style.setProperty('--blink', (Math.random() * 4).toFixed(2) + 's');
      ring.append(avEl);
      const info = el('div', 'info');
      info.append(el('div', 'mini-cards'), el('div', 'dots'));
      st.append(ring, el('div', 'nm'), info);
      wrap.append(st);
    }
    const ang = (90 + i * 360 / n) * Math.PI / 180;
    st.style.left = (50 + 45 * Math.cos(ang)) + '%';
    st.style.top = (48 + 36 * Math.sin(ang)) + '%';
    const scared = s.reveal && s.reveal.loser === p.name && revealShown && p.alive;
    const mood = !p.alive ? 'dead' : scared ? 'scared' : (s.phase === 'over' && s.winner === p.name) ? 'happy' : 'neutral';
    setPortrait(st.querySelector('.av'), p.avatar, mood);
    st.title = (CHARACTERS[p.avatar] || {}).title || '';
    st.querySelector('.nm').textContent = p.name + (p.wins ? ` · ${p.wins}🏆` : '');
    st.classList.toggle('me', p.name === me);
    st.classList.toggle('dead', !p.alive);
    st.classList.toggle('offline', !p.online);
    st.classList.toggle('turn', s.phase === 'playing' && s.turn === p.name);
    const mc = st.querySelector('.mini-cards');
    if (mc.children.length !== p.cards) { mc.innerHTML = ''; for (let k = 0; k < p.cards; k++) mc.append(el('i')); }
    const dots = st.querySelector('.dots');
    dots.innerHTML = '';
    for (let k = 0; k < 6; k++) dots.append(el('i', k < p.pulls ? 'used' : ''));
    dots.title = `${p.pulls}/6 Kammern verbraucht – nächste Chance auf die Kugel: 1/${6 - p.pulls}`;
    if (s.turn !== p.name) st.querySelector('.av-ring').style.setProperty('--p', 0);
    const tag = st.querySelector('.loser-tag');
    const isLoser = s.reveal && s.reveal.loser === p.name && revealShown;
    if (isLoser && !tag) st.prepend(el('div', 'loser-tag', '🔫 muss ziehen'));
    if (!isLoser && tag) tag.remove();
  });
}

/* =========================================================== Stapel & Flugkarten */
function renderPile(count) {
  const pile = $('pile');
  const want = Math.max(0, count - pendingFly);
  while (pile.children.length > want) pile.lastChild.remove();
  while (pile.children.length < want) addPileCard();
}
function addPileCard() {
  const c = cardBack();
  const k = $('pile').children.length;
  c.style.transform = `translate(${(Math.random() - .5) * 40}px, ${(Math.random() - .5) * 26}px) rotate(${(Math.random() - .5) * 70}deg)`;
  c.style.zIndex = k;
  $('pile').append(c);
}
function flyCards(fromName, n) {
  const seat = seatEl(fromName), pile = $('pile');
  if (!seat) return;
  const a = seat.getBoundingClientRect(), b = pile.getBoundingClientRect();
  for (let i = 0; i < n; i++) {
    pendingFly++;
    const c = cardBack();
    c.classList.add('flying');
    c.style.left = (a.left + a.width / 2 - 30) + 'px';
    c.style.top = (a.top + a.height / 2 - 42) + 'px';
    document.body.append(c);
    const dx = b.left - (a.left + a.width / 2) + (Math.random() - .5) * 30;
    const dy = b.top - (a.top + a.height / 2) + (Math.random() - .5) * 20;
    setTimeout(SFX.card, i * 130);
    c.animate([
      { transform: 'translate(0,0) rotate(0) scale(.6)' },
      { transform: `translate(${dx * .5}px, ${dy * .5 - 40}px) rotate(${180 + Math.random() * 90}deg) scale(1.1)`, offset: .5 },
      { transform: `translate(${dx}px, ${dy}px) rotate(${360 + (Math.random() - .5) * 60}deg) scale(1)` },
    ], { duration: 600, delay: i * 130, easing: 'cubic-bezier(.3,.6,.3,1)', fill: 'forwards' }).onfinish = () => {
      c.remove(); pendingFly--; addPileCard();
    };
  }
}

/* =========================================================== Aufdecken */
let revealShown = false;
async function doReveal(s) {
  const r = s.reveal;
  revealShown = false;
  $('claim').classList.remove('show');
  const stamp = $('stamp');
  stamp.textContent = 'LÜGNER!';
  stamp.classList.remove('go'); void stamp.offsetWidth; stamp.classList.add('go');
  SFX.stamp();
  await sleep(900);
  $('pile').style.opacity = .25;
  const area = $('reveal');
  area.innerHTML = '';
  const flips = r.cards.map(c => {
    const f = el('div', 'flip');
    const inner = el('div', 'inner');
    inner.append(cardBack(), cardFace(c));
    f.append(inner);
    area.append(f);
    return f;
  });
  for (let i = 0; i < flips.length; i++) {
    await sleep(420);
    const ok = r.cards[i] === s.table || r.cards[i] === 'joker';
    flips[i].classList.add('open', ok ? 'good' : 'bad');
    SFX.card();
  }
  await sleep(450);
  const v = $('verdict');
  v.textContent = r.liar ? `${r.target} hat gelogen!` : `${r.target} sagt die Wahrheit!`;
  v.className = 'verdict show ' + (r.liar ? 'lie' : 'truth');
  r.liar ? SFX.stamp() : SFX.turn();
  revealShown = true;
  if (S) renderSeats(S);
}
function clearReveal() {
  $('reveal').innerHTML = '';
  $('verdict').className = 'verdict';
  $('pile').style.opacity = 1;
  revealShown = false;
}

/* =========================================================== Revolver */
async function doShot(s) {
  const sh = s.shot;
  const p = s.players.find(x => x.name === sh.name);
  gunBusy = true;
  const ov = $('gun'), rev = $('revolver'), vic = $('victim'), res = $('gunResult');
  ov.classList.remove('bloody');
  rev.className.baseVal = 'revolver';
  const av = p ? p.avatar : '🤠';
  vic.className = 'victim sweat';
  vic.innerHTML = portrait(av, 'scared');
  const scene = document.querySelector('.gun-scene');
  scene.classList.remove('tense');
  $('crack').classList.remove('show');
  $('smoke').innerHTML = '';
  res.className = 'gun-result'; res.textContent = '';
  $('gunTitle').textContent = sh.name === me ? 'Du musst abdrücken…' : `${sh.name} muss abdrücken…`;
  const ch = $('chambers'); ch.innerHTML = '';
  for (let k = 0; k < 6; k++) ch.append(el('i', k < sh.pull - 1 ? 'used' : ''));
  ov.classList.add('show');
  SFX.gasp();
  await sleep(150);
  rev.classList.add('in');
  await sleep(550);
  // Trommel dreht sich
  rev.classList.add('spin');
  for (let k = 0; k < 14; k++) { SFX.tick(); await sleep(60 + k * 6); }
  rev.classList.remove('spin');
  // Hahn spannen
  rev.classList.add('cocked');
  SFX.cock();
  ch.children[sh.pull - 1].classList.add('now');
  scene.classList.add('tense');
  SFX.heart();
  await sleep(620);
  SFX.heart();
  await sleep(620);
  rev.classList.remove('cocked');
  rev.classList.add('fired');
  if (sh.dead) {
    rev.classList.add('bang', 'recoil');
    SFX.bang();
    $('whiteflash').classList.remove('go'); void $('whiteflash').offsetWidth; $('whiteflash').classList.add('go');
    ov.classList.add('bloody');
    document.querySelector('.gun-scene').classList.add('shaking');
    document.querySelector('.saloon').classList.add('shaking');
    res.textContent = 'PENG!';
    res.classList.add('bang');
    ch.children[sh.pull - 1].classList.add('bullet');
    vic.className = 'victim down';
    vic.innerHTML = portrait(av, 'dead');
    puffSmoke();
    const vr = vic.getBoundingClientRect();
    $('crack').innerHTML = crackSVG(Math.round(vr.left + vr.width * .55), Math.round(vr.top + vr.height * .4));
    $('crack').classList.add('show');
  } else {
    SFX.click();
    res.textContent = '*klick*';
    res.classList.add('click');
    vic.className = 'victim relief';
    vic.innerHTML = portrait(av, 'happy');
    puffSmoke(2);
  }
  await sleep(1700);
  scene.classList.remove('tense');
  $('crack').classList.remove('show');
  document.querySelector('.gun-scene').classList.remove('shaking');
  document.querySelector('.saloon').classList.remove('shaking');
  ov.classList.remove('show');
  gunBusy = false;
  if (S) render(S);
}

function puffSmoke(n = 6) {
  const box = $('smoke');
  const m = $('revolver').getBoundingClientRect();
  for (let i = 0; i < n; i++) {
    const p = el('div', 'puff');
    p.style.left = (m.left + m.width * .02) + 'px';
    p.style.top = (m.top + m.height * .3) + 'px';
    p.style.setProperty('--dx', (-40 - Math.random() * 80) + 'px');
    p.style.setProperty('--dy', (-60 - Math.random() * 90) + 'px');
    p.style.animationDelay = (i * .08) + 's';
    box.append(p);
  }
}

/* =========================================================== Staub im Lichtkegel */
const dust = { c: null, ctx: null, p: [] };
function dustLoop() {
  const c = dust.c;
  const W = c.clientWidth, H = c.clientHeight;
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; }
  const g = dust.ctx;
  g.clearRect(0, 0, W, H);
  while (dust.p.length < 70) dust.p.push({ x: Math.random(), y: Math.random(), r: .6 + Math.random() * 1.8, v: .00015 + Math.random() * .0004, ph: Math.random() * 6 });
  const t = performance.now() / 1000;
  for (const q of dust.p) {
    q.y -= q.v; q.x += Math.sin(t * .5 + q.ph) * .0003;
    if (q.y < 0) { q.y = 1; q.x = Math.random(); }
    const inCone = Math.max(0, 1 - Math.abs(q.x - .5) / (.12 + q.y * .3));
    g.fillStyle = `rgba(255, 225, 160, ${(.08 + inCone * .55) * (.6 + .4 * Math.sin(t * 2 + q.ph))})`;
    g.beginPath(); g.arc(q.x * W, q.y * H, q.r, 0, Math.PI * 2); g.fill();
  }
  requestAnimationFrame(dustLoop);
}

/* =========================================================== Hand */
function renderHand(s) {
  const handEl = $('hand');
  const hand = (s.me && s.me.hand) || [];
  const ids = new Set(hand.map(c => c.id));
  [...selected].forEach(id => { if (!ids.has(id)) selected.delete(id); });
  [...handEl.querySelectorAll('.card')].forEach(c => { if (!ids.has(c.dataset.id)) c.remove(); });
  const empty = handEl.querySelector('.hand-empty');
  if (empty) empty.remove();
  let delay = 0;
  hand.forEach((c, i) => {
    let ce = handEl.querySelector(`.card[data-id="${c.id}"]`);
    if (!ce) {
      ce = cardFace(c.s);
      ce.dataset.id = c.id;
      ce.style.animationDelay = (delay += .08) + 's';
      ce.onclick = () => toggleCard(c.id);
      handEl.append(ce);
    }
    const mid = (hand.length - 1) / 2;
    ce.style.setProperty('--r', ((i - mid) * 5) + 'deg');
    ce.style.transform = '';
    ce.style.order = i;
    ce.classList.toggle('sel', selected.has(c.id));
  });
  if (!hand.length) {
    const msg = !s.me || !s.me.seated ? 'Du schaust zu.' : !s.me.alive ? '💀 Du bist raus. Schau den anderen beim Lügen zu.' : 'Keine Karten mehr.';
    handEl.append(el('div', 'hand-empty', msg));
  }
  handEl.classList.toggle('locked', !myTurn(s));
}
function toggleCard(id) {
  if (!S || !myTurn(S)) return;
  if (selected.has(id)) selected.delete(id);
  else if (selected.size < 3) selected.add(id);
  else { toast('Maximal 3 Karten.'); return; }
  SFX.tick();
  render(S);
}
const myTurn = s => s.phase === 'playing' && s.turn === me;

/* =========================================================== Anzeige */
function render(s) {
  S = s;
  joined = !!s.me;
  $('join').classList.toggle('show', !joined);
  $('lobby').classList.toggle('show', joined && s.phase === 'lobby');
  $('over').classList.toggle('show', joined && s.phase === 'over' && !gunBusy);

  // Lobby
  if (s.phase === 'lobby' || s.phase === 'over') {
    const ul = $('lobbyList'); ul.innerHTML = '';
    s.lobby.forEach((p, i) => {
      const li = el('li');
      const pic = el('span', 'mini-portrait'); pic.innerHTML = portrait(p.avatar);
      const nm = el('span', 'lname', (p.name === me ? '⭐ ' : '') + p.name);
      const who = el('span', 'who'); who.append(pic, nm);
      li.append(who);
      li.append(el('small', '', i >= s.max_seats ? 'Zuschauer' : (p.wins ? `${p.wins}🏆` : '')));
      ul.append(li);
    });
    $('lobbyCount').textContent = `(${Math.min(s.lobby.length, s.max_seats)}/${s.max_seats})`;
    $('startBtn').disabled = s.lobby.length < 2;
    $('againBtn').disabled = s.lobby.length < 2;
    $('lobbyHint').textContent = s.lobby.length < 2 ? 'Mindestens 2 Spieler nötig. Schick den Link rum!' : `Bereit. Bis zu ${s.max_seats} Spieler pro Partie.`;
  }
  if (s.phase === 'over') {
    const w = s.players.find(p => p.name === s.winner);
    $('overAvatar').innerHTML = portrait(w ? w.avatar : '🤠', 'happy');
    $('overTitle').textContent = s.winner || 'Niemand';
    const sc = $('score'); sc.innerHTML = '';
    [...(s.players.length ? s.players : s.lobby)].sort((a, b) => b.wins - a.wins).forEach(p => {
      const tr = el('tr');
      const td = el('td'); const pic = el('span', 'mini-portrait'); pic.innerHTML = portrait(p.avatar);
      td.append(pic, ' ' + p.name);
      tr.append(td, el('td', '', p.wins + ' 🏆'));
      sc.append(tr);
    });
  }

  // Kopfzeile
  if (s.table) {
    const t = SUIT[s.table];
    $('tableCard').textContent = `${t.icon} ${t.name.toUpperCase()}`;
    $('feltEmblem').textContent = t.icon;
    if (s.table !== lastTable || s.round !== lastRound) {
      $('tableBanner').classList.remove('pop'); void $('tableBanner').offsetWidth; $('tableBanner').classList.add('pop');
    }
  } else { $('tableCard').textContent = '–'; $('feltEmblem').textContent = '🤠'; }
  $('roundInfo').textContent = s.round ? `Partie ${s.match} · Runde ${s.round}` : '';

  // Neue Runde: Tisch aufräumen
  if (s.round !== lastRound) {
    clearReveal();
    $('pile').innerHTML = '';
    lastPlayId = s.last_play ? s.last_play.id : 0;
  }

  renderSeats(s);

  // Neue gelegte Karten
  if (s.last_play && s.last_play.id !== lastPlayId && s.round === lastRound) {
    flyCards(s.last_play.name, s.last_play.count);
  }
  if (s.last_play) lastPlayId = s.last_play.id;
  renderPile(s.pile);

  // Behauptung
  const claim = $('claim');
  if (s.last_play && s.phase === 'playing') {
    const p = s.players.find(x => x.name === s.last_play.name);
    const t = SUIT[s.table];
    const txt = `${p ? p.avatar : ''} ${s.last_play.name}: „${s.last_play.count}× ${s.last_play.count > 1 ? t.pl : t.name}“`;
    if (claim.textContent !== txt) { claim.textContent = txt; claim.classList.remove('show'); void claim.offsetWidth; }
    claim.classList.add('show');
  } else if (s.phase !== 'reveal') claim.classList.remove('show');

  // Aufdecken
  if (s.reveal) {
    const key = s.match + '-' + s.round + '-' + s.reveal.id;
    if (key !== lastRevealKey) { lastRevealKey = key; doReveal(s); }
  }
  // Schuss
  if (s.shot) {
    const key = s.match + '-' + s.round + '-' + s.shot.id;
    if (key !== lastShotKey) {
      lastShotKey = key;
      if (s.phase_left > 3) doShot(s);
    }
  }

  // Zug
  if (s.turn !== lastTurn && s.turn === me && s.phase === 'playing') {
    SFX.turn();
    document.title = '🔔 Du bist dran! – Lügenbaron';
  } else if (s.turn !== me) document.title = 'Lügenbaron';
  lastTurn = s.turn;
  turnDeadline = performance.now() + s.turn_left * 1000;
  turnTotal = s.turn_total;

  renderHand(s);
  const mine = myTurn(s);
  const hand = (s.me && s.me.hand) || [];
  const n = selected.size;
  const t = s.table ? SUIT[s.table] : null;
  $('playBtn').disabled = !mine || n < 1 || n > 3 || !hand.length;
  $('playBtn').textContent = n && t ? `${n}× ${n > 1 ? t.pl : t.name} legen` : 'Karten legen';
  $('callBtn').disabled = !(mine && s.last_play && s.last_play.name !== me);

  const info = $('turnInfo');
  info.innerHTML = '';
  let msg = '';
  if (s.phase === 'reveal') msg = '🗯️ Es wird aufgedeckt…';
  else if (s.phase === 'shot') msg = '🔫 Jemand muss ziehen…';
  else if (s.phase !== 'playing') msg = '';
  else if (mine) {
    const b = el('b', '', 'Du bist dran! ');
    info.append(b);
    if (!hand.length) msg = 'Keine Karten mehr – du musst zweifeln.';
    else if (s.last_play) msg = `Glaubst du ${s.last_play.name}? Leg selbst oder ruf LÜGNER!`;
    else msg = 'Du eröffnest. Wähle 1–3 Karten.';
  } else if (s.turn) {
    const p = s.players.find(x => x.name === s.turn);
    msg = `${p ? p.avatar : ''} ${s.turn} ist dran…`;
  }
  info.append(msg);
  if (s.phase === 'playing') {
    const tm = el('div', 'timer'); tm.append(el('div')); tm.id = 'timerBar';
    info.append(tm);
  }

  // Log
  const lg = $('log');
  const atBottom = lg.scrollTop + lg.clientHeight >= lg.scrollHeight - 30;
  s.log.filter(e => e.id > lastLog).forEach(e => {
    const d = el('div', e.kind);
    d.append(el('span', 't', e.t), e.text);
    lg.append(d);
    lastLog = e.id;
  });
  while (lg.children.length > 150) lg.firstChild.remove();
  if (atBottom) lg.scrollTop = lg.scrollHeight;

  lastRound = s.round;
  lastTable = s.table;
}

// Zug-Timer flüssig animieren
function timerLoop() {
  if (S && S.phase === 'playing' && S.turn) {
    const left = Math.max(0, turnDeadline - performance.now()) / 1000;
    const pct = 100 * left / turnTotal;
    const st = seatEl(S.turn);
    if (st) st.querySelector('.av-ring').style.setProperty('--p', pct);
    const bar = document.querySelector('#timerBar div');
    if (bar) bar.style.width = pct + '%';
  }
  requestAnimationFrame(timerLoop);
}

async function refresh() {
  if (!me || !token) return;
  try {
    const r = await fetch(`/api/state?name=${encodeURIComponent(me)}&token=${encodeURIComponent(token)}`);
    const s = await r.json();
    if (!s.me && me && !rejoining) {
      // Server neu gestartet oder Token abgelaufen: still neu beitreten
      rejoining = true;
      token = '';
      $('nameIn').value = me;
      join().finally(() => setTimeout(() => { rejoining = false; }, 3000));
    }
    render(s);
  } catch (e) { /* nächster Versuch */ }
}

/* =========================================================== Ereignisse */
function buildAvatarPickers() {
  [['avatarPick', false], ['avatarPick2', true]].forEach(([id, live]) => {
    const box = $(id); box.innerHTML = '';
    AVATARS.forEach(a => {
      const b = el('button', a === myAvatar ? 'on' : '');
      b.innerHTML = portrait(a);
      b.dataset.av = a;
      b.title = CHARACTERS[a].title;
      b.type = 'button';
      b.onclick = () => {
        myAvatar = a; localStorage.setItem('lb_avatar', a);
        document.querySelectorAll('.avatar-pick button').forEach(x => x.classList.toggle('on', x.dataset.av === a));
        document.querySelectorAll('.pick-title').forEach(x => { x.textContent = CHARACTERS[a].title; });
        if (live && joined) act('avatar', { avatar: a });
      };
      box.append(b);
    });
  });
}
async function join() {
  const n = $('nameIn').value.trim();
  if (!n) return toast('Wie heißt du, Fremder?');
  if (n !== me) token = '';
  me = n;
  ac();
  const r = await post('/api/join', { avatar: myAvatar });
  if (!r) return;
  token = r.token;
  localStorage.setItem('lb_name', me);
  localStorage.setItem('lb_token', token);
  joined = true;
  refresh();
}
$('joinBtn').onclick = join;
$('nameIn').onkeydown = e => { if (e.key === 'Enter') join(); };
$('startBtn').onclick = () => act('start').then(refresh);
$('againBtn').onclick = () => act('start').then(refresh);
$('playBtn').onclick = async () => {
  if (!selected.size) return;
  const cards = [...selected];
  const r = await act('play', { cards });
  if (r) { selected.clear(); refresh(); }
};
$('callBtn').onclick = async () => { if (await act('call')) refresh(); };
$('soundBtn').onclick = () => {
  soundOn = !soundOn;
  localStorage.setItem('lb_sound', soundOn ? '1' : '0');
  $('soundBtn').textContent = soundOn ? '🔊' : '🔇';
  if (soundOn) { ac(); SFX.click(); }
};
$('soundBtn').textContent = soundOn ? '🔊' : '🔇';
const sendChat = () => { const t = $('chatIn').value.trim(); if (t) { act('chat', { text: t }).then(refresh); $('chatIn').value = ''; } };
$('chatBtn').onclick = sendChat;
$('chatIn').onkeydown = e => { if (e.key === 'Enter') sendChat(); };
document.addEventListener('keydown', e => {
  if (document.activeElement.tagName === 'INPUT' || !S) return;
  if (e.key === 'Enter' && !$('playBtn').disabled) $('playBtn').click();
  if ((e.key === 'l' || e.key === 'L') && !$('callBtn').disabled) $('callBtn').click();
});
document.addEventListener('pointerdown', () => { if (soundOn) ac(); }, { once: true });

/* =========================================================== Start */
buildAvatarPickers();
document.querySelectorAll('.pick-title').forEach(x => { x.textContent = (CHARACTERS[myAvatar] || CHARACTERS['🤠']).title; });
$('backdrop').innerHTML = backdropSVG();
$('lamp').innerHTML = lampSVG();
dust.c = $('dust'); dust.ctx = dust.c.getContext('2d');
requestAnimationFrame(dustLoop);
if (me) $('nameIn').value = me;
if (me && token) { joined = true; $('join').classList.remove('show'); refresh(); }
setInterval(refresh, 400);
requestAnimationFrame(timerLoop);
