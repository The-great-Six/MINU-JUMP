// 배경: 지상 마을 → 하늘 → 노을 → 성층권 → 우주
// 모든 그림은 캔버스로 직접 그린다.

export const PX_PER_M = 8; // 8px = 1m
const DECOR_P = 0.5;       // 배경 장식 패럴랙스 계수

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a, b) => a + Math.random() * (b - a);
export const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// [높이(m), 하늘 위쪽 색, 하늘 아래쪽 색]
const SKY = [
  [0, '#8fd3f4', '#e6f7ff'],
  [150, '#6cbdf0', '#cfeeff'],
  [450, '#3f86dc', '#a4d3f7'],
  [800, '#5b4bb0', '#ffb37c'],
  [1000, '#33296f', '#e0708c'],
  [1180, '#18164a', '#4d3685'],
  [1500, '#05061a', '#141444'],
  [2300, '#000000', '#08081e'],
];

export const ZONES = [
  [0, '민우네 동네'],
  [150, '하늘 산책'],
  [450, '구름 바다'],
  [800, '노을 하늘'],
  [1180, '성층권'],
  [1500, '우주 진입!'],
  [2300, '머나먼 은하'],
];

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const SKY_RGB = SKY.map(([m, a, b]) => [m, hex(a), hex(b)]);
const mixRgb = (a, b, t) => `rgb(${Math.round(lerp(a[0], b[0], t))},${Math.round(lerp(a[1], b[1], t))},${Math.round(lerp(a[2], b[2], t))})`;
export const mixHex = (a, b, t) => mixRgb(hex(a), hex(b), t);

function skyAt(h) {
  for (let i = 0; i < SKY_RGB.length - 1; i++) {
    const [h0, t0, b0] = SKY_RGB[i];
    const [h1, t1, b1] = SKY_RGB[i + 1];
    if (h <= h1) {
      const k = smoothstep(h0, h1, h);
      return [mixRgb(t0, t1, k), mixRgb(b0, b1, k)];
    }
  }
  const last = SKY_RGB[SKY_RGB.length - 1];
  return [mixRgb(last[1], last[1], 0), mixRgb(last[2], last[2], 0)];
}

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Background {
  constructor(W) {
    this.W = W;
    const r = mulberry32(20240406);
    const rr = (a, b) => a + r() * (b - a);

    this.mountains = [];
    for (let x = -30; x < W + 60; x += rr(50, 75)) this.mountains.push({ x, h: rr(70, 150), w: rr(55, 85) });
    this.hills = [];
    for (let x = -20; x < W + 60; x += rr(45, 70)) this.hills.push({ x, r: rr(45, 75) });
    this.hills2 = [];
    for (let x = 10; x < W + 60; x += rr(50, 80)) this.hills2.push({ x, r: rr(35, 60) });

    // 마을 (집, 나무)
    this.town = [];
    const houseColors = [['#ffd6a5', '#e76f51'], ['#cde7ff', '#457b9d'], ['#fff1c1', '#e9a23b'], ['#ffd1dc', '#c05680']];
    let x = 8;
    let i = 0;
    while (x < W) {
      if (r() < 0.55) {
        const w = rr(34, 48);
        this.town.push({ kind: 'house', x, w, h: rr(26, 36), c: houseColors[i++ % houseColors.length] });
        x += w + rr(6, 14);
      } else {
        const s = rr(0.8, 1.2);
        this.town.push({ kind: 'tree', x: x + 12 * s, s });
        x += 26 * s + rr(4, 10);
      }
    }

    // 지면 장식
    this.flowers = [];
    for (let k = 0; k < 14; k++) this.flowers.push({ x: rr(5, W - 5), c: ['#ff7aa8', '#ffe066', '#ffffff', '#b28dff'][k % 4] });
    this.pebbles = [];
    for (let k = 0; k < 22; k++) this.pebbles.push({ x: rr(0, W), y: rr(20, 90), r: rr(2, 5) });

    this.stars = [];
    for (let k = 0; k < 170; k++) this.stars.push({ x: rr(0, W), y: rr(0, 1), s: rr(0.6, 2.0), tw: rr(0, 6.28), sp: rr(1, 3) });

    this.decor = [];
    this.nextDy = 0;
    this.h = 0;
  }

  reset(camY, H) {
    this.decor = [];
    this.nextDy = camY * DECOR_P + H * 0.55;
    this.update(0, camY, H);
  }

  heightAt(camY, H) {
    return Math.max(0, -(camY + H / 2) / PX_PER_M);
  }

  update(dt, camY, H) {
    const top = camY * DECOR_P;
    while (this.nextDy > top - 160) {
      this.nextDy -= rand(95, 180);
      this.spawnDecor(this.nextDy);
    }
    const W = this.W;
    for (const d of this.decor) {
      d.t += dt;
      if (d.vx) {
        d.x += d.vx * dt;
        if (d.x < -140) d.x = W + 140;
        if (d.x > W + 140) d.x = -140;
      }
    }
    this.decor = this.decor.filter((d) => d.y - top < H + 220);
  }

  spawnDecor(dy) {
    const h = Math.max(0, -dy / DECOR_P / PX_PER_M);
    if (h < 25) return; // 마을 근처는 비워둔다
    const W = this.W;
    const opts = [];
    if (h < 1150) opts.push(['cloud', 3]);
    if (h > 30 && h < 650) opts.push(['birds', 1.1]);
    if (h > 120 && h < 900) opts.push(['balloon', 0.7]);
    if (h > 450 && h < 1250) opts.push(['plane', 0.8]);
    if (h > 950 && h < 1500) opts.push(['streak', 1.3]);
    if (h > 1300) opts.push(['twinkle', 1.6], ['asteroid', 0.9], ['satellite', 0.5]);
    if (h > 1700) opts.push(['planet', 0.45], ['comet', 0.35]);
    let sum = opts.reduce((a, o) => a + o[1], 0);
    let pick = Math.random() * sum;
    let kind = opts[0][0];
    for (const [k, w] of opts) { if ((pick -= w) <= 0) { kind = k; break; } }

    const d = { kind, x: rand(-10, W + 10), y: dy, t: rand(0, 10), vx: 0, s: rand(0.7, 1.2) };
    switch (kind) {
      case 'cloud': d.vx = rand(-6, 6); d.s = rand(0.6, 1.4); break;
      case 'birds': d.vx = rand(20, 40) * (Math.random() < 0.5 ? -1 : 1); break;
      case 'balloon': d.vx = rand(-8, 8); d.c = [['#ff6b6b', '#ffe066'], ['#4dabf7', '#ffffff'], ['#b28dff', '#ffd1dc']][Math.floor(rand(0, 3))]; break;
      case 'plane': d.vx = rand(45, 70) * (Math.random() < 0.5 ? -1 : 1); break;
      case 'streak': d.w = rand(120, 240); d.vx = rand(-4, 4); break;
      case 'satellite': d.vx = rand(-12, 12); break;
      case 'asteroid': d.vx = rand(-10, 10); d.pts = Array.from({ length: 9 }, () => rand(0.75, 1.1)); break;
      case 'planet': d.r = rand(22, 48); d.c = [['#f4a261', '#e76f51'], ['#90e0ef', '#0077b6'], ['#cdb4db', '#7b2cbf'], ['#b7e4c7', '#2d6a4f']][Math.floor(rand(0, 4))]; d.ring = Math.random() < 0.6; break;
      case 'comet': d.vx = rand(-60, -30); break;
    }
    this.decor.push(d);
  }

  // 스크린 좌표에서 그린다
  draw(ctx, camY, W, H, groundH, t) {
    const h = this.heightAt(camY, H);
    this.h = h;

    // 하늘 그라데이션
    const [top, bot] = skyAt(h);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, top);
    g.addColorStop(1, bot);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // 별
    const sa = smoothstep(850, 1450, h);
    if (sa > 0) {
      const span = H * 1.4;
      for (const s of this.stars) {
        let y = (s.y * span - camY * 0.04) % span;
        if (y < 0) y += span;
        y -= H * 0.2;
        const a = sa * (0.55 + 0.45 * Math.sin(t * s.sp + s.tw));
        ctx.globalAlpha = a;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(s.x, y, s.s, s.s);
      }
      ctx.globalAlpha = 1;
    }

    // 성운
    const na = smoothstep(1700, 2400, h);
    if (na > 0) {
      const ny = ((-camY * 0.02) % (H * 2)) - H * 0.3;
      this.nebula(ctx, W * 0.25, ny + H * 0.3, 160, `rgba(180,90,255,${0.22 * na})`);
      this.nebula(ctx, W * 0.8, ny + H * 0.75, 190, `rgba(60,160,255,${0.18 * na})`);
    }

    // 해
    const sunA = 1 - smoothstep(980, 1180, h);
    if (sunA > 0) {
      const k = smoothstep(0, 1050, h);
      const sx = W * 0.8;
      const sy = 80 + k * H * 0.55;
      const sc = mixHex('#fff4b8', '#ff8a50', smoothstep(450, 950, h));
      ctx.globalAlpha = sunA;
      const sg = ctx.createRadialGradient(sx, sy, 10, sx, sy, 90);
      sg.addColorStop(0, 'rgba(255,240,180,0.55)');
      sg.addColorStop(1, 'rgba(255,240,180,0)');
      ctx.fillStyle = sg;
      ctx.beginPath(); ctx.arc(sx, sy, 90, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = sc;
      ctx.beginPath(); ctx.arc(sx, sy, 30, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }

    // 지구 (우주에서 내려다본 모습)
    const ev = smoothstep(1250, 1600, h) * (1 - 0.65 * smoothstep(1900, 2900, h));
    if (ev > 0.001) this.earth(ctx, W, H, ev, t);

    // 장식
    const dTop = camY * DECOR_P;
    for (const d of this.decor) {
      const y = d.y - dTop;
      if (y < -150 || y > H + 150) continue;
      this.drawDecor(ctx, d, d.x, y, h, t);
    }

    // 지상 레이어
    this.ground(ctx, camY, W, H, groundH, t);
  }

  nebula(ctx, x, y, r, c) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, c);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  earth(ctx, W, H, ev, t) {
    const R = 560;
    const cx = W / 2;
    const cy = H + R - ev * 140;
    // 대기 글로우
    const glow = ctx.createRadialGradient(cx, cy, R - 10, cx, cy, R + 40);
    glow.addColorStop(0, 'rgba(120,200,255,0.75)');
    glow.addColorStop(1, 'rgba(120,200,255,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(cx, cy, R + 40, 0, Math.PI * 2); ctx.fill();

    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, R, 0, Math.PI * 2); ctx.clip();
    const og = ctx.createLinearGradient(0, cy - R, 0, cy - R + 160);
    og.addColorStop(0, '#5fb4ff');
    og.addColorStop(1, '#1f5fb8');
    ctx.fillStyle = og;
    ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
    // 대륙 (천천히 회전하는 느낌)
    const off = (t * 4) % 400;
    ctx.fillStyle = '#5dbb63';
    const blobs = [[-120, 30, 70, 26], [40, 18, 90, 30], [190, 40, 60, 22], [300, 25, 80, 26], [-260, 22, 75, 24]];
    for (const [bx, by, rx, ry] of blobs) {
      let x = ((bx + off + 400) % 800) - 400 + cx;
      ctx.beginPath(); ctx.ellipse(x, cy - R + by + 10, rx, ry, 0.2, 0, Math.PI * 2); ctx.fill();
    }
    // 구름
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    for (const [bx, by] of [[-60, 12], [110, 30], [250, 15], [-200, 35]]) {
      let x = ((bx + off * 1.4 + 400) % 800) - 400 + cx;
      ctx.beginPath(); ctx.ellipse(x, cy - R + by, 50, 7, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  drawDecor(ctx, d, x, y, h, t) {
    switch (d.kind) {
      case 'cloud': {
        const a = 0.75 * (1 - smoothstep(900, 1150, h));
        if (a <= 0) return;
        const c = mixHex('#ffffff', '#ffc4b5', smoothstep(600, 950, h));
        ctx.globalAlpha = a;
        ctx.fillStyle = c;
        const s = d.s;
        ctx.beginPath();
        ctx.ellipse(x, y, 46 * s, 14 * s, 0, 0, Math.PI * 2);
        ctx.ellipse(x - 18 * s, y - 8 * s, 20 * s, 16 * s, 0, 0, Math.PI * 2);
        ctx.ellipse(x + 12 * s, y - 12 * s, 24 * s, 19 * s, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        break;
      }
      case 'birds': {
        ctx.strokeStyle = 'rgba(40,50,80,0.7)';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        const dir = Math.sign(d.vx);
        for (let i = 0; i < 3; i++) {
          const bx = x - dir * i * 16;
          const by = y + (i % 2) * 10 + Math.sin(t * 2 + i) * 2;
          const f = Math.sin(d.t * 10 + i) * 4;
          ctx.beginPath();
          ctx.moveTo(bx - 7, by - f);
          ctx.quadraticCurveTo(bx - 3, by - 2, bx, by + 1);
          ctx.quadraticCurveTo(bx + 3, by - 2, bx + 7, by - f);
          ctx.stroke();
        }
        break;
      }
      case 'balloon': {
        const by = y + Math.sin(d.t * 1.2) * 4;
        const [c1, c2] = d.c;
        ctx.save();
        ctx.translate(x, by);
        ctx.scale(d.s, d.s);
        ctx.beginPath(); ctx.ellipse(0, 0, 22, 26, 0, 0, Math.PI * 2); ctx.fillStyle = c1; ctx.fill();
        ctx.save(); ctx.clip();
        ctx.fillStyle = c2;
        for (let i = -2; i <= 2; i += 2) { ctx.beginPath(); ctx.ellipse(i * 7, 0, 4, 28, 0, 0, Math.PI * 2); ctx.fill(); }
        ctx.restore();
        ctx.strokeStyle = 'rgba(60,40,30,0.7)'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(-12, 20); ctx.lineTo(-6, 36); ctx.moveTo(12, 20); ctx.lineTo(6, 36); ctx.stroke();
        ctx.fillStyle = '#9c6b3f'; ctx.fillRect(-7, 36, 14, 10);
        ctx.restore();
        break;
      }
      case 'plane': {
        const dir = Math.sign(d.vx);
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(dir, 1);
        // 비행운
        const tg = ctx.createLinearGradient(-160, 0, -16, 0);
        tg.addColorStop(0, 'rgba(255,255,255,0)');
        tg.addColorStop(1, 'rgba(255,255,255,0.7)');
        ctx.fillStyle = tg;
        ctx.fillRect(-160, -2, 144, 4);
        ctx.fillStyle = '#f4f6fb';
        ctx.beginPath(); ctx.ellipse(0, 0, 20, 5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#c9d3e6';
        ctx.beginPath(); ctx.moveTo(-4, 0); ctx.lineTo(-12, 12); ctx.lineTo(-6, 12); ctx.lineTo(6, 0); ctx.fill();
        ctx.beginPath(); ctx.moveTo(-14, -2); ctx.lineTo(-20, -11); ctx.lineTo(-16, -11); ctx.lineTo(-8, -2); ctx.fill();
        ctx.fillStyle = '#4a90e2';
        ctx.fillRect(4, -2, 10, 2);
        ctx.restore();
        break;
      }
      case 'streak': {
        const a = 0.35 * (1 - smoothstep(1350, 1500, h));
        if (a <= 0) return;
        ctx.globalAlpha = a;
        ctx.fillStyle = mixHex('#ffd0e0', '#b6a6ff', smoothstep(1000, 1350, h));
        ctx.beginPath(); ctx.ellipse(x, y, d.w / 2, 4, 0, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.ellipse(x + 30, y + 9, d.w / 3, 3, 0, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
        break;
      }
      case 'twinkle': {
        const a = smoothstep(1250, 1500, h) * (0.5 + 0.5 * Math.sin(d.t * 3));
        const s = 5 * d.s;
        ctx.globalAlpha = a;
        ctx.fillStyle = '#fff8d0';
        ctx.beginPath();
        ctx.moveTo(x, y - s * 2); ctx.quadraticCurveTo(x, y, x + s * 2, y);
        ctx.quadraticCurveTo(x, y, x, y + s * 2); ctx.quadraticCurveTo(x, y, x - s * 2, y);
        ctx.quadraticCurveTo(x, y, x, y - s * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
        break;
      }
      case 'asteroid': {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(d.t * 0.3);
        const r = 14 * d.s;
        ctx.fillStyle = '#7b7f94';
        ctx.beginPath();
        d.pts.forEach((p, i) => {
          const ang = (i / d.pts.length) * Math.PI * 2;
          const px = Math.cos(ang) * r * p, py = Math.sin(ang) * r * p;
          i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
        });
        ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#5d6176';
        ctx.beginPath(); ctx.arc(-3, -2, r * 0.25, 0, Math.PI * 2); ctx.arc(5, 4, r * 0.18, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        break;
      }
      case 'satellite': {
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.sin(d.t * 0.5) * 0.4);
        ctx.fillStyle = '#3b6fd1';
        ctx.fillRect(-30, -6, 18, 12); ctx.fillRect(12, -6, 18, 12);
        ctx.strokeStyle = '#a8c4ff'; ctx.lineWidth = 1;
        ctx.strokeRect(-30, -6, 18, 12); ctx.strokeRect(12, -6, 18, 12);
        ctx.fillStyle = '#d9dde8'; ctx.fillRect(-12, -2, 24, 4);
        ctx.fillStyle = '#f2c14e'; ctx.fillRect(-7, -8, 14, 16);
        ctx.fillStyle = '#ff5a5a'; ctx.globalAlpha = 0.5 + 0.5 * Math.sin(d.t * 6);
        ctx.beginPath(); ctx.arc(0, -11, 2, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        break;
      }
      case 'planet': {
        const [c1, c2] = d.c;
        const r = d.r;
        const pg = ctx.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r);
        pg.addColorStop(0, c1); pg.addColorStop(1, c2);
        if (d.ring) {
          ctx.strokeStyle = 'rgba(255,230,200,0.6)'; ctx.lineWidth = 4;
          ctx.beginPath(); ctx.ellipse(x, y, r * 1.7, r * 0.45, -0.3, Math.PI, Math.PI * 2); ctx.stroke();
        }
        ctx.fillStyle = pg;
        ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
        if (d.ring) {
          ctx.beginPath(); ctx.ellipse(x, y, r * 1.7, r * 0.45, -0.3, 0, Math.PI); ctx.stroke();
        }
        break;
      }
      case 'comet': {
        const tg = ctx.createLinearGradient(x, y, x + 90, y - 30);
        tg.addColorStop(0, 'rgba(200,240,255,0.9)');
        tg.addColorStop(1, 'rgba(200,240,255,0)');
        ctx.strokeStyle = tg; ctx.lineWidth = 4; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 90, y - 30); ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
        break;
      }
    }
  }

  ground(ctx, camY, W, H, groundH, t) {
    const gY = -camY;          // 지면의 스크린 y
    const g0 = H - groundH;    // 시작 시 지면 위치
    const layer = (p) => g0 + (gY - g0) * p;

    // 먼 산
    const my = layer(0.3);
    if (my - 160 < H) {
      ctx.fillStyle = '#a9c8e8';
      for (const m of this.mountains) {
        ctx.beginPath(); ctx.moveTo(m.x - m.w, my + 1); ctx.lineTo(m.x, my - m.h); ctx.lineTo(m.x + m.w, my + 1); ctx.fill();
      }
      ctx.fillRect(0, my, W, Math.max(0, H - my));
      ctx.fillStyle = '#f4f9ff';
      for (const m of this.mountains) {
        const k = 0.26;
        ctx.beginPath();
        ctx.moveTo(m.x, my - m.h);
        ctx.lineTo(m.x - m.w * k, my - m.h * (1 - k));
        ctx.lineTo(m.x - m.w * k * 0.4, my - m.h * (1 - k * 0.7));
        ctx.lineTo(m.x, my - m.h * (1 - k));
        ctx.lineTo(m.x + m.w * k * 0.5, my - m.h * (1 - k * 0.6));
        ctx.lineTo(m.x + m.w * k, my - m.h * (1 - k));
        ctx.fill();
      }
    }

    // 언덕
    const hy = layer(0.55);
    if (hy - 80 < H) {
      ctx.fillStyle = '#9ad883';
      for (const hl of this.hills) { ctx.beginPath(); ctx.arc(hl.x, hy + hl.r * 0.55, hl.r, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillRect(0, hy, W, Math.max(0, H - hy));
    }
    const hy2 = layer(0.72);
    if (hy2 - 60 < H) {
      ctx.fillStyle = '#80c86b';
      for (const hl of this.hills2) { ctx.beginPath(); ctx.arc(hl.x, hy2 + hl.r * 0.6, hl.r, 0, Math.PI * 2); ctx.fill(); }
      ctx.fillRect(0, hy2 + 10, W, Math.max(0, H - hy2));
    }

    // 마을
    const ty = layer(0.86) + 8;
    if (ty - 70 < H) {
      for (const o of this.town) {
        if (o.kind === 'house') this.house(ctx, o, ty);
        else this.tree(ctx, o, ty, t);
      }
      ctx.fillStyle = '#6dbb57';
      ctx.fillRect(0, ty, W, Math.max(0, H - ty));
    }

    // 지면 (민우가 서는 곳)
    if (gY - 20 < H) {
      // 울타리
      ctx.fillStyle = '#fffaf0';
      ctx.strokeStyle = '#d8c7a8';
      ctx.lineWidth = 1;
      for (let x = 250; x < W - 6; x += 16) {
        ctx.beginPath(); ctx.moveTo(x, gY + 2); ctx.lineTo(x, gY - 20); ctx.lineTo(x + 4, gY - 25); ctx.lineTo(x + 8, gY - 20); ctx.lineTo(x + 8, gY + 2); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      ctx.fillRect(246, gY - 16, W - 250, 4);
      ctx.fillRect(246, gY - 8, W - 250, 4);

      // 흙
      ctx.fillStyle = '#b5814f';
      ctx.fillRect(0, gY + 10, W, Math.max(0, H - gY));
      ctx.fillStyle = '#9c6b3f';
      for (const p of this.pebbles) { ctx.beginPath(); ctx.ellipse(p.x, gY + 10 + p.y, p.r * 1.4, p.r, 0, 0, Math.PI * 2); ctx.fill(); }
      // 잔디
      ctx.fillStyle = '#5db544';
      ctx.fillRect(0, gY - 2, W, 14);
      for (let x = 0; x <= W; x += 12) { ctx.beginPath(); ctx.arc(x, gY + 12, 7, 0, Math.PI); ctx.fill(); }
      ctx.fillStyle = '#74cc59';
      for (let x = 6; x <= W; x += 12) { ctx.beginPath(); ctx.arc(x, gY - 1, 5, Math.PI, 0); ctx.fill(); }
      // 꽃
      for (const f of this.flowers) {
        ctx.fillStyle = '#3f8f2f';
        ctx.fillRect(f.x - 0.5, gY - 8, 1, 6);
        ctx.fillStyle = f.c;
        ctx.beginPath(); ctx.arc(f.x, gY - 9, 2.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#ffcf33';
        ctx.beginPath(); ctx.arc(f.x, gY - 9, 1, 0, Math.PI * 2); ctx.fill();
      }
    }
  }

  house(ctx, o, by) {
    const { x, w, h, c } = o;
    ctx.fillStyle = c[0];
    ctx.fillRect(x, by - h, w, h);
    ctx.fillStyle = c[1];
    ctx.beginPath(); ctx.moveTo(x - 4, by - h + 1); ctx.lineTo(x + w / 2, by - h - 16); ctx.lineTo(x + w + 4, by - h + 1); ctx.fill();
    ctx.fillStyle = '#8ecae6';
    ctx.fillRect(x + 5, by - h + 6, 9, 8);
    ctx.fillStyle = '#7a5040';
    ctx.fillRect(x + w - 14, by - 15, 9, 15);
  }

  tree(ctx, o, by, t) {
    const s = o.s;
    ctx.fillStyle = '#8b5a3c';
    ctx.fillRect(o.x - 2.5 * s, by - 14 * s, 5 * s, 14 * s);
    ctx.fillStyle = '#4fa84a';
    const sway = Math.sin(t * 1.5 + o.x) * 1;
    ctx.beginPath();
    ctx.arc(o.x + sway, by - 24 * s, 12 * s, 0, Math.PI * 2);
    ctx.arc(o.x - 7 * s + sway, by - 17 * s, 8 * s, 0, Math.PI * 2);
    ctx.arc(o.x + 7 * s + sway, by - 17 * s, 8 * s, 0, Math.PI * 2);
    ctx.fill();
  }
}
