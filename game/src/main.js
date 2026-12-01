// Emberfall Vale — an original top-down survival game.
// You are Rin, a forager who wakes in a wild valley at dawn. Gather wood, stone and
// berries, build a campfire and a shelter, and survive the wolves until dawn of Day 3.
// Plain canvas 2D, no libraries, no network, all art drawn in code, all sounds
// synthesised with WebAudio. Keyboard + mouse. Deterministic screenshots via
// ?shot=start|play|night|end (&seed=N).

const W = 1280, H = 800;
const WORLD_W = 2600, WORLD_H = 1800;
const DAY_LEN = 90; // seconds per full day/night cycle
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const TAU = Math.PI * 2;

// ---------- audio (all original, synthesised) ----------
let audioCtx = null, muted = false;
function beep(freq, dur, type = 'sine', vol = 0.12, slide = 0) {
  if (muted) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), audioCtx.currentTime + dur);
    g.gain.setValueAtTime(vol, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + dur);
    o.connect(g); g.connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + dur);
  } catch (e) { /* headless / no audio: stay silent */ }
}
const sfx = {
  chop: () => beep(180, 0.08, 'square', 0.08, -60),
  pickup: () => { beep(660, 0.09, 'sine', 0.1); setTimeout(() => beep(880, 0.1, 'sine', 0.1), 70); },
  craft: () => { [523, 659, 784].forEach((f, i) => setTimeout(() => beep(f, 0.12, 'triangle', 0.1), i * 90)); },
  hurt: () => beep(140, 0.25, 'sawtooth', 0.14, -70),
  eat: () => beep(440, 0.1, 'sine', 0.1, 220),
  howl: () => beep(520, 0.9, 'sine', 0.05, -260),
  win: () => { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.18, 'triangle', 0.11), i * 130)); },
  swing: () => beep(300, 0.07, 'square', 0.06, -180),
};

// ---------- world ----------
function genWorld(seed) {
  const rnd = mulberry32(seed);
  const w = { trees: [], rocks: [], bushes: [], shrooms: [], flowers: [], pond: { x: 2050, y: 420, r: 170 } };
  const clear = (x, y, r) => Math.hypot(x - 1300, y - 900) > r + 120 && Math.hypot(x - w.pond.x, y - w.pond.y) > w.pond.r + 60;
  const spot = () => ({ x: 120 + rnd() * (WORLD_W - 240), y: 120 + rnd() * (WORLD_H - 240) });
  for (let i = 0; i < 95; i++) { const p = spot(); if (clear(p.x, p.y, 40)) w.trees.push({ ...p, hits: 3, sway: rnd() * TAU, kind: rnd() < 0.75 ? 'pine' : 'oak' }); }
  for (let i = 0; i < 48; i++) { const p = spot(); if (clear(p.x, p.y, 30)) w.rocks.push({ ...p, hits: 3, r: 22 + rnd() * 16 }); }
  for (let i = 0; i < 42; i++) { const p = spot(); if (clear(p.x, p.y, 26)) w.bushes.push({ ...p, hits: 1, berries: 3 }); }
  for (let i = 0; i < 26; i++) { const p = spot(); if (clear(p.x, p.y, 20)) w.shrooms.push({ ...p, hits: 1 }); }
  for (let i = 0; i < 160; i++) { const p = spot(); w.flowers.push({ ...p, c: ['#e8c85a', '#d97b9b', '#ffffff', '#9b7bd9'][Math.floor(rnd() * 4)] }); }
  return w;
}

function freshState(seed) {
  return {
    seed, time: 0, day: 1, clock: 0.08, // clock 0..1 across the day; 0.08 = morning
    mode: 'title', // title | play | over | win
    player: { x: 1300, y: 900, vx: 0, vy: 0, dir: 1, walk: 0, swing: 0, swingCd: 0 },
    health: 100, hunger: 100,
    inv: { wood: 0, stone: 0, berry: 0, herb: 0 },
    gathered: 0, built: [],
    fires: [], shelters: [],
    wolves: [], wolfTimer: 0, howled: false,
    gather: null, // {target, kind, t}
    moveTarget: null,
    msg: [], msgT: 0,
    stats: { chopped: 0, mined: 0, picked: 0, crafted: 0, wolvesScared: 0 },
    flash: 0,
  };
}
let world = genWorld(1);
let S = freshState(1);
let frozen = false;

function say(text) {
  S.msg.push(text); if (S.msg.length > 3) S.msg.shift(); S.msgT = 4;
}

// ---------- day / night ----------
function daylight() { // 0 = deep night, 1 = noon
  const c = S.clock;
  if (c < 0.5) return 0.55 + 0.45 * Math.sin((c / 0.5) * Math.PI); // morning->noon->evening
  if (c < 0.58) return 0.55 - ((c - 0.5) / 0.08) * 0.45;          // dusk
  if (c < 0.92) return 0.10;                                       // night
  return 0.10 + ((c - 0.92) / 0.08) * 0.45;                        // dawn
}
const isNight = () => S.clock >= 0.58 && S.clock < 0.92;

// ---------- input ----------
const keys = {};
let mouse = { x: 0, y: 0, down: false };
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  keys[e.key.toLowerCase()] = true;
  if (e.key === 'Enter') {
    if (S.mode === 'title') startGame();
    else if (S.mode === 'over' || S.mode === 'win') restart();
  }
  if (e.key.toLowerCase() === 'p' && S.mode === 'play') { S.mode = 'paused'; say('Paused — press P to resume'); }
  else if (e.key.toLowerCase() === 'p' && S.mode === 'paused') S.mode = 'play';
  if (e.key.toLowerCase() === 'm') { muted = !muted; say(muted ? 'Sound off' : 'Sound on'); }
  if (e.key.toLowerCase() === 'q') tryCraft('fire');
  if (e.key.toLowerCase() === 'r') tryCraft('shelter');
  if (e.key.toLowerCase() === 'f') eatBerry();
  if (e.key === ' ') swing();
});
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
canvas.addEventListener('mousemove', (e) => { const r = canvas.getBoundingClientRect(); mouse.x = (e.clientX - r.left) * (W / r.width); mouse.y = (e.clientY - r.top) * (H / r.height); });
canvas.addEventListener('mousedown', (e) => {
  mouse.down = true;
  const r = canvas.getBoundingClientRect();
  const mx = (e.clientX - r.left) * (W / r.width), my = (e.clientY - r.top) * (H / r.height);
  handleClick(mx, my);
});
addEventListener('mouseup', () => { mouse.down = false; });

function startGame() { S.mode = 'play'; say('Gather wood, stone and berries. Build a fire before dark!'); sfx.pickup(); }
function restart() { world = genWorld(S.seed); S = freshState(S.seed); S.mode = 'play'; }

function screenToWorld(mx, my) {
  const cam = camera();
  return { x: mx + cam.x, y: my + cam.y };
}
function camera() {
  return {
    x: clamp(S.player.x - W / 2, 0, WORLD_W - W),
    y: clamp(S.player.y - H / 2, 0, WORLD_H - H),
  };
}

// Clickable HUD buttons, laid out in screen space.
function buttons() {
  return [
    { id: 'fire', label: '🔥 Campfire (Q) · 5🌲 3🪨', x: 1010, y: 668, w: 252, h: 34, ok: S.inv.wood >= 5 && S.inv.stone >= 3 },
    { id: 'shelter', label: '⛺ Shelter (R) · 10🌲 6🪨', x: 1010, y: 708, w: 252, h: 34, ok: S.inv.wood >= 10 && S.inv.stone >= 6 },
    { id: 'eat', label: '🫐 Eat berry (F)', x: 1010, y: 748, w: 252, h: 34, ok: S.inv.berry > 0 },
  ];
}
function handleClick(mx, my) {
  if (S.mode === 'title') { startGame(); return; }
  if (S.mode === 'over' || S.mode === 'win') { restart(); return; }
  for (const b of buttons()) {
    if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
      if (b.id === 'fire') tryCraft('fire');
      else if (b.id === 'shelter') tryCraft('shelter');
      else if (b.id === 'eat') eatBerry();
      return;
    }
  }
  const w = screenToWorld(mx, my);
  const t = nearestResource(w, 90);
  if (t) { S.moveTarget = { x: t.x, y: t.y, gather: t }; }
  else S.moveTarget = { x: w.x, y: w.y, gather: null };
}

function nearestResource(p, maxD) {
  let best = null, bd = maxD;
  const consider = (list, kind) => list.forEach((o) => { const d = dist(p, o); if (d < bd) { bd = d; best = { ...o, kind, ref: o }; } });
  consider(world.trees, 'tree'); consider(world.rocks, 'rock');
  consider(world.bushes, 'bush'); consider(world.shrooms, 'shroom');
  return best;
}

function tryCraft(kind) {
  if (S.mode !== 'play') return;
  const p = S.player;
  if (kind === 'fire') {
    if (S.inv.wood < 5 || S.inv.stone < 3) { say('Campfire needs 5 wood and 3 stone'); return; }
    S.inv.wood -= 5; S.inv.stone -= 3;
    S.fires.push({ x: p.x + 40 * p.dir, y: p.y + 30, t: 0 });
    S.built.push('campfire'); S.stats.crafted++;
    say('Campfire built! Its light keeps wolves away.'); sfx.craft();
  } else {
    if (S.inv.wood < 10 || S.inv.stone < 6) { say('Shelter needs 10 wood and 6 stone'); return; }
    S.inv.wood -= 10; S.inv.stone -= 6;
    S.shelters.push({ x: p.x + 60 * p.dir, y: p.y + 50 });
    S.built.push('shelter'); S.stats.crafted++;
    say('Shelter built! Survive until dawn of Day 3 to win.'); sfx.craft();
  }
}
function eatBerry() {
  if (S.mode !== 'play' || S.inv.berry <= 0) return;
  S.inv.berry--; S.hunger = clamp(S.hunger + 22, 0, 100);
  say('Ate a berry. Hunger +22.'); sfx.eat();
}
function eatHerb() {
  if (S.mode !== 'play' || S.inv.herb <= 0) return;
  S.inv.herb--; S.health = clamp(S.health + 18, 0, 100);
  say('Ate a mooncap mushroom. Health +18.'); sfx.eat();
}
function swing() {
  if (S.mode !== 'play' || S.player.swingCd > 0) return;
  S.player.swing = 0.25; S.player.swingCd = 0.6; sfx.swing();
  S.wolves.forEach((w) => {
    if (dist(w, S.player) < 110) {
      const a = Math.atan2(w.y - S.player.y, w.x - S.player.x);
      w.x += Math.cos(a) * 130; w.y += Math.sin(a) * 130; w.hp -= 1;
      say('You drive the wolf back!');
      if (w.hp <= 0) { w.dead = true; S.stats.wolvesScared++; say('The wolf flees into the dark!'); }
    }
  });
}

// ---------- update ----------
function update(dt) {
  if (S.mode !== 'play') return;
  const p = S.player;
  S.time += dt;
  S.clock = (S.clock + dt / DAY_LEN) % 1;
  const prevDay = S.day;
  S.day = 1 + Math.floor(S.time / DAY_LEN);
  if (S.day !== prevDay && S.clock < 0.1) {
    if (S.day >= 3 && S.fires.length && S.shelters.length) { S.mode = 'win'; sfx.win(); return; }
    say(S.day >= 3 ? `Dawn of Day ${S.day} — build fire + shelter to win!` : `Dawn of Day ${S.day}. The valley wakes.`);
    beep(880, 0.15, 'sine', 0.08);
  }
  if (isNight() && !S.howled) { S.howled = true; sfx.howl(); say('Night falls… wolves are out there. Stay near the fire!'); spawnWolves(); }
  if (!isNight()) S.howled = false;

  // hunger / health
  S.hunger = Math.max(0, S.hunger - dt * 0.55);
  if (S.hunger <= 0) { S.health -= dt * 2.2; S.flash = Math.max(S.flash, 0.3); }
  const nearFire = S.fires.some((f) => dist(f, p) < 230);
  if (nearFire && S.hunger > 30) S.health = Math.min(100, S.health + dt * 1.2);
  if (S.health <= 0) { S.health = 0; S.mode = 'over'; sfx.hurt(); return; }
  if (S.msgT > 0) S.msgT -= dt;
  if (S.flash > 0) S.flash -= dt;
  p.swingCd = Math.max(0, p.swingCd - dt);
  if (p.swing > 0) p.swing -= dt;

  // movement
  let mx = (keys['d'] || keys['arrowright'] ? 1 : 0) - (keys['a'] || keys['arrowleft'] ? 1 : 0);
  let my = (keys['s'] || keys['arrowdown'] ? 1 : 0) - (keys['w'] || keys['arrowup'] ? 1 : 0);
  if (mx || my) { S.moveTarget = null; }
  else if (S.moveTarget) {
    const d = dist(p, S.moveTarget);
    if (d < 12) {
      if (S.moveTarget.gather) { /* arrived: gather below */ }
      else S.moveTarget = null;
    } else { mx = (S.moveTarget.x - p.x) / d; my = (S.moveTarget.y - p.y) / d; }
  }
  const len = Math.hypot(mx, my) || 1;
  const speed = 205;
  p.x = clamp(p.x + (mx / len) * speed * dt, 40, WORLD_W - 40);
  p.y = clamp(p.y + (my / len) * speed * dt, 40, WORLD_H - 40);
  if (mx) p.dir = mx > 0 ? 1 : -1;
  if (mx || my) p.walk += dt * 10; else p.walk = 0;

  // gathering: hold E, or stand on a clicked resource
  let target = null;
  if (keys['e']) target = nearestResource(p, 78);
  else if (S.moveTarget && S.moveTarget.gather && dist(p, S.moveTarget.gather) < 78) target = S.moveTarget.gather;
  if (target) {
    if (!S.gather || S.gather.ref !== target.ref) S.gather = { ref: target.ref, kind: target.kind, t: 0 };
    S.gather.t += dt;
    const need = target.kind === 'bush' || target.kind === 'shroom' ? 0.5 : 0.8;
    if (S.gather.t >= need) {
      S.gather.t = 0;
      target.ref.hits -= 1;
      sfx.chop();
      if (target.kind === 'tree') { S.inv.wood += 2; S.gathered += 2; S.stats.chopped++; say('Chopped wood +2'); }
      if (target.kind === 'rock') { S.inv.stone += 2; S.gathered += 2; S.stats.mined++; say('Mined stone +2'); }
      if (target.kind === 'bush') { S.inv.berry += 3; S.gathered += 3; S.stats.picked++; say('Picked berries +3'); sfx.pickup(); }
      if (target.kind === 'shroom') { S.inv.herb += 1; S.gathered += 1; S.stats.picked++; say('Picked a mooncap mushroom +1'); sfx.pickup(); }
      if (target.ref.hits <= 0) {
        if (target.kind === 'tree') world.trees = world.trees.filter((o) => o !== target.ref);
        if (target.kind === 'rock') world.rocks = world.rocks.filter((o) => o !== target.ref);
        if (target.kind === 'bush') world.bushes = world.bushes.filter((o) => o !== target.ref);
        if (target.kind === 'shroom') world.shrooms = world.shrooms.filter((o) => o !== target.ref);
        S.gather = null; if (S.moveTarget) S.moveTarget = null;
      }
    }
  } else S.gather = null;

  // wolves
  S.wolfTimer -= dt;
  if (isNight() && S.wolfTimer <= 0 && S.wolves.filter((w) => !w.dead).length < 2 + S.day) {
    spawnWolves(1); S.wolfTimer = 14;
  }
  S.wolves = S.wolves.filter((w) => !w.dead);
  S.wolves.forEach((w) => {
    w.t += dt;
    const d = dist(w, p);
    const fire = S.fires.find((f) => dist(f, w) < 230);
    if (fire) { // circle the firelight, afraid to enter it
      const a = Math.atan2(w.y - fire.y, w.x - fire.x);
      w.x += Math.cos(a) * 40 * dt; w.y += Math.sin(a) * 40 * dt;
    } else if (d > 34) {
      const sp = 150 + S.day * 6;
      w.x += ((p.x - w.x) / d) * sp * dt; w.y += ((p.y - w.y) / d) * sp * dt;
    } else if (w.cd <= 0) {
      w.cd = 1.3; S.health -= 12; S.flash = 0.5; sfx.hurt();
      say('A wolf bites you! Health -12');
    }
    w.cd = Math.max(0, (w.cd || 0) - dt);
    w.x = clamp(w.x, 40, WORLD_W - 40); w.y = clamp(w.y, 40, WORLD_H - 40);
  });
  if (!isNight()) S.wolves.forEach((w) => { w.dead = true; }); // dawn scares them off
  S.fires.forEach((f) => { f.t += dt; });
}
function spawnWolves(n = 2) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU;
    S.wolves.push({ x: clamp(S.player.x + Math.cos(a) * 620, 60, WORLD_W - 60), y: clamp(S.player.y + Math.sin(a) * 620, 60, WORLD_H - 60), t: 0, cd: 0, hp: 2, dead: false });
  }
}

// ---------- render ----------
function drawBar(x, y, w, h, frac, color, label) {
  ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = '#222'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = color; ctx.fillRect(x, y, w * clamp(frac, 0, 1), h);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(label, x + 6, y + h - 4);
}
function render(now) {
  const dl = daylight();
  const cam = camera();
  // sky / ground base
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  if (dl > 0.5) { sky.addColorStop(0, '#7ec8ee'); sky.addColorStop(1, '#bfe8a8'); }
  else if (dl > 0.2) { sky.addColorStop(0, '#e8905a'); sky.addColorStop(1, '#7a5a8a'); }
  else { sky.addColorStop(0, '#0b1026'); sky.addColorStop(1, '#1d2b4a'); }
  ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
  // sun / moon
  const ang = Math.PI * (1 - S.clock);
  const sx = 1100, sy = 90 + Math.sin(ang) * 40;
  if (dl > 0.2) { ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.arc(sx, sy, 34, 0, TAU); ctx.fill(); ctx.fillStyle = 'rgba(255,217,77,.25)'; ctx.beginPath(); ctx.arc(sx, sy, 52, 0, TAU); ctx.fill(); }
  else { ctx.fillStyle = '#e8ecf5'; ctx.beginPath(); ctx.arc(1100, 90, 26, 0, TAU); ctx.fill(); ctx.fillStyle = '#c9d2e8'; ctx.beginPath(); ctx.arc(1092, 84, 20, 0, TAU); ctx.fill(); }
  if (dl < 0.25) { ctx.fillStyle = '#fff'; for (let i = 0; i < 60; i++) { const sx2 = (i * 197) % W, sy2 = (i * 131) % 260; ctx.globalAlpha = 0.4 + 0.5 * Math.abs(Math.sin(now / 700 + i)); ctx.fillRect(sx2, sy2, 2, 2); } ctx.globalAlpha = 1; }

  // ground
  ctx.save(); ctx.translate(-cam.x, -cam.y);
  const g = ctx.createLinearGradient(0, 0, 0, WORLD_H);
  g.addColorStop(0, dl > 0.5 ? '#5da24a' : dl > 0.2 ? '#6b7a44' : '#2c3d2e');
  g.addColorStop(1, dl > 0.5 ? '#3f7a37' : dl > 0.2 ? '#4c5a33' : '#1e2b22');
  ctx.fillStyle = g; ctx.fillRect(0, 0, WORLD_W, WORLD_H);
  // grass patches
  ctx.fillStyle = dl > 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(255,255,255,.03)';
  for (let i = 0; i < 200; i++) { const gx = (i * 397) % WORLD_W, gy = (i * 251) % WORLD_H; ctx.beginPath(); ctx.ellipse(gx, gy, 60, 26, 0, 0, TAU); ctx.fill(); }
  // pond
  ctx.fillStyle = dl > 0.5 ? '#4d9ecf' : '#1c3a55'; ctx.beginPath(); ctx.ellipse(world.pond.x, world.pond.y, world.pond.r, world.pond.r * 0.62, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(world.pond.x, world.pond.y, world.pond.r - 8, world.pond.r * 0.62 - 8, 0, 0, TAU); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = 'italic 16px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('Stillwater Pond', world.pond.x, world.pond.y - 4);

  // flowers
  world.flowers.forEach((f) => { ctx.fillStyle = f.c; ctx.beginPath(); ctx.arc(f.x, f.y, 3, 0, TAU); ctx.fill(); });

  const drawables = [];
  world.trees.forEach((t) => drawables.push({ y: t.y, f: () => drawTree(t, now) }));
  world.rocks.forEach((r) => drawables.push({ y: r.y, f: () => drawRock(r) }));
  world.bushes.forEach((b) => drawables.push({ y: b.y, f: () => drawBush(b) }));
  world.shrooms.forEach((m) => drawables.push({ y: m.y, f: () => drawShroom(m) }));
  S.shelters.forEach((s) => drawables.push({ y: s.y, f: () => drawShelter(s) }));
  S.fires.forEach((f) => drawables.push({ y: f.y, f: () => drawFire(f, now) }));
  S.wolves.forEach((w) => drawables.push({ y: w.y, f: () => drawWolf(w, now) }));
  drawables.push({ y: S.player.y, f: () => drawPlayer(now) });
  drawables.sort((a, b) => a.y - b.y).forEach((d) => d.f());

  // gather progress ring
  if (S.gather) {
    const t = S.gather.ref;
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(t.x, t.y - 52, 18, -Math.PI / 2, -Math.PI / 2 + TAU * Math.min(1, S.gather.t / 0.8)); ctx.stroke();
  }
  ctx.restore();

  // night darkness + firelight
  if (dl < 0.5) {
    ctx.fillStyle = `rgba(6,10,30,${(0.5 - dl) * 0.9})`; ctx.fillRect(0, 0, W, H);
    const glow = (wx, wy, r, col) => {
      const p = { x: wx - cam.x, y: wy - cam.y };
      const gr = ctx.createRadialGradient(p.x, p.y, 8, p.x, p.y, r);
      gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = gr; ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
    };
    ctx.globalCompositeOperation = 'lighter';
    S.fires.forEach((f) => glow(f.x, f.y, 240 + Math.sin(now / 130) * 18, 'rgba(255,150,40,.55)'));
    glow(S.player.x, S.player.y, 130, 'rgba(255,220,140,.28)');
    ctx.globalCompositeOperation = 'source-over';
  }

  drawHUD(now);
  if (S.banner) {
    ctx.fillStyle = 'rgba(46,125,50,.92)'; ctx.fillRect(W / 2 - 300, 8, 600, 40);
    ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 3; ctx.strokeRect(W / 2 - 300, 8, 600, 40);
    ctx.fillStyle = '#fff'; ctx.font = 'bold 19px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(S.banner, W / 2, 35); ctx.textAlign = 'left';
  }
  if (S.mode === 'title') drawTitle();
  if (S.mode === 'paused') drawCenter('Paused', 'Press P to keep surviving.');
  if (S.mode === 'over') drawCenter('You did not survive…', `Day ${S.day} · gathered ${S.gathered} · crafted ${S.stats.crafted} — press Enter to try again`, '#c0392b');
  if (S.mode === 'win') drawCenter('🌅 You survived Emberfall Vale!', `Day ${S.day} · gathered ${S.gathered} · crafted ${S.stats.crafted} · wolves scared off ${S.stats.wolvesScared} — press Enter to play again`, '#2e7d32');
  if (S.flash > 0) { ctx.fillStyle = `rgba(200,30,30,${S.flash * 0.45})`; ctx.fillRect(0, 0, W, H); }
}

function drawTree(t, now) {
  const sway = Math.sin(now / 900 + t.sway) * 3;
  ctx.fillStyle = '#6b4423'; ctx.fillRect(t.x - 6, t.y - 34, 12, 40);
  ctx.fillStyle = t.kind === 'pine' ? '#1f6b34' : '#2f8f46';
  ctx.beginPath(); ctx.moveTo(t.x - 34 + sway, t.y - 20); ctx.lineTo(t.x + sway, t.y - 86); ctx.lineTo(t.x + 34 + sway, t.y - 20); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#37a355'; ctx.beginPath(); ctx.arc(t.x + sway, t.y - 52, 20, 0, TAU); ctx.fill();
  if (t.hits < 3) { ctx.fillStyle = '#fff'; ctx.font = 'bold 14px system-ui'; ctx.textAlign = 'center'; ctx.fillText('🪓'.repeat(3 - t.hits), t.x, t.y - 96); }
}
function drawRock(r) {
  ctx.fillStyle = '#8a8f96'; ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r, r.r * 0.7, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#a9adb3'; ctx.beginPath(); ctx.ellipse(r.x - r.r * 0.25, r.y - r.r * 0.25, r.r * 0.45, r.r * 0.3, 0, 0, TAU); ctx.fill();
}
function drawBush(b) {
  ctx.fillStyle = '#2c7a3d'; ctx.beginPath(); ctx.arc(b.x - 12, b.y, 16, 0, TAU); ctx.arc(b.x + 12, b.y, 16, 0, TAU); ctx.arc(b.x, b.y - 10, 17, 0, TAU); ctx.fill();
  ctx.fillStyle = '#e63946'; for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(b.x - 14 + i * 7, b.y - 12 + (i % 2) * 8, 3.5, 0, TAU); ctx.fill(); }
}
function drawShroom(m) {
  ctx.fillStyle = '#f2ead8'; ctx.fillRect(m.x - 3, m.y - 10, 6, 12);
  ctx.fillStyle = '#7a5fc0'; ctx.beginPath(); ctx.arc(m.x, m.y - 10, 11, Math.PI, 0); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(m.x - 4, m.y - 14, 2, 0, TAU); ctx.arc(m.x + 4, m.y - 12, 2, 0, TAU); ctx.fill();
}
function drawFire(f, now) {
  ctx.fillStyle = '#7a7f87';
  for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; ctx.beginPath(); ctx.arc(f.x + Math.cos(a) * 26, f.y + Math.sin(a) * 14, 7, 0, TAU); ctx.fill(); }
  ctx.fillStyle = '#5a3a1e'; ctx.fillRect(f.x - 22, f.y - 4, 44, 8);
  const fl = 26 + Math.sin(now / 90 + f.t * 3) * 6;
  ctx.fillStyle = '#ff7b24'; ctx.beginPath(); ctx.moveTo(f.x - 14, f.y); ctx.quadraticCurveTo(f.x - 8, f.y - fl, f.x, f.y - fl - 8); ctx.quadraticCurveTo(f.x + 8, f.y - fl, f.x + 14, f.y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd94d'; ctx.beginPath(); ctx.moveTo(f.x - 8, f.y); ctx.quadraticCurveTo(f.x, f.y - fl * 0.55, f.x + 8, f.y); ctx.closePath(); ctx.fill();
}
function drawShelter(s) {
  ctx.fillStyle = '#8a5a2b'; ctx.fillRect(s.x - 44, s.y - 6, 88, 10);
  ctx.fillStyle = '#c98f4e'; ctx.beginPath(); ctx.moveTo(s.x - 52, s.y); ctx.lineTo(s.x, s.y - 62); ctx.lineTo(s.x + 52, s.y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a86f36'; ctx.beginPath(); ctx.moveTo(s.x - 52, s.y); ctx.lineTo(s.x, s.y - 62); ctx.lineTo(s.x, s.y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#3a2410'; ctx.beginPath(); ctx.moveTo(s.x - 14, s.y); ctx.lineTo(s.x, s.y - 34); ctx.lineTo(s.x + 14, s.y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center'; ctx.fillText('🏕️ SHELTER', s.x, s.y - 72);
}
function drawWolf(w, now) {
  const bob = Math.sin(now / 120 + w.t * 6) * 2;
  ctx.fillStyle = '#3d3d4d';
  ctx.beginPath(); ctx.ellipse(w.x, w.y + bob, 30, 15, 0, 0, TAU); ctx.fill(); // body
  ctx.beginPath(); ctx.arc(w.x - 30, w.y - 8 + bob, 12, 0, TAU); ctx.fill(); // head
  ctx.beginPath(); ctx.moveTo(w.x - 38, w.y - 16 + bob); ctx.lineTo(w.x - 34, w.y - 30 + bob); ctx.lineTo(w.x - 28, w.y - 16 + bob); ctx.fill();
  ctx.beginPath(); ctx.moveTo(w.x - 26, w.y - 16 + bob); ctx.lineTo(w.x - 22, w.y - 30 + bob); ctx.lineTo(w.x - 16, w.y - 16 + bob); ctx.fill();
  ctx.fillStyle = '#ff3b30'; ctx.beginPath(); ctx.arc(w.x - 34, w.y - 10 + bob, 3, 0, TAU); ctx.fill();
  ctx.fillStyle = '#3d3d4d'; ctx.beginPath(); ctx.moveTo(w.x + 28, w.y + bob); ctx.lineTo(w.x + 48, w.y - 12 + bob); ctx.lineTo(w.x + 46, w.y + 4 + bob); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center'; ctx.fillText('🐺 WOLF', w.x, w.y - 38 + bob);
}
function drawPlayer(now) {
  const p = S.player;
  const bob = p.walk ? Math.sin(p.walk) * 3 : 0;
  ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(p.x, p.y + 16, 20, 7, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#2b7a78'; ctx.beginPath(); ctx.arc(p.x, p.y + bob * 0.3, 17, 0, TAU); ctx.fill(); // cloak
  ctx.fillStyle = '#f2c89b'; ctx.beginPath(); ctx.arc(p.x, p.y - 20 + bob * 0.3, 12, 0, TAU); ctx.fill(); // head
  ctx.fillStyle = '#2b7a78'; ctx.beginPath(); ctx.arc(p.x, p.y - 24 + bob * 0.3, 13, Math.PI, 0); ctx.fill(); // hood
  ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(p.x - 4 + p.dir * 2, p.y - 20, 2, 0, TAU); ctx.arc(p.x + 4 + p.dir * 2, p.y - 20, 2, 0, TAU); ctx.fill();
  if (p.swing > 0) { ctx.strokeStyle = '#d9c27a'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + p.dir * 46, p.y - 24); ctx.stroke(); }
  else { ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(p.x + p.dir * 10, p.y + 4); ctx.lineTo(p.x + p.dir * 26, p.y - 14); ctx.stroke(); }
  ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center'; ctx.fillText('RIN', p.x, p.y - 42);
}

// ---------- HUD / screens ----------
function drawHUD(now) {
  ctx.textAlign = 'left';
  // top-left panel
  ctx.fillStyle = 'rgba(10,20,14,.72)'; ctx.fillRect(12, 12, 330, 92);
  ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.strokeRect(12, 12, 330, 92);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 17px Georgia, serif';
  ctx.fillText(`🌄 Emberfall Vale — Day ${S.day}`, 24, 36);
  ctx.font = '13px system-ui, sans-serif';
  const tod = isNight() ? '🌙 Night — wolves hunt' : S.clock >= 0.92 ? '🌅 Dawn' : S.clock < 0.5 ? '☀️ Daytime' : '🌇 Dusk — build a fire soon';
  ctx.fillText(tod, 24, 56);
  drawBar(24, 64, 150, 14, S.health / 100, '#e63946', `❤️ Health ${Math.round(S.health)}`);
  drawBar(188, 64, 140, 14, S.hunger / 100, '#f4a261', `🍖 Hunger ${Math.round(S.hunger)}`);
  ctx.fillStyle = '#cfe8d4'; ctx.font = '12px system-ui, sans-serif';
  ctx.fillText(`Goal: fire 🔥 ${S.fires.length ? '✓' : '·'}  shelter ⛺ ${S.shelters.length ? '✓' : '·'}  survive to dawn, Day 3`, 24, 96);

  // day/night dial
  ctx.save(); ctx.translate(1208, 52);
  ctx.fillStyle = 'rgba(10,20,14,.72)'; ctx.beginPath(); ctx.arc(0, 0, 38, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 30, -Math.PI / 2, -Math.PI / 2 + TAU * S.clock); ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center';
  ctx.fillText(isNight() ? '🌙' : '☀️', 0, 5);
  ctx.restore();

  // inventory
  ctx.fillStyle = 'rgba(10,20,14,.72)'; ctx.fillRect(12, 724, 470, 64);
  ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.strokeRect(12, 724, 470, 64);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 14px system-ui'; ctx.fillText('🎒 Inventory', 24, 746);
  const items = [
    ['🌲 Wood', S.inv.wood], ['🪨 Stone', S.inv.stone],
    ['🫐 Berry', S.inv.berry], ['🍄 Mooncap', S.inv.herb],
  ];
  ctx.font = '14px system-ui, sans-serif';
  items.forEach(([label, n], i) => ctx.fillText(`${label}: ${n}`, 24 + i * 116, 770));

  // craft buttons
  buttons().forEach((b) => {
    ctx.fillStyle = b.ok ? 'rgba(46,125,50,.9)' : 'rgba(60,60,60,.85)';
    ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = 'rgba(255,255,255,.4)'; ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.fillStyle = '#fff'; ctx.font = '13px system-ui, sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(b.label, b.x + 10, b.y + 22);
  });
  ctx.fillStyle = '#fff'; ctx.font = '12px system-ui, sans-serif';
  ctx.fillText('Click a resource to walk there & gather · E to gather · Space to swing at wolves', 500, 788);

  // messages (panel sized to the longest line)
  if (S.msgT > 0 && S.msg.length) {
    ctx.font = '13px system-ui, sans-serif';
    const mw = Math.min(560, Math.max(...S.msg.map((m) => ctx.measureText('• ' + m).width)) + 24);
    ctx.fillStyle = 'rgba(10,20,14,.75)'; ctx.fillRect(12, 116, mw, 24 * S.msg.length + 8);
    ctx.fillStyle = '#ffe9a8';
    S.msg.forEach((m, i) => ctx.fillText('• ' + m, 22, 134 + i * 24));
  }
  // threat warning
  if (S.wolves.length && S.mode === 'play') {
    ctx.fillStyle = '#ff3b30'; ctx.font = 'bold 18px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(`⚠️ ${S.wolves.length} ${S.wolves.length > 1 ? 'WOLVES' : 'WOLF'} NEARBY — stay by the fire or swing (Space)!`, W / 2, 40);
    ctx.textAlign = 'left';
  }
}
function drawCenter(title, sub, color = '#1d3a24') {
  ctx.fillStyle = 'rgba(5,12,8,.72)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fdf6e3'; ctx.fillRect(W / 2 - 380, H / 2 - 110, 760, 200);
  ctx.strokeStyle = color; ctx.lineWidth = 4; ctx.strokeRect(W / 2 - 380, H / 2 - 110, 760, 200);
  ctx.fillStyle = color; ctx.font = 'bold 34px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText(title, W / 2, H / 2 - 30);
  ctx.fillStyle = '#333'; ctx.font = '16px system-ui, sans-serif';
  const words = sub.split(' '); let line = '', y = H / 2 + 12;
  words.forEach((w) => { if ((line + ' ' + w).length > 72) { ctx.fillText(line, W / 2, y); y += 22; line = w; } else line += (line ? ' ' : '') + w; });
  ctx.fillText(line, W / 2, y);
  ctx.font = 'bold 15px system-ui, sans-serif'; ctx.fillStyle = color;
  ctx.fillText('Click or press Enter to continue', W / 2, y + 42);
  ctx.textAlign = 'left';
}
function drawTitle() {
  ctx.fillStyle = 'rgba(5,12,8,.55)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#fdf6e3'; ctx.fillRect(W / 2 - 400, 130, 800, 430);
  ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 5; ctx.strokeRect(W / 2 - 400, 130, 800, 430);
  ctx.fillStyle = '#1d3a24'; ctx.font = 'bold 52px Georgia, serif'; ctx.textAlign = 'center';
  ctx.fillText('🌲 EMBERFALL VALE 🌲', W / 2, 210);
  ctx.font = 'italic 20px Georgia, serif'; ctx.fillStyle = '#5a3a1e';
  ctx.fillText('A survival game — gather, build, and outlast the night', W / 2, 250);
  ctx.font = '16px system-ui, sans-serif'; ctx.fillStyle = '#333'; ctx.textAlign = 'left';
  const lines = [
    'You are Rin, a forager alone in a wild valley.',
    'Gather wood 🌲, stone 🪨, berries 🫐 and mooncap mushrooms 🍄.',
    'Build a campfire 🔥 and a shelter ⛺, then survive until dawn of Day 3.',
    'Wolves hunt at night — firelight scares them, and your stick does too.',
    '',
    'Move: WASD / arrows or click · Gather: E · Campfire: Q · Shelter: R',
    'Eat berry: F · Swing: Space · Pause: P · Sound: M',
  ];
  lines.forEach((l, i) => ctx.fillText(l, W / 2 - 360, 292 + i * 28));
  ctx.fillStyle = '#2e7d32'; ctx.font = 'bold 20px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('▶  Click or press Enter to begin', W / 2, 530);
  ctx.textAlign = 'left';
}

// ---------- deterministic screenshot states ----------
function applyShot(name) {
  frozen = true;
  S.mode = 'play';
  if (name === 'start') {
    S.clock = 0.18; S.day = 1;
    S.player.x = 1300; S.player.y = 900;
    S.inv = { wood: 0, stone: 0, berry: 2, herb: 0 };
    S.msg = ['Gather wood, stone and berries. Build a fire before dark!']; S.msgT = 99;
  } else if (name === 'play') {
    S.clock = 0.42; S.day = 1;
    S.player.x = 1180; S.player.y = 820;
    S.inv = { wood: 6, stone: 4, berry: 5, herb: 1 }; S.gathered = 16;
    const tree = world.trees.find((t) => Math.hypot(t.x - S.player.x, t.y - S.player.y) < 200) || world.trees[0];
    S.player.x = tree.x + 60; S.player.y = tree.y + 40;
    S.gather = { ref: tree, kind: 'tree', t: 0.55 }; tree.hits = 2;
    S.msg = ['Chopped wood +2']; S.msgT = 99;
  } else if (name === 'night') {
    S.clock = 0.78; S.day = 2;
    S.player.x = 1300; S.player.y = 900;
    S.inv = { wood: 4, stone: 2, berry: 3, herb: 2 }; S.gathered = 34;
    S.health = 82; S.hunger = 64;
    S.fires = [{ x: 1360, y: 940, t: 1.2 }];
    S.shelters = [{ x: 1240, y: 990 }];
    S.built = ['campfire', 'shelter']; S.stats.crafted = 2;
    S.wolves = [
      { x: 1560, y: 820, t: 1, cd: 0, hp: 2, dead: false },
      { x: 1080, y: 1080, t: 2, cd: 0, hp: 2, dead: false },
    ];
    S.msg = ['Night falls… wolves are out there. Stay near the fire!']; S.msgT = 99;
  } else if (name === 'end') {
    S.clock = 0.94; S.day = 3;
    S.player.x = 1300; S.player.y = 900;
    S.inv = { wood: 7, stone: 5, berry: 6, herb: 2 }; S.gathered = 52;
    S.health = 91; S.hunger = 78;
    S.fires = [{ x: 1360, y: 940, t: 2.4 }];
    S.shelters = [{ x: 1240, y: 990 }];
    S.built = ['campfire', 'shelter']; S.stats.crafted = 2; S.stats.wolvesScared = 2;
    S.banner = '🌅 You survived Emberfall Vale! — dawn of Day 3';
    S.msg = ['Shelter ✓  Campfire ✓  Wolves scared off ✓']; S.msgT = 99;
  }
}

// ---------- main loop ----------
const params = new URLSearchParams(location.search);
const seedParam = Number(params.get('seed') || '1');
if (Number.isFinite(seedParam) && seedParam > 0) { world = genWorld(seedParam); S = freshState(seedParam); }
const shot = params.get('shot');
if (shot) applyShot(shot);
// Exposed only for automated play-testing (read-only snapshot of live state).
window.__emberfall = { get state() { return S; }, get world() { return world; } };

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!frozen) update(dt);
  render(now);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
