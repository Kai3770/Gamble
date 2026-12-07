'use strict';
/* =========================================================== Grundlagen */
const $ = id => document.getElementById(id);
const fmt = n => Math.round(n).toLocaleString('de-DE') + ' €';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let me = localStorage.getItem('pp_name') || '';
let S = null;              // letzter Serverstand
let lastLog = 0;
let hold = 0;              // >0: Animation läuft, Anzeige nicht aktualisieren (sonst Spoiler)
let lastDay = null;
let prev = {};
let shopSig = '';
const busy = {};

async function api(path, body) {
  try {
    const r = await fetch(path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({ name: me }, body)),
    });
    const j = await r.json();
    if (!r.ok) { toast(j.error || 'Fehler'); return null; }
    return j;
  } catch (e) { toast('Server nicht erreichbar'); return null; }
}
const getBet = () => parseInt($('bet').value, 10) || 0;
const play = (game, params) => api('/api/play', { game, bet: getBet(), params });
const action = (a, extra) => api('/api/action', Object.assign({ action: a }, extra || {})).then(r => { refresh(); return r; });

function toast(msg, ok) {
  const t = document.createElement('div');
  t.className = 'toast' + (ok ? ' ok' : '');
  t.textContent = msg;
  $('toasts').append(t);
  setTimeout(() => t.remove(), 3500);
}

function confetti(n = 40) {
  const sy = ['💰', '💵', '🪙', '✨', '🎉', '💎'];
  for (let i = 0; i < n; i++) {
    const c = document.createElement('div');
    c.className = 'confetti';
    c.textContent = sy[i % sy.length];
    c.style.left = Math.random() * 100 + 'vw';
    c.style.animationDuration = 1.5 + Math.random() * 2 + 's';
    c.style.animationDelay = Math.random() * .6 + 's';
    document.body.append(c);
    setTimeout(() => c.remove(), 4500);
  }
}

function showResult(game, res, text) {
  const o = $('out-' + game), card = $('g-' + game);
  const net = res.win - res.bet;
  o.className = 'out ' + (net > 0 ? 'win' : net < 0 ? 'loss' : 'neutral');
  o.textContent = text + (net > 0 ? `  →  +${fmt(net)}` : net < 0 ? `  →  −${fmt(-net)}` : '  →  ±0');
  card.classList.remove('win-glow', 'loss-shake');
  void card.offsetWidth;
  if (net > 0) { card.classList.add('win-glow'); setTimeout(() => card.classList.remove('win-glow'), 1600); }
  if (net < 0) card.classList.add('loss-shake');
  if (net >= 4 * res.bet) confetti();
}

async function withHold(fn) {
  hold++;
  try { await fn(); } finally { hold--; refresh(); }
}

/* =========================================================== Münze */
let coinRot = 0;
async function coin(choice) {
  if (busy.coin) return;
  busy.coin = true;
  await withHold(async () => {
    const r = await play('coin', { choice });
    if (!r) return;
    const target = r.side === 'kopf' ? 0 : 180;
    let next = coinRot + 1800;
    next += (((target - next) % 360) + 360) % 360;
    coinRot = next;
    $('coin').style.transform = `rotateY(${next}deg)`;
    $('out-coin').textContent = '';
    await sleep(1650);
    showResult('coin', r, r.side === 'kopf' ? '👑 Kopf!' : '€ Zahl!');
  });
  busy.coin = false;
}

/* =========================================================== Würfel */
const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
function setDie(el, v) {
  el.innerHTML = '';
  for (let i = 0; i < 9; i++) {
    const p = document.createElement('i');
    if (PIPS[v].includes(i)) p.className = 'on';
    el.append(p);
  }
}
async function dice(choice) {
  if (busy.dice) return;
  busy.dice = true;
  await withHold(async () => {
    const d1 = $('die1'), d2 = $('die2');
    d1.classList.add('roll'); d2.classList.add('roll');
    $('diceSum').textContent = '';
    $('out-dice').textContent = '';
    const iv = setInterval(() => { setDie(d1, 1 + Math.random() * 6 | 0); setDie(d2, 1 + Math.random() * 6 | 0); }, 80);
    const r = await play('dice', { choice });
    await sleep(r ? 900 : 0);
    clearInterval(iv);
    d1.classList.remove('roll'); d2.classList.remove('roll');
    if (!r) return;
    setDie(d1, r.dice[0]); setDie(d2, r.dice[1]);
    $('diceSum').textContent = r.dice[0] + r.dice[1];
    showResult('dice', r, `${r.dice[0]} + ${r.dice[1]} = ${r.dice[0] + r.dice[1]}`);
  });
  busy.dice = false;
}

/* =========================================================== Roulette */
const ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const RED = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
const SEG = 360 / 37;
let wheelRot = 0;
function buildWheel() {
  const w = $('wheel');
  const stops = ORDER.map((n, i) => {
    const c = n === 0 ? '#0b8a3e' : RED.has(n) ? '#c62828' : '#151515';
    return `${c} ${i * SEG}deg ${(i + 1) * SEG}deg`;
  });
  w.style.background = `conic-gradient(from ${-SEG / 2}deg, ${stops.join(',')})`;
  ORDER.forEach((n, i) => {
    const s = document.createElement('span');
    s.textContent = n;
    s.style.transform = `rotate(${i * SEG}deg) translateY(-86px)`;
    w.append(s);
  });
}
async function roulette(choice) {
  if (busy.roulette) return;
  busy.roulette = true;
  await withHold(async () => {
    const r = await play('roulette', { choice });
    if (!r) return;
    const idx = ORDER.indexOf(r.number);
    let next = wheelRot + 360 * 5;
    next += (((-idx * SEG - next) % 360) + 360) % 360;
    wheelRot = next;
    const c = $('wheelCenter');
    c.className = 'wheel-center';
    c.textContent = '…';
    $('out-roulette').textContent = '';
    $('wheel').style.transform = `rotate(${next}deg)`;
    await sleep(4100);
    const color = r.number === 0 ? 'grün' : RED.has(r.number) ? 'rot' : 'schwarz';
    c.textContent = r.number;
    c.classList.add(color);
    showResult('roulette', r, `${r.number} ${color}`);
  });
  busy.roulette = false;
}

/* =========================================================== Slots */
const SYMS = ['🍒', '🍋', '🔔', '💎', '7️⃣'];
async function slots() {
  if (busy.slots) return;
  busy.slots = true;
  await withHold(async () => {
    const reels = [...document.querySelectorAll('.reel')];
    reels.forEach(x => { x.classList.remove('hit', 'stop'); x.classList.add('spinning'); });
    $('out-slots').textContent = '';
    const iv = setInterval(() => reels.forEach(x => {
      if (x.classList.contains('spinning')) x.textContent = SYMS[Math.random() * 5 | 0];
    }), 70);
    const r = await play('slots', {});
    if (!r) { clearInterval(iv); reels.forEach(x => x.classList.remove('spinning')); return; }
    for (let i = 0; i < 3; i++) {
      await sleep(i === 0 ? 700 : 450);
      reels[i].classList.remove('spinning');
      reels[i].textContent = r.reels[i];
      reels[i].classList.add('stop');
    }
    clearInterval(iv);
    if (r.win > 0) reels.forEach(x => x.classList.add('hit'));
    showResult('slots', r, r.win > 0 ? 'Treffer!' : 'Nichts');
  });
  busy.slots = false;
}

/* =========================================================== Blackjack */
function cardValue(cards) {
  let t = 0, a = 0;
  for (const c of cards) {
    if (c === '??') continue;
    const r = c.slice(0, -1);
    if (r === 'A') { t += 11; a++; } else if ('BDK'.includes(r)) t += 10; else t += +r;
  }
  while (t > 21 && a) { t -= 10; a--; }
  return t;
}
function cardEl(c) {
  const d = document.createElement('div');
  d.dataset.c = c;
  if (c === '??') { d.className = 'card back'; return d; }
  const suit = c.slice(-1), rank = c.slice(0, -1);
  d.className = 'card' + ('♥♦'.includes(suit) ? ' red' : '');
  const tl = document.createElement('div'); tl.className = 'tl'; tl.innerHTML = '';
  tl.append(rank, document.createElement('br'), suit);
  const mid = document.createElement('div'); mid.className = 'mid'; mid.textContent = suit;
  d.append(tl, mid);
  return d;
}
function renderHand(el, cards) {
  const cur = [...el.children].map(x => x.dataset.c);
  let i = 0;
  while (i < cur.length && i < cards.length && cur[i] === cards[i]) i++;
  while (el.children.length > i) el.lastChild.remove();
  let delay = 0;
  for (; i < cards.length; i++) {
    const e = cardEl(cards[i]);
    e.style.animationDelay = delay + 's';
    delay += .12;
    el.append(e);
  }
}
function bjButtons(active, canDouble) {
  $('bjDeal').disabled = active;
  $('bjHit').disabled = !active;
  $('bjStand').disabled = !active;
  $('bjDouble').disabled = !active || !canDouble;
}
function showHand(h) {
  renderHand($('bjPlayer'), h.player);
  renderHand($('bjDealer'), h.dealer);
  $('bjPv').textContent = h.pv;
  $('bjDv').textContent = h.dealer.includes('??') ? cardValue(h.dealer) + '+?' : cardValue(h.dealer);
  bjButtons(true, h.can_double);
}
async function bj(move) {
  if (busy.bj) return;
  busy.bj = true;
  await withHold(async () => {
    if (move === 'deal') {
      $('bjPlayer').innerHTML = ''; $('bjDealer').innerHTML = '';
      $('bjPv').textContent = ''; $('bjDv').textContent = '';
      $('out-blackjack').textContent = '';
    }
    const r = await play('blackjack', { move });
    if (!r) return;
    if (!r.done) { showHand(r.hand); return; }
    bjButtons(true, false);
    $('bjHit').disabled = $('bjStand').disabled = true;
    renderHand($('bjPlayer'), r.player);
    $('bjPv').textContent = r.pv;
    renderHand($('bjDealer'), r.dealer.slice(0, 2));
    $('bjDv').textContent = cardValue(r.dealer.slice(0, 2));
    await sleep(500);
    for (let i = 3; i <= r.dealer.length; i++) {
      renderHand($('bjDealer'), r.dealer.slice(0, i));
      $('bjDv').textContent = cardValue(r.dealer.slice(0, i));
      await sleep(550);
    }
    bjButtons(false);
    showResult('blackjack', r, r.why);
  });
  busy.bj = false;
}

/* =========================================================== Rakete */
const RK = {
  phase: 'idle',   // idle | flying | cashed | crashed
  t0: 0, speed: 0.2, bet: 0, crash: null, cashed: null, tEnd: 0, tCash: 0,
  stars: [], particles: [], polling: false,
};
const cv = $('rocketCanvas'), ctx = cv.getContext('2d');
for (let i = 0; i < 90; i++) RK.stars.push({ x: Math.random(), y: Math.random(), s: Math.random() * 1.6 + .3, z: Math.random() * .8 + .2 });
const rMult = t => Math.floor(100 * Math.exp(RK.speed * t)) / 100;
const rTime = m => Math.log(m) / RK.speed;
const nowS = () => performance.now() / 1000;

function rocketUI() {
  const flying = RK.phase === 'flying';
  $('rocketStart').disabled = flying;
  $('rocketCash').disabled = !flying;
}

async function rocketStart() {
  if (RK.phase === 'flying' || busy.rocket) return;
  busy.rocket = true;
  const auto = $('rocketAuto').value;
  const r = await play('rocket', { move: 'start', auto: auto ? +auto : null });
  busy.rocket = false;
  if (!r) return;
  beginFlight(r.elapsed, r.bet, r.speed);
  refresh();
}
function beginFlight(elapsed, bet, speed) {
  RK.phase = 'flying';
  RK.speed = speed || RK.speed;
  RK.t0 = nowS() - elapsed;
  RK.bet = bet;
  RK.crash = RK.cashed = null;
  RK.flewAway = false;
  RK.particles = [];
  $('out-rocket').textContent = '';
  rocketUI();
  rocketPoll();
}
async function rocketPoll() {
  if (RK.polling) return;
  RK.polling = true;
  while (RK.phase === 'flying') {
    await sleep(250);
    if (RK.phase !== 'flying') break;
    const r = await api('/api/play', { game: 'rocket', bet: 0, params: { move: 'status' } });
    if (!r) { RK.phase = 'idle'; break; }
    if (r.done) { finishRocket(r); break; }
  }
  RK.polling = false;
  rocketUI();
}
async function rocketCash() {
  if (RK.phase !== 'flying') return;
  $('rocketCash').disabled = true;
  const r = await api('/api/play', { game: 'rocket', bet: 0, params: { move: 'cashout' } });
  if (r && r.done) finishRocket(r);
}
function finishRocket(r) {
  if (RK.phase !== 'flying') return;
  RK.crash = r.crash;
  RK.cashed = r.cashed;
  if (r.cashed) {
    RK.phase = 'cashed';
    RK.tCash = rTime(r.cashed);
    showResult('rocket', r, `💰 Ausgestiegen bei x${r.cashed.toFixed(2)}`);
  } else {
    RK.phase = 'crashed';
    RK.tEnd = rTime(Math.max(1.0001, r.crash));
    explode();
    showResult('rocket', r, `💥 Explodiert bei x${r.crash.toFixed(2)}`);
  }
  rocketUI();
  refresh();
}
let lastTip = { x: 0, y: 0 };
function explode() {
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * Math.PI * 2, v = 1 + Math.random() * 5;
    RK.particles.push({
      x: lastTip.x, y: lastTip.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1,
      c: ['#ffdd55', '#ff8a3d', '#ff3d3d', '#ffffff'][i % 4],
    });
  }
}

function drawRocket() {
  const dpr = window.devicePixelRatio || 1;
  const W = cv.clientWidth, H = cv.clientHeight;
  if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) {
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // aktueller Zeitpunkt
  let t = 0;
  if (RK.phase === 'flying') t = nowS() - RK.t0;
  else if (RK.phase === 'crashed') t = RK.tEnd;
  else if (RK.phase === 'cashed') {
    t = nowS() - RK.t0;
    const tCrash = rTime(Math.max(1.0001, RK.crash));
    if (t >= tCrash || t > RK.tCash + 4) {
      if (t >= tCrash) { RK.tEnd = tCrash; RK.phase = 'crashed'; explode(); }
      else { RK.tEnd = t; RK.phase = 'crashed'; RK.flewAway = true; }
    }
  }
  const m = RK.phase === 'idle' ? 1 : rMult(t);

  // Himmel
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  const heat = Math.min(1, (m - 1) / 8);
  sky.addColorStop(0, `rgb(${5 + heat * 30},${8 + heat * 4},${25 + heat * 40})`);
  sky.addColorStop(1, `rgb(${10 + heat * 60},${18},${40 - heat * 10})`);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Sterne (Parallaxe)
  const flySpeed = RK.phase === 'flying' || RK.phase === 'cashed' ? Math.min(0.02, 0.002 * m) : 0.0003;
  for (const s of RK.stars) {
    s.x -= flySpeed * s.z; s.y += flySpeed * s.z * .5;
    if (s.x < 0) s.x += 1; if (s.y > 1) s.y -= 1;
    ctx.fillStyle = `rgba(255,255,255,${.3 + s.z * .6})`;
    ctx.fillRect(s.x * W, s.y * H, s.s, s.s);
  }

  const pad = 34;
  const maxT = Math.max(8, t * 1.15);
  const maxM = Math.max(2, m * 1.25);
  const X = tt => pad + (tt / maxT) * (W - pad * 2);
  const top = 96;
  const Y = mm => H - pad - ((mm - 1) / (maxM - 1)) * (H - pad - top);

  // Gitter
  ctx.strokeStyle = 'rgba(255,255,255,.06)';
  ctx.fillStyle = 'rgba(255,255,255,.35)';
  ctx.font = '11px system-ui';
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.lineWidth = 1;
  const step = maxM > 20 ? 10 : maxM > 6 ? 2 : maxM > 3 ? 0.5 : 0.25;
  for (let g = 1; g <= maxM; g += step) {
    const y = Y(g);
    ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad, y); ctx.stroke();
    ctx.fillText('x' + (Math.round(g * 100) / 100), 4, y + 4);
  }

  if (RK.phase !== 'idle') {
    // Kurve
    const col = RK.phase === 'crashed' && !RK.cashed ? '#ff5d5d' : RK.cashed ? '#45d483' : '#f2c24d';
    const N = 80;
    ctx.beginPath();
    ctx.moveTo(X(0), Y(1));
    for (let i = 1; i <= N; i++) { const tt = t * i / N; ctx.lineTo(X(tt), Y(rMult(tt))); }
    const tipX = X(t), tipY = Y(m);
    ctx.lineTo(tipX, H - pad); ctx.lineTo(X(0), H - pad); ctx.closePath();
    const fill = ctx.createLinearGradient(0, tipY, 0, H - pad);
    fill.addColorStop(0, col + '66'); fill.addColorStop(1, col + '00');
    ctx.fillStyle = fill; ctx.fill();
    ctx.beginPath();
    ctx.moveTo(X(0), Y(1));
    for (let i = 1; i <= N; i++) { const tt = t * i / N; ctx.lineTo(X(tt), Y(rMult(tt))); }
    ctx.strokeStyle = col; ctx.lineWidth = 3; ctx.shadowColor = col; ctx.shadowBlur = 12; ctx.stroke(); ctx.shadowBlur = 0;

    // Ausstiegslinie
    if (RK.cashed) {
      const y = Y(RK.cashed);
      ctx.setLineDash([6, 6]); ctx.strokeStyle = '#45d483'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(pad, y); ctx.lineTo(W - pad, y); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = '#45d483'; ctx.font = 'bold 12px system-ui';
      ctx.fillText(`💰 ausgestiegen x${RK.cashed.toFixed(2)}`, pad + 6, y - 6);
    }

    // Rakete
    lastTip = { x: tipX, y: tipY };
    if (!(RK.phase === 'crashed' && !RK.flewAway)) {
      const dt = Math.max(0.05, t * 0.02);
      const ang = Math.atan2(Y(rMult(t)) - Y(rMult(Math.max(0, t - dt))), X(t) - X(Math.max(0, t - dt)));
      ctx.save();
      ctx.translate(tipX, tipY);
      ctx.rotate((isFinite(ang) ? ang : -Math.PI / 4) + Math.PI / 4);
      // Flamme
      const fl = 8 + Math.random() * 10;
      const g = ctx.createRadialGradient(-14, 14, 1, -14, 14, fl);
      g.addColorStop(0, '#fff6a0'); g.addColorStop(.5, '#ff9a3d'); g.addColorStop(1, 'rgba(255,60,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(-14, 14, fl, 0, Math.PI * 2); ctx.fill();
      ctx.font = '30px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('🚀', 0, 0);
      ctx.restore();
    }
  } else {
    ctx.font = '34px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('🚀', X(0) + 14, Y(1) - 16);
  }

  // Explosion
  for (const p of RK.particles) {
    p.x += p.vx; p.y += p.vy; p.vy += 0.08; p.life -= 0.015;
    if (p.life <= 0) continue;
    ctx.globalAlpha = p.life; ctx.fillStyle = p.c;
    ctx.beginPath(); ctx.arc(p.x, p.y, 2 + p.life * 3, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  RK.particles = RK.particles.filter(p => p.life > 0);

  // Großer Multiplikator
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  let label = 'x' + m.toFixed(2), color = '#ffffff';
  if (RK.phase === 'idle') { label = 'Bereit'; color = 'rgba(255,255,255,.6)'; }
  else if (RK.phase === 'crashed' && !RK.flewAway) { label = '💥 x' + RK.crash.toFixed(2); color = '#ff5d5d'; }
  else if (RK.phase === 'crashed') { label = 'x' + m.toFixed(2) + '+'; color = '#93a89b'; }
  else if (RK.phase === 'cashed') color = '#45d483';
  ctx.textAlign = 'left';
  ctx.font = '900 42px system-ui';
  ctx.shadowColor = color; ctx.shadowBlur = 20; ctx.fillStyle = color;
  ctx.fillText(label, pad + 40, 44);
  ctx.shadowBlur = 0;
  if (RK.phase === 'flying') {
    ctx.font = '600 14px system-ui'; ctx.fillStyle = '#f2c24d';
    ctx.fillText(`Auszahlung jetzt: ${fmt(RK.bet * m)}  ·  [Leertaste] aussteigen`, pad + 42, 80);
  }
  requestAnimationFrame(drawRocket);
}

/* =========================================================== Anzeige */
function setNum(id, val) {
  const el = $(id);
  if (prev[id] !== undefined && prev[id] !== val) {
    el.classList.remove('flash-up', 'flash-down'); void el.offsetWidth;
    const good = id === 'debt' ? val < prev[id] : val > prev[id];
    el.classList.add(good ? 'flash-up' : 'flash-down');
  }
  prev[id] = val;
  el.textContent = fmt(val);
}

function render(s) {
  S = s;
  const joined = !!s.me;
  $('join').classList.toggle('show', !joined);
  $('lobby').classList.toggle('show', joined && s.phase === 'lobby');
  $('over').classList.toggle('show', joined && (s.phase === 'won' || s.phase === 'lost'));

  // Lobby
  if (s.phase === 'lobby') {
    const ul = $('lobbyPlayers'); ul.innerHTML = '';
    s.players.filter(p => p.online).forEach(p => {
      const li = document.createElement('li');
      li.textContent = (p.name === me ? '⭐ ' : '🙂 ') + p.name;
      ul.append(li);
    });
    $('lobbyPreview').innerHTML = '';
    $('lobbyPreview').append('Mit dieser Besetzung: ');
    const b1 = document.createElement('b'); b1.textContent = fmt(s.preview.debt);
    const b2 = document.createElement('b'); b2.textContent = fmt(s.preview.bank);
    $('lobbyPreview').append(b1, ' Schulden, ', b2, ` Startkapital, ${s.days} Tage.`);
  }

  // Topbar
  setNum('bank', s.bank);
  setNum('debt', s.debt);
  $('debtFill').style.width = s.start_debt ? Math.min(100, 100 * s.debt / s.start_debt) + '%' : '100%';
  $('due').textContent = fmt(s.due);
  const last = s.day >= s.days;
  $('dueLabel').textContent = last ? '⚠️ Letzter Tag: alles fällig' : 'Heute Abend fällig';
  document.querySelector('.stat.due').classList.toggle('danger', s.phase === 'running' && s.bank < s.due);
  const days = $('days'); days.innerHTML = '';
  for (let d = 1; d <= s.days; d++) {
    const i = document.createElement('i');
    i.className = (d < s.day ? 'done' : d === s.day ? 'now' : '') + (d === s.days ? ' final' : '');
    i.title = 'Tag ' + d;
    days.append(i);
  }
  $('interest').textContent = Math.round(s.interest * 100) + ' %';
  $('cap').textContent = 'Tischlimit ' + fmt(Math.min(s.bet_cap, s.bank));

  // Aktionen
  if (s.me) {
    $('actions').textContent = s.me.actions;
    $('jobBtn').disabled = s.me.job_done || s.me.ready;
    $('jobBtn').textContent = s.me.job_done ? '💼 Schon gearbeitet' : `💼 Arbeiten (+${fmt(s.job_pay)})`;
    $('readyBtn').textContent = s.me.ready ? '⏳ Warte auf die anderen…' : '😴 Tag beenden';
  }
  $('loanBtn').disabled = s.loan_used_today;
  $('loanBtn').title = `+${fmt(s.loan_cash)} aufs Konto, +${fmt(s.loan_debt)} Schulden (1× pro Tag)`;

  // Hinweise je nach Perks
  const own = id => s.perks.some(p => p.id === id && p.owned);
  const hint = (id, on, txtOn, txtOff) => { $(id).textContent = on ? txtOn : txtOff; $(id).classList.toggle('boosted', on); };
  hint('coinHint', own('kleeblatt'), '🍀 58 % · zahlt x2', '48 % · zahlt x2');
  const dh = document.querySelector('#g-dice .hint');
  dh.textContent = own('wuerfel') ? '🎲 Tief/Hoch x2,8 · Sieben x7' : 'Tief/Hoch x2,3 · Sieben x5,75';
  dh.classList.toggle('boosted', own('wuerfel'));
  const rh = document.querySelector('#g-roulette .hint');
  rh.textContent = own('magnet') ? '🧲 Farbe x2,3 · Zahl x42' : 'Farbe x2 · Zahl x36';
  rh.classList.toggle('boosted', own('magnet'));
  hint('slotHint', own('oel'), '🛢️ alle Gewinne x1,25', '7️⃣7️⃣7️⃣ x600');
  const kh = document.querySelector('#g-rocket .hint');
  kh.textContent = own('treibstoff') ? '⛽ Mit Treibstoff: fliegt höher' : 'Steig aus, bevor sie explodiert';
  kh.classList.toggle('boosted', own('treibstoff'));
  const bh = document.querySelector('#g-blackjack .hint');
  bh.textContent = own('zaehler') ? '🕶️ Du siehst die verdeckte Karte' : 'Bank zieht bis 17 · Blackjack zahlt 3:2';
  bh.classList.toggle('boosted', own('zaehler'));

  // Team
  const tb = $('players'); tb.innerHTML = '';
  s.players.forEach((p, i) => {
    const tr = document.createElement('tr');
    if (!p.online) tr.className = 'off';
    if (p.name === me) tr.classList.add('me');
    const a = document.createElement('td');
    const medal = s.players.length > 1 ? (i === 0 ? '👑 ' : i === s.players.length - 1 ? '🤡 ' : '') : '';
    a.textContent = medal + p.name;
    const st = document.createElement('td');
    st.className = 'badge';
    st.textContent = p.ready ? '😴 fertig' : `🎟️ ${p.actions}`;
    const b = document.createElement('td');
    b.className = 'num ' + (p.net >= 0 ? 'pos' : 'neg');
    b.textContent = (p.net >= 0 ? '+' : '') + fmt(p.net);
    tr.append(a, st, b);
    tb.append(tr);
  });

  // Schwarzmarkt (nur neu bauen, wenn sich etwas ändert)
  const sig = JSON.stringify(s.perks.map(p => [p.id, p.owned, p.cost, s.bank >= p.cost]));
  if (sig !== shopSig) {
    shopSig = sig;
    const shop = $('shop'); shop.innerHTML = '';
    s.perks.forEach(p => {
      const d = document.createElement('div');
      d.className = 'perk' + (p.owned ? ' owned' : '');
      const ic = document.createElement('div'); ic.className = 'ic'; ic.textContent = p.icon;
      const tx = document.createElement('div');
      const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = p.name;
      const ds = document.createElement('div'); ds.className = 'ds'; ds.textContent = p.desc;
      tx.append(nm, ds);
      const bt = document.createElement('button');
      bt.className = 'btn gold';
      bt.textContent = p.owned ? '✔ aktiv' : fmt(p.cost);
      bt.disabled = p.owned || s.bank < p.cost || s.phase !== 'running';
      bt.onclick = () => { if (confirm(`${p.name} für ${fmt(p.cost)} kaufen?`)) action('buy', { perk: p.id }); };
      d.append(ic, tx, bt);
      shop.append(d);
    });
  }

  // Log
  const lg = $('log');
  const atBottom = lg.scrollTop + lg.clientHeight >= lg.scrollHeight - 30;
  s.log.filter(e => e.id > lastLog).forEach(e => {
    const d = document.createElement('div');
    d.className = e.kind;
    const t = document.createElement('span'); t.className = 't'; t.textContent = e.t;
    d.append(t, e.text);
    lg.append(d);
    lastLog = e.id;
  });
  while (lg.children.length > 150) lg.firstChild.remove();
  if (atBottom) lg.scrollTop = lg.scrollHeight;

  // Blackjack nach Neuladen wiederherstellen
  if (s.bj && !busy.bj) showHand(s.bj);
  else if (!s.bj && !busy.bj) bjButtons(false);

  // Rakete nach Neuladen wiederherstellen
  if (s.rocket && RK.phase !== 'flying') beginFlight(s.rocket.elapsed, s.rocket.bet, s.speed);

  // Tageswechsel
  if (lastDay !== null && s.phase === 'running' && s.day > lastDay && s.report) showDayReport(s);
  lastDay = s.phase === 'running' ? s.day : null;

  // Spielende
  if (s.phase === 'won' || s.phase === 'lost') showOver(s);
}

function reportItem(label, value, cls) {
  const d = document.createElement('div');
  const sm = document.createElement('small'); sm.textContent = label;
  const b = document.createElement('b'); b.textContent = value; if (cls) b.className = cls;
  d.append(sm, b);
  return d;
}
function showDayReport(s) {
  const r = s.report;
  $('dayTitle').textContent = `Tag ${r.day} ist vorbei`;
  const body = $('dayBody'); body.innerHTML = '';
  const g = document.createElement('div'); g.className = 'report';
  g.append(
    reportItem(r.saved ? '☂️ Rate ausgesetzt' : '✅ Rate bezahlt', fmt(r.due), r.saved ? 'neg' : 'pos'),
    reportItem('📈 Zinsen', '+' + fmt(r.interest), 'neg'),
    reportItem('👑 Held des Tages', r.best ? `${r.best[1]} (${r.best[0] >= 0 ? '+' : ''}${fmt(r.best[0])})` : '–', 'pos'),
    reportItem('🤡 Opfer des Tages', r.worst ? `${r.worst[1]} (${r.worst[0] >= 0 ? '+' : ''}${fmt(r.worst[0])})` : '–', 'neg'),
    reportItem('💳 Restschuld', fmt(s.debt), 'neg'),
    reportItem(s.day >= s.days ? '⚠️ Morgen: ALLES fällig' : `📅 Morgen fällig (Tag ${s.day})`, fmt(s.due)),
  );
  body.append(g);
  $('dayOverlay').classList.add('show');
}
let overShown = false;
function showOver(s) {
  if (overShown) return;
  overShown = true;
  const won = s.phase === 'won';
  $('overIcon').textContent = won ? '🏆' : '💀';
  $('overTitle').textContent = won ? 'SCHULDENFREI!' : 'PLEITE.';
  $('overText').textContent = won
    ? 'Gegen jede Wahrscheinlichkeit. Eure Bank weint, eure Mütter sind stolz.'
    : 'Das Inkasso bedankt sich für die gute Zusammenarbeit.';
  const st = $('overStats'); st.innerHTML = '';
  const g = document.createElement('div'); g.className = 'report';
  s.players.forEach((p, i) => g.append(reportItem((i === 0 ? '👑 ' : i === s.players.length - 1 ? '🤡 ' : '') + p.name,
    (p.net >= 0 ? '+' : '') + fmt(p.net), p.net >= 0 ? 'pos' : 'neg')));
  st.append(g);
  if (won) confetti(120);
}

async function refresh() {
  if (hold > 0 || !me) return;
  try {
    const s = await (await fetch('/api/state?name=' + encodeURIComponent(me))).json();
    if (hold > 0) return;
    if (s.phase !== 'won' && s.phase !== 'lost') overShown = false;
    render(s);
  } catch (e) { /* Server weg – nächster Versuch */ }
}

/* =========================================================== Ereignisse */
async function join() {
  const n = $('nameIn').value.trim();
  if (!n) return;
  me = n;
  if (await api('/api/join', {})) {
    localStorage.setItem('pp_name', me);
    refresh();
  }
}
$('joinBtn').onclick = join;
$('nameIn').onkeydown = e => { if (e.key === 'Enter') join(); };
$('startBtn').onclick = () => action('start');
$('restartBtn').onclick = () => action('restart');
$('dayClose').onclick = () => $('dayOverlay').classList.remove('show');
$('jobBtn').onclick = () => action('job');
$('repayBtn').onclick = () => {
  const a = parseInt($('repayAmt').value, 10);
  if (a > 0) action('repay', { amount: a }).then(r => { if (r) $('repayAmt').value = ''; });
};
$('loanBtn').onclick = () => {
  if (S && confirm(`Kredithai: +${fmt(S.loan_cash)} aufs Konto, dafür +${fmt(S.loan_debt)} Schulden. Wirklich?`)) action('loan');
};
$('readyBtn').onclick = () => action('ready');
document.querySelectorAll('.chip').forEach(c => c.onclick = () => {
  if (c.dataset.bet) $('bet').value = c.dataset.bet;
  else if (S) $('bet').value = Math.max(1, Math.floor(Math.min(S.bet_cap, S.bank) * +c.dataset.frac));
});
document.querySelectorAll('[data-coin]').forEach(b => b.onclick = () => coin(b.dataset.coin));
document.querySelectorAll('[data-dice]').forEach(b => b.onclick = () => dice(b.dataset.dice));
document.querySelectorAll('[data-rou]').forEach(b => b.onclick = () => roulette(b.dataset.rou));
$('rouNumBtn').onclick = () => { const v = $('rouNum').value; if (v !== '') roulette(String(v)); };
$('slotBtn').onclick = slots;
$('bjDeal').onclick = () => bj('deal');
$('bjHit').onclick = () => bj('hit');
$('bjStand').onclick = () => bj('stand');
$('bjDouble').onclick = () => bj('double');
$('rocketStart').onclick = rocketStart;
$('rocketCash').onclick = rocketCash;
document.addEventListener('keydown', e => {
  if (e.code === 'Space' && RK.phase === 'flying' && document.activeElement.tagName !== 'INPUT') {
    e.preventDefault(); rocketCash();
  }
});
const sendChat = () => { const t = $('chatIn').value.trim(); if (t) { action('chat', { text: t }); $('chatIn').value = ''; } };
$('chatBtn').onclick = sendChat;
$('chatIn').onkeydown = e => { if (e.key === 'Enter') sendChat(); };

/* =========================================================== Start */
buildWheel();
setDie($('die1'), 5); setDie($('die2'), 2);
requestAnimationFrame(drawRocket);
if (me) { $('nameIn').value = me; join(); }
setInterval(refresh, 1000);
