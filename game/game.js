// Chém Trái Cây – game chém trái cây bằng tay qua camera.
import * as SFX from './audio.js?v=__V__';
import { HandTracker } from './hand.js?v=__V__';

const Q = new URLSearchParams(location.search);
const MANUAL = Q.has('manual');
const cv = document.getElementById('cv'), cx = cv.getContext('2d');
const video = document.getElementById('cam');
const $ = id => document.getElementById(id);
let W = 0, H = 0, DPR = 1, MIN = 0;
let bgCache = null;

// ---------- trái cây ----------
// size: hệ số bán kính; juice: màu nước; pts: điểm
const FRUITS = [
  { key: 'watermelon', size: 1.25, juice: '#ff3b4e', pts: 1 },
  { key: 'orange', size: 0.95, juice: '#ffa21f', pts: 1 },
  { key: 'apple', size: 0.92, juice: '#fff0c8', pts: 1 },
  { key: 'kiwi', size: 0.85, juice: '#9be23a', pts: 1 },
  { key: 'pineapple', size: 1.15, juice: '#ffd83a', pts: 1 },
  { key: 'mango', size: 1.0, juice: '#ffb52e', pts: 1 },
  { key: 'dragonfruit', size: 1.05, juice: '#ff4fa8', pts: 1 },
];
const STAR = { key: 'starfruit', size: 0.95, juice: '#ffe34d', pts: 10, gold: true };
const BOMB = { key: 'bomb', size: 0.95, juice: '#333', pts: 0, bomb: true };
const IMG = {};
function loadImg(src) {
  return new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
}
const SPLATS = [];
async function loadArt() {
  const all = [...FRUITS, STAR, BOMB];
  await Promise.all(all.flatMap(f => [
    loadImg(`img/fruit/${f.key}.png`).then(i => { IMG[f.key] = i; }),
    f.bomb ? 0 : loadImg(`img/fruit/${f.key}-half.png`).then(i => { IMG[f.key + '-half'] = i; }),
  ]).concat([...Array(8)].map((_, k) => loadImg(`img/splat/s${k}.png`).then(i => { if (i) SPLATS.push(tintable(i)); }))));
}
// mặt nạ vết nước -> tô màu theo từng loại quả (cache theo màu)
function tintable(img) { return { img, cache: {} }; }
function tinted(sp, color) {
  if (sp.cache[color]) return sp.cache[color];
  const c = document.createElement('canvas'); c.width = sp.img.width; c.height = sp.img.height;
  const g = c.getContext('2d'); g.drawImage(sp.img, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  return (sp.cache[color] = c);
}

// ---------- trạng thái ----------
const S = {
  scene: 'title', mode: 'mouse', t: 0, score: 0, lives: 3, best: +(localStorage.getItem('cg_best') || 0),
  hands: [], check: null, fruits: [], pieces: [], parts: [], stains: [], texts: [], blades: {}, spawnT: 0, playT: 0,
  shake: 0, flash: 0, flashCol: '#fff', starter: null, handSeenT: 0, combo: {}, newBest: false,
};
window.game = { S, step, slice: (a, b, c, d) => sliceSeg('test', a, b, c, d, 9999) };

function R() { return Math.max(40, Math.min(96, MIN * 0.085)); }
const G = () => H * 1.55; // trọng lực (px/s²)

function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = innerWidth; H = innerHeight; MIN = Math.min(W, H);
  cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
  cx.setTransform(DPR, 0, 0, DPR, 0, 0);
  bgCache = null;
}
addEventListener('resize', resize); resize();

// ---------- sinh quả ----------
function launch(def, x, peakY, extra = {}) {
  const r = R() * def.size;
  const y0 = H + r;
  const vy = -Math.sqrt(2 * G() * Math.max(H * 0.2, y0 - peakY));
  const flight = 2 * -vy / G();
  const tx = Math.max(r, Math.min(W - r, x + (Math.random() - 0.5) * W * 0.35));
  const o = { def, x, y: y0, vx: (tx - x) / flight, vy, r, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 4, alive: true, ...extra };
  S.fruits.push(o); return o;
}
function difficulty() { return Math.min(1, S.playT / 150); }
function spawnWave() {
  const d = difficulty();
  const n = 1 + Math.floor(Math.random() * (1.6 + d * 3.4));
  const bombP = 0.08 + d * 0.17;
  const burst = n >= 3 && Math.random() < 0.5; // cả chùm bay lên cùng lúc
  for (let i = 0; i < n; i++) {
    const delay = burst ? 0 : i * (0.18 + Math.random() * 0.22);
    setTimeoutGame(() => {
      if (S.scene !== 'play') return;
      const pool = FRUITS.filter(f => IMG[f.key]);
      let def = (pool.length ? pool : FRUITS)[Math.floor(Math.random() * (pool.length || FRUITS.length))];
      if (Math.random() < bombP && i > 0 || (n === 1 && Math.random() < bombP * 0.6)) def = BOMB;
      else if (Math.random() < 0.035 && IMG[STAR.key]) def = STAR;
      const x = W * (0.15 + Math.random() * 0.7);
      launch(def, x, H * (0.12 + Math.random() * 0.33));
      SFX.play('swish' + (1 + (Math.random() * 2 | 0)), 0.25, 1.3);
    }, delay);
  }
  S.spawnT = (burst ? 1.9 : 1.4 + n * 0.25) * (1.25 - d * 0.5);
}
const timers = [];
function setTimeoutGame(fn, s) { timers.push({ t: S.t + s, fn }); }

// ---------- chém ----------
function segCircle(ax, ay, bx, by, px, py, r) {
  const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - ax) * dx + (py - ay) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
  const qx = ax + dx * t - px, qy = ay + dy * t - py;
  return qx * qx + qy * qy <= r * r;
}
// Camera trễ ~0.1-0.3s so với tay thật: khi tay tới thì quả đã bay tiếp.
// Vì vậy ở chế độ camera, nhát chém trúng cả vị trí quả trong ~0.35s vừa qua, và vùng trúng rộng hơn.
function hitFruit(f, ax, ay, bx, by, cam) {
  const rr = f.r * (cam ? 1.35 : 1.05);
  if (segCircle(ax, ay, bx, by, f.x, f.y, rr)) return true;
  if (cam && f.hist) for (const h of f.hist) if (segCircle(ax, ay, bx, by, h.x, h.y, rr)) return true;
  return false;
}
function sliceSeg(id, ax, ay, bx, by, speed) {
  const CAM = S.mode === 'camera';
  if (speed < MIN * (CAM ? 0.35 : 0.4)) return; // vung chậm thì không chém
  const ang = Math.atan2(by - ay, bx - ax);
  if (S.starter && S.starter.alive && segCircle(ax, ay, bx, by, S.starter.x, S.starter.y, S.starter.r * 1.05)) {
    cut(S.starter, ang); S.starter.alive = false; const st = S.starter; S.starter = null;
    setTimeoutGame(() => startGame(), 0.45); return st;
  }
  if (S.scene !== 'play') return;
  for (const f of S.fruits) {
    if (!f.alive || !hitFruit(f, ax, ay, bx, by, CAM)) continue;
    f.alive = false;
    if (f.def.bomb) { explode(f); continue; }
    cut(f, ang);
    const c = S.combo[id] || (S.combo[id] = { n: 0, t: 0, x: 0, y: 0 });
    c.n++; c.t = 0.28; c.x = f.x; c.y = f.y;
    const p = f.def.pts; S.score += p;
    popText(f.def.gold ? `+${p}` : '+1', f.x, f.y - f.r, f.def.gold ? '#ffe34d' : '#fff', f.def.gold ? 1.4 : 0.9);
    if (f.def.gold) { SFX.play('gold', 0.9); S.flash = 0.25; S.flashCol = '#fff6b0'; }
    updateHud();
  }
}
function cut(f, ang) {
  const n = ang + Math.PI / 2, sp = R() * 2.2;
  const half = IMG[f.def.key + '-half'] || IMG[f.def.key];
  for (const side of [-1, 1]) {
    S.pieces.push({
      img: half, def: f.def, x: f.x, y: f.y, r: f.r, cutAng: ang, side, rot: 0,
      vx: f.vx * 0.5 + Math.cos(n) * sp * side, vy: Math.min(f.vy * 0.4, 0) + Math.sin(n) * sp * side - R(),
      vr: side * (1.5 + Math.random() * 2), life: 3,
    });
  }
  // nước bắn
  for (let i = 0; i < 22; i++) {
    const a = Math.random() * Math.PI * 2, s = (0.4 + Math.random()) * R() * 5;
    S.parts.push({ x: f.x, y: f.y, vx: Math.cos(a) * s + f.vx * 0.3, vy: Math.sin(a) * s - R() * 2, r: 2 + Math.random() * R() * 0.09, col: f.def.juice, life: 0.5 + Math.random() * 0.5, max: 1, g: 1 });
  }
  if (f.def.gold) for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2, s = (0.5 + Math.random()) * R() * 6;
    S.parts.push({ x: f.x, y: f.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: 3 + Math.random() * 4, col: '#fff7a8', life: 0.9, max: 0.9, g: 0.2, star: true });
  }
  if (SPLATS.length) S.stains.push({ sp: SPLATS[Math.random() * SPLATS.length | 0], col: f.def.juice, x: f.x, y: f.y, s: f.r * (2.4 + Math.random()), rot: Math.random() * 6, life: 2.6 });
  SFX.play(Math.random() < 0.5 ? 'slice1' : 'slice2', 0.9); SFX.play(Math.random() < 0.5 ? 'squish1' : 'squish2', 0.6);
}
function explode(f) {
  SFX.play('boom', 1); SFX.play('boom2', 0.8, 0.7);
  S.shake = 0.5; S.flash = 0.6; S.flashCol = '#fff';
  for (let i = 0; i < 40; i++) {
    const a = Math.random() * Math.PI * 2, s = (0.3 + Math.random()) * R() * 9;
    S.parts.push({ x: f.x, y: f.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: 3 + Math.random() * 7, col: ['#ffde59', '#ff8a1f', '#ff3d1f', '#555'][i % 4], life: 0.7, max: 0.7, g: 0.3 });
  }
  popText('BÙM! -1 mạng', f.x, f.y - f.r, '#ff5a4a', 1.2);
  loseLife(f.x, f.y);
}
function loseLife(x, y) {
  if (S.scene !== 'play') return;
  S.lives--; updateHud(true);
  if (S.lives <= 0) gameOver();
}
function popText(txt, x, y, col, scale = 1) { S.texts.push({ txt, x, y, col, scale, life: 0.9 }); }

// ---------- lưỡi dao (ngón tay / chuột) ----------
function bladeMove(id, x, y, t, jump = false) {
  const b = S.blades[id] || (S.blades[id] = { pts: [], last: null, seen: 0 });
  b.seen = t;
  if (b.last && !jump) {
    const dt = Math.max(1 / 120, t - b.last.t);
    const dx = x - b.last.x, dy = y - b.last.y, d = Math.hypot(dx, dy), speed = d / dt;
    b.speed = speed;
    if (speed > MIN * 0.45 && d > 6 && (!b.lastWhoosh || t - b.lastWhoosh > 0.25)) { SFX.whoosh(speed / (MIN * 3)); b.lastWhoosh = t; }
    sliceSeg(id, b.last.x, b.last.y, x, y, speed);
  } else b.pts.length = 0;
  b.pts.push({ x, y, t });
  b.last = { x, y, t };
}
function bladeEnd(id) { const b = S.blades[id]; if (b) { b.last = null; } }

// chuột / cảm ứng
const ptr = {};
cv.addEventListener('pointerdown', e => { SFX.unlock(); ptr[e.pointerId] = 1; bladeMove('p' + e.pointerId, e.clientX, e.clientY, S.t, true); });
cv.addEventListener('pointermove', e => {
  if (!ptr[e.pointerId] && !(S.mode === 'mouse' && e.pointerType === 'mouse' && e.buttons)) return;
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ev of evs) bladeMove('p' + e.pointerId, ev.clientX, ev.clientY, S.t);
});
const up = e => { delete ptr[e.pointerId]; bladeEnd('p' + e.pointerId); };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('pointerleave', up);

// ---------- camera ----------
let tracker = null, camOK = false;
const smooth = {};
async function startCamera() {
  show('loading'); $('loadTxt').textContent = 'Đang bật camera…';
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('nocam');
    const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 60 } } });
    video.srcObject = stream; await video.play();
    $('loadTxt').textContent = 'Đang tải bộ nhận dạng bàn tay…';
    tracker = new HandTracker(video);
    await tracker.load(m => { $('loadTxt').textContent = m; });
    camOK = true; S.mode = 'camera'; S.camT = S.t; window.game.tracker = tracker;
    checkScene();
  } catch (e) {
    console.warn(e);
    show('title');
    alert(e && e.name === 'NotAllowedError'
      ? 'Bạn chưa cho phép dùng camera. Hãy bấm biểu tượng ổ khoá trên thanh địa chỉ → cho phép Camera, rồi thử lại. Hoặc chơi bằng chuột/cảm ứng.'
      : 'Không bật được camera trên máy này. Bạn có thể chơi bằng chuột/cảm ứng.');
  }
}
// toạ độ ảnh camera (0..1) -> màn hình, có lật gương
function camToScreen(nx, ny) {
  const vw = video.videoWidth || 1280, vh = video.videoHeight || 720;
  const s = Math.max(W / vw, H / vh), dw = vw * s, dh = vh * s;
  return { x: (W - dw) / 2 + (1 - nx) * dw, y: (H - dh) / 2 + ny * dh };
}
function trackHands(nowMs) {
  if (!camOK || !tracker) return;
  const hands = tracker.detect(nowMs);
  if (!hands) return;
  dbgN++;
  const seen = new Set();
  S.hands = hands.map(h => h.pts ? h.pts.map(([x, y]) => camToScreen(x, y)) : []);
  for (const h of hands) {
    const p = camToScreen(h.x, h.y), id = 'h' + h.id;
    const s = smooth[id];
    const jump = !s || S.t - s.t > 0.9;
    const k = 0.75; // làm mượt nhẹ, ít trễ
    const x = jump ? p.x : s.x + (p.x - s.x) * k, y = jump ? p.y : s.y + (p.y - s.y) * k;
    smooth[id] = { x, y, t: S.t };
    bladeMove(id, x, y, S.t, jump);
    seen.add(id);
  }
  if (hands.length) S.handSeenT = S.t;
  for (const id in smooth) if (!seen.has(id) && S.t - smooth[id].t > 0.9) { bladeEnd(id); delete smooth[id]; }
}

// ---------- kiểm tra ngón tay trước khi chơi ----------
// Chạm đầu ngón trỏ vào 3 vòng tròn lần lượt (giữ ~0.5s mỗi vòng). Có khung xương bàn tay để thấy máy đang nhận gì.
const CHECK_HOLD = 0.5;
function checkScene() {
  show(null); S.scene = 'check'; S.fruits = []; S.pieces = []; S.starter = null;
  $('hud').classList.add('hide'); $('checkBar').classList.remove('hide');
  const r = Math.max(46, MIN * 0.07);
  S.check = { i: 0, hold: 0, t0: S.t, done: false, targets: [[0.3, 0.38], [0.5, 0.62], [0.7, 0.38]].map(([x, y]) => ({ x: W * x, y: H * y, r, ok: false })) };
  center('Kiểm tra ngón tay<small>Đưa đầu ngón trỏ vào vòng tròn đang sáng và giữ yên</small>');
}
function stepCheck(dt) {
  const c = S.check; if (!c || c.done) return;
  const tg = c.targets[c.i];
  const tips = Object.values(smooth).filter(s => S.t - s.t < 0.4);
  const inside = tips.some(s => Math.hypot(s.x - tg.x, s.y - tg.y) < tg.r * 1.15);
  c.hold = inside ? c.hold + dt : Math.max(0, c.hold - dt * 1.5);
  if (c.hold >= CHECK_HOLD) {
    tg.ok = true; c.hold = 0; SFX.play('combo', 0.6, 1 + c.i * 0.15);
    for (let i = 0; i < 16; i++) { const a = Math.random() * 6.3, s = R() * (2 + Math.random() * 3); S.parts.push({ x: tg.x, y: tg.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, r: 3 + Math.random() * 4, col: '#7dffb0', life: 0.6, max: 0.6, g: 0.2 }); }
    if (++c.i >= c.targets.length) {
      c.done = true; center('Đã nhận ngón tay! 👍<small>Giờ vung tay thật nhanh qua quả dưa để bắt đầu</small>');
      setTimeoutGame(() => { if (S.scene === 'check') readyScene(); }, 1.4);
    }
  }
  // trạng thái nhận tay
  const tr = tracker || {}, el = $('checkMsg');
  const seenAgo = S.t - S.handSeenT, waited = S.t - c.t0;
  let msg, cls;
  if (!tr.results && waited > 4) { msg = 'Máy chưa xử lý được hình camera. Thử tải lại trang, hoặc dùng Chrome.'; cls = 'bad'; }
  else if (seenAgo < 0.5) { msg = `✔ Đã thấy ${S.hands.length} bàn tay`; cls = 'good'; }
  else if (waited > 5) { msg = 'Chưa thấy tay – đứng cách camera 0,5–1 m, bật thêm đèn, xoè bàn tay hướng vào camera'; cls = 'bad'; }
  else { msg = 'Đang tìm bàn tay… giơ tay lên trước camera'; cls = ''; }
  if (el.textContent !== msg) { el.textContent = msg; el.className = cls; }
}
const HAND_LINKS = [[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
function drawSkeleton(alpha) {
  if (!S.hands || S.t - S.handSeenT > 0.5) return;
  cx.save(); cx.globalAlpha = alpha; cx.lineCap = 'round';
  for (const pts of S.hands) {
    if (pts.length < 21) continue;
    cx.strokeStyle = 'rgba(255,255,255,.85)'; cx.lineWidth = 4;
    cx.beginPath(); for (const [a, b] of HAND_LINKS) { cx.moveTo(pts[a].x, pts[a].y); cx.lineTo(pts[b].x, pts[b].y); } cx.stroke();
    for (let i = 0; i < 21; i++) { cx.fillStyle = i === 8 ? '#7dffb0' : '#ffb02e'; cx.beginPath(); cx.arc(pts[i].x, pts[i].y, i === 8 ? 10 : 5, 0, Math.PI * 2); cx.fill(); }
  }
  cx.restore();
}
function drawCheck() {
  const c = S.check; if (!c) return;
  c.targets.forEach((tg, i) => {
    const active = i === c.i && !c.done;
    cx.save(); cx.translate(tg.x, tg.y);
    const pulse = active ? 1 + Math.sin(S.t * 5) * 0.06 : 1;
    cx.lineWidth = 6;
    cx.strokeStyle = tg.ok ? '#7dffb0' : active ? 'rgba(255,255,255,.95)' : 'rgba(255,255,255,.3)';
    cx.fillStyle = tg.ok ? 'rgba(125,255,176,.25)' : active ? 'rgba(255,176,46,.18)' : 'rgba(0,0,0,.15)';
    cx.beginPath(); cx.arc(0, 0, tg.r * pulse, 0, Math.PI * 2); cx.fill(); cx.stroke();
    if (active && c.hold > 0) { cx.strokeStyle = '#7dffb0'; cx.lineWidth = 10; cx.beginPath(); cx.arc(0, 0, tg.r * pulse + 9, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, c.hold / CHECK_HOLD)); cx.stroke(); }
    cx.fillStyle = '#fff'; cx.font = `800 ${tg.r * 0.8 | 0}px 'Baloo 2',sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle';
    cx.fillText(tg.ok ? '✓' : String(i + 1), 0, 2);
    cx.restore();
  });
}

// ---------- cảnh ----------
function show(id) { for (const p of ['title', 'loading', 'over']) $(p).classList.toggle('hide', p !== id); }
function center(html) { const c = $('center'); c.innerHTML = html || ''; c.classList.toggle('hide', !html); }
function makeStarter(yFrac) {
  const def = FRUITS[0];
  S.starter = { def, x: W / 2, y: H * yFrac, r: R() * 1.5, rot: 0, vr: 0.6, alive: true, vx: 0, vy: 0, bob: 0 };
}
function readyScene() {
  show(null); S.scene = 'ready'; $('checkBar').classList.add('hide'); S.check = null; S.fruits = []; S.pieces = [];
  $('hud').classList.add('hide');
  makeStarter(0.5);
  center(S.mode === 'camera' ? 'Giơ ngón trỏ lên và chém quả dưa!<small>Vung nhanh qua quả dưa để bắt đầu</small>' : 'Giữ chuột (hoặc chạm) rồi vuốt qua quả dưa!');
  SFX.play('start', 0.6);
}
function startGame() {
  center(''); show(null);
  S.scene = 'play'; S.score = 0; S.lives = 3; S.playT = 0; S.spawnT = 0.6; S.fruits = []; S.newBest = false;
  $('hud').classList.remove('hide'); updateHud();
}
function gameOver() {
  S.scene = 'over';
  if (S.score > S.best) { S.best = S.score; S.newBest = true; localStorage.setItem('cg_best', S.best); }
  $('finalScore').textContent = S.score; $('bestOver').textContent = S.best;
  $('newBest').classList.toggle('hide', !S.newBest);
  $('overHint').classList.toggle('hide', S.mode !== 'camera' && S.mode !== 'mouse');
  setTimeoutGame(() => {
    if (S.scene !== 'over') return;
    show('over');
    const top = $('over').getBoundingClientRect().top;
    const y = Math.max(R() * 1.6 + 10, Math.min(H * 0.32, top - R() * 1.8));
    makeStarter(y / H);
  }, 1.0);
  SFX.play('miss', 0.8, 0.8);
}
function updateHud(pop) {
  $('score').textContent = S.score; $('bestHud').textContent = Math.max(S.best, S.score);
  [...$('lives').children].forEach((el, i) => {
    const lost = i < 3 - S.lives;
    if (lost && !el.classList.contains('lost') && pop) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); }
    el.classList.toggle('lost', lost);
  });
}
$('bestTitle').textContent = S.best;
$('btnCam').onclick = () => { SFX.unlock(); SFX.play('click'); startCamera(); };
$('btnSkip').onclick = () => { SFX.play('click'); readyScene(); };
$('btnToMouse').onclick = () => { SFX.play('click'); S.mode = 'mouse'; readyScene(); };
$('btnMouse').onclick = () => { SFX.unlock(); SFX.play('click'); S.mode = 'mouse'; readyScene(); };
$('btnAgain').onclick = () => { SFX.play('click'); S.starter = null; startGame(); };
$('btnMenu').onclick = () => { SFX.play('click'); S.starter = null; S.scene = 'title'; S.fruits = []; $('hud').classList.add('hide'); $('bestTitle').textContent = S.best; show('title'); };
addEventListener('keydown', e => { if (e.key === 'm' || e.key === 'M') SFX.toggleMute(); });

// ---------- cập nhật ----------
function step(dt) {
  S.t += dt;
  if (S.scene === 'check') stepCheck(dt);
  for (let i = timers.length - 1; i >= 0; i--) if (S.t >= timers[i].t) { const f = timers[i].fn; timers.splice(i, 1); f(); }
  if (S.scene === 'play') {
    S.playT += dt; S.spawnT -= dt;
    if (S.spawnT <= 0 && !S.fruits.some(f => f.alive && f.vy < 0 && f.y < H * 0.25)) spawnWave();
  }
  const g = G();
  for (const f of S.fruits) {
    f.vy += g * dt; f.x += f.vx * dt; f.y += f.vy * dt; f.rot += f.vr * dt;
    if (S.mode === 'camera') { (f.hist || (f.hist = [])).push({ t: S.t, x: f.x, y: f.y }); while (f.hist.length && S.t - f.hist[0].t > 0.35) f.hist.shift(); }
    if (f.alive && f.vy > 0 && f.y > H + f.r) {
      f.alive = false;
      if (!f.def.bomb && S.scene === 'play') { popText('✕', Math.max(30, Math.min(W - 30, f.x)), H - 40, '#ff4a4a', 1.6); SFX.play('miss', 0.6); loseLife(f.x, H); }
    }
  }
  S.fruits = S.fruits.filter(f => f.alive || false);
  if (S.starter) { S.starter.bob += dt; S.starter.rot += S.starter.vr * dt; }
  for (const p of S.pieces) { p.vy += g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; p.life -= dt; }
  S.pieces = S.pieces.filter(p => p.life > 0 && p.y < H + p.r * 2);
  for (const p of S.parts) { p.vy += g * p.g * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; }
  S.parts = S.parts.filter(p => p.life > 0);
  for (const s of S.stains) s.life -= dt;
  S.stains = S.stains.filter(s => s.life > 0);
  for (const t of S.texts) { t.life -= dt; t.y -= dt * 40; }
  S.texts = S.texts.filter(t => t.life > 0);
  for (const id in S.combo) {
    const c = S.combo[id]; c.t -= dt;
    if (c.t <= 0) {
      if (c.n >= 3 && S.scene === 'play') {
        S.score += c.n; updateHud();
        popText(`Combo ${c.n} quả! +${c.n}`, Math.max(120, Math.min(W - 120, c.x)), c.y - R() * 1.5, '#7dffb0', 1.3);
        SFX.play('combo', 0.8);
      }
      delete S.combo[id];
    }
  }
  for (const id in S.blades) { const b = S.blades[id]; const life = S.mode === 'camera' ? 0.4 : 0.14; b.pts = b.pts.filter(p => S.t - p.t < life); }
  S.shake = Math.max(0, S.shake - dt); S.flash = Math.max(0, S.flash - dt * 1.6);
  const tip = $('handTip');
  tip.classList.toggle('hide', !(S.mode === 'camera' && (S.scene === 'play' || S.scene === 'ready') && S.t - S.handSeenT > 1.2));
  if (camOK && tracker && tracker.worker && !tracker.results && !tracker.switching && S.t - (S.camT || 0) > 6) { tracker.switching = true; tracker.fallbackMain().catch(e => console.warn(e)); }
}

// ---------- vẽ ----------
function drawBg() {
  if (camOK && S.mode === 'camera' && video.readyState >= 2) {
    const vw = video.videoWidth, vh = video.videoHeight, s = Math.max(W / vw, H / vh);
    cx.save(); cx.translate(W, 0); cx.scale(-1, 1);
    cx.drawImage(video, (W - vw * s) / 2, (H - vh * s) / 2, vw * s, vh * s);
    cx.restore();
    cx.fillStyle = 'rgba(30,14,50,.38)'; cx.fillRect(0, 0, W, H);
  } else {
    if (!bgCache) {
      bgCache = document.createElement('canvas'); bgCache.width = W * DPR; bgCache.height = H * DPR;
      const g = bgCache.getContext('2d'); g.scale(DPR, DPR);
      const gr = g.createLinearGradient(0, 0, 0, H); gr.addColorStop(0, '#5b2f1c'); gr.addColorStop(1, '#2a140c'); g.fillStyle = gr; g.fillRect(0, 0, W, H);
      const pw = Math.max(90, W / 7);
      for (let x = 0, i = 0; x < W; x += pw, i++) {
        g.fillStyle = i % 2 ? 'rgba(255,200,140,.05)' : 'rgba(0,0,0,.08)'; g.fillRect(x, 0, pw, H);
        g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x, 0, 3, H);
        for (let k = 0; k < 6; k++) { g.strokeStyle = 'rgba(255,210,160,.05)'; g.lineWidth = 2; g.beginPath(); const yy = (k * 173 + i * 97) % H; g.moveTo(x + 10, yy); g.bezierCurveTo(x + pw * 0.4, yy + 30, x + pw * 0.6, yy - 30, x + pw - 10, yy + 10); g.stroke(); }
      }
    }
    cx.drawImage(bgCache, 0, 0, W, H);
  }
  const v = cx.createRadialGradient(W / 2, H / 2, MIN * 0.35, W / 2, H / 2, Math.hypot(W, H) * 0.62);
  v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.5)');
  cx.fillStyle = v; cx.fillRect(0, 0, W, H);
}
function drawFruitImg(def, img, r) {
  if (img) { const s = r * 2.25; cx.drawImage(img, -s / 2, -s / 2, s, s); return; }
  if (def.bomb) return drawBomb(r);
  // dự phòng khi chưa có ảnh
  const g = cx.createRadialGradient(-r * 0.35, -r * 0.35, r * 0.1, 0, 0, r);
  g.addColorStop(0, '#fff'); g.addColorStop(0.25, def.bomb ? '#666' : def.juice); g.addColorStop(1, def.bomb ? '#111' : '#00000088');
  cx.fillStyle = g; cx.beginPath(); cx.arc(0, 0, r, 0, Math.PI * 2); cx.fill();
}
function drawBomb(r) {
  const g = cx.createRadialGradient(-r * 0.35, -r * 0.4, r * 0.08, 0, 0, r);
  g.addColorStop(0, '#6a6f7a'); g.addColorStop(0.35, '#2a2d35'); g.addColorStop(1, '#0b0c10');
  cx.fillStyle = g; cx.strokeStyle = '#000'; cx.lineWidth = r * 0.07;
  cx.beginPath(); cx.arc(0, r * 0.08, r * 0.86, 0, Math.PI * 2); cx.fill(); cx.stroke();
  cx.fillStyle = '#c0392b'; cx.beginPath(); cx.ellipse(0, r * 0.08, r * 0.86, r * 0.2, 0, 0, Math.PI * 2); cx.fill();
  cx.fillStyle = 'rgba(255,255,255,.35)'; cx.beginPath(); cx.ellipse(-r * 0.32, -r * 0.3, r * 0.2, r * 0.12, -0.6, 0, Math.PI * 2); cx.fill();
  cx.fillStyle = '#555c66'; cx.fillRect(-r * 0.2, -r * 0.92, r * 0.4, r * 0.25);
  cx.strokeStyle = '#c8a46a'; cx.lineWidth = r * 0.09; cx.lineCap = 'round';
  cx.beginPath(); cx.moveTo(0, -r * 0.92); cx.quadraticCurveTo(r * 0.15, -r * 1.25, r * 0.42, -r * 1.2); cx.stroke();
  const fl = 0.7 + Math.random() * 0.5;
  const sg = cx.createRadialGradient(r * 0.45, -r * 1.22, 0, r * 0.45, -r * 1.22, r * 0.35 * fl);
  sg.addColorStop(0, '#fff'); sg.addColorStop(0.3, '#ffe066'); sg.addColorStop(1, 'rgba(255,120,0,0)');
  cx.fillStyle = sg; cx.beginPath(); cx.arc(r * 0.45, -r * 1.22, r * 0.35 * fl, 0, Math.PI * 2); cx.fill();
}
function drawFruit(f, glow) {
  cx.save(); cx.translate(f.x, f.y);
  // bóng đổ mềm
  cx.fillStyle = 'rgba(0,0,0,.22)'; cx.beginPath(); cx.ellipse(f.r * 0.15, f.r * 0.95, f.r * 0.75, f.r * 0.2, 0, 0, Math.PI * 2); cx.fill();
  if (glow || f.def.gold) {
    const gg = cx.createRadialGradient(0, 0, f.r * 0.5, 0, 0, f.r * 1.8);
    gg.addColorStop(0, glow ? 'rgba(255,255,255,.35)' : 'rgba(255,230,80,.55)'); gg.addColorStop(1, 'rgba(255,230,80,0)');
    cx.fillStyle = gg; cx.beginPath(); cx.arc(0, 0, f.r * 1.8, 0, Math.PI * 2); cx.fill();
  }
  if (f.def.bomb) {
    const pr = 0.5 + 0.5 * Math.sin(S.t * 18);
    const gg = cx.createRadialGradient(0, 0, f.r * 0.6, 0, 0, f.r * 1.6);
    gg.addColorStop(0, `rgba(255,40,30,${0.25 + pr * 0.3})`); gg.addColorStop(1, 'rgba(255,40,30,0)');
    cx.fillStyle = gg; cx.beginPath(); cx.arc(0, 0, f.r * 1.6, 0, Math.PI * 2); cx.fill();
  }
  cx.rotate(f.rot); drawFruitImg(f.def, IMG[f.def.key], f.r);
  cx.restore();
}
function drawPiece(p) {
  cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot);
  cx.globalAlpha = Math.min(1, p.life * 2);
  // cắt theo đường chém: nửa ảnh nằm về 1 phía của đường cắt
  cx.save(); cx.rotate(p.cutAng);
  cx.beginPath(); cx.rect(-p.r * 2, p.side < 0 ? -p.r * 2 : 0, p.r * 4, p.r * 2); cx.clip();
  cx.rotate(-p.cutAng);
  drawFruitImg(p.def, p.img, p.r);
  cx.restore();
  cx.restore();
}
function drawBlade(b) {
  const pts = b.pts; if (pts.length < 2) return;
  const life = S.mode === 'camera' ? 0.4 : 0.14;
  cx.save(); cx.lineCap = 'round'; cx.lineJoin = 'round';
  for (const pass of [0, 1]) {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], c = pts[i], k = 1 - (S.t - c.t) / life;
      if (k <= 0) continue;
      cx.strokeStyle = pass ? `rgba(255,255,255,${k})` : `rgba(120,220,255,${k * 0.55})`;
      cx.lineWidth = (pass ? 5 : 16) * (0.3 + k * 0.9) * Math.max(0.7, MIN / 700);
      cx.beginPath(); cx.moveTo(a.x, a.y); cx.lineTo(c.x, c.y); cx.stroke();
    }
  }
  cx.restore();
}
function drawCursor(id) {
  const b = S.blades[id]; if (!b || !b.last) return;
  const fast = (b.speed || 0) > MIN * 0.55 && S.t - b.last.t < 0.1;
  const r = Math.max(9, MIN * 0.016);
  cx.save();
  const g = cx.createRadialGradient(b.last.x, b.last.y, 0, b.last.x, b.last.y, r * 2.4);
  g.addColorStop(0, fast ? 'rgba(255,255,255,.95)' : 'rgba(180,240,255,.85)'); g.addColorStop(0.4, fast ? 'rgba(120,220,255,.7)' : 'rgba(120,220,255,.35)'); g.addColorStop(1, 'rgba(120,220,255,0)');
  cx.fillStyle = g; cx.beginPath(); cx.arc(b.last.x, b.last.y, r * 2.4, 0, Math.PI * 2); cx.fill();
  cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(b.last.x, b.last.y, r * 0.45, 0, Math.PI * 2); cx.fill();
  cx.restore();
}
function draw() {
  cx.save();
  if (S.shake > 0) cx.translate((Math.random() - 0.5) * S.shake * 30, (Math.random() - 0.5) * S.shake * 30);
  drawBg();
  for (const s of S.stains) {
    cx.save(); cx.globalAlpha = Math.min(0.75, s.life * 0.5); cx.translate(s.x, s.y); cx.rotate(s.rot);
    cx.drawImage(tinted(s.sp, s.col), -s.s / 2, -s.s / 2, s.s, s.s); cx.restore();
  }
  if (S.mode === 'camera') drawSkeleton(S.scene === 'check' ? 1 : S.scene === 'ready' ? 0.6 : 0.25);
  if (S.scene === 'check') drawCheck();
  for (const p of S.pieces) drawPiece(p);
  for (const f of S.fruits) if (f.alive) drawFruit(f);
  if (S.starter) {
    const st = S.starter, y0 = st.y; st.y = y0 + Math.sin(st.bob * 2.2) * 8;
    const rr = st.r * (1.25 + Math.sin(S.t * 3) * 0.08);
    cx.save(); cx.strokeStyle = 'rgba(255,255,255,.5)'; cx.lineWidth = 3; cx.setLineDash([10, 10]); cx.lineDashOffset = -S.t * 30;
    cx.beginPath(); cx.arc(st.x, st.y, rr, 0, Math.PI * 2); cx.stroke(); cx.restore();
    drawFruit(st, true); st.y = y0;
  }
  for (const p of S.parts) {
    cx.globalAlpha = Math.max(0, Math.min(1, p.life / p.max * 1.5)); cx.fillStyle = p.col;
    cx.beginPath(); cx.arc(p.x, p.y, p.r * (p.star ? 0.6 + Math.random() * 0.6 : 1), 0, Math.PI * 2); cx.fill();
  }
  cx.globalAlpha = 1;
  for (const id in S.blades) drawBlade(S.blades[id]);
  if (S.mode === 'camera') for (const id in smooth) drawCursor(id);
  for (const t of S.texts) {
    const k = t.life / 0.9, sc = t.scale * (1 + (1 - Math.min(1, (0.9 - t.life) * 8)) * 0.6);
    cx.save(); cx.globalAlpha = Math.min(1, k * 2); cx.translate(t.x, t.y); cx.scale(sc, sc);
    cx.font = `800 ${Math.round(Math.max(26, MIN * 0.05))}px 'Baloo 2', sans-serif`; cx.textAlign = 'center'; cx.textBaseline = 'middle';
    cx.lineWidth = 6; cx.strokeStyle = 'rgba(0,0,0,.75)'; cx.strokeText(t.txt, 0, 0); cx.fillStyle = t.col; cx.fillText(t.txt, 0, 0); cx.restore();
  }
  cx.restore();
  if (S.flash > 0) { cx.globalAlpha = Math.min(0.8, S.flash); cx.fillStyle = S.flashCol; cx.fillRect(0, 0, W, H); cx.globalAlpha = 1; }
}

// ---------- chẩn đoán (?debug=1) ----------
const DEBUG = Q.has('debug');
let dbgN = 0, dbgT = 0, dbgRate = 0, dbgFps = 0, dbgF = 0;
function drawDebug() {
  if (!DEBUG) return;
  dbgF++; if (S.t - dbgT >= 1) { dbgRate = dbgN; dbgFps = dbgF; dbgN = 0; dbgF = 0; dbgT = S.t; }
  const tr = tracker || {}, lines = [
    `khung hình: ${dbgFps}/s  nhận tay: ${dbgRate}/s`, `chế độ: ${tr.mode || '-'} ${tr.delegate || ''}  ${(tr.ms || 0) | 0} ms`,
    `camera: ${video.videoWidth}x${video.videoHeight}  tay: ${Object.keys(smooth).length}  cảnh: ${S.scene}`];
  cx.save(); cx.fillStyle = 'rgba(0,0,0,.6)'; cx.fillRect(8, H - 84, 360, 76);
  cx.fillStyle = '#9ff'; cx.font = '600 15px monospace'; lines.forEach((l, i) => cx.fillText(l, 16, H - 62 + i * 22)); cx.restore();
}

// ---------- vòng lặp ----------
let last = 0;
function frame(ms) {
  const dt = Math.min(0.05, (ms - last) / 1000 || 0); last = ms;
  trackHands(ms);
  step(dt); draw(); drawDebug();
  requestAnimationFrame(frame);
}
document.addEventListener('visibilitychange', () => { last = performance.now(); });
loadArt().then(() => {
  const hud = document.querySelector('#hud .score img');
  hud.onerror = () => hud.remove();
  if (!MANUAL) requestAnimationFrame(frame); else draw();
  window.game.draw = draw; window.game.track = trackHands; window.game.startCamera = startCamera;
  window.game.ready = true;
});
