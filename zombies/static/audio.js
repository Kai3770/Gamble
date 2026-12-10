'use strict';
/* Blutnacht – alle Geräusche werden live mit WebAudio erzeugt (keine Dateien). */
const SFX = (() => {
  let ac = null, master = null, noiseBuf = null;
  let on = localStorage.getItem('bn_sound') !== '0';
  let listener = { x: 0, y: 0 };
  let budget = 0, budgetT = 0;
  let flame = null;

  function ctx() {
    if (!ac) {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      master = ac.createGain();
      master.gain.value = .55;
      const comp = ac.createDynamicsCompressor();
      master.connect(comp).connect(ac.destination);
      noiseBuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state === 'suspended') ac.resume();
    return ac;
  }
  function vol(x, y) {
    if (x === undefined) return 1;
    const d = Math.hypot(x - listener.x, y - listener.y);
    return Math.max(0, 1 - d / 1300);
  }
  function allow(cost = 1) {
    const t = performance.now();
    if (t - budgetT > 100) { budget = 0; budgetT = t; }
    budget += cost;
    return budget < 9;
  }
  function noise(dur, gain, freq, type = 'lowpass', q = 1, attack = 0.002) {
    const a = ctx(), src = a.createBufferSource();
    src.buffer = noiseBuf;
    const f = a.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = a.createGain();
    const t = a.currentTime;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(master);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + .05);
  }
  function tone(freq, dur, type, gain, slide, delay = 0) {
    const a = ctx(), o = a.createOscillator(), g = a.createGain();
    const t = a.currentTime + delay;
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + .01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t); o.stop(t + dur + .05);
  }
  const SHOTS = {
    pistole: v => { noise(.14, .7 * v, 2600); tone(160, .08, 'square', .15 * v, 60); },
    mp: v => { noise(.08, .5 * v, 3200); },
    schrot: v => { noise(.35, 1.0 * v, 1100); tone(90, .2, 'sine', .6 * v, 40); },
    sturm: v => { noise(.11, .7 * v, 2200); tone(120, .06, 'square', .2 * v, 50); },
    praezision: v => { noise(.6, 1.0 * v, 1500); tone(70, .35, 'sine', .7 * v, 30); },
    werfer: v => { tone(180, .18, 'sine', .7 * v, 60); noise(.15, .3 * v, 600); },
    minigun: v => { noise(.05, .45 * v, 3600); },
    turm: v => { noise(.06, .35 * v, 3000, 'bandpass', 2); },
    flammen: () => {},
  };
  const api = {
    get on() { return on; },
    toggle() { on = !on; localStorage.setItem('bn_sound', on ? '1' : '0'); if (on) ctx(); return on; },
    unlock() { if (on) ctx(); },
    setListener(x, y) { listener.x = x; listener.y = y; },
    shot(w, x, y) {
      if (!on) return;
      const v = vol(x, y); if (v <= 0.02 || !allow(1)) return;
      (SHOTS[w] || SHOTS.pistole)(v);
    },
    flame(active) {
      if (!on) { if (flame) { flame.g.gain.value = 0; } return; }
      const a = ctx();
      if (!flame) {
        const src = a.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
        const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700;
        const g = a.createGain(); g.gain.value = 0;
        src.connect(f).connect(g).connect(master); src.start();
        flame = { g };
      }
      flame.g.gain.setTargetAtTime(active ? .5 : 0, a.currentTime, .05);
    },
    splat(x, y, big) { if (!on) return; const v = vol(x, y); if (v < .05 || !allow(.6)) return;
      noise(big ? .35 : .18, (big ? .8 : .45) * v, big ? 380 : 600); tone(big ? 70 : 110, .12, 'sine', .3 * v, 40); },
    hit(x, y) { if (!on) return; const v = vol(x, y); if (v < .05 || !allow(.3)) return; noise(.05, .25 * v, 900, 'bandpass', 3); },
    groan(x, y, big) {
      if (!on) return; const v = vol(x, y); if (v < .05 || !allow(.5)) return;
      const a = ctx(), o = a.createOscillator(), lfo = a.createOscillator(), lg = a.createGain(), f = a.createBiquadFilter(), g = a.createGain();
      const t = a.currentTime, base = (big ? 55 : 85) + Math.random() * 30, dur = .9 + Math.random() * .6;
      o.type = 'sawtooth'; o.frequency.setValueAtTime(base, t); o.frequency.linearRampToValueAtTime(base * .7, t + dur);
      lfo.frequency.value = 6 + Math.random() * 4; lg.gain.value = base * .08; lfo.connect(lg).connect(o.frequency);
      f.type = 'bandpass'; f.frequency.value = big ? 300 : 500; f.Q.value = 2;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(.35 * v, t + .15); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(f).connect(g).connect(master); o.start(t); lfo.start(t); o.stop(t + dur); lfo.stop(t + dur);
    },
    roar(x, y) { if (!on) return; const v = vol(x, y) * 1.3; api.groan(x, y, true); noise(1.2, .5 * v, 250); tone(45, 1.2, 'sawtooth', .3 * v, 30); },
    boom(x, y, big = true) {
      if (!on) return; const v = Math.min(1, vol(x, y) * 1.4); if (v < .02) return;
      noise(big ? 1.6 : .6, 1.2 * v, big ? 700 : 1200); tone(60, big ? 1.0 : .4, 'sine', .9 * v, 25);
      setTimeout(() => noise(1.2, .3 * v, 300), 80);
    },
    acid(x, y) { if (!on) return; const v = vol(x, y); if (v < .05) return; noise(.3, .4 * v, 2500, 'highpass'); tone(300, .2, 'sine', .15 * v, 900); },
    spit(x, y) { if (!on) return; const v = vol(x, y); if (v < .05) return; noise(.15, .35 * v, 1800, 'bandpass', 4); },
    hurt() { if (!on) return; tone(110, .18, 'sine', .7, 50); noise(.12, .4, 500); },
    bite(x, y) { if (!on) return; const v = vol(x, y); if (v < .05 || !allow(.4)) return; noise(.1, .5 * v, 700, 'bandpass', 2); },
    reload() { if (!on) return; tone(1200, .03, 'square', .2); tone(700, .05, 'square', .2, null, .25); },
    empty() { if (!on) return; tone(1500, .02, 'square', .15); },
    pick(k) { if (!on) return; const n = k === 'cash' ? [880, 1320] : k === 'med' ? [523, 659, 784] : [440, 660]; n.forEach((f, i) => tone(f, .12, 'triangle', .25, null, i * .07)); },
    throwG() { if (!on) return; noise(.2, .3, 1500, 'bandpass', 2); },
    ability(c) {
      if (!on) return;
      if (c === 'sani') [523, 659, 784, 1046].forEach((f, i) => tone(f, .3, 'sine', .25, null, i * .06));
      else if (c === 'panzer') { tone(60, .6, 'sine', .9, 30); noise(.6, .6, 400); }
      else if (c === 'sturm') { tone(200, .5, 'sawtooth', .2, 800); }
      else { tone(400, .1, 'square', .2); tone(600, .1, 'square', .2, null, .1); tone(800, .15, 'square', .2, null, .2); }
    },
    wave(boss) {
      if (!on) return;
      tone(boss ? 98 : 147, 2.2, 'sawtooth', .25, boss ? 92 : 140); tone(boss ? 104 : 156, 2.2, 'sawtooth', .2, boss ? 98 : 148);
      noise(2, .15, 200);
    },
    cleared() { if (!on) return; [392, 523, 659, 784].forEach((f, i) => tone(f, .35, 'triangle', .25, null, i * .12)); },
    down() { if (!on) return; tone(300, 1.2, 'sawtooth', .25, 80); },
    heart() { if (!on) return; tone(55, .15, 'sine', .8, 40); tone(50, .18, 'sine', .6, 35, .2); },
    click() { if (!on) return; tone(900, .04, 'square', .15); },
    buy() { if (!on) return; [660, 880, 1320].forEach((f, i) => tone(f, .1, 'triangle', .25, null, i * .06)); },
  };
  return api;
})();
