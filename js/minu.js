// 민우 캐릭터 스프라이트
// assets/minu/ 폴더에 아래 파일명으로 PNG를 넣으면 자동으로 사용된다.
// 파일이 없으면 임시(플레이스홀더) 캐릭터를 그린다.
//
//   idle.png  - 서 있을 때
//   jump.png  - 올라갈 때
//   fall.png  - 떨어질 때
//
// 스프라이트는 "오른쪽을 바라보는" 그림으로, 발이 이미지 맨 아래에 닿도록 그려주면 된다.

export const MINU_SPRITE = {
  basePath: 'assets/minu/',
  frames: { idle: 'idle.png', jump: 'jump.png', fall: 'fall.png' },
  height: 58,       // 화면에 그릴 높이(px, 게임 좌표). 너비는 원본 비율로 자동 계산
  offsetY: 0,       // 이미지 아래 여백이 있으면 그만큼 양수로
  facesRight: true, // 원본이 왼쪽을 보고 있다면 false
};

// 얼굴 사진만 교체하는 모드: 몸/팔/다리는 그대로 그리고 머리 자리에 사진 얼굴을 넣는다.
// 원본 사진에서 얼굴 타원 영역 (원본 픽셀 기준). rot = 얼굴 기울기(라디안), 똑바로 세워서 잘라냄
export const MINU_FACES = {
  basePath: 'assets/minu/faces/',
  frames: {
    idle: { file: 'idle.jpg', cx: 312, cy: 350, rx: 232, ry: 280, rot: 0 },
    jump: { file: 'jump.jpg', cx: 352, cy: 400, rx: 300, ry: 345, rot: 0 },
    fall: { file: 'fall.jpg', cx: 385, cy: 500, rx: 330, ry: 430, rot: 0.32 },
  },
};

const FACE_RX = 32; // 사진 얼굴의 가로 반지름(게임 px). 키우면 얼굴이 커짐

const images = {};
const faces = {};

function loadImg(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// 사진에서 얼굴 타원을 잘라 가장자리를 부드럽게 만든 캔버스
function cutFace(img, f) {
  const size = 256;
  const cv = document.createElement('canvas');
  cv.width = size;
  cv.height = Math.round(size * f.ry / f.rx);
  const g = cv.getContext('2d');
  const k = cv.width / (f.rx * 2);
  g.translate(cv.width / 2, cv.height / 2);
  g.scale(k, k);
  g.rotate(-f.rot);
  g.drawImage(img, -f.cx, -f.cy);
  g.setTransform(1, 0, 0, 1, 0, 0);
  // 부드러운 타원 마스크
  g.globalCompositeOperation = 'destination-in';
  g.save();
  g.translate(cv.width / 2, cv.height / 2);
  g.scale(1, cv.height / cv.width);
  const r = cv.width / 2;
  const grad = g.createRadialGradient(0, 0, r * 0.86, 0, 0, r);
  grad.addColorStop(0, 'rgba(0,0,0,1)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.beginPath(); g.arc(0, 0, r, 0, Math.PI * 2); g.fill();
  g.restore();
  return cv;
}

export function loadMinu() {
  const jobs = Object.entries(MINU_SPRITE.frames).map(async ([key, file]) => {
    const img = await loadImg(MINU_SPRITE.basePath + file);
    if (img) images[key] = img;
  });
  const faceJobs = Object.entries(MINU_FACES.frames).map(async ([key, f]) => {
    const img = await loadImg(MINU_FACES.basePath + f.file);
    if (img) faces[key] = cutFace(img, f);
  });
  return Promise.all([...jobs, ...faceJobs]);
}

// (x, y) = 발 위치(가운데 아래)
// opts.face: 얼굴 사진 키(idle/jump/fall), opts.red: 0~1 빨개지는 정도
export function drawMinu(ctx, x, y, state, facing, t, sx = 1, sy = 1, opts = {}) {
  const img = images[state] || images.idle;
  ctx.save();
  ctx.translate(x, y);
  const flip = (facing < 0) === MINU_SPRITE.facesRight;
  ctx.scale(flip ? -sx : sx, sy);
  if (img) {
    const h = MINU_SPRITE.height;
    const w = h * (img.width / img.height);
    ctx.drawImage(img, -w / 2, -h + MINU_SPRITE.offsetY, w, h);
  } else {
    const fk = opts.face || state;
    drawPlaceholder(ctx, state, t, faces[fk] || faces.idle, opts.red || 0, opts.fat || 0);
  }
  ctx.restore();
}

function ell(ctx, x, y, rx, ry, rot = 0) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
}

// 임시 민우 (동글동글한 아이). 원점 = 발, 오른쪽을 바라봄
// 얼굴에 빨간색 입히기 (투명한 가장자리는 유지)
let tintCv = null;
function tinted(face, red) {
  if (!tintCv) tintCv = document.createElement('canvas');
  tintCv.width = face.width; tintCv.height = face.height;
  const g = tintCv.getContext('2d');
  g.clearRect(0, 0, face.width, face.height);
  g.globalCompositeOperation = 'source-over';
  g.drawImage(face, 0, 0);
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = `rgba(255,20,20,${red})`;
  g.fillRect(0, 0, face.width, face.height);
  g.globalCompositeOperation = 'source-over';
  return tintCv;
}

function drawPlaceholder(ctx, state, t, face, red = 0, fat = 0) {
  const ax = fat * 9; // 뚱뚱해지면 팔/다리가 바깥으로
  const line = '#5a3b2e';
  ctx.lineWidth = 2.4;
  ctx.strokeStyle = line;
  const bob = state === 'idle' ? Math.sin(t * 4) * 1.2 : 0;
  const by = -27 + bob;

  // 발
  ctx.fillStyle = '#6d8fe0';
  const lx = ax * 0.5;
  if (state === 'idle') { ell(ctx, -8 - lx, -4, 7, 4.5); ctx.fill(); ctx.stroke(); ell(ctx, 9 + lx, -4, 7, 4.5); ctx.fill(); ctx.stroke(); }
  else if (state === 'jump') { ell(ctx, -6 - lx, -3, 6, 4.5, 0.5); ctx.fill(); ctx.stroke(); ell(ctx, 8 + lx, -6, 6, 4.5, -0.4); ctx.fill(); ctx.stroke(); }
  else { ell(ctx, -10 - lx, -6, 6, 4.5, -0.6); ctx.fill(); ctx.stroke(); ell(ctx, 11 + lx, -3, 6, 4.5, 0.6); ctx.fill(); ctx.stroke(); }

  // 팔
  ctx.fillStyle = '#ffe0c2';
  if (state === 'jump') {
    ell(ctx, -18 - ax, by - 14, 5, 8, -0.5); ctx.fill(); ctx.stroke();
    ell(ctx, 20 + ax, by - 14, 5, 8, 0.5); ctx.fill(); ctx.stroke();
  } else if (state === 'fall') {
    const w = Math.sin(t * 20) * 0.3;
    ell(ctx, -21 - ax, by - 4, 5, 8, -1.1 + w); ctx.fill(); ctx.stroke();
    ell(ctx, 22 + ax, by - 4, 5, 8, 1.1 - w); ctx.fill(); ctx.stroke();
  } else {
    ell(ctx, -19 - ax, by + 8, 5, 7, 0.3); ctx.fill(); ctx.stroke();
    ell(ctx, 20 + ax, by + 8, 5, 7, -0.3); ctx.fill(); ctx.stroke();
  }

  // 몸 (옷)
  ctx.fillStyle = '#ffd166';
  if (face) {
    ell(ctx, 1, by + 12 - fat * 2, 16 + fat * 11, 12 + fat * 5); ctx.fill(); ctx.stroke();
    if (fat > 0.05) { // 배꼽 + 볼록한 배 하이라이트
      ctx.fillStyle = `rgba(255,255,255,${0.45 * fat})`;
      ell(ctx, -7, by + 6, 6 * fat, 3.5 * fat, -0.4); ctx.fill();
      ctx.fillStyle = `rgba(90,59,46,${fat})`;
      ell(ctx, 1, by + 15, 1.6, 2.2); ctx.fill();
    }
  }
  else { ell(ctx, 1, by + 14, 15, 10); ctx.fill(); ctx.stroke(); }

  // 사진 얼굴 모드
  if (face) {
    const hrx = FACE_RX;
    const hry = hrx * face.height / face.width;
    const hx = 1, hy = by + 10 - hry; // 얼굴 아래쪽이 몸 위에 살짝 겹치게
    ctx.drawImage(red > 0.01 ? tinted(face, red) : face, hx - hrx, hy - hry, hrx * 2, hry * 2);
    // 큰 얼굴에 가려지지 않게 점프 때 손은 얼굴 옆에 다시 그림
    if (state === 'jump') {
      ctx.fillStyle = '#ffe0c2';
      ctx.lineWidth = 2.4;
      ell(ctx, -hrx - 2 - ax * 0.5, hy + 4, 5, 8, -0.4); ctx.fill(); ctx.stroke();
      ell(ctx, hrx + 4 + ax * 0.5, hy + 4, 5, 8, 0.4); ctx.fill(); ctx.stroke();
    }
    return;
  }

  // 얼굴
  ctx.fillStyle = '#ffe0c2';
  ell(ctx, 1, by, 21, 19); ctx.fill();

  // 머리카락
  ctx.save();
  ell(ctx, 1, by, 21, 19); ctx.clip();
  ctx.fillStyle = '#4a2f24';
  ell(ctx, -1, by - 15, 26, 12); ctx.fill();
  ctx.beginPath(); ctx.moveTo(-20, by - 6); ctx.lineTo(-8, by - 12); ctx.lineTo(2, by - 6); ctx.lineTo(10, by - 12); ctx.lineTo(24, by - 4); ctx.lineTo(24, by - 20); ctx.lineTo(-20, by - 20); ctx.fill();
  ctx.restore();
  ell(ctx, 1, by, 21, 19); ctx.stroke();
  // 삐죽 머리
  ctx.fillStyle = '#4a2f24';
  ctx.beginPath(); ctx.moveTo(-2, by - 17); ctx.quadraticCurveTo(2, by - 30, 10, by - 27); ctx.quadraticCurveTo(5, by - 24, 6, by - 18); ctx.closePath(); ctx.fill(); ctx.stroke();

  // 눈
  ctx.fillStyle = '#2a1a14';
  if (state === 'fall') {
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-5, by - 1); ctx.lineTo(-1, by + 2); ctx.lineTo(-5, by + 5);
    ctx.moveTo(14, by - 1); ctx.lineTo(10, by + 2); ctx.lineTo(14, by + 5);
    ctx.stroke();
  } else if (state === 'jump') {
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(-3, by + 3, 3.4, Math.PI * 1.1, Math.PI * 1.9);
    ctx.moveTo(15.4, by + 3);
    ctx.arc(12, by + 3, 3.4, Math.PI * 1.1, Math.PI * 1.9);
    ctx.stroke();
  } else {
    const blink = (t % 3.2) < 0.12;
    if (blink) { ctx.fillRect(-6, by + 1, 6, 1.6); ctx.fillRect(9, by + 1, 6, 1.6); }
    else {
      ell(ctx, -3, by + 1, 2.6, 3.6); ctx.fill();
      ell(ctx, 12, by + 1, 2.6, 3.6); ctx.fill();
      ctx.fillStyle = '#fff';
      ell(ctx, -2.2, by - 0.4, 1, 1.2); ctx.fill();
      ell(ctx, 12.8, by - 0.4, 1, 1.2); ctx.fill();
    }
  }

  // 볼터치
  ctx.fillStyle = 'rgba(255,130,150,0.55)';
  ell(ctx, -10, by + 8, 4, 2.6); ctx.fill();
  ell(ctx, 18, by + 8, 4, 2.6); ctx.fill();

  // 입
  ctx.lineWidth = 2;
  ctx.strokeStyle = line;
  if (state === 'jump') {
    ctx.fillStyle = '#c0392b';
    ctx.beginPath(); ctx.moveTo(1, by + 8); ctx.quadraticCurveTo(5, by + 15, 10, by + 8); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (state === 'fall') {
    ctx.fillStyle = '#c0392b';
    ell(ctx, 5, by + 11, 2.6, 3.2); ctx.fill(); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(5, by + 8, 3.2, 0.2, Math.PI - 0.2); ctx.stroke();
  }
}
