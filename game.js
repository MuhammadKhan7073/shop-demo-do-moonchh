/* The haircut game. Three tools, each cuts only its own hair:
   clippers  outside the chalk line, drag; they overheat, and crossing the line leaves a bald patch
   scissors  on top of the head, tap to snip
   razor     the beard, drag slowly; too fast is a nick
   Customers sway, sneeze and take calls. Three mistakes and they walk out. */
(() => {
  const box = document.querySelector('#game');
  if (!box) return;
  const q = s => box.querySelector(s);
  const cv = q('#gameCanvas'), cx = cv.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const N = 720, G = 60, C = N / G, BG = SHOP.game.background, RGB = [1, 3, 5].map(i => parseInt(BG.slice(i, i + 2), 16)), SHOPNAME = SHOP.name[0];
  /* The English text is the key, src/words.json has the Urdu. put() remembers it, so the language can change at any moment. */
  const T = (en, n = '') => (lang === 'ur' && SHOP.game.ur[en] || en).replace('{n}', n).replace('{shop}', say(SHOP.name));
  const put = (node, en, n = '') => { node.dataset.t = en; node.dataset.n = n; const s = T(en, n); if (node.textContent !== s) node.textContent = s; };
  const face = (size, bold) => lang === 'ur' ? `${bold} ${Math.round(size * .8)}px Urdu, Body, Arial, sans-serif` : `${bold} ${size}px Body, Arial, sans-serif`;
  function relabel() {
    box.querySelectorAll('[data-t]').forEach(n => put(n, n.dataset.t, n.dataset.n));
    box.querySelectorAll('[data-label]').forEach(n => n.setAttribute('aria-label', T(n.dataset.label)));
    if (lang === 'ur') document.fonts.load('700 46px Urdu', 'آ');       // the picture needs the letters ready
  }
  const TOOLS = { clippers: { r: 40 }, scissors: { r: 36 }, razor: { r: 27 } };
  const PEOPLE = [
    { id: 'student', name: 'The student', secs: 14, sway: 1.1, face: [351, 352, 62, 64], chin: 512, half: 142, beard: 999, skin: '#e8a779',
      say: 'Bhai, exam is over. Take it all off.', tip: [['clippers', 'Drag. Stay outside the white line.'], ['scissors', 'Tap the hair on top.']] },
    { id: 'uncle', name: 'The uncle', secs: 19, sway: 1.7, sneeze: 2, face: [360, 306, 84, 50], chin: 505, half: 172, beard: 346, skin: '#bd7d4f',
      say: 'Beta, shaadi is tonight. Careful.', tip: [['razor', 'For the beard. Go slowly.'], ['', 'He sneezes. Lift your hand!']] },
    { id: 'groom', name: 'The groom', secs: 16, sway: 2.6, sneeze: 1, call: 2, face: [360, 300, 62, 40], chin: 440, half: 112, beard: 346, skin: '#dd9c70',
      say: 'She arrives in ten minutes. Please.', tip: [['', 'He moves a lot.'], ['', 'Phone rings? Lift your hand!']] }
  ];
  const sheetOf = () => { const c = document.createElement('canvas'); c.width = c.height = N; return c; };
  const layers = { clippers: sheetOf(), scissors: sheetOf(), razor: sheetOf() }, hurt = sheetOf(), line = sheetOf();
  let state = 'idle', who = 0, zone = null, head = null, count = {}, left = {}, time = 0, clock = 0, last = 0, raf = 0;
  let tool = 'clippers', hand = null, prev = null, heat = 0, jam = 0, snip = 0, bits = [], angle = 0, shout = '', shoutT = 0, grace = 0;
  let speed = 0, lives = 3, events = [], jolt = 0, points = 0, rows = [], quiet = false;

  const load = p => p.pics || (p.pics = Promise.all(['before', 'after'].map(v => {
    const i = new Image();
    i.src = `assets/game/${p.id}-${v}.webp`;
    return i.decode().then(() => i);
  })).catch(e => { p.pics = null; throw e; }));

  const skull = document.createElement('canvas'); let shaved = [];

  /* Split the wild hair into the part each tool may cut. */
  function prepare(p) {
    const S = 360, k = N / S, small = document.createElement('canvas');
    small.width = small.height = S;
    const g = small.getContext('2d', { willReadFrequently: true });
    const read = i => { g.drawImage(i, 0, 0, S, S); return g.getImageData(0, 0, S, S).data; };
    const a = read(p.pics2[0]), b = read(p.pics2[1]);
    const masks = { clippers: g.createImageData(S, S), scissors: g.createImageData(S, S), razor: g.createImageData(S, S) }, whole = g.createImageData(S, S);
    const tally = {}; head = new Uint8Array(S * S); zone = new Array(G * G).fill('');
    const votes = Array.from({ length: G * G }, () => ({ clippers: 0, scissors: 0, razor: 0 }));
    // finished head: in each row, everything between its left and right edge
    const edge = Array.from({ length: S }, (_, y) => {
      let l = -1, r = -1, run = 0;
      if (y * k < p.chin) for (let x = 0; x < S; x++) {
        const o = (y * S + x) * 4;
        run = Math.abs(x * k - 360) < p.half && Math.abs(b[o] - RGB[0]) + Math.abs(b[o + 1] - RGB[1]) + Math.abs(b[o + 2] - RGB[2]) > 60 ? run + 1 : 0;
        if (run >= 3) { if (l < 0) l = x - 2; r = x; }
      }
      return [l, r];
    }).map((_, y, all) => {      // even out stray rows so the line is smooth
      const near = all.slice(Math.max(0, y - 4), y + 5).filter(e => e[0] >= 0), mid = v => v.sort((a, b) => a - b)[v.length >> 1];
      return all[y][0] < 0 ? all[y] : [mid(near.map(e => e[0])), mid(near.map(e => e[1]))];
    });
    for (let i = 0; i < S * S; i++) {
      const x = (i % S) * k, y = (i / S | 0) * k, o = i * 4, [l, r] = edge[i / S | 0];
      const inHead = l >= 0 && i % S >= l && i % S <= r;
      if (inHead) { head[i] = 1; whole.data[o + 3] = 255; }
      const t = !inHead ? 'clippers' : y > p.beard ? 'razor' : 'scissors';
      masks[t].data[o + 3] = 255;
      if (Math.abs(a[o] - b[o]) + Math.abs(a[o + 1] - b[o + 1]) + Math.abs(a[o + 2] - b[o + 2]) > 75) votes[(y / C | 0) * G + (x / C | 0)][t]++;
    }
    for (const t in layers) {
      const h = layers[t].getContext('2d');
      h.globalCompositeOperation = 'source-over'; h.clearRect(0, 0, N, N);
      g.putImageData(masks[t], 0, 0); h.drawImage(small, 0, 0, N, N);
      h.globalCompositeOperation = 'source-in'; h.drawImage(p.pics2[0], 0, 0, N, N);
      h.globalCompositeOperation = 'destination-out';
      tally[t] = 0;
    }
    votes.forEach((v, i) => {
      const t = Object.keys(v).sort((m, n) => v[n] - v[m])[0];
      if (v[t] > 14 && !onFace((i % G + .5) * C, ((i / G | 0) + .5) * C)) { zone[i] = t; tally[t]++; }
    });
    count = tally; left = { ...tally };
    // the barber's chalk line round the finished head
    g.putImageData(whole, 0, 0);
    skull.width = skull.height = S; skull.getContext('2d').drawImage(small, 0, 0); shaved = [];
    const l = line.getContext('2d');
    l.globalCompositeOperation = 'source-over'; l.clearRect(0, 0, N, N);
    for (let d = 0; d < 12; d++) l.drawImage(small, Math.cos(d / 1.91) * 4, Math.sin(d / 1.91) * 4, N, N);
    l.globalCompositeOperation = 'source-in'; l.fillStyle = '#fff6e4'; l.fillRect(0, 0, N, N);
    l.globalCompositeOperation = 'destination-out'; l.drawImage(small, 0, 0, N, N); l.fillRect(0, p.chin - 8, N, N);
    hurt.getContext('2d').clearRect(0, 0, N, N);
  }
  const onFace = (x, y) => { const [a, b, c, d] = PEOPLE[who].face; return ((x - a) / c) ** 2 + ((y - b) / d) ** 2 < 1; };
  const inside = (x, y) => { const i = (y / 2 | 0) * 360 + (x / 2 | 0); return x >= 0 && y >= 0 && x < N && y < N && !!head[i]; };
  /* deep inside: past the line by more than a slip of the hand */
  const deep = (x, y) => inside(x, y) && inside(x - 15, y) && inside(x + 15, y) && inside(x, y - 15) && inside(x, y + 15);

  /* ---------- sound: clipper buzz, snips, buzzer ---------- */
  let ac, buzz;
  function audio() {
    if (ac || quiet) return;
    try {
      ac = new (window.AudioContext || window.webkitAudioContext)();
      const o = ac.createOscillator(), f = ac.createBiquadFilter();
      buzz = ac.createGain(); buzz.gain.value = 0;
      o.type = 'sawtooth'; o.frequency.value = 118; f.type = 'lowpass'; f.frequency.value = 900;
      o.connect(f); f.connect(buzz); buzz.connect(ac.destination); o.start();
    } catch (e) { ac = null; }
  }
  const hum = on => { if (ac) buzz.gain.setTargetAtTime(on && !quiet ? .04 : 0, ac.currentTime, .02); };
  function beep(freq, len, type = 'square', vol = .05) {
    if (!ac || quiet) return;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.value = freq; g.gain.setValueAtTime(vol, ac.currentTime); g.gain.exponentialRampToValueAtTime(.0001, ac.currentTime + len);
    o.connect(g); g.connect(ac.destination); o.start(); o.stop(ac.currentTime + len);
  }

  /* A clipper slip: one shaved stripe from the edge of his hair down towards the brow. */
  function stripe(h, x) {
    const p = PEOPLE[who], top = u => { let y = 0; while (y < p.chin && !inside(u, y)) y += 2; return y; };
    const room = u => { const y = top(u); let d = 0; while (d < 84 && inside(u, y + d + 8) && !onFace(u, y + d + 8)) d += 4; return y < p.face[1] ? d : 0; };
    let u = x;
    for (let n = 0; n < 60 && (room(u) < 44 || shaved.some(s => Math.abs(s - u) < 44)); n++) u = 360 + (n % 2 ? 1 : -1) * n * 5;
    shaved.push(u);
    const y = top(u) - 14, d = room(u) + 14, w = 19;
    const path = (c, from) => { c.beginPath(); c.moveTo(u - w, from); c.lineTo(u - w, y + d - w); c.arc(u, y + d - w, w, Math.PI, 0, true); c.lineTo(u + w, from); c.closePath(); };
    for (const t in layers) { const c = layers[t].getContext('2d'); path(c, y + 8); c.fill(); }
    path(h, y - 40); h.fillStyle = p.skin; h.fill(); h.lineWidth = 4; h.strokeStyle = '#17110d'; h.stroke();
    h.globalCompositeOperation = 'destination-in'; h.drawImage(skull, 0, 0, N, N);   // never outside the head
  }

  function mistake(text, x, y, kind) {
    if (grace > 0 || state !== 'play') return;
    grace = 1; lives--; shout = text; shoutT = 1.1; beep(120, .35, 'sawtooth', .09);
    if (navigator.vibrate) navigator.vibrate([70, 40, 70]);
    const h = hurt.getContext('2d');
    h.save(); h.translate(x, y); h.lineWidth = 5; h.strokeStyle = '#17110d';
    if (kind === 'bald') { h.restore(); h.save(); stripe(h, x); }
    else { h.rotate(-.5); h.fillStyle = '#f3dcc0'; h.beginPath(); h.rect(-30, -10, 60, 20); h.fill(); h.stroke(); h.fillStyle = '#c9a27c'; h.fillRect(-10, -8, 20, 16); }
    h.restore();
    marks();
    if (lives <= 0) end(false);
  }

  function clear(t, x, y) {
    const r = TOOLS[t].r, h = layers[t].getContext('2d'), k = r / C;
    h.beginPath(); h.arc(x, y, r, 0, 7); h.fill();
    for (let j = Math.max(0, Math.floor(y / C - k)); j <= Math.min(G - 1, y / C + k); j++)
      for (let i = Math.max(0, Math.floor(x / C - k)); i <= Math.min(G - 1, x / C + k); i++)
        if (zone[j * G + i] === t && (i + .5 - x / C) ** 2 + (j + .5 - y / C) ** 2 < k * k) {
          zone[j * G + i] = ''; left[t]--;
          if (!calm && bits.length < 60 && Math.random() < .35) bits.push({ x: (i + .5) * C, y: (j + .5) * C, vx: (Math.random() - .5) * 220, vy: -60 - Math.random() * 120, a: Math.random() * 6, w: 9 + Math.random() * 15 });
        }
    if (count[t] && left[t] && left[t] / count[t] < .08) {      // sweep the last hairs of this part
      left[t] = 0; zone.forEach((z, i) => { if (z === t) zone[i] = ''; }); h.fillRect(0, 0, N, N); beep(880, .18, 'triangle', .08);
    }
  }

  /* one step of the hand, in picture coordinates */
  function work(x, y, dt) {
    if (!hand.on || state !== 'play') { prev = null; return; }
    if (tool === 'scissors') return;
    if (tool === 'clippers' && jam > 0) return;
    if (!prev) speed = 0;
    const from = prev || { x, y }, dist = Math.hypot(x - from.x, y - from.y), n = Math.max(1, Math.ceil(dist / 12));
    if (dt) speed += (Math.min(2500, dist / dt) - speed) * Math.min(1, dt * 9);   // smoothed, touch screens report in jumps
    for (let s = 1; s <= n; s++) {
      const px = from.x + (x - from.x) * s / n, py = from.y + (y - from.y) * s / n;
      if (tool === 'clippers') {
        if (deep(px, py)) { mistake('Bald patch!', px, py, 'bald'); break; }
      } else {
        if (onFace(px, py)) { mistake('Oye! My face!', px, py, 'nick'); break; }
        if (inside(px, py) && speed > 560) { mistake('Slowly!', px, py, 'nick'); break; }
      }
      clear(tool, px, py);
    }
    prev = { x, y };
  }
  function tap(x, y) {
    if (snip > .02) return;
    snip = .2; beep(2400, .05, 'square', .04);
    if (onFace(x, y)) return mistake('Oye! My face!', x, y, 'nick');
    clear('scissors', x, y);
  }

  /* screen point to picture point, undoing the way he is leaning */
  const lean = p => { const c = Math.cos(-angle), s = Math.sin(-angle), dx = p.x - 360, dy = p.y - 760; return { x: 360 + dx * c - dy * s, y: 760 + dx * s + dy * c }; };

  function icon(g, t, busy) {
    g.lineJoin = g.lineCap = 'round'; g.lineWidth = 6; g.strokeStyle = '#0b0b0b';
    if (t === 'clippers') {
      g.fillStyle = '#ede5d8'; g.fillRect(-32, -18, 64, 20); g.strokeRect(-32, -18, 64, 20);
      g.fillStyle = '#0b0b0b'; for (let i = -27; i < 28; i += 11) g.fillRect(i, -24, 6, 12);
      g.fillStyle = '#b8432b'; g.beginPath(); g.moveTo(-29, 4); g.lineTo(29, 4); g.lineTo(22, 112); g.quadraticCurveTo(0, 126, -22, 112); g.closePath(); g.fill(); g.stroke();
      g.fillStyle = '#17110d'; g.fillRect(-8, 26, 16, 62); g.fillStyle = heat > .7 || jam > 0 ? '#ff5a2a' : '#f0c36a'; g.fillRect(-5, 85 - 56 * Math.min(1, heat), 10, 56 * Math.min(1, heat));
    } else if (t === 'scissors') {
      const o = busy ? .06 : .34;
      for (const s of [-1, 1]) { g.save(); g.rotate(s * o); g.fillStyle = '#ede5d8'; g.beginPath(); g.moveTo(0, -46); g.lineTo(s * 9, 34); g.lineTo(-s * 5, 34); g.closePath(); g.fill(); g.stroke(); g.beginPath(); g.arc(-s * 12, 58, 19, 0, 7); g.lineWidth = 15; g.stroke(); g.strokeStyle = '#b8432b'; g.lineWidth = 7; g.stroke(); g.strokeStyle = '#0b0b0b'; g.lineWidth = 6; g.restore(); }
    } else {
      g.save(); g.rotate(-.35); g.fillStyle = '#ede5d8'; g.fillRect(-34, -10, 68, 20); g.strokeRect(-34, -10, 68, 20); g.fillStyle = '#b8432b'; g.beginPath(); g.rect(26, 2, 20, 84); g.fill(); g.stroke(); g.restore();
    }
  }

  function draw() {
    const p = PEOPLE[who];
    cx.fillStyle = BG; cx.fillRect(0, 0, N, N);
    cx.save(); cx.translate(360, 760); cx.rotate(angle); cx.scale(1.02, 1.02); cx.translate(-360, -760);
    cx.drawImage(p.pics2[1], 0, 0, N, N);
    cx.drawImage(hurt, 0, 0);
    cx.drawImage(layers.scissors, 0, 0); cx.drawImage(layers.razor, 0, 0); cx.drawImage(layers.clippers, 0, 0);
    if (state === 'play') { cx.globalAlpha = tool === 'clippers' ? .95 : .3; cx.drawImage(line, 0, 0); cx.globalAlpha = 1; }
    cx.lineCap = 'round'; cx.lineWidth = 7; cx.strokeStyle = '#0a0a0a';
    for (const b of bits) { cx.beginPath(); cx.moveTo(b.x, b.y); cx.quadraticCurveTo(b.x + Math.cos(b.a) * b.w, b.y + Math.sin(b.a) * b.w, b.x + Math.cos(b.a + 1) * b.w * 1.5, b.y + Math.sin(b.a + 1) * b.w * 1.5); cx.stroke(); }
    cx.restore();
    if (hand && state === 'play') {
      cx.save(); cx.translate(hand.x + (hand.on && tool === 'clippers' && !calm ? (Math.random() - .5) * 3 : 0), hand.y); icon(cx, tool, snip > .08); cx.restore();
    }
    const word = shoutT > 0 ? shout : jam > 0 ? 'Too hot! Wait.' : warn;
    if (word && state === 'play') {
      cx.font = face(58, 700); cx.direction = lang === 'ur' ? 'rtl' : 'ltr'; cx.textAlign = 'center'; cx.lineJoin = 'round'; cx.lineWidth = 13; cx.strokeStyle = '#0b0b0b';
      const y = lang === 'ur' ? 96 : 78, line1 = T(word); cx.strokeText(line1, 360, y); cx.fillStyle = shoutT > 0 ? '#ffb39c' : '#fff'; cx.fillText(line1, 360, y);
    }
  }

  let warn = '';
  function tick(t) {
    raf = 0;
    if (state !== 'play') return;
    const p = PEOPLE[who], dt = Math.min(.05, (t - last) / 1000 || 0);
    last = t; time -= dt; clock += dt; shoutT -= dt; grace -= dt; snip -= dt; jolt -= dt;
    // sneezes and phone calls: a warning first, then he jumps
    warn = '';
    for (const e of events) {
      const d = clock - e.at;
      if (d > -1 && d < 0) { warn = e.kind === 'sneeze' ? 'Aaa... aaa...' : 'Tring tring!'; if (!e.rang) { e.rang = true; beep(e.kind === 'sneeze' ? 420 : 1300, .4, 'triangle', .07); } }
      if (d >= 0 && !e.done) { e.done = true; jolt = e.kind === 'sneeze' ? .45 : 1.1; beep(200, .2, 'sawtooth', .07); }
      if (d >= 0 && d < (e.kind === 'sneeze' ? .45 : 1.1)) {
        warn = e.kind === 'sneeze' ? 'CHOO!' : 'Hello? Jaan?';
        if (hand && hand.on) { const h = lean(hand); mistake(e.kind === 'sneeze' ? 'You cut mid sneeze!' : 'He moved!', Math.min(500, Math.max(220, h.x)), Math.min(p.chin - 30, Math.max(140, h.y)), 'bald'); if (state !== 'play') return; }
      }
    }
    const back = warn === 'Aaa... aaa...' ? -.05 : 0;
    const goal = Math.sin(clock * p.sway) * .035 * (.6 + who * .35) + back + (jolt > 0 ? Math.sin(clock * 38) * .09 : 0);
    angle += (goal - angle) * Math.min(1, dt * (jolt > 0 ? 30 : 7));
    if (jam > 0) { jam -= dt; heat = Math.max(0, jam / 1.8); }
    else if (hand && hand.on && tool === 'clippers') { heat += dt * .4; if (heat >= 1) { jam = 1.8; hum(false); beep(90, .5, 'sawtooth', .08); } }
    else heat = Math.max(0, heat - dt * .75);
    if (hand) { const h = lean(hand); work(h.x, h.y, dt); if (state !== 'play') return; }
    hum(hand && hand.on && tool === 'clippers' && jam <= 0);
    for (const b of bits) { b.vy += 900 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.a += 5 * dt; }
    bits = bits.filter(b => b.y < N + 40);
    draw(); hud();
    if (!left.clippers && !left.scissors && !left.razor) return end(true);
    if (time <= 0) return end(false);
    raf = requestAnimationFrame(tick);
  }

  const share = t => count[t] ? 1 - left[t] / count[t] : 1;
  const done = () => { const u = Object.keys(layers).filter(t => count[t]); return Math.round(100 * u.reduce((a, t) => a + share(t), 0) / Math.max(1, u.length)); };
  function hud() {
    q('#gameTime').style.transform = `scaleX(${Math.max(0, time / PEOPLE[who].secs)})`;
    put(q('#gameDone'), '{n}s', Math.max(0, Math.ceil(time)));
    for (const b of box.querySelectorAll('[data-tool]')) {
      const t = b.dataset.tool;
      b.style.setProperty('--left', count[t] ? share(t) : 0); b.classList.toggle('done', count[t] > 0 && !left[t]);
    }
  }
  function marks() { put(q('#gameLives'), lives === 1 ? 'Last chance' : '{n} chances', Math.max(0, lives)); }
  function pick(t) {
    if (state !== 'play' || !count[t]) return;
    tool = t; prev = null; if (hand) hand.on = false;
    box.querySelectorAll('[data-tool]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === t)));
  }

  /* ---------- customers ---------- */
  const show = id => ['#gameStart', '#gameNext', '#gameOver'].forEach(s => { q(s).hidden = s !== id; });
  async function seat(i) {
    who = i;
    const p = PEOPLE[i];
    p.pics2 = await load(p);
    if (PEOPLE[i + 1]) load(PEOPLE[i + 1]).catch(() => {});
    prepare(p);
    time = p.secs; clock = heat = jam = snip = angle = jolt = shoutT = grace = 0; lives = 3; bits = []; hand = prev = null; warn = '';
    // spread over the visit, never two at once
    const kinds = [...Array(p.sneeze || 0).fill('sneeze'), ...Array(p.call || 0).fill('call')].sort(() => Math.random() - .5);
    events = kinds.map((kind, n) => ({ kind, at: 4 + (n + Math.random() * .6) * (p.secs - 8) / kinds.length }));
    state = 'ready'; draw(); marks(); hud();
    put(q('#gameWho'), p.name); put(q('#gameSay'), p.say);
    put(q('#gameLevel'), 'Customer {n} of 3', i + 1); q('#gameTip').replaceChildren(...p.tip.map(([t, words]) => {
      const li = document.createElement('li');
      if (t) { const c = document.createElement('canvas'); c.width = 150; c.height = 170; const g = c.getContext('2d'); g.translate(75, t === 'clippers' ? 36 : 72); icon(g, t, false); li.append(c); }
      { const s = document.createElement('span'); put(s, words); li.append(s); }
      return li;
    }));
    box.querySelectorAll('[data-tool]').forEach(b => { b.disabled = !count[b.dataset.tool]; });
    show('#gameNext'); q('#gameReady').focus({ preventScroll: true });
  }
  function play() {
    audio(); if (ac && ac.state === 'suspended') ac.resume();
    show(''); state = 'play'; pick('clippers'); cv.focus({ preventScroll: true });
    last = performance.now(); if (!raf) raf = requestAnimationFrame(tick);
  }
  function end(ok) {
    const p = PEOPLE[who], pct = done();
    state = 'between'; hum(false); hand = null; shoutT = 0; warn = ''; bits = []; angle = 0;
    const got = pct * 5 + (ok ? 300 + Math.ceil(Math.max(0, time)) * 25 + lives * 100 : 0);
    points += got; rows.push({ who, pct, ok });
    draw(); hud();
    p.shot = sheetOf(); p.shot.getContext('2d').drawImage(cv, 0, 0);
    put(q('#gameSay'), ok ? (lives === 3 ? 'Perfect. Not one mistake!' : 'Fresh. I will allow it.') : lives <= 0 ? 'Enough! I am going to {shop}.' : 'Time is up. I am leaving like this?!');
    beep(ok ? 660 : 140, .5, ok ? 'triangle' : 'sawtooth', .08);
    setTimeout(() => {
      if (state !== 'between') return;
      if (ok && who + 1 < PEOPLE.length) seat(who + 1).catch(finish); else finish();
    }, 1500);
  }
  function finish() {
    state = 'over'; box.classList.remove('playing');
    const won = rows.filter(r => r.ok).length;
    let best = 0;
    try { best = Number(localStorage.getItem(SHOP.slug + '-best')) || 0; localStorage.setItem(SHOP.slug + '-best', String(Math.max(best, points))); } catch (e) {}
    q('#gameScore').textContent = points.toLocaleString('en-PK');
    put(q('#gameVerdict'), ['The student ran away. Leave it to {shop}.', 'One happy customer. The uncle wants a refund.', 'So close. The groom is getting married in a cap.', 'All three! {shop} has a job for you.'][won]);
    if (best >= points && best) put(q('#gameBest'), 'Your best is {n}', best.toLocaleString('en-PK')); else put(q('#gameBest'), 'New best');
    show('#gameOver'); q('#gameAgain').focus({ preventScroll: true });
  }
  async function start() {
    points = 0; rows = []; PEOPLE.forEach(p => { p.shot = null; }); q('#gameError').hidden = true;
    try { await seat(0); } catch (e) { state = 'idle'; show('#gameStart'); q('#gameError').hidden = false; return; }
    box.classList.add('playing');
    q('.game-chair').scrollIntoView({ block: 'center', behavior: calm ? 'instant' : 'smooth' });
  }
  function stop() { state = 'idle'; hum(false); hand = null; box.classList.remove('playing'); show('#gameStart'); }

  /* ---------- finger, mouse and keys ---------- */
  const at = e => {
    const r = cv.getBoundingClientRect(), k = N / r.width;
    return { x: (e.clientX - r.left) * k, y: (e.clientY - r.top) * k - (e.pointerType === 'touch' ? 76 : 0) };   // above the finger, so it stays visible
  };
  cv.addEventListener('pointerdown', e => {
    if (state !== 'play' || (hand && hand.on)) return;
    cv.setPointerCapture(e.pointerId); prev = null;
    hand = { ...at(e), on: true, id: e.pointerId };
    if (tool === 'scissors') { const h = lean(hand); tap(h.x, h.y); }
  });
  cv.addEventListener('pointermove', e => {
    if (state !== 'play') return;
    if (hand && hand.on ? hand.id === e.pointerId : e.pointerType === 'mouse') hand = { ...at(e), on: !!(hand && hand.on), id: e.pointerId };
  });
  const lift = e => { if (hand && (e.pointerId === undefined || hand.id === e.pointerId)) { hand.on = false; prev = null; } };
  cv.addEventListener('pointerup', lift); cv.addEventListener('pointercancel', lift);
  cv.addEventListener('contextmenu', e => { if (state === 'play') e.preventDefault(); });
  box.addEventListener('keydown', e => {
    if (state !== 'play') return;
    if (e.key === 'Escape') return stop();
    const t = { 1: 'clippers', 2: 'scissors', 3: 'razor' }[e.key];
    if (t) return pick(t);
    if (document.activeElement !== cv) return;
    const d = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, -12], ArrowDown: [0, 12] }[e.key];
    if (!d && e.key !== ' ') return;
    e.preventDefault();
    hand = hand || { x: 100, y: 200, on: false };
    if (d) { hand.x = Math.min(N, Math.max(0, hand.x + d[0])); hand.y = Math.min(N, Math.max(0, hand.y + d[1])); }
    else if (!e.repeat) { if (tool === 'scissors') { const h = lean(hand); tap(h.x, h.y); } else { hand.on = true; prev = null; } }
  });
  box.addEventListener('keyup', e => { if (e.key === ' ' && hand) { hand.on = false; prev = null; } });
  document.addEventListener('visibilitychange', () => { if (document.hidden && box.classList.contains('playing')) stop(); });
  new IntersectionObserver(([e]) => { if (!e.isIntersecting && state === 'play') stop(); }).observe(cv);
  box.querySelectorAll('[data-tool]').forEach(b => {
    b.addEventListener('pointerdown', () => pick(b.dataset.tool));   // at once, the other thumb is busy
    b.addEventListener('click', () => { pick(b.dataset.tool); cv.focus({ preventScroll: true }); });
  });

  /* ---------- a picture of your haircuts to send to friends ---------- */
  function card() {
    const c = document.createElement('canvas'), g = c.getContext('2d');
    c.width = 1080; c.height = 1350;
    const css = getComputedStyle(document.documentElement), col = k => css.getPropertyValue('--' + k).trim();
    g.fillStyle = BG; g.fillRect(0, 0, 1080, 1350);
    const ur = lang === 'ur'; if (ur) g.direction = 'rtl';
    g.textAlign = 'center'; g.fillStyle = '#ede5d8';
    g.font = ur ? face(80, 400) : '400 66px Display, Georgia, serif'; g.fillText(T('I tried to be a barber'), 540, 150);
    const did = rows.filter(r => PEOPLE[r.who].shot), x0 = 540 - (did.length * 340 - 20) / 2;
    did.forEach((r, i) => {
      const x = x0 + i * 340;
      g.drawImage(PEOPLE[r.who].shot, 60, 0, 600, 720, x, 230, 320, 384);
      g.font = face(40, 700); g.fillText(T(r.ok ? 'Fresh' : 'Walked out'), x + 160, 680);
    });
    g.fillStyle = col('board'); g.font = '400 200px Display, Georgia, serif'; g.fillText(points.toLocaleString('en-PK'), 540, 960);
    g.fillStyle = '#ede5d8'; g.font = face(54, 600); g.fillText(T('Can you beat me?'), 540, 1090);
    g.fillStyle = '#fff'; g.font = face(40, 400); g.fillText(`${say(SHOP.name)}${ur ? '،' : ','} ${ur ? document.querySelector('#visit-title').textContent : SHOP.game.place}${SHOP.demo ? ' ' + T('(demo)') : ''}`, 540, 1260);
    return new Promise(r => c.toBlob(r, 'image/jpeg', .9));
  }
  q('#gameShare').addEventListener('click', async () => {
    const text = `I scored ${points.toLocaleString('en-PK')} in the ${SHOPNAME} haircut game. Can you beat me? ${location.origin + location.pathname}#game`;
    try {
      const f = new File([await card()], 'my-haircuts.jpg', { type: 'image/jpeg' });
      if (navigator.canShare && navigator.canShare({ files: [f] })) return await navigator.share({ files: [f], text });
      if (navigator.share) return await navigator.share({ text });
    } catch (e) { if (e.name === 'AbortError') return; }
    window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
  });
  q('#gameBook').addEventListener('click', () => { selected.add(SHOP.game.book); save(); refresh(true); sheet.showModal(); });
  { const b = ITEMS.find(i => i.id === SHOP.game.book); put(q('#gameBook'), 'Get the real cut, {n}', money(b.price)); }
  q('#gamePlay').addEventListener('click', start);
  q('#gameAgain').addEventListener('click', start);
  q('#gameReady').addEventListener('click', play);
  q('#gameStop').addEventListener('click', stop);
  q('#gameSound').addEventListener('click', e => { quiet = !quiet; if (quiet) hum(false); else audio(); e.currentTarget.setAttribute('aria-pressed', String(!quiet)); put(e.currentTarget, quiet ? 'Sound off' : 'Sound on'); });
  addEventListener('shoplang', () => { relabel(); if (state === 'play') stop(); }); relabel();

  /* First customer waits in the chair once the game is near the screen. */
  new IntersectionObserver(([e], o) => {
    if (!e.isIntersecting) return;
    o.disconnect();
    load(PEOPLE[0]).then(p => { if (state === 'idle') cx.drawImage(p[0], 0, 0, N, N); }).catch(() => {});
  }, { rootMargin: '700px' }).observe(box);
})();
