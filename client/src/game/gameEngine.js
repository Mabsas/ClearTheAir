
import { apiRequest } from "../services/api.js";
import QRCode from "qrcode";

export function mountLungPinball(root) {
'use strict';
const cleanups = [];
function listen(target, type, handler, options) { target.addEventListener(type, handler, options); cleanups.push(() => target.removeEventListener(type, handler, options)); }
/* ---------- Settings stall staff may want to change ---------- */
const PRIZE_SCORE = 20000;   // score needed for a gift
const BALLS = 3;
const BALL_SAVE_SECONDS = 7; // grace period after each launch

/* ---------- Setup ---------- */
const W = 600, H = 1000, R = 11, G = 1300;
const $ = id => root.querySelector('#' + id);
const cv = $('cv'), ctx = cv.getContext('2d'), stage = $('stage'), tableEl = $('table');
let scale = 1;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;

/* ---------- Geometry ---------- */
const walls = [];
function wall(ax, ay, bx, by, o) { walls.push(Object.assign({ ax, ay, bx, by, r: 0, e: 0.45 }, o || {})); }
const AC = { x: 305, y: 300, r: 290 }, ARCN = 32;
for (let i = 0; i < ARCN; i++) {
  const a0 = Math.PI + i * Math.PI / ARCN, a1 = Math.PI + (i + 1) * Math.PI / ARCN;
  wall(AC.x + AC.r * Math.cos(a0), AC.y + AC.r * Math.sin(a0), AC.x + AC.r * Math.cos(a1), AC.y + AC.r * Math.sin(a1), { e: 0.3 });
}
wall(15, 300, 15, 770); wall(15, 770, 163, 892);
wall(595, 300, 595, 1000);
wall(555, 262, 555, 1000);
wall(555, 770, 407, 892);
wall(555, 962, 595, 962, { e: 0.05, floor: true });
[165, 245, 325, 405].forEach(x => wall(x, 140, x, 200, { r: 4, post: true }));

const slings = [];
function sling(p1, p2, p3) {
  const s = { pts: [p1, p2, p3], flash: 0, cool: 0 };
  slings.push(s);
  wall(p1[0], p1[1], p2[0], p2[1], { kick: 480, sling: s, e: 0.3 });
  wall(p2[0], p2[1], p3[0], p3[1], { hidden: true });
  wall(p3[0], p3[1], p1[0], p1[1], { hidden: true });
}
sling([72, 682], [150, 836], [72, 780]);
sling([498, 682], [420, 836], [498, 780]);

// Rebound post at the top: knocks the launched ball off the curve and into the lanes
const topPost = { x: 210, y: 58, r: 12, flash: 0 };

const bumpers = [[150, 420], [205, 515], [285, 400], [365, 515], [420, 420]]
  .map(([x, y]) => ({ x, y, r: 26, flash: 0, cool: 0 }));

const targets = [
  { x: 118, y: 592, label: 'Tobacco', fact: 'Smoking is the leading cause of lung cancer. Quitting at any age lowers the risk.' },
  { x: 205, y: 628, label: 'Cooking smoke', fact: 'Smoke from wood, dung or crop-waste stoves harms the lungs and is linked to lung cancer. Good ventilation helps.' },
  { x: 285, y: 525, label: 'Second-hand smoke', fact: "Breathing other people's smoke raises lung cancer risk, even if you have never smoked." },
  { x: 365, y: 628, label: 'Air pollution', fact: 'Outdoor air pollution is a recognised cause of lung cancer. Cutting exposure helps protect your lungs.' },
  { x: 452, y: 592, label: 'Workplace dust', fact: 'Some workplace exposures, such as asbestos and silica dust, raise lung cancer risk. Protective gear matters.' }
].map((t, i) => Object.assign(t, {
    homeX: t.x, homeY: t.y,
    driftX: 7 + (i % 3) * 2, driftY: 8 + ((i + 1) % 3) * 2,
    phaseX: i * 1.73, phaseY: i * 2.41 + 0.8,
    speedX: 0.72 + i * 0.13, speedY: 0.58 + i * 0.11,
    behavior: ['erratic', 'fading', 'orbit', 'swift', 'armored'][i],
    hits: 0, hitsRequired: i === 4 ? 2 : 1, visible: true,
    r: 15, alive: true, flash: 0, seed: Math.random() * 6
  }));

const airflowGates = [{ x: 92, y: 348, phase: 0, inside: false, flash: 0, cool: 0 }, { x: 478, y: 348, phase: Math.PI, inside: false, flash: 0, cool: 0 }];
const lanes = [{ x: 205, y: 172, ch: 'A' }, { x: 285, y: 172, ch: 'I' }, { x: 365, y: 172, ch: 'R' }]
  .map(l => Object.assign(l, { lit: false, inside: false }));

function makeFlipper(x, y, len, rest, up) { return { x, y, len, rest, up, a: rest, w: 0, pressed: false }; }
const LF = makeFlipper(175, 900, 90, 0.45, -0.42);
const RF = makeFlipper(395, 900, 90, Math.PI - 0.45, Math.PI + 0.42);

const tree = [];
(function br(x, y, a, l, d) {
  if (!d) return;
  const x2 = x + Math.cos(a) * l, y2 = y + Math.sin(a) * l;
  tree.push([x, y, x2, y2, d]);
  br(x2, y2, a - 0.42, l * 0.74, d - 1);
  br(x2, y2, a + 0.38, l * 0.74, d - 1);
})(250, 318, 2.05, 62, 6);

const generalFacts = [
  'A cough that lasts more than three weeks is worth a check-up.',
  'Coughing up blood, chest pain or unexplained weight loss? See a doctor.',
  'Lung cancer found early is more likely to be treated successfully.',
  'Lung cancer can affect people who have never smoked.',
  'People at high risk can ask their doctor whether lung screening is right for them.',
  'This November, wear white for lung cancer awareness.',
  'Smoking is the leading cause of lung cancer, and quitting at any age lowers the risk.'
];

/* ---------- State ---------- */
let state = 'attract', score = 0, balls = BALLS, mult = 1, ballSave = 0, oxy = 0;
let gameSessionId = null, startingGame = false, savingScore = false, leaderboardRequest = 0;
const PLAYER_STORAGE_KEY = 'clearTheAir.player.v1';
const PLAYER_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function loadPlayer() {
  try {
    const saved = JSON.parse(localStorage.getItem(PLAYER_STORAGE_KEY) || 'null');
    if (saved && PLAYER_ID_RE.test(saved.id)) return saved;
  } catch (error) {}
  const player = { id: crypto.randomUUID(), name: null };
  try { localStorage.setItem(PLAYER_STORAGE_KEY, JSON.stringify(player)); } catch (error) {}
  return player;
}
let localPlayer = loadPlayer();
const ball = { x: 575, y: 950, vx: 0, vy: 0, live: false, armSave: false, stuck: 0 };
let charge = 0, plungerHeld = false, boostT = 0;
let trail = [], particles = [], popups = [];
let toastMsg = '', toastT = 0, resetTargetsT = 0, overIdle = 0, factT = 0, factIdx = 0, time = 0;
const hc = { L: 0, R: 0, P: 0 };
let slingChain = 0;
let comboCount = 0, comboT = 0, comboMultiplier = 1;
let bestCombo = 0, oxygenCollected = 0, boostsActivated = 0;
let clearedRiskFactors = new Set();

/* ---------- Sound ---------- */
let ac = null, soundOn = true;
function beep(freq, dur = 0.08, type = 'triangle', vol = 0.1, slide) {
  if (!soundOn) return;
  try {
    ac = ac || new (window.AudioContext || window.webkitAudioContext)();
    const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur + 0.02);
  } catch (e) {}
}

/* ---------- Layout ---------- */
function fit() {
  const r = tableEl.getBoundingClientRect();
  let h = r.height, w = h * W / H;
  if (w > r.width) { w = r.width; h = w * H / W; }
  w = Math.max(120, Math.floor(w)); h = Math.max(200, Math.floor(h));
  stage.style.width = w + 'px'; stage.style.height = h + 'px';
  stage.style.setProperty('--u', (h / 100) + 'px');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  scale = cv.width / W;
}
const resizeObserver = 'ResizeObserver' in window ? new ResizeObserver(fit) : null;
if (resizeObserver) resizeObserver.observe(tableEl);
listen(window, 'resize', fit);
fit();

/* ---------- Helpers ---------- */
function add(n, x, y) {
  const v = n * mult * comboMultiplier * (boostT > 0 ? 2 : 1); score += v;
  if (x !== undefined) popups.push({ x, y, t: 0, text: '+' + v.toLocaleString('en-US') });
}
function toast(m) { toastMsg = m; toastT = 1.9; }
function burst(x, y, col, n) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2, s = 80 + Math.random() * 260;
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, t: 0, life: 0.35 + Math.random() * 0.35, col });
  }
}
function sparkBurst(x, y) {
  // A clearly visible radial spray of bright oxygen sparks on every bumper impact.
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + (Math.random() - 0.5) * 0.24;
    const speed = 260 + Math.random() * 420;
    const life = 0.32 + Math.random() * 0.24;
    particles.push({
      x: x + Math.cos(a) * 13,
      y: y + Math.sin(a) * 13,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      t: 0, life,
      col: i % 5 === 0 ? '#FFFFFF' : (i % 3 === 0 ? '#B9FFE8' : '#83E2C5'),
      spark: true,
      size: 2.2 + Math.random() * 1.8
    });
  }
}
const factEl = $('factText');
function showFact(text) {
  factT = 0;
  factEl.style.opacity = 0;
  setTimeout(() => { factEl.textContent = text; factEl.style.opacity = 1; }, 180);
}
function canLaunch() {
  return state === 'play' && ball.live && ball.x > 556 && ball.y > 925 && Math.abs(ball.vy) < 80;
}

/* ---------- Collisions ---------- */
function colSeg(s) {
  const dx = s.bx - s.ax, dy = s.by - s.ay;
  let t = ((ball.x - s.ax) * dx + (ball.y - s.ay) * dy) / (dx * dx + dy * dy);
  t = clamp(t, 0, 1);
  const px = s.ax + t * dx, py = s.ay + t * dy;
  let nx = ball.x - px, ny = ball.y - py;
  const d = Math.hypot(nx, ny), rr = R + s.r;
  if (d >= rr || d < 1e-6) return;
  nx /= d; ny /= d;
  ball.x = px + nx * rr; ball.y = py + ny * rr;
  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) {
    ball.vx -= (1 + s.e) * vn * nx; ball.vy -= (1 + s.e) * vn * ny;
    if (s.kick && s.sling.cool <= 0) {
      s.sling.cool = 0.12;
      slingChain++;
      // After 4 back-to-back slingshot hits the rubbers go dead, so the ball drops
      if (slingChain <= 4) {
        const out = ball.vx * nx + ball.vy * ny;
        if (out < s.kick) { ball.vx += nx * (s.kick - out); ball.vy += ny * (s.kick - out); }
        s.sling.flash = 1;
        add(10); beep(320, 0.06, 'square', 0.06);
      }
    }
  }
}
function colCircle(cx, cy, rr, e) {
  let nx = ball.x - cx, ny = ball.y - cy;
  const d = Math.hypot(nx, ny);
  if (d >= R + rr || d < 1e-6) return null;
  nx /= d; ny /= d;
  ball.x = cx + nx * (R + rr); ball.y = cy + ny * (R + rr);
  const vn = ball.vx * nx + ball.vy * ny;
  if (vn < 0) { ball.vx -= (1 + e) * vn * nx; ball.vy -= (1 + e) * vn * ny; }
  return { nx, ny };
}
function updFlip(f, dt) {
  const tgt = f.pressed ? f.up : f.rest;
  const sp = (f.pressed ? 24 : 14) * dt;
  const s = clamp(tgt - f.a, -sp, sp);
  f.a += s; f.w = s / dt;
}
function colFlip(f) {
  const dx = Math.cos(f.a) * f.len, dy = Math.sin(f.a) * f.len;
  let t = ((ball.x - f.x) * dx + (ball.y - f.y) * dy) / (f.len * f.len);
  t = clamp(t, 0, 1);
  const px = f.x + dx * t, py = f.y + dy * t, rad = 11 - 5 * t;
  let nx = ball.x - px, ny = ball.y - py;
  const d = Math.hypot(nx, ny);
  if (d >= R + rad || d < 1e-6) return;
  nx /= d; ny /= d;
  slingChain = 0;
  ball.x = px + nx * (R + rad); ball.y = py + ny * (R + rad);
  const vcx = -f.w * (py - f.y), vcy = f.w * (px - f.x);
  const rvx = ball.vx - vcx, rvy = ball.vy - vcy;
  const vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    ball.vx = rvx - 1.3 * vn * nx + vcx;
    ball.vy = rvy - 1.3 * vn * ny + vcy;
  }
}

/* ---------- Simulation ---------- */
function step(dt) {
  updFlip(LF, dt); updFlip(RF, dt);
  if (!ball.live) return;
  ball.vy += G * dt;
  ball.x += ball.vx * dt; ball.y += ball.vy * dt;

  for (const s of walls) colSeg(s);

  for (const b of bumpers) {
    const hit = colCircle(b.x, b.y, b.r, 0.6);
    if (hit) {
      const out = ball.vx * hit.nx + ball.vy * hit.ny;
      if (out < 720) { ball.vx += hit.nx * (720 - out); ball.vy += hit.ny * (720 - out); }
      slingChain = 0;
      if (b.cool <= 0) {
        b.flash = 1; b.cool = 0.08;
        const oxygenGain = Math.min(0.12, 1 - oxy); oxy += oxygenGain; oxygenCollected += oxygenGain;
        add(100, b.x, b.y - 34); burst(b.x, b.y, '#83E2C5', 5); sparkBurst(b.x, b.y);
        beep(480 + Math.random() * 240, 0.07, 'square', 0.07);
      }
    }
  }

  {
    const hit = colCircle(topPost.x, topPost.y, topPost.r, 0.5);
    if (hit) {
      ball.vx += hit.nx * 140 + (Math.random() - 0.5) * 160;
      ball.vy += Math.max(hit.ny * 140, 60);
      if (topPost.flash < 0.5) beep(400, 0.05, 'square', 0.05);
      topPost.flash = 1;
    }
  }

  for (const gate of airflowGates) {
    const near = Math.hypot(ball.x - gate.x, ball.y - gate.y) < 23;
    if (near && !gate.inside && gate.cool <= 0) {
      gate.flash = 1; gate.cool = 1.1;
      const oxygenGain = Math.min(0.2, 1 - oxy); oxy += oxygenGain; oxygenCollected += oxygenGain;
      add(300, gate.x, gate.y - 28); burst(gate.x, gate.y, O2, 12);
      toast('Airflow route! +oxygen'); beep(720, 0.08, 'sine', 0.08);
    }
    gate.inside = near;
  }
  for (const t of targets) {
    if (!t.alive || !t.visible) continue;
    if (colCircle(t.x, t.y, t.r, 0.5)) {
      t.hits++; t.flash = 1; slingChain = 0;
      comboCount++; comboT = 4.2; comboMultiplier = Math.min(3, comboCount);
      bestCombo = Math.max(bestCombo, comboMultiplier);
      if (t.hits >= t.hitsRequired) { t.alive = false; clearedRiskFactors.add(t.label); }
      add(t.hitsRequired > 1 && t.alive ? 180 : 500, t.x, t.y - 26);
      burst(t.x, t.y, '#D9A15A', t.alive ? 8 : 16);
      if (comboCount > 1) toast(`COMBO ×${comboMultiplier}!`);
      else if (t.alive) toast('Workplace dust · one more hit!');
      showFact(t.fact);
      beep(660, 0.09, 'triangle', 0.1); setTimeout(() => beep(990, 0.12, 'triangle', 0.1), 90);
      if (targets.every(x => !x.alive)) {
        add(5000); toast('All risks cleared! +' + (5000 * mult).toLocaleString('en-US'));
        resetTargetsT = 2.2;
        setTimeout(() => showFact('Avoiding tobacco is the most important way to lower lung cancer risk.'), 2600);
      }
    }
  }

  colFlip(LF); colFlip(RF);

  for (const l of lanes) {
    const near = Math.hypot(ball.x - l.x, ball.y - l.y) < 16;
    if (near && !l.inside && !l.lit) { l.lit = true; add(250, l.x, l.y + 30); beep(880, 0.08, 'sine', 0.1); }
    l.inside = near;
  }
  if (lanes.every(l => l.lit)) {
    lanes.forEach(l => l.lit = false);
    if (mult < 3) { mult++; toast('Deep breath! ×' + mult); }
    else { add(2000); toast('Full lungs! +' + (2000 * mult).toLocaleString('en-US')); }
    beep(523, 0.1, 'sine', 0.1); setTimeout(() => beep(784, 0.18, 'sine', 0.1), 100);
  }

  if (ball.y < 640) slingChain = 0;

  const sp = Math.hypot(ball.vx, ball.vy);
  if (sp > 2600) { ball.vx *= 2600 / sp; ball.vy *= 2600 / sp; }
}

function update(dt) {
  time += dt;
  if (state === 'play') {
    if (plungerHeld && canLaunch()) charge = Math.min(1, charge + dt * 1.3);
    if (ball.armSave && ball.y < 250 && ball.x < 540) { ballSave = BALL_SAVE_SECONDS; ball.armSave = false; }
    if (ballSave > 0) ballSave -= dt;

    const sp = Math.hypot(ball.vx, ball.vy);
    const cradled = (LF.pressed || RF.pressed) && ball.y > 840;
    if (ball.live && !canLaunch() && !cradled && sp < 25) {
      ball.stuck += dt;
      if (ball.stuck > 2.5) { ball.vy = -420; ball.vx = (Math.random() - 0.5) * 300; ball.stuck = 0; }
    } else ball.stuck = 0;

    if (ball.live && ball.y > H + 30) drain();

    trail.push([ball.x, ball.y, boostT > 0]); if (trail.length > 14) trail.shift();
  }
  if (state === 'play') targets.forEach(t => {
    if (t.behavior === 'erratic') {
      t.x = t.homeX + Math.sin(time * 1.8 + t.phaseX) * 13 + Math.sin(time * 3.1 + t.phaseY) * 4;
      t.y = t.homeY + Math.cos(time * 1.35 + t.phaseY) * 8; t.visible = true;
    } else if (t.behavior === 'fading') {
      t.x = t.homeX + Math.sin(time * 0.9 + t.phaseX) * 9; t.y = t.homeY + Math.sin(time * 1.3 + t.phaseY) * 5;
      t.visible = (time % 5.2) < 4.1;
    } else if (t.behavior === 'orbit') {
      t.x = t.homeX + Math.cos(time * 0.85 + t.phaseX) * 15; t.y = t.homeY + Math.sin(time * 0.85 + t.phaseY) * 13; t.visible = true;
    } else if (t.behavior === 'swift') {
      t.x = t.homeX + Math.sin(time * 2.15 + t.phaseX) * 17; t.y = t.homeY + Math.cos(time * 1.75 + t.phaseY) * 12; t.visible = true;
    } else {
      t.x = t.homeX + Math.sin(time * 0.72 + t.phaseX) * 8; t.y = t.homeY + Math.cos(time * 0.66 + t.phaseY) * 7; t.visible = true;
    }
  });
  if (comboT > 0) { comboT = Math.max(0, comboT - dt); if (comboT === 0) { comboCount = 0; comboMultiplier = 1; } }
  if (resetTargetsT > 0) { resetTargetsT -= dt; if (resetTargetsT <= 0) targets.forEach(t => t.alive = true); }
  boostT = Math.max(0, boostT - dt);
  if (state === 'play' && oxy >= 1 && boostT <= 0) activateBoost();
  airflowGates.forEach(g => { g.flash = Math.max(0, g.flash - dt * 2.8); g.cool = Math.max(0, g.cool - dt); });
  oxy = Math.max(0, oxy - dt * 0.035);
  bumpers.forEach(b => { b.flash = Math.max(0, b.flash - dt * 4); b.cool -= dt; });
  slings.forEach(s => { s.flash = Math.max(0, s.flash - dt * 5); s.cool -= dt; });
  targets.forEach(t => t.flash = Math.max(0, t.flash - dt * 2));
  topPost.flash = Math.max(0, topPost.flash - dt * 4);
  particles = particles.filter(p => { p.t += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.94; p.vy *= 0.94; return p.t < p.life; });
  popups = popups.filter(p => (p.t += dt) < 0.9);
  if (toastT > 0) toastT -= dt;

  factT += dt;
  if (factT > 11) { factIdx = (factIdx + 1) % generalFacts.length; showFact(generalFacts[factIdx]); }

  if (state === 'over') { overIdle += dt; if (overIdle > 60) toAttract(); }
}

/* ---------- Game flow ---------- */
function serve(fresh) {
  ball.x = 575; ball.y = 950; ball.vx = 0; ball.vy = 0; ball.live = true; ball.stuck = 0;
  ball.armSave = fresh; trail = []; charge = 0; slingChain = 0;
}
function launch() {
  ball.vy = -(1450 + charge * 850 + Math.random() * 120); ball.vx = (Math.random() - 0.5) * 50;
  beep(180, 0.18, 'sawtooth', 0.06, 420);
  charge = 0;
}
function drain() {
  if (ballSave > 0) {
    ballSave = 0; toast('Ball saved'); serve(false);
    beep(700, 0.12, 'sine', 0.1);
    return;
  }
  balls--;
  beep(220, 0.4, 'sawtooth', 0.07, 70);
  comboCount = 0; comboT = 0; comboMultiplier = 1;
  if (balls <= 0) { gameOver(); return; }
  toast('Ball ' + (BALLS - balls + 1) + ' of ' + BALLS);
  serve(true);
}
function releaseAll() {
  hc.L = hc.R = hc.P = 0; LF.pressed = RF.pressed = false; plungerHeld = false; charge = 0; ptrs.clear();
}
async function startGame() {
  if (startingGame || state === 'play') return;
  startingGame = true;
  $('startBtn').disabled = true;
  $('againBtn').disabled = true;
  $('prizeHint').textContent = 'Preparing your game...';
  try {
    const response = await apiRequest('/game/sessions', { method: 'POST', body: JSON.stringify({ playerId: localPlayer.id }) });
    gameSessionId = response.session?.id;
    if (!gameSessionId) throw new Error('Could not create a game session. Please try again.');
  } catch (error) {
    $('prizeHint').textContent = error.message || 'Unable to connect. Please try again.';
    startingGame = false;
    $('startBtn').disabled = false;
    $('againBtn').disabled = false;
    return;
  }
  score = 0; balls = BALLS; mult = 1; ballSave = 0; oxy = 0; resetTargetsT = 0;
  comboCount = 0; comboT = 0; comboMultiplier = 1;
  bestCombo = 0; oxygenCollected = 0; boostsActivated = 0; clearedRiskFactors = new Set();
  lanes.forEach(l => { l.lit = false; l.inside = false; });
  targets.forEach(t => { t.alive = true; t.hits = 0; t.visible = true; t.x = t.homeX; t.y = t.homeY; });
  airflowGates.forEach(g => { g.inside = false; g.cool = 0; g.flash = 0; });
  boostT = 0;
  popups = []; particles = []; toastT = 0;
  releaseAll();
  state = 'play';
  $('startScreen').classList.add('hidden'); $('overScreen').classList.add('hidden');
  serve(true);
  $('prizeHint').textContent = `Score ${PRIZE_SCORE.toLocaleString('en-US')} or more to win a gift.`;
  startingGame = false;
  $('startBtn').disabled = false;
  $('againBtn').disabled = false;
  try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); ac.resume && ac.resume(); } catch (e) {}
}
function gameOver() {
  state = 'over'; ball.live = false; releaseAll(); overIdle = 0;
  $('finalScore').textContent = score.toLocaleString('en-US');
  $('statRisks').textContent = `${clearedRiskFactors.size}/5`;
  $('statCombo').textContent = `×${bestCombo}`;
  $('statOxygen').textContent = `${Math.round(oxygenCollected * 100)}%`;
  $('statBoosts').textContent = String(boostsActivated);
  const achievements = [];
  if (clearedRiskFactors.size === 5) achievements.push('Risk Buster');
  if (boostsActivated >= 2) achievements.push('Oxygen Master');
  if (bestCombo >= 3) achievements.push('Combo Ace');
  if (score >= PRIZE_SCORE) achievements.push('High Scorer');
  $('achievementList').innerHTML = achievements.length
    ? achievements.map(name => `<span class="achievement-chip">✦ ${name}</span>`).join('')
    : '<span class="achievement-empty">Keep playing to unlock achievements.</span>';
  $('prize').classList.add('hidden');
  $('rank').classList.add('hidden');
  $('overScreen').classList.remove('hidden');
  if (localPlayer.name) {
    $('entry').classList.add('hidden');
    $('rank').textContent = 'Saving your latest score...';
    $('rank').classList.remove('hidden');
    submitScore(localPlayer.name);
  } else {
    $('entry').classList.remove('hidden');
    $('nameIn').value = '';
  }
}
function toAttract() {
  state = 'attract'; ball.live = false; releaseAll();
  $('overScreen').classList.add('hidden'); $('startScreen').classList.remove('hidden');
  renderBoards();
}

/* ---------- Shared event leaderboard and score submission ---------- */
function esc(s) {
  return String(s).replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[ch]));
}

async function renderBoards() {
  const requestId = ++leaderboardRequest;
  const boards = [$('boardSide'), $('boardStart')];
  try {
    const response = await apiRequest('/game/leaderboard?limit=5');
    if (requestId !== leaderboardRequest) return;
    const list = Array.isArray(response.scores) ? response.scores : [];
    const html = list.length
      ? list.map((entry, index) =>
          `<li><span class="n">${index + 1}. ${esc(entry.name)}</span><span class="s">${Number(entry.score).toLocaleString('en-US')}</span></li>`
        ).join('')
      : '<li class="empty">No scores yet. Be the first.</li>';
    boards.forEach(board => { if (board) board.innerHTML = html; });
  } catch {
    if (requestId !== leaderboardRequest) return;
    boards.forEach(board => {
      if (board) board.innerHTML = '<li class="empty">Leaderboard is temporarily unavailable.</li>';
    });
  }
}

async function saveScore() {
  if (state !== 'over' || savingScore) return;
  if (!localPlayer.name) {
    const name = ($('nameIn').value || '').trim().slice(0, 16);
    if (!name) { $('rank').textContent = 'Please enter your name to save your score.'; $('rank').classList.remove('hidden'); return; }
    await submitScore(name);
  }
}

async function submitScore(name) {
  if (savingScore) return;
  if (!gameSessionId) { $('rank').textContent = 'Your game session is missing. Please start a new game.'; $('rank').classList.remove('hidden'); return; }
  savingScore = true;
  $('saveBtn').disabled = true; $('saveBtn').textContent = 'Saving...';
  try {
    const response = await apiRequest('/game/scores', { method: 'POST', body: JSON.stringify({ sessionId: gameSessionId, playerId: localPlayer.id, playerName: name, score }) });
    localPlayer.name = response.player && response.player.name ? response.player.name : (localPlayer.name || name);
    try { localStorage.setItem(PLAYER_STORAGE_KEY, JSON.stringify(localPlayer)); } catch (error) {}
    $('entry').classList.add('hidden');
    const rank = $('rank'); rank.classList.remove('hidden');
    rank.textContent = response.isNewHighScore
      ? localPlayer.name + ', your new high score is ' + Number(response.bestScore).toLocaleString('en-US') + '!'
      : 'Good try, ' + localPlayer.name + '! Your best score is still ' + Number(response.bestScore).toLocaleString('en-US') + '. Try again!';
    if (response.voucher && response.voucher.status) await refreshVoucherCard();
    else $('prize').classList.add('hidden');
    gameSessionId = null; $('nameIn').blur(); await renderBoards();
  } catch (error) {
    const rank = $('rank'); rank.textContent = error.message || 'Could not save your score. Please try again.'; rank.classList.remove('hidden');
    if (!localPlayer.name) $('entry').classList.remove('hidden');
  } finally { savingScore = false; $('saveBtn').disabled = false; $('saveBtn').textContent = 'Save score'; }
}

async function refreshVoucherCard() {
  const response = await apiRequest('/game/players/' + localPlayer.id + '/voucher');
  const voucher = response.voucher;
  if (!voucher || !voucher.token) { $('prize').classList.add('hidden'); return; }
  const prize = $('prize');
  let qr = $('voucherQr');
  if (!qr && prize) { qr = document.createElement('img'); qr.id = 'voucherQr'; qr.alt = 'Your gift voucher QR code'; const frame = prize.querySelector('.voucher-qr-frame'); if (frame) frame.appendChild(qr); }
  if (!qr || !prize) throw new Error('Voucher display is unavailable. Please refresh the game.');
  qr.src = await QRCode.toDataURL(voucher.token, { errorCorrectionLevel: 'M', margin: 2, width: 240, color: { dark: '#07151A', light: '#FFFFFF' } });
  const note = prize.querySelector('.prize-copy small');
  if (note) note.textContent = voucher.status === 'REDEEMED' ? 'This voucher has already been redeemed.' : 'Show this QR code to event staff to redeem your voucher.';
  prize.classList.remove('hidden');
}

function activateBoost() {
  if (state !== 'play' || oxy < 1 || boostT > 0) return;
  boostsActivated++;
  oxy = 0;
  boostT = 5;
  ballSave = Math.max(ballSave, 5);
  toast('Boost enabled! Double points + ball protection');
  burst(ball.x, ball.y, O2, 24);
  beep(560, 0.16, 'sine', 0.1, 980);
  hud();
}

/* ---------- Input ---------- */
function apply(role, down) {
  if (role === 'L') {
    LF.pressed = down;
    if (down) { const lit = lanes.map(l => l.lit); lanes.forEach((l, i) => l.lit = lit[(i + 1) % 3]); beep(150, 0.04, 'square', 0.04); }
  } else if (role === 'R') {
    RF.pressed = down;
    if (down) { const lit = lanes.map(l => l.lit); lanes.forEach((l, i) => l.lit = lit[(i + 2) % 3]); beep(150, 0.04, 'square', 0.04); }
  } else if (role === 'P') {
    if (down) plungerHeld = true;
    else { if (canLaunch()) launch(); plungerHeld = false; charge = 0; }
  }
}
function hold(role, down) {
  const before = hc[role] > 0;
  hc[role] = Math.max(0, hc[role] + (down ? 1 : -1));
  const now = hc[role] > 0;
  if (before !== now) apply(role, now);
}
const ptrs = new Map();
listen(tableEl, 'pointerdown', e => {
  overIdle = 0;
  if (state !== 'play') return;
  e.preventDefault();
  let role;
  if (canLaunch()) role = 'P';
  else { const r = stage.getBoundingClientRect(); role = e.clientX < r.left + r.width / 2 ? 'L' : 'R'; }
  ptrs.set(e.pointerId, role); hold(role, true);
  try { tableEl.setPointerCapture(e.pointerId); } catch (_) {}
});
['pointerup', 'pointercancel'].forEach(ev => listen(tableEl, ev, e => {
  const role = ptrs.get(e.pointerId);
  if (role) { ptrs.delete(e.pointerId); hold(role, false); }
}));
listen(tableEl, 'contextmenu', e => e.preventDefault());

function keyRole(code) {
  if (['ArrowLeft', 'KeyZ', 'KeyA', 'ShiftLeft'].includes(code)) return 'L';
  if (['ArrowRight', 'KeyM', 'KeyL', 'ShiftRight', 'Slash'].includes(code)) return 'R';
  if (['Space', 'ArrowDown', 'Enter'].includes(code)) return 'P';
  return null;
}
listen(window, 'keydown', e => {
  overIdle = 0;
  if (e.target && e.target.tagName === 'INPUT') { if (e.key === 'Enter') saveScore(); return; }
  const r = keyRole(e.code); if (!r) return;
  if (state === 'attract') { if (r === 'P' && !(e.target && e.target.tagName === 'BUTTON')) { e.preventDefault(); startGame(); } return; }
  if (state !== 'play') return;
  e.preventDefault();
  if (e.repeat) return;
  hold(r, true);
});
listen(window, 'keyup', e => {
  if (e.target && e.target.tagName === 'INPUT') return;
  const r = keyRole(e.code); if (!r || state !== 'play') return;
  e.preventDefault(); hold(r, false);
});
listen(window, 'blur', () => { if (state === 'play') releaseAll(); });

listen($('startBtn'), 'click', startGame);
listen($('againBtn'), 'click', startGame);
listen($('saveBtn'), 'click', saveScore);

const voucherModal = document.createElement('section');
voucherModal.className = 'voucher-modal hidden';
voucherModal.innerHTML = '<div class="voucher-modal-card"><button type="button" class="voucher-modal-close" aria-label="Close voucher">×</button><span class="prize-kicker">YOUR EVENT VOUCHER</span><h2>No Voucher Available</h2><p class="voucher-modal-status">Checking your voucher...</p><div class="voucher-modal-qr hidden"><img alt="Your voucher QR code"></div><p class="voucher-modal-help">Show this QR code to event staff.</p></div>';
root.appendChild(voucherModal);
async function showMyVoucher() {
  const status = voucherModal.querySelector('.voucher-modal-status');
  const image = voucherModal.querySelector('img');
  const qrFrame = voucherModal.querySelector('.voucher-modal-qr');
  const help = voucherModal.querySelector('.voucher-modal-help');
  voucherModal.classList.remove('hidden');
  status.textContent = 'Checking your voucher...';
  image.hidden = true;
  qrFrame.classList.add('hidden');
  try {
    const result = await apiRequest('/game/players/' + localPlayer.id + '/voucher');
    if (!result.voucher) {
      status.textContent = 'Play to get your voucher and redeem exciting gifts!';
      help.textContent = 'Score ' + PRIZE_SCORE.toLocaleString('en-US') + ' points or more to unlock a gift voucher.';
      return;
    }
    status.textContent = result.voucher.status === 'REDEEMED' ? 'Already redeemed' : 'Ready to redeem';
    if (result.voucher.token) {
      image.src = await QRCode.toDataURL(result.voucher.token, { errorCorrectionLevel: 'M', margin: 2, width: 260, color: { dark: '#07151A', light: '#FFFFFF' } });
      image.hidden = false;
      qrFrame.classList.remove('hidden');
      help.textContent = 'Qualifying score: ' + Number(result.player.bestScore).toLocaleString('en-US') + '. Show this QR code to event staff.';
    } else {
      help.textContent = 'This older voucher cannot be recovered as a QR. Please contact event staff.';
    }
  } catch (error) {
    if (error.message === 'Player profile not found on this device.') {
      status.textContent = 'Play to get your voucher and redeem exciting gifts!';
      help.textContent = 'Score ' + PRIZE_SCORE.toLocaleString('en-US') + ' points or more to unlock a gift voucher.';
    } else {
      status.textContent = error.message || 'Unable to retrieve your voucher right now.';
      help.textContent = 'Please check your connection and try again.';
    }
  }
}
listen($('myVoucherBtn'), 'click', showMyVoucher);
if ($('myVoucherStartBtn')) listen($('myVoucherStartBtn'), 'click', showMyVoucher);
listen(voucherModal.querySelector('.voucher-modal-close'), 'click', () => voucherModal.classList.add('hidden'));
listen(voucherModal, 'click', (event) => { if (event.target === voucherModal) voucherModal.classList.add('hidden'); });

let clearArmed = false;
$('clearBtn').hidden = true;
listen($('clearBtn'), 'click', () => {
  const b = $('clearBtn');
  if (!clearArmed) { clearArmed = true; b.textContent = 'Tap again to clear all scores'; setTimeout(() => { clearArmed = false; b.textContent = 'Clear scores'; }, 3000); return; }
  storeScores([]); clearArmed = false; b.textContent = 'Scores cleared'; renderBoards();
  setTimeout(() => b.textContent = 'Clear scores', 1500);
});
listen($('soundBtn'), 'click', () => { soundOn = !soundOn; $('soundBtn').textContent = soundOn ? 'Sound on' : 'Sound off'; });
listen($('fsBtn'), 'click', () => {
  try {
    if (document.fullscreenElement) document.exitFullscreen();
    else { const p = root.requestFullscreen && root.requestFullscreen(); if (p && p.catch) p.catch(() => {}); }
  } catch (e) {}
});
$('prizeHint').textContent = `Score ${PRIZE_SCORE.toLocaleString('en-US')} or more to win a gift.`;

/* ---------- HUD ---------- */
let lastHud = '';
function hud() {
  const alive = targets.filter(t => t.alive).length;
  const key = [score, balls, mult, alive, state, Math.round(oxy * 100), Math.ceil(boostT), comboCount, comboMultiplier].join('|');
  if (key === lastHud) return; lastHud = key;
  $('score').textContent = score.toLocaleString('en-US');
  $('mult').textContent = '×' + mult;
  $('comboValue').textContent = comboCount > 1 ? `×${comboMultiplier} · ${Math.ceil(comboT)}s` : '—';
  $('comboValue').classList.toggle('active', comboCount > 1);
  const shownBalls = state === 'play' ? balls : BALLS;
  $('ballPips').innerHTML = Array.from({ length: BALLS }, (_, i) => `<span class="pip${i < shownBalls ? ' on' : ''}"></span>`).join('');
  $('riskPips').innerHTML = targets.map(t => `<span class="pip${!t.alive ? ' on' : ''}"></span>`).join('');
  $('oxygenFill').style.width = Math.round(oxy * 100) + '%';
  $('oxygenValue').textContent = boostT > 0 ? 'Boost active' : Math.round(oxy * 100) + '% charged';
  $('boostBtn').disabled = true;
  $('boostBtn').textContent = 'AUTOMATIC BOOST';
}

/* ---------- Drawing ---------- */
const INK = '#EAF5F0', O2 = '#83E2C5', SMOG = '#D9A15A';
function tablePath() {
  ctx.beginPath(); ctx.moveTo(15, 1000); ctx.lineTo(15, 300);
  ctx.arc(AC.x, AC.y, AC.r, Math.PI, Math.PI * 2); ctx.lineTo(595, 1000); ctx.closePath();
}
function lungShape() {
  ctx.beginPath();
  ctx.moveTo(235, 250);
  ctx.bezierCurveTo(160, 250, 68, 380, 60, 590);
  ctx.bezierCurveTo(56, 690, 125, 712, 185, 690);
  ctx.bezierCurveTo(245, 668, 264, 625, 264, 565);
  ctx.lineTo(264, 300);
  ctx.bezierCurveTo(264, 270, 255, 250, 235, 250);
  ctx.closePath();
}
function eachLung(fn) {
  ctx.save(); fn(); ctx.restore();
  ctx.save(); ctx.translate(570, 0); ctx.scale(-1, 1); fn(); ctx.restore();
}
function drawBody() {
  // faint spine and ribs, like a chest film
  ctx.fillStyle = 'rgba(234,245,240,0.035)'; ctx.fillRect(273, 90, 24, 910);
  ctx.strokeStyle = 'rgba(234,245,240,0.045)'; ctx.lineWidth = 11; ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const y = 250 + i * 68;
    eachLung(() => { ctx.beginPath(); ctx.moveTo(280, y); ctx.quadraticCurveTo(110, y - 40, 40, y + 70); ctx.stroke(); });
  }
  const alive = targets.filter(t => t.alive).length;
  const pulse = 0.5 + 0.5 * Math.sin(time * 1.6);
  eachLung(() => {
    lungShape();
    ctx.shadowColor = 'rgba(234,245,240,0.55)'; ctx.shadowBlur = 26 + oxy * 30;
    ctx.fillStyle = `rgba(234,244,247,${0.05 + oxy * 0.17 + pulse * 0.015})`; ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = `rgba(150,100,45,${alive / 5 * 0.14})`; ctx.fill();
    ctx.save(); lungShape(); ctx.clip();
    ctx.strokeStyle = `rgba(234,244,247,${0.16 + oxy * 0.2})`; ctx.lineCap = 'round';
    for (const [x1, y1, x2, y2, d] of tree) { ctx.lineWidth = d * 0.9; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); }
    if (boostT > 0) {
      // Lightweight electric effect: batch the nerve glow into one path, then animate only a few pulses.
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.beginPath();
      for (const [x1, y1, x2, y2, d] of tree) {
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
      }
      ctx.strokeStyle = 'rgba(83,225,205,0.34)';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.shadowColor = '#63F5D2';
      ctx.shadowBlur = 6;
      ctx.stroke();

      // A small set of travelling highlights keeps the animation smooth on lower-powered devices.
      ctx.shadowBlur = 7;
      for (let i = 0; i < tree.length; i += 8) {
        const [x1, y1, x2, y2, d] = tree[i];
        const phase = (time * (1.35 + d * 0.12) + i * 0.173) % 1;
        const flicker = 0.65 + 0.35 * Math.sin(time * 12 + i * 2.7);
        const px = x1 + (x2 - x1) * phase;
        const py = y1 + (y2 - y1) * phase;
        ctx.fillStyle = `rgba(217,255,243,${0.65 + flicker * 0.3})`;
        ctx.beginPath();
        ctx.arc(px, py, 2.2 + flicker, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
    lungShape(); ctx.strokeStyle = 'rgba(234,245,240,0.6)'; ctx.lineWidth = 2.5; ctx.stroke();
  });
  // trachea and main bronchi
  ctx.strokeStyle = 'rgba(234,245,240,0.5)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(274, 92); ctx.lineTo(274, 288); ctx.moveTo(296, 92); ctx.lineTo(296, 288); ctx.stroke();
  ctx.strokeStyle = 'rgba(234,245,240,0.22)'; ctx.lineWidth = 3;
  for (let y = 104; y < 285; y += 14) { ctx.beginPath(); ctx.moveTo(276, y); ctx.lineTo(294, y); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(234,245,240,0.45)'; ctx.lineWidth = 9; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(285, 288); ctx.lineTo(250, 318); ctx.moveTo(285, 288); ctx.lineTo(320, 318); ctx.stroke();
}
function circle(x, y, r) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); }

function draw() {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.fillStyle = '#07151A'; ctx.fillRect(0, 0, W, H);
  tablePath();
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#123A3A'); g.addColorStop(1, '#082329');
  ctx.fillStyle = g; ctx.fill();

  ctx.save(); tablePath(); ctx.clip(); drawBody(); ctx.restore();


  // Airflow bonus routes
  for (const gate of airflowGates) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 3 + gate.phase);
    circle(gate.x, gate.y, 18 + pulse * 2);
    ctx.setLineDash([5, 5]); ctx.strokeStyle = `rgba(131,226,197,${0.45 + gate.flash * 0.5})`; ctx.lineWidth = 2.5; ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = `rgba(131,226,197,${0.08 + gate.flash * 0.2})`; circle(gate.x, gate.y, 12); ctx.fill();
    ctx.fillStyle = '#B5F5DF'; ctx.font = '700 11px "Hind Siliguri", sans-serif'; ctx.textAlign = 'center'; ctx.fillText('AIR', gate.x, gate.y + 4);
  }
  // lanes
  for (const l of lanes) {
    circle(l.x, l.y, 13);
    if (l.lit) { ctx.shadowColor = O2; ctx.shadowBlur = 18; ctx.fillStyle = O2; ctx.fill(); ctx.shadowBlur = 0; }
    else { ctx.fillStyle = 'rgba(7,21,26,0.92)'; ctx.fill(); }
    ctx.strokeStyle = O2; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = l.lit ? '#092B27' : O2; ctx.font = '800 17px "Big Shoulders Display", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(l.ch, l.x, l.y + 1);
  }
  ctx.textBaseline = 'alphabetic';

  // top rebound post
  circle(topPost.x, topPost.y, topPost.r);
  ctx.shadowColor = O2; ctx.shadowBlur = 8 + topPost.flash * 20;
  ctx.fillStyle = `rgba(95,211,232,${0.2 + topPost.flash * 0.6})`; ctx.fill(); ctx.shadowBlur = 0;
  ctx.strokeStyle = O2; ctx.lineWidth = 3; ctx.stroke();

  // walls
  ctx.lineCap = 'round';
  for (const s of walls) {
    if (s.hidden || s.sling) continue;
    ctx.strokeStyle = s.floor ? 'rgba(234,245,240,0.6)' : 'rgba(234,245,240,0.9)';
    ctx.lineWidth = s.post ? 8 : 5;
    ctx.beginPath(); ctx.moveTo(s.ax, s.ay); ctx.lineTo(s.bx, s.by); ctx.stroke();
  }

  // slingshots
  for (const s of slings) {
    const [a, b, c] = s.pts;
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(c[0], c[1]); ctx.closePath();
    ctx.fillStyle = `rgba(95,211,232,${0.08 + s.flash * 0.5})`; ctx.fill();
    ctx.strokeStyle = 'rgba(234,245,240,0.7)'; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = O2; ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  }

  // risk-factor targets: small germ-like bodies with original gold labels below.
  ctx.textAlign = 'center';
  for (const t of targets) {
    if (t.alive && t.visible) {
      ctx.save();
      ctx.translate(t.x, t.y);
      const wobble = Math.sin(time * 2.2 + t.seed) * 0.7;
      const spikeCount = 8;
      ctx.lineWidth = 1.4;
      ctx.strokeStyle = SMOG;
      ctx.fillStyle = '#3B2B1D';
      ctx.shadowColor = SMOG;
      ctx.shadowBlur = 15;

      // Short outer spikes make the target read as a germ, without enlarging it.
      for (let k = 0; k < spikeCount; k++) {
        const a = k / spikeCount * Math.PI * 2 + t.seed * 0.12;
        const inner = t.r * 0.78;
        const outer = t.r + 3 + Math.sin(time * 2 + k + t.seed) * 0.6;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
        ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
        ctx.stroke();
        circle(Math.cos(a) * outer, Math.sin(a) * outer, 1.6);
        ctx.fill();
      }

      // Soft irregular membrane and inner cell details.
      ctx.beginPath();
      for (let k = 0; k <= 24; k++) {
        const a = k / 24 * Math.PI * 2;
        const rr = t.r * (0.9 + 0.07 * Math.sin(k * 1.7 + t.seed + time * 1.7)) + wobble;
        const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
        k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.stroke();

      ctx.fillStyle = 'rgba(217,161,90,0.32)';
      circle(-3, -2, t.r * 0.42); ctx.fill();
      ctx.fillStyle = 'rgba(255,211,145,0.9)';
      circle(-5, -4, 1.8); ctx.fill();
      circle(5, 3, 2); ctx.fill();
      circle(1, -7, 1.3); ctx.fill();
      ctx.restore();

      // Keep the original simple gold label directly underneath each target.
      ctx.save();
      ctx.font = '600 12px "Hind Siliguri", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = SMOG;
      ctx.shadowColor = '#04101A';
      ctx.shadowBlur = 4;
      ctx.fillText(t.label, t.x, t.y + t.r + 15);
      ctx.restore();
    } else if (t.alive && !t.visible) {
      ctx.save();
      ctx.font = '600 11px "Hind Siliguri", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(217,161,90,0.72)';
      ctx.shadowColor = '#04101A';
      ctx.shadowBlur = 4;
      ctx.fillText('SMOKE', t.x, t.y + t.r + 15);
      ctx.restore();
    } else {
      ctx.setLineDash([4, 5]);
      circle(t.x, t.y, t.r);
      ctx.strokeStyle = 'rgba(234,245,240,0.25)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.setLineDash([]);
      if (t.flash > 0) {
        circle(t.x, t.y, t.r + (1 - t.flash) * 30);
        ctx.strokeStyle = `rgba(217,161,90,${t.flash})`;
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    }
  }

  // alveoli bumpers
  for (const b of bumpers) {
    const f = b.flash;
    ctx.save(); ctx.translate(b.x, b.y);
    const sc = 1 + f * 0.08; ctx.scale(sc, sc);
    circle(0, 0, b.r);
    ctx.shadowColor = O2; ctx.shadowBlur = 12 + f * 30;
    ctx.fillStyle = `rgba(95,211,232,${0.16 + f * 0.6})`; ctx.fill();
    ctx.shadowBlur = 0; ctx.strokeStyle = O2; ctx.lineWidth = 3; ctx.stroke();
    for (let k = 0; k < 6; k++) {
      const a = k * Math.PI / 3 + 0.3;
      circle(Math.cos(a) * b.r * 0.47, Math.sin(a) * b.r * 0.47, b.r * 0.3);
      ctx.fillStyle = `rgba(234,244,247,${0.07 + f * 0.5})`; ctx.fill();
      ctx.strokeStyle = 'rgba(234,245,240,0.75)'; ctx.lineWidth = 1.5; ctx.stroke();
    }
    ctx.restore();
  }

  // plunger lane
  if (charge > 0) {
    ctx.fillStyle = `rgba(95,211,232,${0.25 + charge * 0.35})`;
    ctx.fillRect(558, 962 - charge * 140, 34, charge * 140);
  }
  ctx.strokeStyle = 'rgba(234,245,240,0.35)'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let i = 0; i <= 8; i++) { const y = 966 + i * 4; ctx.lineTo(i % 2 ? 588 : 562, y); }
  ctx.stroke();

  // flippers
  for (const f of [LF, RF]) {
    const tx = f.x + Math.cos(f.a) * f.len, ty = f.y + Math.sin(f.a) * f.len;
    const nx = -Math.sin(f.a), ny = Math.cos(f.a);
    ctx.beginPath();
    ctx.moveTo(f.x + nx * 11, f.y + ny * 11);
    ctx.lineTo(tx + nx * 6, ty + ny * 6);
    ctx.arc(tx, ty, 6, f.a + Math.PI / 2, f.a - Math.PI / 2, true);
    ctx.lineTo(f.x - nx * 11, f.y - ny * 11);
    ctx.arc(f.x, f.y, 11, f.a - Math.PI / 2, f.a + Math.PI / 2, true);
    ctx.closePath();
    ctx.shadowColor = O2; ctx.shadowBlur = f.pressed ? 18 : 6;
    ctx.fillStyle = INK; ctx.fill(); ctx.shadowBlur = 0;
    ctx.strokeStyle = O2; ctx.lineWidth = 2; ctx.stroke();
    circle(f.x, f.y, 4); ctx.fillStyle = '#123A3A'; ctx.fill();
  }

  if (boostT > 0) {
    const pulse = 0.72 + 0.28 * Math.sin(time * 9);
    const label = 'BOOST ENABLED';
    const timer = `${Math.ceil(boostT)}s`;
    ctx.save();
    // Soft breathing halo around the board while the temporary boost is active.
    ctx.strokeStyle = `rgba(131,226,197,${0.18 + 0.12 * pulse})`;
    ctx.lineWidth = 8; ctx.shadowColor = O2; ctx.shadowBlur = 26;
    ctx.strokeRect(24, 24, 522, 930);
    // Floating status badge at the upper edge of the lungs.
    const bx = 285, by = 350, bw = 196, bh = 42;
    ctx.shadowColor = O2; ctx.shadowBlur = 18 + pulse * 12;
    ctx.fillStyle = `rgba(7,35,38,${0.82 + pulse * 0.08})`;
    ctx.strokeStyle = `rgba(131,226,197,${0.72 + pulse * 0.2})`;
    ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(bx - bw/2 + 12, by - bh/2); ctx.lineTo(bx + bw/2 - 12, by - bh/2);
    ctx.quadraticCurveTo(bx + bw/2, by - bh/2, bx + bw/2, by - bh/2 + 12);
    ctx.lineTo(bx + bw/2, by + bh/2 - 12); ctx.quadraticCurveTo(bx + bw/2, by + bh/2, bx + bw/2 - 12, by + bh/2);
    ctx.lineTo(bx - bw/2 + 12, by + bh/2); ctx.quadraticCurveTo(bx - bw/2, by + bh/2, bx - bw/2, by + bh/2 - 12);
    ctx.lineTo(bx - bw/2, by - bh/2 + 12); ctx.quadraticCurveTo(bx - bw/2, by - bh/2, bx - bw/2 + 12, by - bh/2); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#A5F0D8'; ctx.font = '800 17px "Big Shoulders Display", sans-serif';
    ctx.fillText(label, bx - 12, by + 1);
    ctx.fillStyle = '#FFFFFF'; ctx.font = '800 18px "Big Shoulders Display", sans-serif';
    ctx.fillText(timer, bx + 75, by + 1);
    ctx.restore();
  }
  // ball: an oxygen bubble
  if (ball.live) {
    // A tapered oxygen ribbon follows the ball; boosted segments glow brighter.
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1], b = trail[i];
      const progress = i / (trail.length - 1);
      const energized = boostT > 0 || a[2] || b[2];
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      ctx.lineCap = 'round';
      ctx.lineWidth = 1.5 + progress * (energized ? 9 : 6);
      ctx.strokeStyle = energized
        ? `rgba(131,226,197,${0.12 + progress * 0.42})`
        : `rgba(131,226,197,${0.06 + progress * 0.25})`;
      if (energized) { ctx.shadowColor = '#83E2C5'; ctx.shadowBlur = 10; }
      ctx.stroke(); ctx.shadowBlur = 0;
    }
    // Tiny oxygen bubbles add texture without creating extra physics particles.
    for (let i = 0; i < trail.length; i += 3) {
      const p = trail[i], alpha = 0.08 + (i / trail.length) * 0.22;
      circle(p[0], p[1], 1.5 + (i / trail.length) * 2.2);
      ctx.fillStyle = `rgba(207,255,237,${alpha})`; ctx.fill();
    }
    const bg = ctx.createRadialGradient(ball.x - 4, ball.y - 4, 1, ball.x, ball.y, R);
    bg.addColorStop(0, '#FFFFFF'); bg.addColorStop(0.65, '#DDF8EC'); bg.addColorStop(1, '#83E2C5');
    circle(ball.x, ball.y, R); ctx.shadowColor = '#B5F5DF'; ctx.shadowBlur = 16; ctx.fillStyle = bg; ctx.fill(); ctx.shadowBlur = 0;
    ctx.fillStyle = '#164C40'; ctx.font = '800 10px "Big Shoulders Display", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('O₂', ball.x, ball.y + 0.5); ctx.textBaseline = 'alphabetic';
  }

  // particles and score popups
  for (const p of particles) {
    const lifeRatio = Math.max(0, 1 - p.t / p.life);
    ctx.globalAlpha = lifeRatio;
    if (p.spark) {
      const speed = Math.hypot(p.vx, p.vy) || 1;
      const tail = p.size * 8.5 * (0.55 + lifeRatio * 0.45);
      ctx.save();
      ctx.strokeStyle = p.col;
      ctx.lineWidth = Math.max(1.1, p.size * lifeRatio);
      ctx.lineCap = 'round';
      ctx.shadowColor = '#83E2C5';
      ctx.shadowBlur = 9;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - (p.vx / speed) * tail, p.y - (p.vy / speed) * tail);
      ctx.stroke();
      ctx.restore();
    } else {
      circle(p.x, p.y, 2.4);
      ctx.fillStyle = p.col;
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  ctx.font = '700 22px "Big Shoulders Display", sans-serif'; ctx.textAlign = 'center';
  for (const p of popups) { ctx.globalAlpha = 1 - p.t / 0.9; ctx.fillStyle = INK; ctx.fillText(p.text, p.x, p.y - p.t * 40); }
  ctx.globalAlpha = 1;

  // hints
  if (state === 'play') {
    const blink = 0.55 + 0.45 * Math.sin(time * 5);
    ctx.font = '600 17px "Hind Siliguri", sans-serif'; ctx.textAlign = 'center';
    if (canLaunch()) { ctx.fillStyle = `rgba(234,244,247,${blink})`; ctx.fillText('Hold, then let go to launch', 285, 962); }
    else if (ballSave > 0) { ctx.fillStyle = `rgba(95,211,232,${blink})`; ctx.fillText('Ball save on', 285, 962); }
  }

  // toast
  if (toastT > 0) {
    const a = Math.min(1, toastT / 0.3, (1.9 - toastT) / 0.15 + 0.2);
    ctx.globalAlpha = clamp(a, 0, 1);
    let size = 46; ctx.font = `800 ${size}px "Big Shoulders Display", sans-serif`;
    const w = ctx.measureText(toastMsg).width; if (w > 470) { size = Math.floor(size * 470 / w); ctx.font = `800 ${size}px "Big Shoulders Display", sans-serif`; }
    ctx.textAlign = 'center'; ctx.shadowColor = O2; ctx.shadowBlur = 24; ctx.fillStyle = '#FFFFFF';
    ctx.fillText(toastMsg, 285, 770); ctx.shadowBlur = 0; ctx.globalAlpha = 1;
  }
}

/* ---------- Loop ---------- */
let rafId = 0;
let last = performance.now();
function frame(t) {
  const dt = Math.min((t - last) / 1000, 1 / 30); last = t;
  if (state === 'play') { const n = 10; for (let i = 0; i < n; i++) step(dt / n); }
  else { updFlip(LF, dt); updFlip(RF, dt); }
  update(dt);
  draw(); hud();
  rafId = requestAnimationFrame(frame);
}
renderBoards(); hud();
if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { lastHud = ''; });
rafId = requestAnimationFrame(frame);
return () => {
  cancelAnimationFrame(rafId);
  resizeObserver?.disconnect();
  cleanups.forEach(cleanup => cleanup());
  try { if (ac) ac.close(); } catch (e) {}
};
}
