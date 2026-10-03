// 一本会动的速写本:铅笔画出灰窗口 → 两滴水彩换肤 → 轮廓游成一条挂价签的鱼。
// 每帧只由帧号决定:无实时计时、无 Math.random,随机性全部来自整数哈希。
export const W = 1920;
export const H = 1080;
export const FPS = 30;
const TAIL = 0.8; // 最后一条字幕后的收束(秒)
const SUB = 4; // 运动模糊子帧数(快门 0.5 帧)
const FONT = '"LXGW WenKai"';

const C = {
  paper: '#F3ECDF',
  ink: '#2A2622',
  graphite: '#5D5A55',
  violet: '#5B4FD0',
  violetDeep: '#3F33A8',
  coral: '#F06A4A',
  cream: '#FFF7EA',
};

// ---------- 数学 ----------
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, u) => a + (b - a) * u;
const R = (t, a, b) => clamp((t - a) / (b - a));
const eo3 = (p) => 1 - Math.pow(1 - clamp(p), 3);
const eo4 = (p) => 1 - Math.pow(1 - clamp(p), 4);
const ei3 = (p) => Math.pow(clamp(p), 3);
const eio = (p) => {
  p = clamp(p);
  return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
};
const backOut = (p, s = 1.70158) => {
  p = clamp(p) - 1;
  return 1 + (s + 1) * p * p * p + s * p * p;
};
// 快起步 + 约 4% 超调 + 回落
const springy = (p) => (p <= 0 ? 0 : p >= 1 ? 1 : 1 - Math.exp(-6 * p) * Math.cos(5 * p));
const TAU = Math.PI * 2;

function hash3(a, b, c) {
  let h = Math.imul(a | 0, 0x27d4eb2d) ^ Math.imul((b | 0) + 0x3c6ef372, 0x165667b1) ^ Math.imul((c | 0) + 0x5bd1e995, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function vnoise(x, s, k) {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  return lerp(hash3(i, s, k), hash3(i + 1, s, k), u);
}
function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${clamp(a)})`;
}

// ---------- 几何 ----------
function densify(pts, step = 6) {
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 1; k <= n; k++) out.push([lerp(ax, bx, k / n), lerp(ay, by, k / n)]);
  }
  return out;
}
function catmull(ctrl, closed, steps = 14) {
  const n = ctrl.length;
  const get = (i) => (closed ? ctrl[((i % n) + n) % n] : ctrl[clamp(i, 0, n - 1)]);
  const out = [];
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    for (let s = 0; s < steps; s++) {
      const u = s / steps, u2 = u * u, u3 = u2 * u;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (-a + 3 * b - 3 * c + d) * u3);
      out.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(closed ? [...ctrl[0]] : [...ctrl[n - 1]]);
  return out;
}
function cumLen(pts) {
  const L = new Float64Array(pts.length);
  for (let i = 1; i < pts.length; i++) L[i] = L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return L;
}
function pointAt(pts, L, p) {
  const s = L[L.length - 1] * clamp(p);
  let i = 1;
  while (i < L.length - 1 && L[i] < s) i++;
  const u = (s - L[i - 1]) / (L[i] - L[i - 1] || 1);
  return [lerp(pts[i - 1][0], pts[i][0], u), lerp(pts[i - 1][1], pts[i][1], u)];
}
function resampleClosed(pts, N) {
  const loop = [...pts, pts[0]];
  const L = cumLen(loop);
  const out = [];
  for (let k = 0; k < N; k++) out.push(pointAt(loop, L, k / N));
  return out;
}
function arc(cx, cy, r, a0, a1, step = 5) {
  const n = Math.max(2, Math.ceil((Math.abs(a1 - a0) * r) / step));
  const out = [];
  for (let k = 0; k <= n; k++) {
    const a = lerp(a0, a1, k / n);
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
}
// 顺时针(屏幕坐标),从左上角圆角之后开始
function roundedRect(x, y, w, h, r) {
  const P = [];
  const push = (a) => a.forEach((p) => P.push(p));
  push(densify([[x + r, y], [x + w - r, y]], 5));
  push(arc(x + w - r, y + r, r, -Math.PI / 2, 0));
  push(densify([[x + w, y + r], [x + w, y + h - r]], 5));
  push(arc(x + w - r, y + h - r, r, 0, Math.PI / 2));
  push(densify([[x + w - r, y + h], [x + r, y + h]], 5));
  push(arc(x + r, y + h - r, r, Math.PI / 2, Math.PI));
  push(densify([[x, y + h - r], [x, y + r]], 5));
  push(arc(x + r, y + r, r, Math.PI, Math.PI * 1.5));
  return P;
}
function quad(a, c, b, n = 40) {
  const out = [];
  for (let k = 0; k <= n; k++) {
    const u = k / n;
    out.push([(1 - u) * (1 - u) * a[0] + 2 * (1 - u) * u * c[0] + u * u * b[0], (1 - u) * (1 - u) * a[1] + 2 * (1 - u) * u * c[1] + u * u * b[1]]);
  }
  return out;
}

// ---------- 画笔 ----------
// 手绘线:沿弧长的低频噪声抖动,boil 每 2 帧换一次;两端收尖、粗细起伏;可只画到进度 p。
function line(g, pts, o) {
  const p = o.p ?? 1;
  if (p <= 0 || pts.length < 2) return;
  const w = o.w ?? 3, amp = o.amp ?? 1.3, seed = o.seed ?? 1, boil = o.boil ?? 0;
  const taper = o.taper ?? true;
  const L = o.L || cumLen(pts);
  const end = L[L.length - 1] * clamp(p);
  g.save();
  g.strokeStyle = o.color;
  g.globalAlpha *= o.alpha ?? 1;
  if (o.op) g.globalCompositeOperation = o.op;
  g.lineCap = 'round';
  let px = 0, py = 0, ps = 0;
  for (let i = 0; i < pts.length; i++) {
    let s = L[i], x = pts[i][0], y = pts[i][1];
    if (s > end) {
      const u = (end - L[i - 1]) / (s - L[i - 1] || 1);
      x = lerp(pts[i - 1][0], x, u);
      y = lerp(pts[i - 1][1], y, u);
      s = end;
    }
    x += (vnoise(s / 55 + seed * 3.1, seed, boil) - 0.5) * 2 * amp;
    y += (vnoise(s / 55 + seed * 5.7, seed + 17, boil) - 0.5) * 2 * amp;
    if (i > 0) {
      const sm = (ps + s) / 2;
      const tp = taper ? Math.min(1, 0.3 + Math.min(sm, end - sm) / (o.taperLen ?? 22)) : 1;
      g.lineWidth = w * tp * (0.8 + 0.4 * vnoise(sm / 38, seed + 3, 0));
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(x, y);
      g.stroke();
    }
    px = x; py = y; ps = s;
    if (s >= end) break;
  }
  g.restore();
  if (o.ghost) line(g, pts, { ...o, L, seed: seed + 101, w: w * 0.45, alpha: (o.alpha ?? 1) * 0.35, amp: amp * 1.8, ghost: false });
}
function polyPath(g, pts) {
  g.beginPath();
  g.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
  g.closePath();
}
function blobPath(g, cx, cy, r, seed) {
  const ph = [1, 2, 3, 4].map((k) => hash3(seed, k, 9) * TAU);
  const N = 96;
  g.beginPath();
  for (let k = 0; k <= N; k++) {
    const a = (k / N) * TAU;
    const rr = r * (1 + 0.09 * Math.sin(3 * a + ph[0]) + 0.06 * Math.sin(5 * a + ph[1]) + 0.035 * Math.sin(11 * a + ph[2]) + 0.02 * Math.sin(19 * a + ph[3]));
    const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
    if (k === 0) g.moveTo(x, y);
    else g.lineTo(x, y);
  }
  g.closePath();
}
// 水彩一块:中心略淡、边缘颜料淤积
function wash(g, cx, cy, r, col, alpha, seed, op = 'multiply') {
  if (r <= 1 || alpha <= 0) return;
  g.save();
  g.globalCompositeOperation = op;
  const grd = g.createRadialGradient(cx, cy, 0, cx, cy, r * 1.12);
  grd.addColorStop(0, rgba(col, alpha * 0.74));
  grd.addColorStop(0.78, rgba(col, alpha * 0.9));
  grd.addColorStop(1, rgba(col, alpha));
  blobPath(g, cx, cy, r, seed);
  g.fillStyle = grd;
  g.fill();
  g.lineWidth = Math.min(12, r * 0.05);
  g.strokeStyle = rgba(col, alpha * 0.4);
  g.stroke();
  g.restore();
}

// ---------- 资产(局部坐标) ----------
const WIN_C = [1300, 505]; // 窗口中心(世界坐标)
const N_MORPH = 260;
const RECT_TL = roundedRect(-400, -270, 800, 540, 30);
const RECT_L = cumLen(RECT_TL);
const half = Math.floor(RECT_TL.length / 2);
const RECT_S1 = RECT_TL.slice(0, half + 3);
const RECT_S2 = RECT_TL.slice(half - 1).concat([RECT_TL[0], RECT_TL[1], RECT_TL[2]]);
// 变形用:从右侧中点开始顺时针
const RECT_M = (() => {
  let best = 0, bd = 1e9;
  RECT_TL.forEach((p, i) => {
    const d = Math.hypot(p[0] - 400, p[1]);
    if (d < bd) { bd = d; best = i; }
  });
  return resampleClosed(RECT_TL.slice(best).concat(RECT_TL.slice(0, best)), N_MORPH);
})();
// 鱼:鼻尖朝右,从鼻尖开始顺时针(先腹后背)
const FISH_CTRL = [
  [285, 4], [252, 62], [160, 122], [30, 146], [-100, 118], [-185, 58], [-222, 22],
  [-318, 118], [-336, 96], [-292, 4], [-336, -92], [-318, -118],
  [-222, -24], [-185, -62], [-96, -128], [32, -156], [165, -124], [252, -62],
];
const FISH_M = resampleClosed(catmull(FISH_CTRL, true, 16), N_MORPH);

const CODE = [
  { y: -128, x: -310, len: 380 },
  { y: -64, x: -270, len: 300 },
  { y: 0, x: -270, len: 470 },
  { y: 64, x: -230, len: 250 },
  { y: 128, x: -270, len: 360 },
  { y: 192, x: -310, len: 190 },
].map((c, i) => {
  const pts = densify([[c.x, c.y], [c.x + c.len, c.y + (hash3(i, 2, 2) - 0.5) * 6]], 6);
  // 换肤后的分词:奶白为主,珊瑚点缀
  const toks = [];
  let x = c.x;
  let k = 0;
  while (x < c.x + c.len - 10) {
    const l = Math.min(c.x + c.len - x, 50 + hash3(i, k, 5) * 130);
    toks.push({ x0: x, x1: x + l, col: hash3(i, k, 6) < 0.3 ? C.coral : C.cream });
    x += l + 22;
    k++;
  }
  return { ...c, pts, toks };
});
const CHEVRON = densify([[-366, -144], [-346, -128], [-366, -112]], 4);
const TITLE_LINE = densify([[-398, -198], [398, -198]], 6);
const DOTS = [0, 1, 2].map((i) => [-352 + i * 40, -234]);
const DOT_PTS = DOTS.map(([x, y]) => arc(x, y, 11, -Math.PI / 2, Math.PI * 1.55, 3));
// 灰色排线:窗口变"闷"
const HATCH = (() => {
  const out = [];
  for (let c = -760; c < 760; c += 26) {
    // 直线 x + 0.7y = c,截在 x∈[-385,385], y∈[-185,255]
    const seg = [];
    for (const y of [-185, 255]) seg.push([c - 0.7 * y, y]);
    let [[x0, y0], [x1, y1]] = seg;
    const cut = (xa, ya, xb, yb, X) => [X, ya + ((yb - ya) * (X - xa)) / (xb - xa)];
    if (x0 > 385) [x0, y0] = cut(x0, y0, x1, y1, 385);
    if (x1 < -385) [x1, y1] = cut(x0, y0, x1, y1, -385);
    if (x0 < -385 || x1 > 385 || y0 >= y1) continue;
    out.push(densify([[x0, y0], [x1, y1]], 8));
  }
  return out;
})();
const BLOOMS = [
  { x: -150, y: -60, rMax: 860, col: C.violet, alpha: 0.86, seed: 11, ti: 2.2, op: 'multiply' },
  { x: 190, y: 92, rMax: 300, col: C.coral, alpha: 0.88, seed: 23, ti: 2.32, op: 'source-over' },
];
const DROPS = [
  { x: -150, y: -60, col: C.violet, ts: 2.02, ti: 2.2 },
  { x: 190, y: 92, col: C.coral, ts: 2.12, ti: 2.32 },
];
const SPARKS = [
  { x: -455, y: -310, t: 2.62, s: 1 },
  { x: 452, y: -300, t: 2.7, s: 0.8 },
  { x: 470, y: 300, t: 2.78, s: 1.15 },
];
// 鱼的细节
const SCALES = (() => {
  const out = [];
  [-48, 4, 56].forEach((y, row) => {
    for (let x = -150 + (row % 2) * 26; x <= 70; x += 54) out.push({ x, y, k: out.length });
  });
  return out.map((s) => ({ ...s, pts: arc(s.x, s.y, 22, Math.PI * 0.55, Math.PI * 1.45, 3) }));
})();
const GILL = quad([108, -88], [64, 0], [108, 88], 30);
const MOUTH = quad([248, 22], [262, 30], [280, 18], 10);
const FIN = catmull([[60, 64], [8, 122], [-16, 104], [30, 62]], false, 10);
const TAG_SHAPE = [[0, -14], [66, 28], [66, 176], [-66, 176], [-66, 28]];
const TAG_PTS = densify([...TAG_SHAPE, TAG_SHAPE[0], TAG_SHAPE[1]], 5);

// ---------- 文字 ----------
const RUNS = [
  { cue: 0, x: 140, y: 330, parts: [{ s: '1分钟', size: 230, w: 700, col: C.ink }], t0: -0.1, dt: 0.12 },
  { cue: 0, x: 150, y: 488, parts: [{ s: '教你把', size: 84, w: 400, col: C.ink }, { s: 'Codex', size: 136, w: 700, col: C.violetDeep, dx: 14 }], t0: 0.5, dt: 0.075 },
  { cue: 0, x: 150, y: 645, parts: [{ s: '从这样', size: 100, w: 400, col: C.ink }], t0: 1.4, dt: 0.12 },
  { cue: 0, x: 140, y: 852, parts: [{ s: '变成这样', size: 156, w: 700, col: C.violetDeep }], t0: 2.16, dt: 0.085 },
  { cue: 1, x: 850, y: 300, parts: [{ s: '现在已经有人把这个东西', size: 70, w: 400, col: C.ink }], t0: 3.36, dt: 0.042 },
  { cue: 1, x: 850, y: 485, parts: [{ s: '放在', size: 124, w: 400, col: C.ink }, { s: '闲鱼', size: 124, w: 700, col: C.coral }, { s: '上', size: 124, w: 400, col: C.ink }], t0: 3.86, dt: 0.07 },
  { cue: 1, x: 850, y: 862, parts: [{ s: '卖了', size: 300, w: 700, col: C.ink }], t0: 4.3, dt: 0.05, stamp: true },
];
const ARROW = quad([486, 612], [660, 500], [880, 468], 50);
const ARROW_HEAD = (() => {
  const [x, y] = ARROW[ARROW.length - 1];
  const [px, py] = ARROW[ARROW.length - 6];
  const a = Math.atan2(y - py, x - px);
  return [
    densify([[x - Math.cos(a - 0.55) * 46, y - Math.sin(a - 0.55) * 46], [x, y]], 4),
    densify([[x, y], [x - Math.cos(a + 0.55) * 46, y - Math.sin(a + 0.55) * 46]], 4),
  ];
})();
const SELL_DOTS = [[620, 640, 9], [700, 700, 5], [-40, 760, 7], [660, 590, 4], [-20, 610, 5], [560, 900, 6]];
const UNDERLINE = catmull([[846, 908], [1000, 896], [1180, 904], [1330, 892], [1462, 900]], false, 16);

// ---------- 铅笔要跟随的笔画(世界坐标) ----------
const toW = (pts) => pts.map(([x, y]) => [x + WIN_C[0], y + WIN_C[1]]);
const STROKES = [
  { id: 's1', pts: RECT_S1, obj: true, t0: 0.0, t1: 0.45, p0: 0.12, ease: eo3 },
  { id: 's2', pts: RECT_S2, obj: true, t0: 0.43, t1: 0.8, p0: 0, ease: eio },
  { id: 'title', pts: TITLE_LINE, obj: true, t0: 0.8, t1: 0.95, p0: 0, ease: eo3 },
  ...DOT_PTS.map((pts, i) => ({ id: 'dot' + i, pts, obj: true, t0: 0.96 + i * 0.055, t1: 1.03 + i * 0.055, p0: 0, ease: eio })),
  { id: 'chev', pts: CHEVRON, obj: true, t0: 1.13, t1: 1.17, p0: 0, ease: eo3 },
  ...CODE.map((c, i) => ({ id: 'code' + i, pts: c.pts, obj: true, t0: 1.17 + i * 0.062, t1: 1.28 + i * 0.062, p0: 0, ease: eo3 })),
  { id: 'arrow', pts: ARROW, obj: false, t0: 1.62, t1: 1.9, p0: 0, ease: eio },
  { id: 'ah0', pts: ARROW_HEAD[0], obj: false, t0: 1.92, t1: 1.97, p0: 0, ease: eo3 },
  { id: 'ah1', pts: ARROW_HEAD[1], obj: false, t0: 1.98, t1: 2.03, p0: 0, ease: eo3 },
].map((s) => ({ ...s, L: cumLen(s.pts), wpts: s.obj ? toW(s.pts) : s.pts }));
const ST = Object.fromEntries(STROKES.map((s) => [s.id, s]));
const prog = (id, t) => {
  const s = ST[id];
  return t < s.t0 ? 0 : s.p0 + (1 - s.p0) * s.ease(R(t, s.t0, s.t1));
};

// ---------- 状态 ----------
let cues = [];
let totalFrames = 1;
let sub, subG, acc, accG, paperCanvas, paperPat, grainTiles = [], grainPats = null;
const layoutCache = new Map();

export function init(parsed) {
  cues = parsed;
  for (let ci = 0; ci < cues.length; ci++) {
    const joined = RUNS.filter((r) => r.cue === ci).map((r) => r.parts.map((p) => p.s).join('')).join('');
    if (joined !== cues[ci].text.replace(/\n/g, '')) throw new Error(`字幕 ${ci + 1} 与排版不一致: ${joined} ≠ ${cues[ci].text}`);
  }
  const lastEnd = cues.length ? cues[cues.length - 1].endMs / 1000 : 4.8;
  totalFrames = Math.ceil((lastEnd + TAIL) * FPS);
  setupCanvases();
  return { totalFrames, cues: cues.length };
}
export function allText() {
  return cues.map((c) => c.text).join('') + '¥';
}

function mk(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}
function setupCanvases() {
  if (typeof document === 'undefined' || sub) return;
  sub = mk(W, H);
  subG = sub.getContext('2d');
  acc = mk(W, H);
  accG = acc.getContext('2d');
  paperCanvas = makePaper();
  paperPat = subG.createPattern(paperCanvas, 'repeat');
  for (let k = 0; k < 4; k++) grainTiles.push(makeGrain(k));
}
function vn2(x, y, cell, seed, S) {
  const P = S / cell;
  const gx = x / cell, gy = y / cell;
  const ix = Math.floor(gx), iy = Math.floor(gy);
  const fx = gx - ix, fy = gy - iy;
  const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
  const h = (a, b) => hash3(((a % P) + P) % P, ((b % P) + P) % P, seed);
  return lerp(lerp(h(ix, iy), h(ix + 1, iy), ux), lerp(h(ix, iy + 1), h(ix + 1, iy + 1), ux), uy);
}
function makePaper() {
  const S = 1024;
  const c = mk(S, S);
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  const d = img.data;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const n = 0.45 * vn2(x, y, 128, 1, S) + 0.33 * vn2(x, y, 32, 2, S) + 0.22 * hash3(x, y, 3) - 0.5;
      const i = (y * S + x) * 4;
      d[i] = 243 + n * 15;
      d[i + 1] = 236 + n * 15;
      d[i + 2] = 223 + n * 17;
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  g.lineCap = 'round';
  for (let k = 0; k < 900; k++) {
    const x = hash3(k, 1, 4) * S, y = hash3(k, 2, 4) * S;
    const a = hash3(k, 3, 4) * TAU, l = 8 + hash3(k, 4, 4) * 34;
    g.strokeStyle = hash3(k, 5, 4) < 0.55 ? 'rgba(120,96,70,0.07)' : 'rgba(255,255,255,0.18)';
    g.lineWidth = 0.6 + hash3(k, 6, 4) * 0.9;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a + 0.4) * l * 0.5, y + Math.sin(a + 0.4) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  return c;
}
function makeGrain(k) {
  const S = 512;
  const c = mk(S, S);
  const g = c.getContext('2d');
  const img = g.createImageData(S, S);
  const d = img.data;
  for (let i = 0; i < S * S; i++) {
    const v = 226 + hash3(i, k, 100) * 29;
    d[i * 4] = v; d[i * 4 + 1] = v; d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return c;
}

// ---------- 动作曲线 ----------
function camera(t) {
  const pp = R(t, 2.98, 3.85);
  const pan = 700 * (pp <= 0 ? 0 : pp < 0.18 ? -0.03 * Math.sin(Math.PI * (pp / 0.18)) : springy((pp - 0.18) / 0.82));
  const ds = t - 4.31;
  const shake = ds > 0 ? 6 * Math.exp(-13 * ds) * Math.sin(70 * ds) : 0;
  const di = t - 2.2;
  const punch = di > 0 ? 0.014 * Math.exp(-7 * di) * Math.sin(Math.min(Math.PI, di * 14)) : 0;
  return {
    x: 960 + pan + 7 * Math.sin(0.8 * t) + shake * 0.6,
    y: 540 + 5 * Math.sin(1.1 * t + 1) + shake,
    z: 1 + 0.06 * (1 - eo3(R(t, -0.2, 1.4))) + 0.035 * eio(R(t, 0.6, 2.9)) - 0.045 * Math.sin(Math.PI * R(t, 2.98, 3.95)) + 0.03 * eio(R(t, 4.35, 5.7)) + punch,
    r: 0.004 * Math.sin(0.6 * t),
  };
}
function fishCenter(t) {
  const p = R(t, 3.25, 4.15);
  const e = springy(p);
  const a = Math.sin(Math.PI * R(t, 3.05, 3.27));
  const idle = R(t, 4.0, 4.6);
  return [
    WIN_C[0] + 710 * e - 32 * a,
    WIN_C[1] - 5 * e - 110 * Math.sin(Math.PI * clamp(p * 1.15)) + 9 * Math.sin(TAU * 0.8 * (t - 4.2)) * idle,
  ];
}
function objXf(t) {
  const [x, y] = fishCenter(t);
  const [x0, y0] = fishCenter(t - 0.012);
  const [x1, y1] = fishCenter(t + 0.012);
  const vx = (x1 - x0) / 0.024, vy = (y1 - y0) / 0.024;
  const sp = clamp(Math.hypot(vx, vy) / 3600);
  let sx = 1, sy = 1, rot = 0;
  for (const d of DROPS) {
    const dt = t - d.ti;
    if (dt > 0) {
      const I = Math.exp(-9 * dt) * Math.sin(16 * dt);
      sx += 0.028 * I;
      sy -= 0.045 * I;
    }
  }
  const a = Math.sin(Math.PI * R(t, 3.05, 3.27));
  sx -= 0.07 * a;
  sy += 0.05 * a;
  rot -= 0.04 * a;
  const big = 1 + 0.16 * eo3(R(t, 3.3, 4.1));
  sx = sx * big + 0.16 * sp;
  sy = sy * big - 0.08 * sp;
  rot += clamp(vy / 1600, -0.2, 0.2) * clamp(sp * 3);
  rot += 0.03 * Math.sin(TAU * 0.8 * (t - 4.2) + 1) * R(t, 4.0, 4.6);
  return { x, y, sx, sy, rot, sp, vx };
}
function applyXf(xf, [px, py]) {
  const c = Math.cos(xf.rot), s = Math.sin(xf.rot);
  const X = px * xf.sx, Y = py * xf.sy;
  return [xf.x + X * c - Y * s, xf.y + X * s + Y * c];
}
// 鱼身形变:尾巴摆、身体波动;dm = 形变权重
function deformer(t, sp) {
  const dm = R(t, 3.3, 3.75);
  const wag = (0.1 + 0.26 * clamp(sp * 2.5)) * Math.sin(TAU * 2.1 * t) * dm;
  const cw = Math.cos(wag), sw = Math.sin(wag);
  return ([x, y]) => {
    y += 4 * Math.sin(0.012 * x - 9 * t) * dm;
    if (x < -195) {
      const k = clamp((-195 - x) / 110);
      const dx = x + 195;
      const nx = -195 + dx * cw - y * sw;
      const ny = dx * sw + y * cw;
      x = lerp(x, nx, k);
      y = lerp(y, ny, k);
    }
    return [x, y];
  };
}
function morphOutline(t, def) {
  const out = new Array(N_MORPH);
  for (let i = 0; i < N_MORPH; i++) {
    const ph = (1 - Math.cos((TAU * i) / N_MORPH)) / 2;
    const m = backOut(R(t, 3.12 + 0.17 * ph, 3.46 + 0.17 * ph), 1.1);
    out[i] = def([lerp(RECT_M[i][0], FISH_M[i][0], m), lerp(RECT_M[i][1], FISH_M[i][1], m)]);
  }
  return out;
}
const bloomR = (b, t) => b.rMax * eo4(R(t, b.ti, b.ti + 0.72));

// ---------- 文字绘制 ----------
function layoutRun(g, run) {
  if (layoutCache.has(run)) return layoutCache.get(run);
  const chars = [];
  let x = run.x;
  for (const part of run.parts) {
    x += part.dx || 0;
    g.font = `${part.w} ${part.size}px ${FONT}`;
    for (const ch of [...part.s]) {
      const adv = g.measureText(ch).width;
      chars.push({ ch, x, adv, part });
      x += adv;
    }
  }
  const lay = { chars, x1: x };
  layoutCache.set(run, lay);
  return lay;
}
function drawRun(g, run, t, boil, alphaMul = 1) {
  if (alphaMul <= 0) return;
  const lay = layoutRun(g, run);
  g.save();
  g.textBaseline = 'alphabetic';
  lay.chars.forEach((c, k) => {
    const ts = run.t0 + k * run.dt;
    const { part } = c;
    const sz = part.size;
    const jx = (hash3(k, boil, 41) - 0.5) * 1.6, jy = (hash3(k, boil, 42) - 0.5) * 1.6;
    const jr = (hash3(k, boil, 43) - 0.5) * 0.012;
    g.font = `${part.w} ${sz}px ${FONT}`;
    g.fillStyle = part.col;
    if (run.stamp) {
      const p = R(t, ts, ts + 0.22);
      if (p <= 0) return;
      const s = lerp(1.5, 1, backOut(p, 2.4));
      g.save();
      g.globalAlpha = alphaMul * clamp(p * 5);
      g.translate(c.x + c.adv / 2 + jx, run.y - sz * 0.36 + jy);
      g.rotate(-0.045 + jr + (1 - p) * -0.08);
      g.scale(s, s);
      g.fillText(c.ch, -c.adv / 2, sz * 0.36);
      g.restore();
      return;
    }
    const p = R(t, ts, ts + 0.17);
    if (p <= 0) return;
    const e = eo3(p);
    g.save();
    g.globalAlpha = alphaMul;
    g.beginPath();
    g.rect(c.x - 8, run.y - sz * 1.1, (c.adv + 16) * e, sz * 1.5);
    g.clip();
    g.translate(c.x + jx, run.y + jy + (1 - backOut(p, 2)) * sz * 0.1);
    g.rotate(jr);
    g.fillText(c.ch, 0, 0);
    g.restore();
  });
  g.restore();
}

// ---------- 场景 ----------
function drawPencil(g, t, boil) {
  if (t > 2.3) return;
  let hx, hy, lift = 0;
  const active = STROKES.filter((s) => t >= s.t0 && t <= s.t1);
  if (active.length) {
    const s = active[active.length - 1];
    [hx, hy] = pointAt(s.wpts, s.L, prog(s.id, t));
  } else if (t < STROKES[0].t0) {
    [hx, hy] = pointAt(STROKES[0].wpts, STROKES[0].L, STROKES[0].p0);
  } else {
    let prev = null, next = null;
    for (const s of STROKES) {
      if (s.t1 < t && (!prev || s.t1 > prev.t1)) prev = s;
      if (s.t0 > t && (!next || s.t0 < next.t0)) next = s;
    }
    const a = prev.wpts[prev.wpts.length - 1];
    if (next) {
      const u = eio(R(t, prev.t1, next.t0));
      const b = next.wpts[0];
      hx = lerp(a[0], b[0], u);
      hy = lerp(a[1], b[1], u) - Math.sin(Math.PI * u) * 30;
      lift = Math.sin(Math.PI * u);
    } else {
      const u = ei3(R(t, prev.t1, 2.24));
      hx = a[0] + 900 * u;
      hy = a[1] - 1100 * u;
      lift = clamp(u * 3);
    }
  }
  const ang = -1.02 + 0.07 * Math.sin(t * 7.3) - lift * 0.12;
  const shape = (g2) => {
    g2.beginPath();
    g2.moveTo(0, 0);
    g2.lineTo(62, -18);
    g2.lineTo(445, -18);
    g2.lineTo(445, 18);
    g2.lineTo(62, 18);
    g2.closePath();
  };
  // 投影:抬笔时离纸更远
  g.save();
  g.translate(hx + 16 + lift * 18, hy + 20 + lift * 22);
  g.rotate(ang);
  g.filter = `blur(${6 + lift * 6}px)`;
  g.fillStyle = 'rgba(50,36,24,0.17)';
  shape(g);
  g.fill();
  g.restore();
  g.save();
  g.translate(hx, hy);
  g.rotate(ang);
  // 木头尖 + 铅芯
  g.fillStyle = '#EBCB9C';
  g.beginPath(); g.moveTo(10, -3); g.lineTo(62, -18); g.lineTo(62, 18); g.lineTo(10, 3); g.closePath(); g.fill();
  g.fillStyle = C.ink;
  g.beginPath(); g.moveTo(0, 0); g.lineTo(20, -6); g.lineTo(20, 6); g.closePath(); g.fill();
  g.fillStyle = C.coral;
  g.fillRect(62, -18, 318, 36);
  g.fillStyle = 'rgba(255,247,234,0.35)';
  g.fillRect(62, -9, 318, 6);
  g.fillStyle = '#A39C92';
  g.fillRect(380, -18, 32, 36);
  g.fillStyle = '#E8A79A';
  g.fillRect(412, -17, 32, 34);
  const o = { color: C.ink, w: 3, amp: 1, boil, taper: false };
  line(g, densify([[0, 0], [62, -18], [445, -18], [445, 18], [62, 18], [0, 0]], 6), { ...o, seed: 77 });
  line(g, densify([[62, -18], [62, 18]], 4), { ...o, w: 2, seed: 78 });
  line(g, densify([[380, -18], [380, 18]], 4), { ...o, w: 2, seed: 79 });
  line(g, densify([[412, -18], [412, 18]], 4), { ...o, w: 2, seed: 80 });
  g.restore();
}

function drawObject(g, t, boil, xf) {
  const def = deformer(t, xf.sp);
  const morphing = t >= 3.12;
  const outline = morphing ? morphOutline(t, def) : null;
  g.save();
  g.translate(xf.x, xf.y);
  g.rotate(xf.rot);
  g.scale(xf.sx, xf.sy);

  // 构图辅助线(开场就在,慢慢淡掉)
  const guideA = 0.16 * (1 - R(t, 1.6, 2.4));
  if (guideA > 0) {
    const o = { color: C.graphite, w: 1.4, amp: 1.6, boil, alpha: guideA };
    line(g, densify([[-470, -270], [470, -272]], 8), { ...o, seed: 201, p: eo3(R(t, -0.2, 0.35)) });
    line(g, densify([[400, -340], [402, 340]], 8), { ...o, seed: 202, p: eo3(R(t, 0.05, 0.5)) });
    line(g, densify([[470, 270], [-470, 268]], 8), { ...o, seed: 203, p: eo3(R(t, 0.3, 0.75)) });
    line(g, densify([[-400, 340], [-402, -340]], 8), { ...o, seed: 204, p: eo3(R(t, 0.5, 0.9)) });
  }

  const blooms = BLOOMS.filter((b) => t > b.ti);
  // —— 灰暗层(被颜料吃掉)——
  if (t < 3.15) {
    g.save();
    for (const b of blooms) {
      g.beginPath();
      g.rect(-2000, -2000, 4000, 4000);
      blobPath(g, b.x, b.y, bloomR(b, t) * 0.97, b.seed);
      g.clip('evenodd');
    }
    HATCH.forEach((h, k) => {
      const p = eo3(R(t, 1.18 + k * 0.007, 1.26 + k * 0.007));
      line(g, h, { p, color: C.graphite, w: 2, amp: 1.2, seed: 300 + k, boil, alpha: 0.3 });
    });
    line(g, CHEVRON, { p: prog('chev', t), color: C.graphite, w: 3, seed: 401, boil, ghost: true });
    CODE.forEach((c, i) => line(g, c.pts, { p: prog('code' + i, t), color: C.graphite, w: 3.4, seed: 410 + i, boil, ghost: true }));
    g.restore();
  }

  // —— 颜料层 ——
  if (blooms.length) {
    g.save();
    if (outline) polyPath(g, outline);
    else {
      g.beginPath();
      g.roundRect(-400, -270, 800, 540, 30);
    }
    g.clip();
    g.translate(6, 5); // 轻微错版
    for (const b of blooms) wash(g, b.x, b.y, bloomR(b, t), b.col, b.alpha, b.seed, b.op);
    // 标题栏一道深紫
    const tb = eo3(R(t, 2.44, 2.66)) * (1 - R(t, 3.12, 3.3));
    if (tb > 0) {
      g.save();
      g.globalCompositeOperation = 'multiply';
      g.globalAlpha = 0.55 * tb;
      g.fillStyle = C.violetDeep;
      g.beginPath();
      g.roundRect(-410, -280, 820 * eo4(R(t, 2.44, 2.62)), 82, 20);
      g.fill();
      g.restore();
    }
    // 鱼背上的一道高光
    const hl = eo3(R(t, 3.55, 3.85));
    if (hl > 0) wash(g, 40, -98, 120 * hl, C.cream, 0.32, 61, 'source-over');
    g.restore();
  }

  // —— 换肤后的代码 ——
  if (t > 2.4) {
    CODE.forEach((c, i) => {
      const p = eo3(R(t, 2.46 + i * 0.055, 2.64 + i * 0.055));
      const out = eo3(R(t, 3.1 + i * 0.03, 3.34 + i * 0.03));
      if (p <= 0 || out >= 1) return;
      g.save();
      const cx = c.x + c.len / 2;
      g.translate(cx, c.y);
      g.scale(1 - out, 1 - out * 0.6);
      g.translate(-cx, -c.y);
      c.toks.forEach((tk, k) => {
        const x1 = Math.min(tk.x1, lerp(c.x, c.x + c.len, p));
        if (x1 <= tk.x0) return;
        line(g, densify([[tk.x0, c.y], [x1, c.y]], 6), { color: tk.col, w: 10, amp: 1.1, seed: 500 + i * 10 + k, boil, alpha: 1 - out });
      });
      g.restore();
    });
    const cp = eo3(R(t, 2.46, 2.52)) * (1 - R(t, 3.1, 3.25));
    if (cp > 0) line(g, CHEVRON, { color: C.coral, w: 6, seed: 402, boil, alpha: cp });
  }

  // —— 轮廓 ——
  if (!morphing) {
    const ink = prog('s1', t) >= 1 ? eo3(R(t, 2.34, 2.62)) : 0;
    line(g, RECT_S1, { p: prog('s1', t), color: C.graphite, w: 3.6, seed: 1, boil, ghost: true, alpha: 1 - ink * 0.6 });
    line(g, RECT_S2, { p: prog('s2', t), color: C.graphite, w: 3.6, seed: 2, boil, ghost: true, alpha: 1 - ink * 0.6 });
    if (ink > 0) line(g, RECT_TL, { p: ink, color: C.ink, w: 5.5, seed: 3, boil, L: RECT_L });
  } else {
    line(g, [...outline, outline[0], outline[1]], { color: C.ink, w: 5.5, seed: 3, boil, taper: false });
  }
  // 标题栏线
  const tFade = 1 - R(t, 3.1, 3.24);
  if (tFade > 0) {
    line(g, TITLE_LINE, { p: prog('title', t), color: C.graphite, w: 3, seed: 5, boil, ghost: true, alpha: tFade });
    const tInk = eo3(R(t, 2.4, 2.54));
    if (tInk > 0) line(g, TITLE_LINE, { p: tInk, color: C.ink, w: 4.5, seed: 6, boil, alpha: tFade });
  }
  // 三个圆点(3.2 之后交给气泡)
  if (t < 3.2) {
    DOTS.forEach(([x, y], i) => {
      const fp = backOut(R(t, 2.56 + i * 0.05, 2.76 + i * 0.05), 2.2);
      if (fp > 0) {
        g.fillStyle = [C.coral, C.cream, C.cream][i];
        g.beginPath();
        g.arc(x, y, 11 * fp, 0, TAU);
        g.fill();
      }
      line(g, DOT_PTS[i], { p: prog('dot' + i, t), color: fp > 0.5 ? C.ink : C.graphite, w: 3, seed: 20 + i, boil });
    });
  }
  // 火花
  SPARKS.forEach((s, i) => {
    const p = R(t, s.t, s.t + 0.26);
    const a = 1 - R(t, 3.08, 3.26);
    if (p <= 0 || a <= 0) return;
    const sc = backOut(p, 2.6) * s.s;
    g.save();
    g.translate(s.x, s.y);
    g.rotate(0.6 * (t - s.t));
    g.scale(sc, sc);
    for (let k = 0; k < 4; k++) {
      const an = (k * Math.PI) / 2;
      const l0 = 14, l1 = k % 2 ? 34 : 46;
      line(g, densify([[Math.cos(an) * l0, Math.sin(an) * l0], [Math.cos(an) * l1, Math.sin(an) * l1]], 4), {
        color: k % 2 ? C.ink : C.coral, w: 5, seed: 600 + i * 5 + k, boil, alpha: a,
      });
    }
    g.restore();
  });

  // —— 鱼的细节 ——
  if (morphing) {
    const fin = eo3(R(t, 3.66, 3.82));
    if (fin > 0) {
      const flap = 0.25 * Math.sin(TAU * 1.6 * t);
      const f = FIN.map(([x, y]) => {
        const dx = x - 50, dy = y - 62;
        return def([50 + dx * Math.cos(flap) - dy * Math.sin(flap), 62 + dx * Math.sin(flap) + dy * Math.cos(flap)]);
      });
      line(g, f, { p: fin, color: C.ink, w: 4, seed: 700, boil });
    }
    const gill = eo3(R(t, 3.56, 3.72));
    if (gill > 0) line(g, GILL.map(def), { p: gill, color: C.ink, w: 4, seed: 701, boil, alpha: 0.85 });
    SCALES.forEach((s) => {
      const p = eo3(R(t, 3.62 + s.k * 0.022, 3.76 + s.k * 0.022));
      if (p > 0) line(g, s.pts.map(def), { p, color: C.cream, w: 3.4, seed: 720 + s.k, boil, alpha: 0.6 });
    });
    const mo = eo3(R(t, 3.6, 3.7));
    if (mo > 0) line(g, MOUTH.map(def), { p: mo, color: C.ink, w: 4, seed: 702, boil });
    const ep = backOut(R(t, 3.52, 3.72), 2.5);
    if (ep > 0) {
      const [ex, ey] = def([176, -38]);
      const blink = 1 - 0.9 * Math.sin(Math.PI * R(t, 5.12, 5.26));
      g.save();
      g.translate(ex, ey);
      g.scale(ep, ep * blink);
      g.fillStyle = C.cream;
      g.beginPath();
      g.arc(0, 0, 25, 0, TAU);
      g.fill();
      line(g, arc(0, 0, 25, 0, TAU * 1.04, 4), { color: C.ink, w: 4, seed: 703, boil, taper: false });
      g.fillStyle = C.ink;
      g.beginPath();
      g.arc(6, 2, 11, 0, TAU);
      g.fill();
      g.fillStyle = C.cream;
      g.beginPath();
      g.arc(9, -2, 3.5, 0, TAU);
      g.fill();
      g.restore();
    }
  }
  g.restore();
}

function drawDrops(g, t, boil) {
  DROPS.forEach((d, i) => {
    const [wx, wy] = [WIN_C[0] + d.x, WIN_C[1] + d.y];
    const p = R(t, d.ts, d.ti);
    if (t >= d.ts && t < d.ti) {
      const y = lerp(wy - 760, wy, p * p);
      const v = p; // 越落越快 → 越拉长
      g.save();
      g.globalCompositeOperation = 'multiply';
      g.fillStyle = rgba(d.col, 0.92);
      g.beginPath();
      g.ellipse(wx, y - 30 * v, 15 - 4 * v, 18 + 62 * v, 0, 0, TAU);
      g.fill();
      g.restore();
    }
    // 溅射小点
    const sp = R(t, d.ti, d.ti + 0.3);
    if (sp > 0 && sp < 1) {
      for (let k = 0; k < 7; k++) {
        const a = -Math.PI * (0.1 + 0.8 * hash3(i, k, 31)) + (hash3(i, k, 32) - 0.5);
        const dist = (60 + 120 * hash3(i, k, 33)) * eo3(sp);
        const r = (4 + 6 * hash3(i, k, 34)) * (1 - sp * 0.7);
        g.fillStyle = rgba(d.col, 0.85 * (1 - ei3(sp)));
        g.beginPath();
        g.arc(wx + Math.cos(a) * dist, wy + Math.sin(a) * dist + 120 * sp * sp, r, 0, TAU);
        g.fill();
      }
    }
  });
}

function drawBubbles(g, t, boil) {
  if (t < 3.2) return;
  const xf0 = objXf(3.2);
  const fc = fishCenter(t);
  DOTS.forEach((d, i) => {
    const s = applyXf(xf0, d);
    const u = eo3(R(t, 3.2 + i * 0.05, 4.15 + i * 0.12));
    const tx = fc[0] + 150 + i * 46 + 10 * Math.sin(t * 2.6 + i * 2);
    const ty = fc[1] - 230 - i * 78 + 6 * Math.sin(t * 3.1 + i);
    const x = lerp(s[0], tx, u) + Math.sin(u * Math.PI) * -40;
    const y = lerp(s[1], ty, u);
    const r = lerp(11, 15 + i * 5, eo3(u));
    const fill = 1 - R(t, 3.2, 3.5);
    if (fill > 0) {
      g.fillStyle = rgba([C.coral, C.cream, C.cream][i], fill);
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    }
    line(g, arc(x, y, r, 0, TAU * 1.05, 3), { color: C.ink, w: 3, seed: 800 + i, boil, taper: false, alpha: 0.9 });
    line(g, arc(x, y, r * 0.6, -2.4, -1.5, 2), { color: C.ink, w: 2.4, seed: 810 + i, boil, alpha: 0.7 * (1 - fill) });
  });
}

function drawSpeedLines(g, t, boil, xf) {
  const a = clamp(xf.sp * 2.4) * R(t, 3.3, 3.42);
  if (a <= 0.02) return;
  [-70, 4, 72].forEach((dy, k) => {
    const tail = applyXf(xf, [-300, dy * 0.8]);
    const len = 120 + 300 * clamp(xf.sp * 1.6) - k * 30;
    line(g, densify([[tail[0] - 30 - k * 18, tail[1]], [tail[0] - 30 - k * 18 - len, tail[1] + 4]], 6), {
      color: C.graphite, w: 4, seed: 900 + k, boil, alpha: a, ghost: true,
    });
  });
}

function drawTag(g, t, boil, xf) {
  if (t < 4.0) return;
  const def = deformer(t, xf.sp);
  const M = applyXf(xf, def([268, 26]));
  const Ls = 150 * backOut(R(t, 4.0, 4.2), 2.2);
  const k1 = t - 4.05, k2 = t - 4.32;
  let th = 0.06 * Math.sin(2.3 * t + 0.5);
  if (k1 > 0) th += 0.34 * Math.exp(-3.2 * k1) * Math.cos(8.5 * k1);
  if (k2 > 0) th += 0.12 * Math.exp(-4 * k2) * Math.sin(10 * k2);
  const Hx = M[0] + Math.sin(th) * Ls, Hy = M[1] + Math.cos(th) * Ls;
  const sag = quad(M, [lerp(M[0], Hx, 0.5) + 10, lerp(M[1], Hy, 0.5) + 6], [Hx, Hy], 16);
  line(g, sag, { color: C.ink, w: 3, seed: 950, boil, p: eo3(R(t, 4.0, 4.12)) });
  const op = eo3(R(t, 4.08, 4.3));
  if (op <= 0) return;
  g.save();
  g.translate(Hx, Hy);
  g.rotate(-th);
  g.save();
  polyPath(g, TAG_SHAPE);
  g.fillStyle = rgba(C.cream, 0.9 * clamp(op * 3));
  g.fill();
  g.clip();
  wash(g, 10, 110, 150 * eo4(R(t, 4.18, 4.45)), C.coral, 0.62, 71, 'multiply');
  g.restore();
  line(g, TAG_PTS, { p: op, color: C.ink, w: 4.5, seed: 951, boil });
  line(g, arc(0, 22, 9, 0, TAU * 1.05, 3), { p: op, color: C.ink, w: 3, seed: 952, boil, taper: false });
  const yp = R(t, 4.3, 4.46);
  if (yp > 0) {
    g.font = `700 96px ${FONT}`;
    g.textAlign = 'center';
    g.fillStyle = C.ink;
    g.save();
    g.beginPath();
    g.rect(-60, 50, 120, 120 * eo3(yp));
    g.clip();
    g.fillText('¥', (hash3(boil, 1, 44) - 0.5) * 1.5, 146);
    g.restore();
  }
  g.restore();
}

function drawSell(g, t, boil) {
  const run = RUNS[6];
  const p = R(t, 4.33, 4.5);
  if (p > 0) {
    SELL_DOTS.forEach(([dx, dy, r], k) => {
      const s = backOut(R(t, 4.33 + k * 0.012, 4.45 + k * 0.012), 2);
      g.fillStyle = C.ink;
      g.beginPath();
      g.arc(run.x + dx, dy, r * s, 0, TAU);
      g.fill();
    });
  }
  const u = eio(R(t, 4.46, 4.72));
  if (u > 0) {
    line(g, UNDERLINE, { p: u, color: C.coral, w: 16, amp: 2, seed: 970, boil, taperLen: 60 });
    line(g, UNDERLINE.map(([x, y]) => [x + 6, y + 12]), { p: eio(R(t, 4.52, 4.78)), color: C.coral, w: 7, amp: 2.4, seed: 971, boil, alpha: 0.7, taperLen: 60 });
  }
}

function renderScene(g, t, boil) {
  const cam = camera(t);
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  g.filter = 'none';
  g.translate(W / 2, H / 2);
  g.rotate(cam.r);
  g.scale(cam.z, cam.z);
  g.translate(-cam.x, -cam.y);
  g.fillStyle = paperPat;
  g.fillRect(cam.x - 1400, cam.y - 900, 2800, 1800);

  const xf = objXf(t);
  // 第一句(随镜头右移被留在纸的左边,同时淡去)
  const c1 = 1 - eo3(R(t, 3.12, 3.48));
  if (c1 > 0) {
    wash(g, 420, 790, 330 * eo4(R(t, 2.2, 2.8)), C.violet, 0.2 * c1, 91);
    for (let i = 0; i < 4; i++) drawRun(g, RUNS[i], t, boil, c1);
    g.save();
    g.globalAlpha = c1;
    line(g, ARROW, { p: prog('arrow', t), color: C.ink, w: 4.5, seed: 30, boil, ghost: true });
    ARROW_HEAD.forEach((h, k) => line(g, h, { p: prog('ah' + k, t), color: C.ink, w: 4.5, seed: 31 + k, boil }));
    g.restore();
  }
  drawSpeedLines(g, t, boil, xf);
  drawObject(g, t, boil, xf);
  for (let i = 4; i < 7; i++) drawRun(g, RUNS[i], t, boil);
  drawSell(g, t, boil);
  drawTag(g, t, boil, xf);
  drawBubbles(g, t, boil);
  drawDrops(g, t, boil);
  drawPencil(g, t, boil);
}

export function drawFrame(ctx, frame) {
  const boil = Math.floor(frame / 2);
  // 快速段(滴落、变形、横移)加密子帧,避免分离的残影
  const t0 = frame / FPS;
  const n = (t0 > 2.0 && t0 < 2.4) || (t0 > 2.95 && t0 < 4.25) ? 12 : SUB;
  for (let s = 0; s < n; s++) {
    const tt = (frame + ((s + 0.5) / n - 0.5) * 0.5) / FPS;
    renderScene(subG, tt, boil);
    accG.globalAlpha = 1 / (s + 1);
    accG.drawImage(sub, 0, 0);
  }
  const t = frame / FPS;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.drawImage(acc, 0, 0);
  // 光色:冷灰 → 暖
  const warm = eo3(R(t, 2.22, 2.9));
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = `rgba(200,208,222,${0.32 * (1 - warm)})`;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = `rgba(255,228,200,${0.26 * warm})`;
  ctx.fillRect(0, 0, W, H);
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, H * 1.05);
  vg.addColorStop(0, 'rgba(255,255,255,0)');
  vg.addColorStop(1, 'rgba(175,155,135,0.42)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, W, H);
  // 颗粒
  if (!grainPats) grainPats = grainTiles.map((c) => ctx.createPattern(c, 'repeat'));
  ctx.save();
  ctx.globalAlpha = 0.5;
  ctx.fillStyle = grainPats[frame % 4];
  ctx.translate(-((frame * 37) % 512), -((frame * 91) % 512));
  ctx.fillRect(0, 0, W + 512, H + 512);
  ctx.restore();
  ctx.globalCompositeOperation = 'source-over';
}
