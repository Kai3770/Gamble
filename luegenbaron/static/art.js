'use strict';
/* ==========================================================================
   Lügenbaron – handgebaute SVG-Grafik: Figuren, Karten, Saloon-Kulisse.
   Keine externen Dateien: alles wird hier als SVG-Text erzeugt.
   ========================================================================== */

/* ---------------------------------------------------------------- Figuren */
// Schlüssel = Avatar-ID des Servers (Emoji), Wert = Aussehen der Figur.
const CHARACTERS = {
  '🤠': { title: 'Der Sheriff', bg: '#7a4a22', coat: '#6b3f1f', shirt: '#e8d8b0', skin: '#e8b48a', hair: '#5a3416',
         hat: 'cowboy', hatColor: '#8a5a2b', band: '#3a2010', beard: 'mustache', extras: ['badge'] },
  '🦹': { title: 'Die Bandit', bg: '#4a1717', coat: '#2a2a2a', shirt: '#5a1a1a', skin: '#d9a37a', hair: '#1a1410',
         hat: 'cowboy', hatColor: '#1d1d1d', band: '#8a1a1a', mask: '#b3261e', extras: [] },
  '🧔': { title: 'Der Goldgräber', bg: '#5c5a3a', coat: '#6b5a3a', shirt: '#a8956a', skin: '#e0a882', hair: '#b8b4a8',
         hat: 'cowboy', hatColor: '#6e5a40', band: '#4a3a28', beard: 'big', extras: ['pickaxe'] },
  '👩‍🦰': { title: 'Die Saloon-Chefin', bg: '#6a1a3a', coat: '#8e1b3c', shirt: '#8e1b3c', skin: '#f1c4a0', hair: '#c4471c',
         hat: 'none', hairStyle: 'curls', lips: true, extras: ['feather', 'necklace'] },
  '🕵️': { title: 'Der Spieler', bg: '#1f3a3a', coat: '#22313a', shirt: '#f0f0f0', skin: '#e6b38d', hair: '#2b1d12',
         hat: 'bowler', hatColor: '#2a2a2a', band: '#5a1a1a', beard: 'thin', extras: ['monocle', 'tie'] },
  '🧙': { title: 'Der Wunderheiler', bg: '#3a1f4a', coat: '#4a2a6a', shirt: '#e0d0b0', skin: '#e9b995', hair: '#e8e8e8',
         hat: 'tophat', hatColor: '#5a2d82', band: '#d4a537', beard: 'goatee', extras: ['bowtie'] },
  '👨‍🌾': { title: 'Der Farmer', bg: '#4a6a2a', coat: '#3d5a8a', shirt: '#c94a3a', skin: '#f0b88f', hair: '#b5782a',
         hat: 'straw', extras: ['freckles', 'straw'] },
  '🧛': { title: 'Der Bestatter', bg: '#1a1a24', coat: '#111111', shirt: '#dddddd', skin: '#d8cfc8', hair: '#111111',
         hat: 'tophat', hatColor: '#151515', band: '#3a3a3a', extras: ['shadows', 'bowtie'] },
  '🥷': { title: 'Der Gesetzlose', bg: '#2a2a30', coat: '#333333', shirt: '#4a4a4a', skin: '#b98560', hair: '#111111',
         hat: 'cowboy', hatColor: '#2b2b2b', band: '#7a6a4a', mask: '#262626', extras: ['scar'] },
  '👳': { title: 'Der Reisende', bg: '#6a4a1a', coat: '#b5651d', shirt: '#e9dcc0', skin: '#b07a52', hair: '#1e1a18',
         hat: 'turban', hatColor: '#e9e2d0', band: '#2a8a6a', beard: 'big', extras: [] },
  '🤡': { title: 'Der Gaukler', bg: '#2a3a7a', coat: '#c0392b', shirt: '#f1c40f', skin: '#f3d0b0', hair: '#e67e22',
         hat: 'jester', extras: ['rednose', 'ruff'] },
  '🧝': { title: 'Die Kopfgeldjägerin', bg: '#4a3a2a', coat: '#8a6a3a', shirt: '#5a3a1a', skin: '#e0b090', hair: '#d8c070',
         hat: 'cowboy', hatColor: '#4a3420', band: '#a33', hairStyle: 'long', lips: true, extras: ['poncho'] },
};

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map(v => Math.max(0, Math.min(255, Math.round(v + amt))));
  return '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
}

let svgUid = 0;
const PORTRAIT_CACHE = {};

/**
 * Figur als SVG-Text. mood: 'neutral' | 'scared' | 'dead' | 'happy'
 */
function portrait(av, mood = 'neutral') {
  // Jede eingefügte Grafik braucht eigene IDs: sonst verweist ein Verlauf auf eine
  // ausgeblendete Kopie (z. B. in der Lobby) und Chrome malt das Gesicht schwarz.
  const key = av + '|' + mood;
  if (PORTRAIT_CACHE[key]) return PORTRAIT_CACHE[key].replaceAll('__PID__', 'p' + (++svgUid));
  const c = CHARACTERS[av] || CHARACTERS['🤠'];
  const id = '__PID__';
  const skinD = shade(c.skin, -35), hairD = shade(c.hair, -30);
  const x = c.extras;
  let s = `<svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" class="portrait mood-${mood}">
  <defs>
    <radialGradient id="${id}bg" cx=".5" cy=".35" r=".75"><stop offset="0" stop-color="${shade(c.bg, 40)}"/><stop offset="1" stop-color="${shade(c.bg, -30)}"/></radialGradient>
    <radialGradient id="${id}sk" cx=".42" cy=".38" r=".7"><stop offset="0" stop-color="${shade(c.skin, 18)}"/><stop offset=".75" stop-color="${c.skin}"/><stop offset="1" stop-color="${skinD}"/></radialGradient>
    <linearGradient id="${id}hat" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${shade(c.hatColor || '#555', 25)}"/><stop offset="1" stop-color="${shade(c.hatColor || '#555', -25)}"/></linearGradient>
    <clipPath id="${id}clip"><circle cx="50" cy="50" r="50"/></clipPath>
  </defs>
  <g clip-path="url(#${id}clip)">
  <rect width="100" height="100" fill="url(#${id}bg)"/>
  <circle cx="50" cy="40" r="34" fill="#fff" opacity=".06"/>`;

  // Lange Haare hinter dem Kopf
  if (c.hairStyle === 'long') s += `<path d="M30 40 Q26 74 34 84 L66 84 Q74 74 70 40 Z" fill="${c.hair}"/><path d="M34 60 Q36 76 40 84 M66 60 Q64 76 60 84" stroke="${hairD}" stroke-width="1.2" fill="none"/>`;
  if (c.hairStyle === 'curls') s += `<g fill="${c.hair}">${[[30, 46], [28, 58], [31, 70], [36, 80], [70, 46], [72, 58], [69, 70], [64, 80], [34, 32], [66, 32], [50, 26], [40, 27], [60, 27]].map(([a, b]) => `<circle cx="${a}" cy="${b}" r="8"/>`).join('')}</g>`;

  // Körper
  if (x.includes('poncho')) {
    s += `<path d="M6 100 Q12 70 50 68 Q88 70 94 100 Z" fill="${c.coat}"/>
      <path d="M10 92 Q50 80 90 92" stroke="#c4473a" stroke-width="3" fill="none"/><path d="M8 97 Q50 86 92 97" stroke="#e8d28a" stroke-width="2" fill="none"/>`;
  } else {
    s += `<path d="M8 100 Q12 76 34 71 L66 71 Q88 76 92 100 Z" fill="${c.coat}"/>
      <path d="M34 71 L50 92 L66 71" fill="${c.shirt}"/>
      <path d="M34 71 L44 100 M66 71 L56 100" stroke="${shade(c.coat, -25)}" stroke-width="1.5"/>`;
  }
  if (x.includes('ruff')) s += `<path d="M30 72 ${[...Array(9)].map((_, i) => `Q${33 + i * 4.5} ${i % 2 ? 80 : 66} ${35 + i * 4.5} 72`).join(' ')} L70 72 Q50 82 30 72 Z" fill="#fff" stroke="#ddd"/>`;
  if (x.includes('tie')) s += `<path d="M48 74 L52 74 L54 90 L50 95 L46 90 Z" fill="#9a1a1a"/>`;
  if (x.includes('bowtie')) s += `<path d="M42 73 L50 77 L58 73 L58 81 L50 77 L42 81 Z" fill="${c.band === '#3a3a3a' ? '#222' : '#c0392b'}"/>`;
  if (x.includes('necklace')) s += `<path d="M40 72 Q50 82 60 72" stroke="#f3d27a" stroke-width="1.5" fill="none"/><circle cx="50" cy="78" r="2.4" fill="#e74c3c" stroke="#f3d27a"/>`;
  if (x.includes('badge')) s += `<g transform="translate(26 85)"><polygon points="0,-7 2,-2 7,-2 3,1 4.5,6 0,3 -4.5,6 -3,1 -7,-2 -2,-2" fill="#f2c94c" stroke="#8a6a1a" stroke-width=".8"/></g>`;
  if (x.includes('pickaxe')) s += `<path d="M76 100 L84 70" stroke="#6b4a2a" stroke-width="3"/><path d="M76 68 Q84 64 92 72" stroke="#9aa0a8" stroke-width="3" fill="none"/>`;
  if (x.includes('straw')) s += `<path d="M58 64 L72 70" stroke="#e8c96a" stroke-width="1.5"/>`;

  // Hals & Kopf
  s += `<rect x="43" y="58" width="14" height="15" rx="4" fill="${skinD}"/>
    <ellipse cx="33.5" cy="50" rx="3.6" ry="5.2" fill="${c.skin}"/><ellipse cx="66.5" cy="50" rx="3.6" ry="5.2" fill="${c.skin}"/>
    <ellipse cx="50" cy="48" rx="17" ry="20" fill="url(#${id}sk)"/>`;

  // Kurze Haare / Koteletten
  if (!c.hairStyle && c.hat !== 'turban') s += `<path d="M33 44 Q33 30 50 29 Q67 30 67 44 Q63 36 50 36 Q37 36 33 44 Z" fill="${c.hair}"/><rect x="32.5" y="42" width="3" height="10" rx="1.5" fill="${c.hair}"/><rect x="64.5" y="42" width="3" height="10" rx="1.5" fill="${c.hair}"/>`;
  if (c.hairStyle === 'long') s += `<path d="M33 46 Q32 30 50 29 Q68 30 67 46 Q60 36 50 37 Q40 36 33 46 Z" fill="${c.hair}"/>`;
  if (c.hairStyle === 'curls') s += `<path d="M33 46 Q34 28 50 28 Q66 28 67 46 Q62 34 50 35 Q38 34 33 46 Z" fill="${c.hair}"/>`;

  if (x.includes('shadows')) s += `<ellipse cx="43" cy="47" rx="5" ry="4" fill="#5a4a6a" opacity=".45"/><ellipse cx="57" cy="47" rx="5" ry="4" fill="#5a4a6a" opacity=".45"/>`;

  // Augen
  const eye = (ex) => {
    if (mood === 'dead') return `<path d="M${ex - 3} 44 L${ex + 3} 50 M${ex + 3} 44 L${ex - 3} 50" stroke="#222" stroke-width="2" stroke-linecap="round"/>`;
    if (mood === 'scared') return `<circle cx="${ex}" cy="47" r="3.6" fill="#fff" stroke="#333" stroke-width=".6"/><circle cx="${ex}" cy="47.5" r="1.3" fill="#111"/>`;
    if (mood === 'happy') return `<path d="M${ex - 3} 48 Q${ex} 44 ${ex + 3} 48" stroke="#222" stroke-width="2" fill="none" stroke-linecap="round"/>`;
    return `<g class="eye"><ellipse cx="${ex}" cy="47" rx="2.2" ry="2.6" fill="#222"/><circle cx="${ex + .8}" cy="46" r=".7" fill="#fff"/></g>`;
  };
  s += eye(43) + eye(57);
  // Augenbrauen
  const browY = mood === 'scared' ? 39 : 41.5;
  const tilt = mood === 'scared' ? -2 : (av === '🦹' || av === '🥷' ? 2 : 0);
  s += `<path d="M38.5 ${browY + tilt} L46 ${browY - tilt}" stroke="${hairD}" stroke-width="2.3" stroke-linecap="round"/>
        <path d="M54 ${browY - tilt} L61.5 ${browY + tilt}" stroke="${hairD}" stroke-width="2.3" stroke-linecap="round"/>`;
  if (x.includes('scar')) s += `<path d="M38 40 L46 54" stroke="#8a3a2a" stroke-width="1.3"/><path d="M40 44 L43 43 M41 47 L44 46 M42 50 L45 49" stroke="#8a3a2a" stroke-width=".8"/>`;
  if (x.includes('monocle')) s += `<circle cx="57" cy="47" r="5" fill="#cfe8ff" fill-opacity=".25" stroke="#d4a537" stroke-width="1.3"/><path d="M62 49 Q68 62 64 72" stroke="#d4a537" stroke-width=".8" fill="none"/>`;

  // Nase
  s += x.includes('rednose')
    ? `<circle cx="50" cy="53" r="4" fill="#e74c3c"/><circle cx="48.8" cy="51.8" r="1.2" fill="#fff" opacity=".7"/>`
    : `<path d="M50 47 Q54 54 50 56 Q48 56.5 47 55.5" stroke="${skinD}" stroke-width="1.6" fill="none" stroke-linecap="round"/>`;
  if (x.includes('freckles')) s += `<g fill="#b5653a" opacity=".7">${[[41, 53], [43, 55], [39, 55], [59, 53], [57, 55], [61, 55]].map(([a, b]) => `<circle cx="${a}" cy="${b}" r=".8"/>`).join('')}</g>`;

  // Mund (nicht sichtbar unter Halstuch)
  if (!c.mask) {
    const lip = c.lips ? '#b0303a' : '#6a2a1a';
    if (mood === 'scared') s += `<ellipse cx="50" cy="62.5" rx="3.2" ry="4.2" fill="#3a0f0a"/>`;
    else if (mood === 'dead') s += `<path d="M44 63 Q47 61 50 63 Q53 65 56 63" stroke="${lip}" stroke-width="1.6" fill="none"/><path d="M53 64 Q54 68 53 70" stroke="#e85a8a" stroke-width="2" fill="none"/>`;
    else if (mood === 'happy' || av === '🤡') s += `<path d="M43 60 Q50 68 57 60 Z" fill="#5a1a14"/><path d="M45 61 Q50 63 55 61" stroke="#fff" stroke-width="1.4"/>`;
    else s += `<path d="M45 61.5 Q50 ${c.lips ? 64.5 : 63.5} 55 61.5" stroke="${lip}" stroke-width="${c.lips ? 2.4 : 1.7}" fill="none" stroke-linecap="round"/>`;
  }

  // Bärte
  const beard = c.hair === '#e8e8e8' ? '#f0f0f0' : c.hair;
  if (c.beard === 'big') s += `<path d="M33 50 Q33 77 50 81 Q67 77 67 50 Q63 63 56 63 Q50 60 44 63 Q37 63 33 50 Z" fill="${beard}"/><path d="M40 66 Q43 74 46 70 M54 70 Q57 74 60 66" stroke="${shade(beard, -30)}" stroke-width="1" fill="none"/>`;
  if (c.beard === 'goatee') s += `<path d="M45.5 64 Q50 77 54.5 64 Q50 66 45.5 64 Z" fill="${beard}"/>`;
  if (c.beard === 'mustache' || c.beard === 'big') s += `<path d="M39 59 Q44 54 50 57.5 Q56 54 61 59 Q58 61.5 55 60 Q52 59 50 60 Q48 59 45 60 Q42 61.5 39 59 Z" fill="${shade(beard, -10)}"/>`;
  if (c.beard === 'thin') s += `<path d="M42 59.5 Q50 55.5 58 59.5" stroke="${c.hair}" stroke-width="1.6" fill="none"/>`;

  // Halstuch-Maske
  if (c.mask) s += `<path d="M31 52 Q50 59 69 52 L69 66 Q50 82 31 66 Z" fill="${c.mask}"/>
    <path d="M42 70 L50 84 L58 70" fill="${shade(c.mask, -15)}"/>
    <g fill="${shade(c.mask, 50)}" opacity=".6"><circle cx="40" cy="61" r="1"/><circle cx="50" cy="64" r="1"/><circle cx="60" cy="61" r="1"/><circle cx="45" cy="68" r="1"/><circle cx="55" cy="68" r="1"/></g>`;

  // Angstschweiß
  if (mood === 'scared') s += `<path d="M66 38 Q69 44 66 46 Q63 44 66 38 Z" fill="#9fd6ff" class="sweat"/>`;

  // Hüte
  const H = `url(#${id}hat)`;
  if (c.hat === 'cowboy') s += `<path d="M17 35 Q50 26 83 35 Q86 40 76 39 Q50 33 24 39 Q14 40 17 35 Z" fill="${shade(c.hatColor, -10)}"/>
    <path d="M33 36 Q31 15 42 14 Q47 18 50 15 Q53 18 58 14 Q69 15 67 36 Q50 32 33 36 Z" fill="${H}"/>
    <path d="M33.5 31 Q50 27.5 66.5 31 L67 35.5 Q50 31.5 33 35.5 Z" fill="${c.band}"/>`;
  if (c.hat === 'bowler') s += `<ellipse cx="50" cy="32" rx="24" ry="4.5" fill="${shade(c.hatColor, -10)}"/>
    <path d="M34 32 Q34 11 50 11 Q66 11 66 32 Z" fill="${H}"/><path d="M34.5 28 L65.5 28 L66 32 L34 32 Z" fill="${c.band}"/>`;
  if (c.hat === 'tophat') s += `<ellipse cx="50" cy="32" rx="24" ry="4.5" fill="${shade(c.hatColor, -10)}"/>
    <path d="M36 32 L38 2 L62 2 L64 32 Z" fill="${H}"/><path d="M37.2 24 L62.8 24 L63.4 31 L36.6 31 Z" fill="${c.band}"/>
    <ellipse cx="50" cy="2" rx="12" ry="2" fill="${shade(c.hatColor, 15)}"/>`;
  if (c.hat === 'straw') s += `<ellipse cx="50" cy="34" rx="33" ry="7" fill="#d9b85a"/>
    <path d="M35 34 Q35 16 50 16 Q65 16 65 34 Z" fill="#e8cc72"/>
    <path d="M35 29 L65 29" stroke="#b5452e" stroke-width="3"/>
    <g stroke="#b8963c" stroke-width=".6" opacity=".7">${[...Array(8)].map((_, i) => `<path d="M${22 + i * 8} 31 L${20 + i * 8} 39"/>`).join('')}</g>`;
  if (c.hat === 'turban') s += `<ellipse cx="50" cy="31" rx="21" ry="13" fill="${c.hatColor}"/>
    <path d="M30 34 Q50 20 70 30 M30 28 Q52 16 70 24 M32 22 Q50 30 68 36" stroke="${shade(c.hatColor, -30)}" stroke-width="1.4" fill="none"/>
    <circle cx="50" cy="28" r="3.5" fill="${c.band}" stroke="#f2c94c" stroke-width="1.2"/>`;
  if (c.hat === 'jester') s += `<path d="M32 36 Q26 14 12 12 Q22 22 24 36 Z" fill="#c0392b"/><path d="M68 36 Q74 14 88 12 Q78 22 76 36 Z" fill="#c0392b"/>
    <path d="M34 36 Q40 4 50 2 Q60 4 66 36 Z" fill="#f1c40f"/><path d="M32 36 Q50 30 68 36 L68 40 Q50 34 32 40 Z" fill="#2c3e50"/>
    <circle cx="12" cy="12" r="3" fill="#f1c40f"/><circle cx="88" cy="12" r="3" fill="#f1c40f"/><circle cx="50" cy="2.5" r="3" fill="#c0392b"/>`;
  if (x.includes('feather')) s += `<path d="M64 30 Q80 8 74 2 Q70 14 62 28 Z" fill="#2ecc71"/><path d="M64 30 Q72 16 74 3" stroke="#1e8449" stroke-width=".8" fill="none"/><circle cx="64" cy="31" r="2.5" fill="#f1c40f"/>`;

  s += `</g><circle cx="50" cy="50" r="49" fill="none" stroke="rgba(0,0,0,.35)" stroke-width="2"/></svg>`;
  PORTRAIT_CACHE[key] = s;
  return s.replaceAll('__PID__', 'p' + (++svgUid));
}

/* ---------------------------------------------------------------- Karten */
const CARD_COLORS = {
  stern: ['#f5c518', '#a87800', '#d9a400'],
  mond: ['#6f9bff', '#1f3f99', '#3f6fd8'],
  sonne: ['#ffb347', '#c2410c', '#e2631d'],
  joker: ['#c084fc', '#5b1d8a', '#8e3fc8'],
};

function suitArt(suit, uid) {
  const [l, d] = CARD_COLORS[suit];
  const g = `url(#${uid}g)`;
  const grad = `<defs><radialGradient id="${uid}g" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="${shade(l, 50)}"/><stop offset=".5" stop-color="${l}"/><stop offset="1" stop-color="${d}"/></radialGradient></defs>`;
  if (suit === 'stern') {
    const pts = [...Array(10)].map((_, i) => { const r = i % 2 ? 16 : 40, a = -Math.PI / 2 + i * Math.PI / 5; return `${50 + r * Math.cos(a)},${50 + r * Math.sin(a)}`; }).join(' ');
    const rays = [...Array(16)].map((_, i) => { const a = i * Math.PI / 8; return `<path d="M${50 + 30 * Math.cos(a)} ${50 + 30 * Math.sin(a)} L${50 + 48 * Math.cos(a)} ${50 + 48 * Math.sin(a)}"/>`; }).join('');
    return grad + `<g stroke="${l}" stroke-width="1.2" opacity=".45">${rays}</g><polygon points="${pts}" fill="${g}" stroke="${d}" stroke-width="2.2" stroke-linejoin="round"/><circle cx="50" cy="50" r="6" fill="${shade(l, 60)}" stroke="${d}" stroke-width="1.5"/>`;
  }
  if (suit === 'mond') {
    return grad + `<path d="M62 8 A42 42 0 1 0 62 92 A34 34 0 1 1 62 8 Z" fill="${g}" stroke="${d}" stroke-width="2.2"/>
      <circle cx="30" cy="40" r="3" fill="${d}" opacity=".35"/><circle cx="26" cy="60" r="4.5" fill="${d}" opacity=".3"/><circle cx="38" cy="74" r="2.5" fill="${d}" opacity=".35"/>
      <path d="M46 40 Q49 44 46 46" stroke="${d}" stroke-width="2" fill="none"/><path d="M42 60 Q46 63 50 60" stroke="${d}" stroke-width="2" fill="none"/>
      <g fill="${l}">${[[78, 26, 4], [86, 52, 3], [74, 74, 5]].map(([a, b, r]) => `<path d="M${a} ${b - r * 2} L${a + r * .5} ${b - r * .5} L${a + r * 2} ${b} L${a + r * .5} ${b + r * .5} L${a} ${b + r * 2} L${a - r * .5} ${b + r * .5} L${a - r * 2} ${b} L${a - r * .5} ${b - r * .5} Z"/>`).join('')}</g>`;
  }
  if (suit === 'sonne') {
    const rays = [...Array(12)].map((_, i) => { const a = i * Math.PI / 6, b = a + Math.PI / 12, e = a - Math.PI / 12; return `<polygon points="${50 + 46 * Math.cos(a)},${50 + 46 * Math.sin(a)} ${50 + 28 * Math.cos(b)},${50 + 28 * Math.sin(b)} ${50 + 28 * Math.cos(e)},${50 + 28 * Math.sin(e)}"/>`; }).join('');
    return grad + `<g fill="${l}" stroke="${d}" stroke-width="1.5" stroke-linejoin="round">${rays}</g><circle cx="50" cy="50" r="27" fill="${g}" stroke="${d}" stroke-width="2.2"/>
      <circle cx="42" cy="46" r="2.6" fill="${d}"/><circle cx="58" cy="46" r="2.6" fill="${d}"/><path d="M39 56 Q50 66 61 56" stroke="${d}" stroke-width="2.4" fill="none" stroke-linecap="round"/>
      <circle cx="36" cy="54" r="3.5" fill="#ff7a5a" opacity=".5"/><circle cx="64" cy="54" r="3.5" fill="#ff7a5a" opacity=".5"/>`;
  }
  // Joker
  return grad + `<path d="M22 44 Q14 18 2 14 Q14 30 18 50 Z" fill="${l}" stroke="${d}" stroke-width="1.5"/><path d="M78 44 Q86 18 98 14 Q86 30 82 50 Z" fill="#2ecc71" stroke="#1e8449" stroke-width="1.5"/>
    <path d="M26 46 Q34 6 50 4 Q66 6 74 46 Z" fill="${g}" stroke="${d}" stroke-width="1.5"/>
    <circle cx="2" cy="14" r="4" fill="#f5c518"/><circle cx="98" cy="14" r="4" fill="#f5c518"/><circle cx="50" cy="4" r="4" fill="#f5c518"/>
    <path d="M24 46 Q50 40 76 46 L74 52 Q50 46 26 52 Z" fill="#f5c518" stroke="#a87800"/>
    <ellipse cx="50" cy="68" rx="22" ry="24" fill="#fff6ee" stroke="${d}" stroke-width="2"/>
    <path d="M38 62 L44 58 L46 64 Z M62 62 L56 58 L54 64 Z" fill="${d}"/>
    <path d="M36 74 Q50 92 64 74 Q50 82 36 74 Z" fill="#9a1a2a"/><path d="M40 76 Q50 80 60 76" stroke="#fff" stroke-width="2"/>
    <circle cx="50" cy="70" r="3" fill="#e74c3c"/><path d="M34 60 Q30 66 36 70 M66 60 Q70 66 64 70" stroke="${d}" stroke-width="1" fill="none"/>`;
}

const CARD_NAMES = { stern: 'STERN', mond: 'MOND', sonne: 'SONNE', joker: 'JOKER' };

function cardSVG(suit) {
  const uid = 'c' + (++svgUid);
  const [l, d, m] = CARD_COLORS[suit];
  const corner = (tx, ty, rot) => `<g transform="translate(${tx} ${ty}) rotate(${rot})"><g transform="translate(-9 -9) scale(.18)">${suitArt(suit, uid + 'k' + rot)}</g></g>`;
  return `<svg viewBox="0 0 120 170" xmlns="http://www.w3.org/2000/svg" class="card-svg">
    <defs><linearGradient id="${uid}p" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fffaf0"/><stop offset="1" stop-color="#ecdcb8"/></linearGradient>
    <pattern id="${uid}dots" width="8" height="8" patternUnits="userSpaceOnUse"><circle cx="4" cy="4" r=".7" fill="${m}" opacity=".18"/></pattern></defs>
    <rect x="1" y="1" width="118" height="168" rx="10" fill="url(#${uid}p)"/>
    <rect x="1" y="1" width="118" height="168" rx="10" fill="url(#${uid}dots)"/>
    <rect x="7" y="7" width="106" height="156" rx="7" fill="none" stroke="${m}" stroke-width="1.6"/>
    <rect x="10" y="10" width="100" height="150" rx="5" fill="none" stroke="${m}" stroke-width=".6" opacity=".6"/>
    ${[[10, 10, 0], [110, 10, 90], [110, 160, 180], [10, 160, 270]].map(([a, b, r]) => `<path transform="translate(${a} ${b}) rotate(${r})" d="M0 14 Q0 0 14 0 M4 14 Q4 4 14 4" stroke="${m}" stroke-width="1.2" fill="none"/>`).join('')}
    <g transform="translate(22 38) scale(.76)">${suitArt(suit, uid)}</g>
    ${corner(19, 22, 0)}${corner(101, 148, 180)}
    <path d="M24 130 L96 130 L92 140 L96 150 L24 150 L28 140 Z" fill="${m}"/>
    <text x="60" y="144.5" text-anchor="middle" font-family="Rockwell, Georgia, serif" font-weight="900" font-size="12" letter-spacing="2" fill="#fff">${CARD_NAMES[suit]}</text>
  </svg>`;
}

let BACK_SVG = null;
function cardBackSVG() {
  if (BACK_SVG) return BACK_SVG.replaceAll('__CBID__', 'cb' + (++svgUid));
  const uid = '__CBID__';
  BACK_SVG = `<svg viewBox="0 0 120 170" xmlns="http://www.w3.org/2000/svg" class="card-svg">
    <defs>
      <linearGradient id="${uid}r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#7a1a1a"/><stop offset="1" stop-color="#3a0808"/></linearGradient>
      <pattern id="${uid}lat" width="14" height="14" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width="14" height="14" fill="none"/><path d="M0 7 H14 M7 0 V14" stroke="#e0b25a" stroke-width=".7" opacity=".35"/><circle cx="7" cy="7" r="1.4" fill="#e0b25a" opacity=".5"/>
      </pattern>
    </defs>
    <rect x="1" y="1" width="118" height="168" rx="10" fill="#f1e2bd"/>
    <rect x="6" y="6" width="108" height="158" rx="7" fill="url(#${uid}r)"/>
    <rect x="6" y="6" width="108" height="158" rx="7" fill="url(#${uid}lat)"/>
    <rect x="11" y="11" width="98" height="148" rx="5" fill="none" stroke="#e0b25a" stroke-width="1.2"/>
    <circle cx="60" cy="85" r="27" fill="#3a0808" stroke="#e0b25a" stroke-width="2"/>
    <circle cx="60" cy="85" r="22" fill="none" stroke="#e0b25a" stroke-width=".8" stroke-dasharray="2 2"/>
    <text x="60" y="92" text-anchor="middle" font-family="Rockwell, Georgia, serif" font-weight="900" font-size="20" fill="#e0b25a">LB</text>
    <polygon points="60,20 63,28 71,28 65,33 67,41 60,36 53,41 55,33 49,28 57,28" fill="#e0b25a"/>
    <polygon points="60,129 63,137 71,137 65,142 67,150 60,145 53,150 55,142 49,137 57,137" fill="#e0b25a"/>
  </svg>`;
  return BACK_SVG.replaceAll('__CBID__', 'cb' + (++svgUid));
}

/* ---------------------------------------------------------------- Kulisse */
function backdropSVG() {
  // Rückwand mit Regalen und Flaschen (feste Zufallsfolge, damit es bei allen gleich aussieht)
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const bottleColors = ['#2e6b3a', '#7a3b12', '#a8791c', '#3a4a6a', '#5a1a2a', '#c8d8c0', '#8a5a2a'];
  let bottles = '';
  for (const shelfY of [118, 236]) {
    let x = 40;
    while (x < 1560) {
      if (x > 300 && x < 640 && shelfY === 118) { x = 640; continue; } // Platz fürs Schild
      const w = 16 + rnd() * 14, h = 44 + rnd() * 44, col = bottleColors[Math.floor(rnd() * bottleColors.length)];
      const neck = 5 + rnd() * 4;
      const y = shelfY - h;
      bottles += `<g><rect x="${x}" y="${y + h * .32}" width="${w}" height="${h * .68}" rx="${w * .25}" fill="${col}" opacity=".9"/>
        <rect x="${x + w / 2 - neck / 2}" y="${y}" width="${neck}" height="${h * .36}" rx="2" fill="${col}"/>
        <rect x="${x + w / 2 - neck / 2 - 1}" y="${y - 3}" width="${neck + 2}" height="5" fill="#3a2a1a"/>
        <rect x="${x + 2}" y="${y + h * .55}" width="${w - 4}" height="${h * .2}" fill="#f1e2bd" opacity=".75"/>
        <rect x="${x + 3}" y="${y + h * .36}" width="3" height="${h * .55}" rx="1.5" fill="#fff" opacity=".25"/></g>`;
      if (rnd() < .2) bottles += `<path d="M${x + w + 8} ${shelfY} L${x + w + 6} ${shelfY - 22} L${x + w + 22} ${shelfY - 22} L${x + w + 20} ${shelfY} Z" fill="#d9c8a0" opacity=".35"/>`;
      x += w + 10 + rnd() * 22;
    }
  }
  return `<svg viewBox="0 0 1600 300" preserveAspectRatio="xMidYMax slice" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="bdw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a170b"/><stop offset="1" stop-color="#3d2312"/></linearGradient></defs>
    <rect width="1600" height="300" fill="url(#bdw)"/>
    ${[...Array(20)].map((_, i) => `<rect x="${i * 80}" y="0" width="2" height="300" fill="#000" opacity=".25"/>`).join('')}
    ${bottles}
    ${[118, 236].map(y => `<rect x="0" y="${y}" width="1600" height="12" fill="#5a3418"/><rect x="0" y="${y + 12}" width="1600" height="5" fill="#000" opacity=".35"/>`).join('')}
    <g transform="translate(470 64)">
      <rect x="-150" y="-42" width="300" height="84" rx="8" fill="#1a0e06" stroke="#e0b25a" stroke-width="4"/>
      <rect x="-140" y="-32" width="280" height="64" rx="4" fill="none" stroke="#e0b25a" stroke-width="1" stroke-dasharray="4 4"/>
      <text x="0" y="14" text-anchor="middle" font-family="Rockwell, Georgia, serif" font-weight="900" font-size="42" letter-spacing="6" fill="#e0b25a">SALOON</text>
      <path d="M-100 -62 L-80 -42 M100 -62 L80 -42" stroke="#555" stroke-width="2"/>
    </g>
  </svg>`;
}

function lampSVG() {
  return `<svg viewBox="0 0 120 120" xmlns="http://www.w3.org/2000/svg">
    <defs><linearGradient id="lshade" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#1f4a2a"/><stop offset=".5" stop-color="#3a7a4a"/><stop offset="1" stop-color="#1f4a2a"/></linearGradient>
    <radialGradient id="lbulb"><stop offset="0" stop-color="#fff8d0"/><stop offset=".5" stop-color="#ffd36b"/><stop offset="1" stop-color="#ffb030" stop-opacity="0"/></radialGradient></defs>
    <rect x="58" y="0" width="4" height="52" fill="#222"/>
    <path d="M30 86 L44 52 L76 52 L90 86 Z" fill="url(#lshade)" stroke="#d4a537" stroke-width="2"/>
    <ellipse cx="60" cy="86" rx="30" ry="5" fill="#d4a537"/>
    <circle cx="60" cy="88" r="14" fill="url(#lbulb)" class="bulb"/>
  </svg>`;
}

/* ---------------------------------------------------------------- Einschussloch */
function crackSVG(x, y) {
  let lines = '';
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * Math.PI * 2 + Math.random() * .3;
    let px = x, py = y, d = '';
    d += `M${px} ${py}`;
    const len = 80 + Math.random() * 260;
    for (let k = 1; k <= 5; k++) {
      px = x + Math.cos(a + (Math.random() - .5) * .35) * len * k / 5;
      py = y + Math.sin(a + (Math.random() - .5) * .35) * len * k / 5;
      d += ` L${px.toFixed(1)} ${py.toFixed(1)}`;
    }
    lines += `<path d="${d}" stroke="#fff" stroke-width="${(1.8 - i % 3 * .4).toFixed(1)}" fill="none" opacity=".75"/>`;
  }
  const ring = [40, 70, 110].map(r => `<circle cx="${x}" cy="${y}" r="${r + Math.random() * 15}" fill="none" stroke="#fff" stroke-width=".8" stroke-dasharray="${10 + Math.random() * 20} ${8 + Math.random() * 14}" opacity=".5"/>`).join('');
  return `<svg width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">${lines}${ring}
    <circle cx="${x}" cy="${y}" r="16" fill="#111"/><circle cx="${x}" cy="${y}" r="22" fill="none" stroke="#fff" stroke-width="3" opacity=".6"/>
    <circle cx="${x - 4}" cy="${y - 4}" r="5" fill="#333"/></svg>`;
}
