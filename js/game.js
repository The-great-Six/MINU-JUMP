import { Background, PX_PER_M, ZONES, clamp, lerp, rand } from './background.js';
import { loadMinu, drawMinu } from './minu.js';
import { Sound } from './sound.js';

// ───────── 화면 ─────────
const W = 360;          // 논리 너비 고정, 높이는 화면 비율에 맞춤
let H = 640;
const GROUND_H = 96;

const $ = (id) => document.getElementById(id);
const stage = $('stage');
const canvas = $('game');
const ctx = canvas.getContext('2d');
let scale = 1;

// ───────── 물리 ─────────
const G = 2000;
const JUMP_V = -900;     // 최대 점프 높이 ≈ 200px (25m)
const MAX_FALL = 1100;
const MAX_VX = 250;
const SPRING_V = -1500;
const ROCKET_V = -1250;
const ROCKET_T = 1.4;
const FEET_HW = 10;
const STEP = 1 / 120;
const FORCE_ITEM = new URLSearchParams(location.search).get('item');
const FORCE_TYPE = new URLSearchParams(location.search).get('force');
const ORB_SPEED = 230;   // 번개 구슬 속도(px/s)
const ORB_R = 7;
const STUN_T = 0.9;
const CHICKEN_T = 6;      // 치킨 효과 시간(초)
const FAT_JUMP = 0.84;    // 뚱뚱할 때 점프력 배율 (높이는 약 70%)
const FAT_SPEED = 0.75;   // 뚱뚱할 때 좌우 속도 배율      // 구슬에 맞으면 감전되는 시간

// ───────── 상태 ─────────
let state = 'title'; // title | play | paused | over
let animT = 0, gameT = 0;
let player, clouds, items, particles, orbs, camY, maxH, starsGot, scrollOn, lastCloud, zoneIdx, zoneMsg, overReady;
const bg = new Background(W);
let best = loadBest();

function loadBest() { try { return Number(localStorage.getItem('minu-jump-best')) || 0; } catch (e) { return 0; } }
function saveBest(v) { try { localStorage.setItem('minu-jump-best', String(v)); } catch (e) { /* 무시 */ } }

// ───────── 입력 ─────────
const keys = { left: false, right: false, jump: false };
const pad = { left: false, right: false };
const pointers = new Set();
let tilt = 0, tiltSeen = false;
const isTouch = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

function inputDir() {
  const k = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  if (k) return k;
  const p = (pad.right ? 1 : 0) - (pad.left ? 1 : 0);
  if (p) return p;
  return tilt;
}
const jumpHeld = () => keys.jump || pointers.size > 0;
function pressJump() { if (state === 'play') player.buffer = 0.13; }

// ───────── 리셋/생성 ─────────
function reset() {
  player = { x: W / 2, y: 0, vx: 0, vy: 0, grounded: true, on: null, facing: 1, coyote: 0, buffer: 0, rocket: 0, stun: 0, fat: 0, fatVis: 0, sx: 1, sy: 1, fallT: 0, peakY: 0, panic: false };
  camY = -(H - GROUND_H);
  clouds = []; items = []; particles = []; orbs = [];
  maxH = 0; starsGot = 0; scrollOn = false; zoneIdx = 0; zoneMsg = null; overReady = false;
  gameT = 0;
  lastCloud = { x: W / 2, y: -20, type: 'normal' };
  // 테스트용: ?h=1500 처럼 주면 해당 높이의 구름 위에서 시작
  const startH = state === 'title' ? 0 : Number(new URLSearchParams(location.search).get('h')) || 0;
  if (startH > 0) {
    const y0 = -startH * PX_PER_M;
    player.y = y0; player.grounded = false;
    camY = y0 - H * 0.6;
    const c0 = makeCloud(W / 2, y0, 120, 'normal', 0);
    clouds.push(c0);
    lastCloud = { x: W / 2, y: y0, type: 'normal' };
    maxH = startH;
    zoneIdx = ZONES.reduce((a, z, i) => (startH >= z[0] ? i : a), 0);
  }
  generate();
  bg.reset(camY, H);
}

function generate() {
  while (lastCloud.y > camY - 260) spawnRow();
}

function makeCloud(x, y, w, type, d) {
  const c = { x, y, w, type, alive: true, broken: false, alpha: 1, vy: 0, crumble: -1, dx: 0, squish: 0, variant: Math.floor(rand(0, 3)), cool: 0, flash: 0 };
  if (type === 'move') {
    c.range = Math.max(12, Math.min(rand(50, 100), (W - w) / 2 - 8));
    c.baseX = clamp(x, w / 2 + 6 + c.range, W - w / 2 - 6 - c.range);
    c.speed = rand(0.9, 1.6) * (0.7 + d * 0.7);
    c.phase = rand(0, Math.PI * 2);
    c.x = c.baseX + Math.sin(c.phase) * c.range;
  }
  return c;
}

function spawnRow() {
  const h = -lastCloud.y / PX_PER_M;
  const d = clamp(h / 1400, 0, 1);
  const gap = lerp(72, 128, d) + Math.random() * lerp(18, 30, d);
  const y = lastCloud.y - gap;
  const w = lerp(112, 64, d) + Math.random() * 22;
  const minX = w / 2 + 6, maxX = W - w / 2 - 6;
  const x = clamp(lastCloud.x + rand(-190, 190), minX, maxX);

  const pSpring = h > 60 ? 0.06 : 0;
  const pCrumble = h > 40 ? lerp(0.05, 0.22, d) : 0;
  const pMove = h > 20 ? lerp(0.08, 0.38, d) : 0;
  const pThunder = h > 120 ? lerp(0.05, 0.13, d) : 0;
  const r = Math.random();
  let type = 'normal';
  if (r < pSpring) type = 'spring';
  else if (r < pSpring + pCrumble) type = 'crumble';
  else if (r < pSpring + pCrumble + pMove) type = 'move';
  else if (r < pSpring + pCrumble + pMove + pThunder) type = 'thunder';
  if (type === 'crumble' && lastCloud.type === 'crumble') type = 'normal';
  if (FORCE_TYPE) type = FORCE_TYPE; // 테스트용 ?force=thunder

  const c = makeCloud(x, y, w, type, d);
  clouds.push(c);

  // 옆에 보조 구름
  if (type !== 'move' && Math.random() < lerp(0.5, 0.18, d)) {
    const w2 = lerp(90, 60, d) + Math.random() * 16;
    let lo, hi;
    if (c.x > W / 2) { lo = w2 / 2 + 6; hi = c.x - c.w / 2 - w2 / 2 - 14; }
    else { lo = c.x + c.w / 2 + w2 / 2 + 14; hi = W - w2 / 2 - 6; }
    if (hi > lo) {
      const t2 = h > 60 && Math.random() < 0.35 ? 'crumble' : 'normal';
      clouds.push(makeCloud(rand(lo, hi), y + rand(-28, 22), w2, t2, d));
    }
  }

  // 아이템
  if (FORCE_ITEM) items.push({ type: FORCE_ITEM, cloud: c, ox: 0, y: y - 28, taken: false, t: rand(0, 6) }); // 테스트용 ?item=chicken
  else if (type !== 'spring') {
    if (h > 80 && Math.random() < 0.014) items.push({ type: 'rocket', cloud: c, ox: rand(-c.w / 5, c.w / 5), y: y - 30, taken: false, t: rand(0, 6) });
    else if (h > 50 && Math.random() < 0.06) items.push({ type: 'chicken', cloud: c, ox: rand(-c.w / 5, c.w / 5), y: y - 26, taken: false, t: rand(0, 6) });
    else if (Math.random() < 0.3) items.push({ type: 'star', cloud: c, ox: rand(-c.w / 4, c.w / 4), y: y - 28, taken: false, t: rand(0, 6) });
  }

  lastCloud = { x: c.x, y, type };
}

// ───────── 구름 그림 (캐시) ─────────
const cloudCache = new Map();
const CLOUD_PAL = {
  normal: { fill: '#ffffff', shade: '#dce8f5', line: '#9fb4c8' },
  move: { fill: '#eaf7ff', shade: '#b6daf3', line: '#6fa6cf' },
  crumble: { fill: '#ece6f0', shade: '#c7bdd0', line: '#8d8496' },
  thunder: { fill: '#8f95ab', shade: '#5c6278', line: '#3a3f52' },
  spring: { fill: '#fff0f6', shade: '#ffc2db', line: '#d77aa3' },
};
const CS = 3, CPAD = 6, CTOP = 12, CH = 34;

function cloudSprite(type, w, variant) {
  const key = `${type}_${Math.round(w)}_${variant}`;
  let cv = cloudCache.get(key);
  if (cv) return cv;
  cv = document.createElement('canvas');
  cv.width = Math.ceil((w + CPAD * 2) * CS);
  cv.height = Math.ceil((CH + CPAD * 2) * CS);
  const g = cv.getContext('2d');
  g.scale(CS, CS);
  g.translate(CPAD, CPAD);
  const pal = CLOUD_PAL[type];

  // 결정적 랜덤
  let seed = Math.round(w) * 31 + variant * 7 + type.length;
  const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
  const n = Math.max(3, Math.round(w / 24));
  const bumps = [];
  for (let i = 0; i < n; i++) {
    const mid = 1 - Math.abs((i + 0.5) / n - 0.5) * 2;
    const r = 9 + mid * 6 + rnd() * 3;
    bumps.push({ x: w * (i + 0.5) / n + (rnd() - 0.5) * 4, y: 14 + (1 - mid) * 3, r });
  }
  const path = (inf) => {
    g.beginPath();
    g.ellipse(w / 2, 22, w / 2 + inf, 10 + inf, 0, 0, Math.PI * 2);
    for (const b of bumps) { g.moveTo(b.x + b.r + inf, b.y); g.arc(b.x, b.y, b.r + inf, 0, Math.PI * 2); }
  };
  g.fillStyle = pal.line; path(2); g.fill();
  g.fillStyle = pal.fill; path(0); g.fill();
  g.save();
  path(0); g.clip();
  g.fillStyle = pal.shade;
  g.beginPath(); g.ellipse(w / 2, 32, w / 2 + 6, 10, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.85)';
  for (const b of bumps.slice(0, Math.ceil(n / 2))) { g.beginPath(); g.ellipse(b.x - b.r * 0.3, b.y - b.r * 0.45, b.r * 0.4, b.r * 0.22, -0.3, 0, Math.PI * 2); g.fill(); }
  if (type === 'crumble') {
    g.strokeStyle = '#8d8496'; g.lineWidth = 1.4; g.lineCap = 'round';
    for (let i = 1; i < n; i++) {
      const cx = w * i / n;
      g.beginPath(); g.moveTo(cx, 6); g.lineTo(cx + 4, 14); g.lineTo(cx - 2, 21); g.lineTo(cx + 3, 30); g.stroke();
    }
  }
  if (type === 'thunder') {
    g.fillStyle = '#ffd43b'; g.strokeStyle = '#c98a00'; g.lineWidth = 1;
    for (const bx of [w * 0.3, w * 0.7]) {
      g.beginPath(); g.moveTo(bx + 2, 18); g.lineTo(bx - 4, 28); g.lineTo(bx, 28); g.lineTo(bx - 3, 36); g.lineTo(bx + 5, 25); g.lineTo(bx + 1, 25); g.lineTo(bx + 4, 18); g.closePath(); g.fill(); g.stroke();
    }
  }
  if (type === 'move') {
    g.strokeStyle = '#6fa6cf'; g.lineWidth = 2; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(10, 22); g.lineTo(5, 26); g.lineTo(10, 30); g.moveTo(w - 10, 22); g.lineTo(w - 5, 26); g.lineTo(w - 10, 30); g.stroke();
  }
  g.restore();
  cloudCache.set(key, cv);
  return cv;
}

// ───────── 업데이트 ─────────
function step(dt) {
  gameT += dt;
  const p = player;

  // 구름
  for (const c of clouds) {
    if (c.type === 'move') {
      const nx = c.baseX + Math.sin(gameT * c.speed + c.phase) * c.range;
      c.dx = nx - c.x;
      c.x = nx;
    }
    if (c.crumble >= 0) {
      c.crumble += dt;
      if (c.crumble > 0.45) {
        if (!c.broken) {
          c.broken = true;
          puff(c.x, c.y + 8, 10, '#e6dff0');
          if (p.on === c) { p.grounded = false; p.on = null; }
        }
        c.vy += 900 * dt;
        c.y += c.vy * dt;
        c.alpha -= dt * 2;
        if (c.alpha <= 0) c.alive = false;
      }
    }
    c.squish = Math.max(0, c.squish - dt * 4);
    if (c.cool > 0) c.cool -= dt;
    if (c.flash > 0) c.flash -= dt;
  }

  // 좌우 이동
  if (p.stun > 0) p.stun -= dt;
  const dir = p.stun > 0 ? 0 : inputDir();
  if (p.fat > 0) p.fat -= dt;
  p.fatVis += ((p.fat > 0 ? 1 : 0) - p.fatVis) * Math.min(1, dt * 6);
  const target = dir * MAX_VX * (p.fat > 0 ? FAT_SPEED : 1);
  const acc = p.grounded ? 14 : 8;
  p.vx += (target - p.vx) * Math.min(1, acc * dt);
  if (Math.abs(dir) > 0.15) p.facing = Math.sign(dir);

  p.buffer = Math.max(0, p.buffer - dt);
  if (p.stun > 0) p.buffer = 0;
  if (jumpHeld() && p.grounded) p.buffer = Math.max(p.buffer, 0.02);

  if (p.rocket > 0) {
    p.rocket -= dt;
    p.vy = ROCKET_V;
    p.grounded = false; p.on = null;
    if (Math.random() < 0.7) particles.push({ x: p.x + rand(-5, 5), y: p.y + 4, vx: rand(-40, 40), vy: rand(150, 300), life: 0.4, max: 0.4, r: rand(4, 7), c: Math.random() < 0.5 ? '#ffb347' : '#ff6b3d', g: 0 });
  } else {
    p.coyote = p.grounded ? 0.09 : p.coyote - dt;
    if (p.buffer > 0 && (p.grounded || p.coyote > 0)) {
      p.vy = JUMP_V * (p.fat > 0 ? FAT_JUMP : 1);
      p.grounded = false; p.on = null; p.coyote = 0; p.buffer = 0;
      p.sx = 0.8; p.sy = 1.22;
      Sound.jump();
      puff(p.x, p.y, 5, '#ffffff');
    }
    p.vy = Math.min(p.vy + G * dt, MAX_FALL);
  }

  if (p.grounded && p.on && p.on.type === 'move') p.x += p.on.dx;

  const prevY = p.y;
  const wasGrounded = p.grounded;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  if (p.x < 0) p.x += W;
  if (p.x > W) p.x -= W;

  // 착지 판정 (구름은 위에서만 밟힘)
  p.grounded = false;
  let landed = null;
  if (p.rocket <= 0 && p.vy >= 0) {
    if (p.y >= 0) { landed = 'ground'; }
    else {
      for (const c of clouds) {
        if (!c.alive || c.broken) continue;
        if (prevY <= c.y + 1 && p.y >= c.y) {
          let dx = p.x - c.x;
          if (dx > W / 2) dx -= W; else if (dx < -W / 2) dx += W;
          if (Math.abs(dx) <= c.w / 2 - 4 + FEET_HW * 0.5) { landed = c; break; }
        }
      }
    }
  }
  if (landed === 'ground') {
    p.y = 0; p.vy = 0; p.grounded = true; p.on = null;
    if (!wasGrounded) landFx();
  } else if (landed) {
    const c = landed;
    p.y = c.y;
    if (c.type === 'spring') {
      p.vy = SPRING_V; p.on = null;
      c.squish = 1;
      p.sx = 0.75; p.sy = 1.3;
      Sound.spring();
      sparkle(p.x, p.y, 8, '#ff9ac2');
    } else {
      p.vy = 0; p.grounded = true; p.on = c;
      if (!wasGrounded) {
        landFx();
        c.squish = 0.7;
        if (c.type === 'crumble' && c.crumble < 0) { c.crumble = 0; Sound.crack(); }
        if (c.type === 'thunder' && c.cool <= 0) fireOrbs(c);
      }
    }
  }

  // 낙하 추적 → 떨어지는 얼굴/빨개짐
  if (p.grounded || p.vy <= 0) {
    p.fallT = 0;
    p.panic = false;
    p.peakY = p.y;
  } else {
    p.fallT += dt;
    if (!p.panic && (p.fallT >= 1.0 || (p.fallT > 0.2 && !cloudBelow(p)))) p.panic = true;
  }
  if (p.stun > 0) p.panic = true;

  // 스쿼시 복귀
  p.sx += (1 - p.sx) * Math.min(1, dt * 12);
  p.sy += (1 - p.sy) * Math.min(1, dt * 12);

  // 아이템
  for (const it of items) {
    if (it.taken) continue;
    it.t += dt;
    const ix = it.cloud.x + it.ox;
    const dx = ix - p.x, dy = it.y - (p.y - 24);
    if (dx * dx + dy * dy < 26 * 26) {
      it.taken = true;
      if (it.type === 'star') { starsGot++; Sound.star(); sparkle(ix, it.y, 10, '#ffe066'); }
      else if (it.type === 'chicken') { p.fat = CHICKEN_T; p.sx = 1.4; p.sy = 0.8; Sound.munch(); sparkle(ix, it.y, 10, '#c8742c'); }
      else { p.rocket = ROCKET_T; Sound.rocket(); sparkle(ix, it.y, 14, '#ff8a5c'); }
    }
  }

  // 번개 구슬: 대각선으로 날아가며 좌우 벽에 튕기고, 화면 밖으로 나가면 사라짐
  for (const o of orbs) {
    o.t += dt;
    o.x += o.vx * dt;
    o.y += o.vy * dt;
    if (o.x < ORB_R) { o.x = ORB_R; o.vx = Math.abs(o.vx); wallZap(o); }
    else if (o.x > W - ORB_R) { o.x = W - ORB_R; o.vx = -Math.abs(o.vx); wallZap(o); }
    if (o.t > 0.3 && p.stun <= 0 && p.rocket <= 0) {
      const dx = o.x - p.x, dy = o.y - (p.y - 24);
      if (dx * dx + dy * dy < (ORB_R + 15) ** 2) {
        o.dead = true;
        p.stun = STUN_T;
        p.vx = (p.x < o.x ? -1 : 1) * 180;
        p.vy = Math.max(p.vy, 250);
        p.grounded = false; p.on = null;
        Sound.zap();
        sparkle(p.x, p.y - 24, 12, '#fff27a');
      }
    }
  }
  orbs = orbs.filter((o) => !o.dead && o.y - camY > -ORB_R * 2 && o.y - camY < H + ORB_R * 2);

  // 파티클
  for (const q of particles) { q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += (q.g || 0) * dt; }
  particles = particles.filter((q) => q.life > 0);

  // 높이 / 구역
  maxH = Math.max(maxH, -p.y / PX_PER_M);
  if (zoneIdx + 1 < ZONES.length && maxH >= ZONES[zoneIdx + 1][0]) {
    zoneIdx++;
    zoneMsg = { text: ZONES[zoneIdx][1], t: 0 };
    Sound.zone();
  }
  if (zoneMsg) { zoneMsg.t += dt; if (zoneMsg.t > 2.6) zoneMsg = null; }

  // 카메라: 위로만 이동, 일정 높이부터 자동 스크롤
  const followY = p.y - H * 0.42;
  if (followY < camY) camY += (followY - camY) * Math.min(1, dt * (p.rocket > 0 ? 14 : 8));
  if (!scrollOn && maxH > 12) scrollOn = true;
  if (scrollOn) camY -= (18 + Math.min(70, maxH * 0.045)) * dt;

  generate();
  bg.update(dt, camY, H);
  clouds = clouds.filter((c) => c.alive && c.y - camY < H + 140);
  items = items.filter((it) => !it.taken && it.y - camY < H + 140);

  // 낙사
  if (p.y - camY > H + 50) gameOver();
}

// 민우 아래쪽(화면 안)에 밟을 수 있는 구름이 있는지
function cloudBelow(p) {
  for (const c of clouds) {
    if (!c.alive || c.broken || c.y <= p.y || c.y - camY > H) continue;
    let dx = p.x - c.x;
    if (dx > W / 2) dx -= W; else if (dx < -W / 2) dx += W;
    if (Math.abs(dx) < c.w / 2 + 50) return true;
  }
  return p.y < 0 && -camY < H; // 땅이 화면에 보이면 땅도 OK
}

function fireOrbs(c) {
  c.cool = 1.0;
  c.flash = 0.35;
  const s = ORB_SPEED / Math.SQRT2;
  for (const [sx, sy] of [[1, -1], [-1, -1], [1, 1], [-1, 1]]) {
    orbs.push({ x: c.x, y: c.y + 6, vx: sx * s, vy: sy * s, t: 0 });
  }
  Sound.thunder();
  sparkle(c.x, c.y + 6, 10, '#fff27a');
}

function wallZap(o) {
  for (let i = 0; i < 4; i++) particles.push({ x: o.x, y: o.y, vx: rand(-80, 80), vy: rand(-80, 80), life: 0.25, max: 0.25, r: 2, c: '#fff27a', g: 0, star: true });
}

function landFx() {
  const p = player;
  p.sx = 1.25; p.sy = 0.78;
  Sound.land();
  puff(p.x, p.y, 6, '#ffffff');
}

function puff(x, y, n, c) {
  for (let i = 0; i < n; i++) particles.push({ x: x + rand(-12, 12), y: y + rand(-3, 3), vx: rand(-60, 60), vy: rand(-50, 10), life: 0.45, max: 0.45, r: rand(3, 6), c, g: 0 });
}
function sparkle(x, y, n, c) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), s = rand(80, 200);
    particles.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.6, max: 0.6, r: rand(2, 4), c, g: 300, star: true });
  }
}

function idleStep(dt) {
  if (!player) return;
  player.sx += (1 - player.sx) * Math.min(1, dt * 12);
  player.sy += (1 - player.sy) * Math.min(1, dt * 12);
  if (state === 'title') bg.update(dt, camY, H);
  for (const q of particles) { q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += (q.g || 0) * dt; }
  particles = particles.filter((q) => q.life > 0);
}

// ───────── 렌더 ─────────
function render() {
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  bg.draw(ctx, camY, W, H, GROUND_H, animT);

  ctx.save();
  ctx.translate(0, -camY);

  // 구름
  for (const c of clouds) {
    if (c.y - camY < -60 || c.y - camY > H + 60) continue;
    const spr = cloudSprite(c.type, c.w, c.variant);
    const sq = c.squish * 0.12;
    const shake = c.crumble >= 0 && !c.broken ? Math.sin(c.crumble * 80) * 1.5 : 0;
    const dw = c.w + CPAD * 2, dh = CH + CPAD * 2;
    ctx.globalAlpha = Math.max(0, c.alpha);
    ctx.save();
    ctx.translate(c.x + shake, c.y);
    ctx.scale(1 + sq * 0.5, 1 - sq);
    ctx.drawImage(spr, -dw / 2, -CTOP - CPAD, dw, dh);
    ctx.restore();
    if (c.type === 'spring') drawSpring(c);
    if (c.type === 'thunder' && c.flash > 0) drawBolt(c);
    ctx.globalAlpha = 1;
  }

  // 아이템
  for (const it of items) {
    const x = it.cloud.x + it.ox;
    const y = it.y + Math.sin(animT * 3 + it.t) * 3;
    if (it.type === 'star') drawStar(x, y, 10, animT + it.t);
    else if (it.type === 'chicken') drawChicken(x, y);
    else drawRocketItem(x, y);
  }

  // 민우
  const p = player;
  const st = p.grounded ? 'idle' : (p.vy < 0 || p.rocket > 0 ? 'jump' : 'fall');
  // 얼굴: 평소엔 고정, 로켓/스프링으로 날아갈 때만 점프 얼굴, 진짜 떨어질 때만 떨어지는 얼굴
  const boosting = p.rocket > 0 || p.vy < JUMP_V - 50;
  const faceKey = state === 'title' ? 'idle' : p.panic ? 'fall' : boosting ? 'jump' : 'idle';
  const faceRed = p.panic ? clamp((p.y - p.peakY - 120) / 700, 0, 0.5) : 0;
  for (const o of orbs) drawOrb(o);
  if (p.rocket > 0) drawFlame(p.x, p.y);
  const shock = p.stun > 0;
  if (shock) ctx.globalAlpha = Math.sin(animT * 50) > 0 ? 1 : 0.55;
  for (const ox of [0, -W, W]) {
    if (ox && Math.abs(p.x + ox - W / 2) > W / 2 + 32) continue;
    drawMinu(ctx, p.x + ox, p.y, state === 'title' ? 'idle' : st, p.facing, animT, p.sx, p.sy, { face: faceKey, red: faceRed, fat: fatBlink(p) });
  }

  ctx.globalAlpha = 1;
  if (shock) drawShock(p.x, p.y - 26);

  // 파티클
  for (const q of particles) {
    ctx.globalAlpha = Math.max(0, q.life / q.max);
    ctx.fillStyle = q.c;
    if (q.star) ctx.fillRect(q.x - q.r / 2, q.y - q.r / 2, q.r, q.r);
    else { ctx.beginPath(); ctx.arc(q.x, q.y, q.r * (1.4 - q.life / q.max * 0.4), 0, Math.PI * 2); ctx.fill(); }
  }
  ctx.globalAlpha = 1;
  ctx.restore();

  if (state !== 'title') drawHud();
}

function drawBolt(c) {
  ctx.save();
  ctx.globalAlpha = Math.min(1, c.flash * 4);
  ctx.strokeStyle = '#fff27a'; ctx.lineWidth = 3; ctx.lineJoin = 'round';
  ctx.shadowColor = '#ffe066'; ctx.shadowBlur = 12;
  ctx.beginPath();
  let x = c.x, y = c.y + 18;
  ctx.moveTo(x, y);
  for (let i = 0; i < 4; i++) { x += rand(-10, 10); y += 10; ctx.lineTo(x, y); }
  ctx.stroke();
  ctx.restore();
}

function drawOrb(o) {
  ctx.save();
  const g = ctx.createRadialGradient(o.x, o.y, 1, o.x, o.y, ORB_R * 2.6);
  g.addColorStop(0, 'rgba(255,250,200,0.9)');
  g.addColorStop(1, 'rgba(255,220,60,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(o.x, o.y, ORB_R * 2.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#fff6a8';
  ctx.beginPath(); ctx.arc(o.x, o.y, ORB_R, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffc400'; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2;
  for (let i = 0; i < 3; i++) {
    const a = animT * 9 + i * 2.1 + o.t * 3;
    ctx.beginPath();
    ctx.moveTo(o.x + Math.cos(a) * ORB_R * 0.6, o.y + Math.sin(a) * ORB_R * 0.6);
    ctx.lineTo(o.x + Math.cos(a + 0.4) * ORB_R * 1.5, o.y + Math.sin(a + 0.4) * ORB_R * 1.5);
    ctx.stroke();
  }
  ctx.restore();
}

function drawShock(x, y) {
  ctx.save();
  ctx.strokeStyle = '#fff27a'; ctx.lineWidth = 2; ctx.lineJoin = 'round';
  for (let i = 0; i < 3; i++) {
    const a = animT * 7 + i * 2.09;
    let px = x + Math.cos(a) * 26, py = y + Math.sin(a) * 26;
    ctx.beginPath(); ctx.moveTo(px, py);
    for (let k = 0; k < 3; k++) { px += rand(-6, 6); py += rand(-6, 6); ctx.lineTo(px, py); }
    ctx.stroke();
  }
  ctx.restore();
}

function drawSpring(c) {
  const sq = c.squish;
  const top = c.y - 14 + sq * 6;
  ctx.strokeStyle = '#8a8fa8'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
  ctx.beginPath();
  const base = c.y - 2;
  const segs = 4;
  for (let i = 0; i <= segs; i++) {
    const yy = lerp(base, top, i / segs);
    const xx = c.x + (i % 2 ? 5 : -5);
    i ? ctx.lineTo(xx, yy) : ctx.moveTo(c.x, yy);
  }
  ctx.stroke();
  ctx.fillStyle = '#ff5c8a';
  ctx.beginPath(); ctx.ellipse(c.x, top - 2, 11, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ff9fbd';
  ctx.beginPath(); ctx.ellipse(c.x - 3, top - 3, 4, 1.5, 0, 0, Math.PI * 2); ctx.fill();
}

function drawStar(x, y, r, t) {
  const sx = 0.75 + 0.25 * Math.abs(Math.cos(t * 2));
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sx, 1);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + i * Math.PI / 5;
    const rr = i % 2 ? r * 0.45 : r;
    i ? ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr) : ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5; ctx.stroke();
  ctx.strokeStyle = '#7a4a00'; ctx.lineWidth = 2.4; ctx.stroke();
  ctx.fillStyle = '#ffd43b'; ctx.fill();
  ctx.restore();
}

// 아이템 공통: 흰 후광 + 진한 테두리
function strokeItem(path, fill, dark = '#2b1d14') {
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  path(); ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6; ctx.stroke();
  path(); ctx.strokeStyle = dark; ctx.lineWidth = 2.6; ctx.stroke();
  path(); ctx.fillStyle = fill; ctx.fill();
}

function itemGlow(x, y, r, rgb) {
  const g = ctx.createRadialGradient(x, y, 2, x, y, r);
  g.addColorStop(0, `rgba(${rgb},0.75)`); g.addColorStop(1, `rgba(${rgb},0)`);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
}

function drawChicken(x, y) {
  itemGlow(x, y, 24, '255,190,120');
  ctx.save(); ctx.translate(x, y); ctx.rotate(-0.6 + Math.sin(animT * 3) * 0.1);
  // 뼈
  strokeItem(() => {
    ctx.beginPath();
    ctx.rect(4, -2.5, 11, 5);
    ctx.moveTo(19, -4); ctx.arc(16, -4, 3.4, 0, Math.PI * 2);
    ctx.moveTo(19, 4); ctx.arc(16, 4, 3.4, 0, Math.PI * 2);
  }, '#fffaf0');
  // 살
  strokeItem(() => { ctx.beginPath(); ctx.ellipse(-4, 0, 12, 9.5, 0, 0, Math.PI * 2); }, '#c8742c');
  ctx.fillStyle = '#e8a050';
  ctx.beginPath(); ctx.ellipse(-7, -3, 5, 3, -0.3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#9c5320';
  ctx.beginPath(); ctx.arc(-1, 4, 1.4, 0, Math.PI * 2); ctx.arc(-8, 3, 1.2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function fatBlink(p) {
  // 효과 끝나기 1초 전부터 깜빡이며 원래대로
  if (p.fat > 0 && p.fat < 1) return Math.sin(animT * 20) > 0 ? p.fatVis : p.fatVis * 0.4;
  return p.fatVis;
}

function drawRocketItem(x, y) {
  itemGlow(x, y, 28, '255,200,80');
  ctx.save(); ctx.translate(x, y); ctx.rotate(0.35); ctx.scale(1.3, 1.3);
  // 날개
  strokeItem(() => { ctx.beginPath(); ctx.moveTo(-6, 2); ctx.lineTo(-11, 11); ctx.lineTo(-5, 9); ctx.closePath(); ctx.moveTo(6, 2); ctx.lineTo(11, 11); ctx.lineTo(5, 9); ctx.closePath(); }, '#2f7fd8');
  // 몸통
  strokeItem(() => { ctx.beginPath(); ctx.moveTo(0, -13); ctx.quadraticCurveTo(7, -6, 6, 8); ctx.lineTo(-6, 8); ctx.quadraticCurveTo(-7, -6, 0, -13); ctx.closePath(); }, '#ff4646');
  // 창문
  strokeItem(() => { ctx.beginPath(); ctx.arc(0, -2, 2.8, 0, Math.PI * 2); }, '#bfe6ff');
  // 불꽃
  ctx.fillStyle = Math.sin(animT * 30) > 0 ? '#ffb347' : '#ffd166';
  ctx.beginPath(); ctx.moveTo(-3.5, 9); ctx.lineTo(0, 15 + Math.sin(animT * 30) * 2); ctx.lineTo(3.5, 9); ctx.fill();
  ctx.restore();
}

function drawFlame(x, y) {
  const f = 1 + Math.sin(animT * 40) * 0.15;
  ctx.fillStyle = '#ff6b3d';
  ctx.beginPath(); ctx.moveTo(x - 9, y - 4); ctx.quadraticCurveTo(x, y + 30 * f, x + 9, y - 4); ctx.fill();
  ctx.fillStyle = '#ffd166';
  ctx.beginPath(); ctx.moveTo(x - 5, y - 4); ctx.quadraticCurveTo(x, y + 17 * f, x + 5, y - 4); ctx.fill();
}

function outlinedText(text, x, y, size, fill, stroke, align = 'center') {
  ctx.font = `${size}px Jua, 'Malgun Gothic', sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = size * 0.18;
  ctx.strokeStyle = stroke;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

function drawHud() {
  outlinedText(`${Math.floor(maxH)}m`, W / 2, 34, 32, '#ffffff', '#2b2a6b');
  drawStar(22, 30, 10, 0);
  outlinedText(`${starsGot}`, 38, 31, 22, '#ffffff', '#2b2a6b', 'left');
  if (player.rocket > 0) outlinedText('로켓 부스터!', W / 2, 68, 18, '#ffd166', '#b5402a');
  else if (player.fat > 0) outlinedText(`치킨 먹고 배불러! ${player.fat.toFixed(1)}`, W / 2, 68, 18, '#ffe0b0', '#8a4a1a');
  if (zoneMsg) {
    const k = zoneMsg.t;
    const a = Math.min(1, k * 3) * Math.min(1, (2.6 - k) * 2);
    ctx.globalAlpha = Math.max(0, a);
    const yy = H * 0.26 - Math.min(1, k * 3) * 10;
    outlinedText(`${ZONES[zoneIdx][0]}m`, W / 2, yy - 24, 18, '#ffe066', '#2b2a6b');
    outlinedText(zoneMsg.text, W / 2, yy + 6, 34, '#ffffff', '#ff7aa8');
    ctx.globalAlpha = 1;
  }
}

// ───────── 흐름 ─────────
function showOnly(id) {
  for (const o of ['title', 'pause', 'over']) $(o).classList.toggle('hidden', o !== id);
  $('topbar').classList.toggle('hidden', id === 'title' || id === 'over');
}

async function requestTilt() {
  try {
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
      await DeviceOrientationEvent.requestPermission();
    }
  } catch (e) { /* 거부되면 보조 버튼 사용 */ }
}

function start() {
  Sound.init();
  requestTilt();
  state = 'play';
  reset();
  showOnly(null);
  $('touchPad').classList.add('hidden');
  if (isTouch) setTimeout(() => { if (state === 'play' && !tiltSeen) $('touchPad').classList.remove('hidden'); }, 1200);
}

function gameOver() {
  if (state !== 'play') return;
  state = 'over';
  Sound.over();
  keys.jump = false; pointers.clear();
  const hgt = Math.floor(maxH);
  const score = hgt + starsGot * 10;
  const isTest = new URLSearchParams(location.search).has('h');
  const isNew = !isTest && hgt > best;
  if (isNew) { best = hgt; saveBest(best); }
  $('rHeight').textContent = `${hgt}m`;
  $('rStars').textContent = `${starsGot}`;
  $('rScore').textContent = `${score}`;
  $('rBest').textContent = `${best}m`;
  $('newRecord').classList.toggle('hidden', !isNew);
  $('touchPad').classList.add('hidden');
  setTimeout(() => { showOnly('over'); overReady = true; }, 450);
}

function goTitle() {
  state = 'title';
  reset();
  $('bestTitle').textContent = best;
  $('touchPad').classList.add('hidden');
  showOnly('title');
}

function pause() { if (state === 'play') { state = 'paused'; showOnly('pause'); } }
function resume() { if (state === 'paused') { state = 'play'; showOnly(null); } }

// ───────── 이벤트 ─────────
window.addEventListener('keydown', (e) => {
  const k = e.code;
  if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'].includes(k)) e.preventDefault();
  if (k === 'ArrowLeft' || k === 'KeyA') keys.left = true;
  if (k === 'ArrowRight' || k === 'KeyD') keys.right = true;
  const isJump = k === 'Space' || k === 'ArrowUp' || k === 'KeyW';
  if (state === 'play') {
    if (isJump) { if (!e.repeat) pressJump(); keys.jump = true; }
    if (k === 'KeyP' || k === 'Escape') pause();
  } else if (state === 'paused') {
    if (k === 'KeyP' || k === 'Escape' || k === 'Enter') resume();
  } else if (k === 'Enter' || k === 'Space') {
    if (state === 'title' || (state === 'over' && overReady)) start();
  }
});
window.addEventListener('keyup', (e) => {
  const k = e.code;
  if (k === 'ArrowLeft' || k === 'KeyA') keys.left = false;
  if (k === 'ArrowRight' || k === 'KeyD') keys.right = false;
  if (k === 'Space' || k === 'ArrowUp' || k === 'KeyW') keys.jump = false;
});
window.addEventListener('blur', () => { keys.left = keys.right = keys.jump = false; pointers.clear(); pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });

canvas.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  Sound.init();
  if (state !== 'play') return;
  pointers.add(e.pointerId);
  pressJump();
});
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) canvas.addEventListener(ev, (e) => pointers.delete(e.pointerId));
stage.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
stage.addEventListener('contextmenu', (e) => e.preventDefault());

function bindPad(id, side) {
  const el = $(id);
  const on = (v) => (e) => { e.preventDefault(); e.stopPropagation(); pad[side] = v; el.classList.toggle('on', v); };
  el.addEventListener('pointerdown', on(true));
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, on(false));
}
bindPad('btnL', 'left');
bindPad('btnR', 'right');

window.addEventListener('deviceorientation', (e) => {
  if (e.gamma == null) return;
  tiltSeen = true;
  const angle = (screen.orientation && screen.orientation.angle) ?? window.orientation ?? 0;
  let v = e.gamma;
  if (angle === 90) v = e.beta;
  else if (angle === -90 || angle === 270) v = -e.beta;
  const dead = 3, max = 22;
  const a = Math.abs(v);
  tilt = a < dead ? 0 : Math.sign(v) * Math.min(1, (a - dead) / (max - dead));
  if (state === 'play') $('touchPad').classList.add('hidden');
});

$('btnStart').addEventListener('click', start);
$('btnRetry').addEventListener('click', start);
$('btnHome').addEventListener('click', goTitle);
$('btnQuit').addEventListener('click', goTitle);
$('btnResume').addEventListener('click', resume);
$('btnPause').addEventListener('click', () => (state === 'paused' ? resume() : pause()));
$('btnMute').addEventListener('click', () => {
  Sound.muted = !Sound.muted;
  $('btnMute').textContent = Sound.muted ? '🔇' : '🔊';
});

// ───────── 크기 ─────────
function resize() {
  const vw = window.innerWidth, vh = window.innerHeight;
  const newH = Math.round(clamp(W * vh / vw, 560, 760));
  const s = Math.min(vw / W, vh / newH);
  const cw = Math.floor(W * s), ch = Math.floor(newH * s);
  stage.style.width = cw + 'px';
  stage.style.height = ch + 'px';
  stage.style.setProperty('--s', s);
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  canvas.width = Math.round(cw * dpr);
  canvas.height = Math.round(ch * dpr);
  scale = canvas.width / W;
  const changed = newH !== H;
  H = newH;
  if (changed && state === 'title') reset();
}
window.addEventListener('resize', resize);

// ───────── 루프 ─────────
let last = performance.now(), acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  animT += dt;
  if (state === 'play') {
    acc += dt;
    while (acc >= STEP) { step(STEP); acc -= STEP; if (state !== 'play') break; }
  } else {
    acc = 0;
    idleStep(dt);
  }
  render();
  requestAnimationFrame(frame);
}

resize();
reset();
$('bestTitle').textContent = best;
loadMinu().then(() => requestAnimationFrame(frame));
