(() => {
'use strict';

/* ============================================================
   科目二物理实验室  —  车辆运动学 + 交互教学
   坐标：画布像素，x 向右、y 向下；车头方向 theta=0 表示朝东。
   约定：delta > 0 = 向右打方向（画面上顺时针）。
   自行车模型：后轴中心 (x,y)，车头朝向 theta
     vx = v*cos(theta), vy = v*sin(theta)
     dtheta/dt = v*tan(delta) / L
   ============================================================ */

const VERSION = '2.2.0';
const PX = 30;                       // 每米像素
const CW = 1000, CH = 640;
// 画布按 CSS 等比缩小到手机宽度，画面内文字要反向放大才能保持可读
const canvasEl = document.getElementById('game');
function textScale() {
  const w = canvasEl && canvasEl.clientWidth ? canvasEl.clientWidth : CW;
  return Math.max(1, CW / w);
}
const CAR = { L: 4.6, W: 1.82, wb: 2.65, front: 0.88, rear: 1.07, track: 1.55 };
const MAX_STEER = 35 * Math.PI / 180;
const STEER_RATE = 2.0;
const ACCEL = 2.6, DRAG = 1.7, MAX_FWD = 3.0, MAX_REV = 2.2;

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const $ = id => document.getElementById(id);

/* ---------------- WASM 物理内核（异步加载，失败自动回退纯 JS） ----------------
   wasm 只做转向积分 theta += v*tan(delta)/L*dt；若浏览器禁用 wasm 或内嵌数据损坏，
   stepVehicle 会无缝回退到同一公式的 JS 版本，教学结果完全一致。
-------------------------------------------------------------------------- */
let wasmStepTheta = null;
(function initPhysicsWasm() {
  try {
    const b64 = window.S2_WASM_B64;
    if (!b64 || typeof WebAssembly === 'undefined') return;
    const bytes = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0));
    WebAssembly.instantiate(bytes, {}).then(result => {
      const fn = result.instance && result.instance.exports && result.instance.exports.step_theta;
      if (typeof fn === 'function') wasmStepTheta = fn;
    }).catch(() => { wasmStepTheta = null; });
  } catch (_) { wasmStepTheta = null; }
})();

/* ---------------- 三维渲染器（WebGL2，不可用时保持俯视教学视角） ---------------- */
let renderer3d = null;
function getRenderer() {
  if (renderer3d) return renderer3d;
  const c = $('game3d');
  if (!c || !window.TrackRenderer3D) return null;
  try { renderer3d = new window.TrackRenderer3D(c); }
  catch (_) { renderer3d = null; }
  return renderer3d;
}
const VIEWS = [
  { id: 'top', label: '俯视', icon: '俯' },
  { id: 'chase', label: '追尾视角', icon: '追' },
  { id: 'cockpit', label: '第一人称', icon: '舱' }
];

/* ---------------- Steam 桥接（浏览器内自动降级为本地实现） ----------------
   Electron 版由 preload.js 注入 window.steamBridge，提供成就 / 云存档 / 退出。
   网页版没有该对象时全部走 localStorage，功能不缺失、不依赖任何外部服务。
-------------------------------------------------------------------------- */
const Steam = window.steamBridge || {
  available: false,
  unlockAchievement() {},
  saveFile(name, data) { try { localStorage.setItem('steam-' + name, data); } catch (_) {} },
  loadFile(name) { try { return localStorage.getItem('steam-' + name); } catch (_) { return null; } },
  quitGame() { toast('网页版请直接关闭标签页退出'); }
};
const ACHIEVEMENTS = {
  FIRST_DRIVE: '初次上路',
  TURN_EXPLORER: '角度实验家',
  GHOST_WITNESS: '幽灵见证者',
  REVERSE_MASTER: '倒库高手',
  PARALLEL_MASTER: '侧方停王',
  CORNER_MASTER: '直角精通',
  CLEAN_RUN: '零失误通关',
  ALL_PROJECTS: '三项全能',
  LEGEND: '驾考传说'
};
const ACH_KEY = 'subject2-lab-achievements-v1';
let unlocked = {};
try {
  unlocked = JSON.parse(Steam.loadFile('achievements.json') || localStorage.getItem(ACH_KEY) || '{}') || {};
} catch (_) { unlocked = {}; }
function unlock(id) {
  if (!ACHIEVEMENTS[id] || unlocked[id]) return;
  unlocked[id] = true;
  const data = JSON.stringify(unlocked);
  try { localStorage.setItem(ACH_KEY, data); } catch (_) {}
  if (Steam.available) Steam.saveFile('achievements.json', data);
  if (Steam.available) Steam.unlockAchievement(id);
  toast('🏆 成就解锁：' + ACHIEVEMENTS[id], 'good');
}

/* ---------------- 关卡定义 ---------------- */
const levels = [
  {
    key: 'lab', name: '转向实验室', badge: '自由练习 · 物理层已开',
    start: { x: 500, y: 500, theta: 0, v: 0, delta: 0 },
    walls: [], goal: null,
    goalText: '目标：换几个转角，看车尾画出的圆有多大。',
    lesson: `
      <p>方向盘决定的不是「车头往哪转」，而是<span class="em">转弯半径</span>。</p>
      <ul>
        <li>瞬时转向中心永远在<b>后轴的延长线</b>上。</li>
        <li><span class="em2">R = L ÷ tan(δ)</span>。轴距 2.65 m：打死 35° 时 R≈3.8 m；只打 15° 时 R≈9.9 m。</li>
        <li>方向盘回正，δ=0，R 变成无穷大，车就直着走。</li>
      </ul>
      <p>用右侧实验台把角度从 15° 拖到 35°，对比车尾轨迹。</p>`,
    intro: {
      kicker: '开场 · 先搞懂车怎么走', title: '科目二，到底在练什么？',
      body: `<p>驾校让你反复压离合、倒车、压线重来，不是虐待你。科目二把真实驾驶里最容易出事的几个动作，拆成了可以重复练习的<span class="hl">最小单元</span>。</p>
        <ul>
          <li><b>倒车入库</b> → 地库、单位车位：为什么必须倒着进？</li>
          <li><b>侧方停车</b> → 路边临停：为什么不能一脚油门开进去？</li>
          <li><b>直角转弯</b> → 狭窄路口：为什么后轮总比前轮「晚」？</li>
        </ul>
        <p>先记住一句能救命的话：<span class="hl2">只有前轮会转向，后轮永远沿着车身方向走。</span>很多玄学「点位」，都是从这一条推出来的。</p>`,
      actions: [{ label: '进入转向实验室', primary: true, act: 'close' }]
    },
    draw: drawLabWorld,
    success: null
  },

  {
    key: 'reverse', name: '倒车入库', badge: '项目 02 · 倒车入库',
    start: { x: 540, y: 510, theta: Math.PI / 2, v: 0, delta: 0 },
    walls: [
      { x: 435, y: 244, w: 130, h: 10, label: '库底线' },
      { x: 435, y: 250, w: 10, h: 182, label: '左侧库线' },
      { x: 555, y: 250, w: 10, h: 182, label: '右侧库线' }
    ],
    goal: { x1: 447, x2: 553, y1: 257, y2: 429, h: Math.PI / 2, tol: 0.22 },
    goalText: '目标：不压库线，倒进上方库位并停正。',
    lesson: `
      <p><span class="em">为什么倒着进？因为前轮会转、后轮不会转。</span></p>
      <ul>
        <li>前进时先进库的是车头（会转的一端），车尾只能跟着前轮轨迹走。库宽只比车宽多不到 1 m，几乎不留修正余量。</li>
        <li>倒车时先进库的是<span class="em2">后轮</span>，它沿车身方向直着进去；车头留在通道里，有整整一条车道让它摆动。</li>
        <li>倒车时方向盘往哪打，<b>车尾就往哪摆</b>。摆幅被轴距放大，所以动作要小、要快打快回。</li>
      </ul>
      <p>操作：先把车停在库的外侧；挂倒挡慢慢往后，看到库角露头就把车尾「送」进去，再回正停住。</p>`,
    intro: {
      kicker: '项目 02 · 倒车入库', title: '为什么倒着进，而不是开进去？',
      body: `<p>考场把库位做得很窄，只为逼你用<span class="hl">后轮引导</span>。</p>
        <ul>
          <li>前进：会转的前轮先进库，不会转的后轮跟着画弧，车尾没有修正余地。</li>
          <li>倒车：不会转的后轮先进库，路径就是车身方向；车头在外面摆动，空间足够。</li>
        </ul>
        <p>你会发现倒车时<span class="hl2">方向盘打哪边，车尾就往哪边走</span>——这不是玄学，是转向中心落在后轴延长线上的必然结果。</p>`,
      actions: [{ label: '开始操作', primary: true, act: 'close' }]
    },
    draw: drawReverseWorld,
    success: '漂亮。你先用方向把车尾送进库，再回正让车身与库线平行。后轮先进库，所以路径可控——这就是倒着进的全部理由。'
  },

  {
    key: 'parallel', name: '侧方停车', badge: '项目 03 · 侧方停车',
    start: { x: 800, y: 320, theta: 0, v: 0, delta: 0 },
    walls: [
      { x: 250, y: 440, w: 560, h: 8, label: '路牙' },
      { x: 705, y: 385, w: 140, h: 55, label: '前车' },
      { x: 345, y: 385, w: 140, h: 55, label: '后车' }
    ],
    goal: { x1: 490, x2: 700, y1: 370, y2: 438, h: 0, tol: 0.22 },
    goalText: '目标：倒进前后两车之间，车身与路牙平行。',
    lesson: `
      <p><span class="em">侧方位只比车长多一点点，开进去会撞。</span></p>
      <ul>
        <li>前进入位时前轮转向，车头先挤进车位，但后轮不转、车尾还留在车道上——前保险杠已经蹭到前车了。</li>
        <li>倒车入位时<span class="em2">后轮先进位并沿车身方向定位</span>，前轮在宽阔的车道上摆动，空间才够。</li>
        <li>后视镜里看到的是后轮与库线的关系，比回头盲猜车尾位置准得多。</li>
      </ul>
      <p>点右侧「演示：前进去位会怎样」，让幽灵车替你撞一次。</p>`,
    intro: {
      kicker: '项目 03 · 侧方停车', title: '为什么不能开进去？',
      body: `<p>路边车位通常只比车长多一点点。这个长度只够<span class="hl">后轮先进、前轮后摆</span>的走法。</p>
        <p>如果开进去：前轮一转向，车头就往路边扎；可后轮不会转，还直直地留在车道上。等车尾终于进来时，保险杠早蹭上前车了。</p>
        <p>先看幽灵车失败一次，再自己倒一遍，印象会深得多。</p>`,
      actions: [
        { label: '先看开进去会怎样', act: 'ghost' },
        { label: '直接开始倒车', primary: true, act: 'close' }
      ]
    },
    draw: drawParallelWorld,
    success: '成功。后轮先定位、前轮在外摆动，是侧方停车唯一省力的走法。你若开进去，保险杠早就蹭到前车了。'
  },

  {
    key: 'corner', name: '直角转弯', badge: '项目 04 · 直角转弯',
    start: { x: 180, y: 440, theta: 0, v: 0, delta: 0 },
    walls: [
      { x: 90, y: 375, w: 480, h: 10, label: '外墙' },
      { x: 90, y: 485, w: 610, h: 10, label: '外墙' },
      { x: 560, y: 180, w: 10, h: 205, label: '内角' },
      { x: 700, y: 180, w: 10, h: 315, label: '外墙' }
    ],
    goal: { x1: 573, x2: 694, y1: 195, y2: 350, h: -Math.PI / 2, tol: 0.25 },
    goalText: '目标：不碰内角、不压外墙，左转进入纵向通道。',
    lesson: `
      <p><span class="em">直角转弯挂科，九成输在「内轮差」。</span></p>
      <ul>
        <li>转弯圆心在后轴延长线上，<b>后内轮走的圆比前内轮小得多</b>。</li>
        <li>弯越急差越多：Δ≈√((R+半轮距)²+L²)−(R−半轮距)。</li>
        <li>所以进弯前要<span class="em2">靠外侧行驶</span>，给后轮留空间；打方向要「晚一点」，因为后轴还在轴距之外。</li>
      </ul>
      <p>打开物理层，盯住后内轮轨迹是不是贴着内角。</p>`,
    intro: {
      kicker: '项目 04 · 直角转弯', title: '为什么后轮总比前轮「晚」？',
      body: `<p>直角转弯考的不是方向盘打得多快，而是<span class="hl">你有没有给后轮留空间</span>。</p>
        <p>车转弯时，前内轮和后内轮走的不是同一个圆。后内轮更靠里，弯越急差得越多。贴着内角进弯，前轮过了，后轮会压角。</p>
        <p>正确做法：<span class="hl2">进弯前靠外侧，看到参考点再打方向。</span></p>`,
      actions: [{ label: '开始操作', primary: true, act: 'close' }]
    },
    draw: drawCornerWorld,
    success: '过弯了。你靠外侧进弯，给后内轮留出了空间；打方向的时机也让后轴有距离完成转弯。压角的人，通常是贴内角太早打方向。'
  }
];

/* ---------------- 状态 ---------------- */
const state = {
  index: 0,
  car: null,
  keys: {},
  touch: {},
  centerPulse: false,
  showPhysics: true,
  soundOn: true,
  viewMode: 'chase',
  trails: { fl: [], fr: [], rl: [], rr: [] },
  frame: 0,
  goalTimer: 0,
  crashTimer: 0,
  tries: 0,
  won: false,
  demo: false,
  demoAngle: 15,
  ghost: null,
  toastTimer: 0,
  arena: false,
  portraitOK: false,
  startTime: 0
};

/* ---------------- 手柄（Steam Deck / 普通手柄，标准映射） ---------------- */
const gp = {
  left: false, right: false, up: false, down: false, brake: false,
  prev: {}, connected: false
};
function pollGamepad() {
  if (!navigator.getGamepads) return;
  const pads = navigator.getGamepads();
  let pad = null;
  for (const p of pads) { if (p && p.mapped) { pad = p; break; } }
  if (!pad) { gp.connected = false; return; }
  gp.connected = true;
  const b = pad.buttons || [];
  const held = i => !!(b[i] && b[i].pressed);
  const value = i => (b[i] && typeof b[i].value === 'number') ? b[i].value : 0;
  const edge = i => held(i) && !gp.prev[i];
  const ax = pad.axes && typeof pad.axes[0] === 'number' ? pad.axes[0] : 0;

  gp.left = ax < -0.25 || held(14);
  gp.right = ax > 0.25 || held(15);
  gp.up = value(7) > 0.25 || held(0);
  gp.down = value(6) > 0.25 || held(1);
  gp.brake = held(4);

  if (edge(2)) state.centerPulse = true;                    // X：回正
  if (edge(3)) setLevel(state.index, false);                // Y：重来
  if (edge(5)) setLevel((state.index + 1) % levels.length, true); // RB：下一关
  if (edge(9)) showPauseMenu();                             // Start：菜单
  if (edge(0) || edge(1)) {                                 // A/B：确认 / 关闭弹窗
    const overlay = $('overlay');
    if (overlay && !overlay.classList.contains('hidden')) {
      const first = document.querySelector('#modal-actions .modal-btn');
      if (edge(0) && first) first.click();
      else if (edge(1)) overlay.classList.add('hidden');
    }
  }

  const next = {};
  for (let i = 0; i < b.length; i++) next[i] = held(i);
  gp.prev = next;
}
function showPauseMenu() {
  showModal({
    kicker: '暂停菜单', title: '科目二物理实验室',
    body: `<p>当前关卡：<b>${levels[state.index].name}</b>。手柄与键盘都可以继续操作。</p>
      <p>手柄：<b>左摇杆/十字键</b>转向，<b>RT</b>前进，<b>LT</b>倒车，<b>X</b>回正，<b>Y</b>重来，<b>RB</b>下一关，<b>Start</b>打开菜单。</p>`,
    actions: [
      { label: '继续练习', primary: true, act: 'close' },
      { label: '重来本关', act: 'again' },
      { label: '退出游戏', act: 'quit' }
    ]
  }, act => {
    if (act === 'again') setLevel(state.index, false);
    if (act === 'quit') quitGame();
  });
}
function quitGame() {
  if (Steam.available && Steam.quitGame) { Steam.quitGame(); return; }
  // 网页版是游戏外壳：退出 = 回到大厅，而不是让用户去找浏览器标签页
  if (state.arena) exitArena();
  else showLobby();
}

/* ---------------- 激励：星级 / 段位 / 本地存档 ---------------- */
const SAVE_KEY = 'subject2-lab-progress-v1';
const SCORED = [1, 2, 3];
let progress = {};
try {
  const cloudRaw = Steam.available ? Steam.loadFile('progress.json') : null;
  progress = JSON.parse(cloudRaw || localStorage.getItem(SAVE_KEY) || '{}') || {};
} catch (_) { progress = {}; }
function saveProgress() {
  const data = JSON.stringify(progress);
  try { localStorage.setItem(SAVE_KEY, data); } catch (_) {}
  if (Steam.available) Steam.saveFile('progress.json', data);
}
function starsOf(i) { const p = progress[levels[i].key]; return p ? p.stars || 0 : 0; }
function totalStars() { return SCORED.reduce((n, i) => n + starsOf(i), 0); }
function rankOf(n) {
  if (n >= 9) return '驾考传说';
  if (n >= 7) return '科目二老司机';
  if (n >= 5) return '倒库熟手';
  if (n >= 3) return '车库学徒';
  if (n >= 1) return '萌新上路';
  return '纯新手';
}
function starsFor(tries) { return tries === 0 ? 3 : tries <= 2 ? 2 : 1; }
function updateRankUI() {
  const n = totalStars(), r = $('arena-rank');
  if (r) r.textContent = `★ ${n} / 9 · ${rankOf(n)}`;
  document.querySelectorAll('.arena-tab').forEach((t, k) => {
    const star = t.querySelector('i');
    if (star) star.textContent = starsOf(k) ? '★'.repeat(starsOf(k)) : '';
  });
  const ls = $('lobby-stars'); if (ls) ls.textContent = n;
  const lr = $('lobby-rank'); if (lr) lr.textContent = rankOf(n) + ' · ' + (n ? '继续冲刺全三星' : '从零看懂车辆轨迹');
  const la = $('lobby-ach'); if (la) la.textContent = Object.keys(unlocked).filter(k => unlocked[k]).length;
  document.querySelectorAll('.lv-stars').forEach(el => {
    const s = starsOf(Number(el.dataset.stars) || 0);
    el.textContent = s ? '★'.repeat(s) + '☆'.repeat(3 - s) : '☆☆☆';
  });
}

/* ---------------- 轻量音效（无需外部资源） ---------------- */
let audioCtx = null;
function audio() {
  if (!audioCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { audioCtx = new AC(); } catch (_) { return null; }
  }
  if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  return audioCtx;
}
function tone(freq, dur, type, vol, delay) {
  if (!state.soundOn) return;
  const ac = audio(); if (!ac) return;
  const t0 = ac.currentTime + (delay || 0);
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(vol || .05, t0);
  g.gain.exponentialRampToValueAtTime(.0001, t0 + dur);
  o.connect(g); g.connect(ac.destination);
  o.start(t0); o.stop(t0 + dur + .02);
}
const sfx = {
  hit() { tone(150, .22, 'sawtooth', .055); tone(90, .3, 'square', .03, .03); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, .22, 'triangle', .05, i * .11)); },
  tap() { tone(680, .045, 'square', .022); },
  enter() { tone(440, .1, 'triangle', .035); tone(660, .14, 'triangle', .03, .09); }
};

/* ---------------- 几何工具 ---------------- */
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rad = d => d * Math.PI / 180;
const deg = r => r * 180 / Math.PI;
function normAngle(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }

function localToWorld(car, lx, ly) {
  const c = Math.cos(car.theta), s = Math.sin(car.theta);
  return { x: car.x + lx * c - ly * s, y: car.y + lx * s + ly * c };
}
function carPoly(car) {
  const b = -CAR.rear * PX, f = (CAR.wb + CAR.front) * PX, hw = CAR.W / 2 * PX;
  return [localToWorld(car, b, -hw), localToWorld(car, f, -hw),
          localToWorld(car, f, hw), localToWorld(car, b, hw)];
}
function rectPoly(r) {
  return [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y },
          { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }];
}
function polysOverlap(A, B) {
  for (const poly of [A, B]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i], q = poly[(i + 1) % poly.length];
      const ax = -(q.y - p.y), ay = q.x - p.x;
      let aMin = Infinity, aMax = -Infinity, bMin = Infinity, bMax = -Infinity;
      for (const v of A) { const d = v.x * ax + v.y * ay; if (d < aMin) aMin = d; if (d > aMax) aMax = d; }
      for (const v of B) { const d = v.x * ax + v.y * ay; if (d < bMin) bMin = d; if (d > bMax) bMax = d; }
      if (aMax < bMin || bMax < aMin) return false;
    }
  }
  return true;
}
function checkCrash(car, walls) {
  const cp = carPoly(car);
  for (const w of walls) if (polysOverlap(cp, rectPoly(w))) return w.label;
  return null;
}
function inGoal(car, g) {
  if (!g) return false;
  const pts = carPoly(car);
  if (!pts.every(p => p.x >= g.x1 && p.x <= g.x2 && p.y >= g.y1 && p.y <= g.y2)) return false;
  if (Math.abs(normAngle(car.theta - g.h)) > g.tol) return false;
  if (Math.abs(car.v) > 0.25) return false;
  return true;
}

/* ---------------- 车辆运动学 ---------------- */
function stepVehicle(car, input, dt) {
  if (input.left) car.delta -= STEER_RATE * dt;
  if (input.right) car.delta += STEER_RATE * dt;
  if (input.center) car.delta = 0;
  car.delta = clamp(car.delta, -MAX_STEER, MAX_STEER);

  if (input.up) car.v += ACCEL * dt;
  if (input.down) car.v -= ACCEL * dt;
  if (input.brake) car.v = 0;
  if (!input.up && !input.down) car.v -= car.v * Math.min(1, DRAG * dt);
  car.v = clamp(car.v, -MAX_REV, MAX_FWD);
  if (Math.abs(car.v) < 0.015 && !input.up && !input.down) car.v = 0;

  car.x += car.v * Math.cos(car.theta) * PX * dt;
  car.y += car.v * Math.sin(car.theta) * PX * dt;
  if (wasmStepTheta) {
    car.theta = wasmStepTheta(car.theta, car.v, car.delta, CAR.wb, dt);
  } else {
    car.theta += (car.v * Math.tan(car.delta) / CAR.wb) * dt;
  }
}
function wheelPositions(car) {
  const hw = CAR.track / 2 * PX, f = CAR.wb * PX;
  return {
    rl: localToWorld(car, 0, -hw), rr: localToWorld(car, 0, hw),
    fl: localToWorld(car, f, -hw), fr: localToWorld(car, f, hw)
  };
}
function pushTrails(car) {
  const w = wheelPositions(car);
  for (const k of ['fl', 'fr', 'rl', 'rr']) {
    const a = state.trails[k], p = w[k];
    const last = a[a.length - 1];
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) > 2.5) {
      a.push(p);
      if (a.length > 1400) a.shift();
    }
  }
}

/* ---------------- 世界绘制 ---------------- */
function asphalt() {
  ctx.fillStyle = '#16202e';
  ctx.fillRect(0, 0, CW, CH);
  ctx.strokeStyle = 'rgba(255,255,255,.028)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= CW; x += PX) { ctx.moveTo(x, 0); ctx.lineTo(x, CH); }
  for (let y = 0; y <= CH; y += PX) { ctx.moveTo(0, y); ctx.lineTo(CW, y); }
  ctx.stroke();
  const g = ctx.createRadialGradient(CW / 2, CH / 2, 60, CW / 2, CH / 2, 700);
  g.addColorStop(0, 'rgba(255,255,255,.035)');
  g.addColorStop(1, 'rgba(0,0,0,.12)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, CW, CH);
}
function strokeLine(x1, y1, x2, y2, color, width, dash) {
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = width;
  if (dash) ctx.setLineDash(dash);
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.restore();
}
function label(text, x, y, color, size) {
  ctx.save();
  ctx.fillStyle = color || 'rgba(220,232,245,.55)';
  const k = textScale();
  ctx.font = `${(size || 13) * k}px system-ui,"PingFang SC","Microsoft YaHei",sans-serif`;
  // 放大后靠右的文字会溢出，贴边时自动往回收
  const tw = ctx.measureText(text).width;
  const tx = clamp(x, 8, Math.max(8, CW - 8 - tw));
  ctx.fillText(text, tx, y);
  ctx.restore();
}
function drawWalls(walls) {
  for (const w of walls) {
    ctx.fillStyle = 'rgba(255,255,255,.88)';
    ctx.fillRect(w.x, w.y, w.w, w.h);
    ctx.fillStyle = 'rgba(255,107,114,.07)';
    ctx.fillRect(w.x, w.y, w.w + 4, w.h + 4);
  }
}
function drawGoalZone(g) {
  if (!g) return;
  ctx.save();
  ctx.fillStyle = 'rgba(95,211,154,.07)';
  ctx.strokeStyle = 'rgba(95,211,154,.5)';
  ctx.lineWidth = 2; ctx.setLineDash([8, 7]);
  ctx.fillRect(g.x1, g.y1, g.x2 - g.x1, g.y2 - g.y1);
  ctx.strokeRect(g.x1, g.y1, g.x2 - g.x1, g.y2 - g.y1);
  ctx.restore();
}
function drawParkedCar(x, y, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = color;
  roundRect(0, 0, 140, 55, 9); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.18)';
  roundRect(28, 7, 48, 41, 5); ctx.fill();
  roundRect(84, 7, 32, 41, 5); ctx.fill();
  ctx.restore();
}
function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function drawLabWorld() {
  const cx = 500, cy = 300;
  ctx.save();
  ctx.setLineDash([7, 8]);
  ctx.strokeStyle = 'rgba(56,214,198,.30)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(cx, cy, CAR.wb / Math.tan(rad(15)) * PX, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,180,84,.32)';
  ctx.beginPath(); ctx.arc(cx, cy, CAR.wb / Math.tan(rad(35)) * PX, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#38d6c6';
  ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fill();
  label('转向中心（示意）', cx + 10, cy - 9, 'rgba(220,232,245,.6)');
  label('15° → R≈9.9 m', cx + 120, cy + 205, 'rgba(56,214,198,.75)');
  label('35° → R≈3.8 m', cx + 55, cy + 95, 'rgba(255,180,84,.8)');
}
function drawReverseWorld() {
  const lv = levels[1];
  ctx.save();
  ctx.strokeStyle = '#f2f6fb'; ctx.lineWidth = 4; ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(440, 432); ctx.lineTo(440, 249); ctx.lineTo(560, 249); ctx.lineTo(560, 432);
  ctx.stroke();
  ctx.setLineDash([10, 9]); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(242,246,251,.45)';
  ctx.beginPath(); ctx.moveTo(440, 432); ctx.lineTo(560, 432); ctx.stroke();
  ctx.restore();
  label('库位', 450, 232, 'rgba(220,232,245,.6)');
  drawGoalZone(lv.goal);
  // 库角提示
  ctx.fillStyle = '#ffb454';
  ctx.beginPath(); ctx.arc(440, 249, 5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(560, 249, 5, 0, Math.PI * 2); ctx.fill();
  label('库角', 448, 264, 'rgba(255,180,84,.85)', 12);
}
function drawParallelWorld() {
  const lv = levels[2];
  ctx.save();
  ctx.fillStyle = '#3a4a60'; ctx.fillRect(250, 448, 560, 5);
  ctx.strokeStyle = 'rgba(255,255,255,.25)'; ctx.lineWidth = 2;
  ctx.setLineDash([14, 12]);
  ctx.beginPath(); ctx.moveTo(250, 360); ctx.lineTo(810, 360); ctx.stroke();
  ctx.restore();
  drawParkedCar(705, 385, '#52657e');
  drawParkedCar(345, 385, '#52657e');
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2; ctx.setLineDash([9, 8]);
  ctx.strokeRect(485, 368, 220, 72);
  ctx.restore();
  label('前车', 745, 375, 'rgba(220,232,245,.6)');
  label('后车', 385, 375, 'rgba(220,232,245,.6)');
  label('车位  长 7.3 m', 500, 360, 'rgba(95,211,154,.8)', 12);
  drawGoalZone(lv.goal);
}
function drawCornerWorld() {
  const lv = levels[3];
  ctx.save();
  ctx.fillStyle = 'rgba(255,107,114,.10)';
  ctx.beginPath(); ctx.moveTo(570, 385); ctx.lineTo(615, 385); ctx.lineTo(570, 430); ctx.closePath(); ctx.fill();
  ctx.restore();
  drawWalls(lv.walls);
  // 内角标记
  ctx.fillStyle = '#ff6b72';
  ctx.beginPath(); ctx.arc(570, 385, 6, 0, Math.PI * 2); ctx.fill();
  label('内角 · 危险区', 580, 362, 'rgba(255,107,114,.9)', 12);
  // 外侧提示线
  strokeLine(120, 450, 490, 450, 'rgba(56,214,198,.45)', 3, [12, 10]);
  label('进弯前靠外侧', 130, 442, 'rgba(56,214,198,.85)', 12);
  drawGoalZone(lv.goal);
}

/* ---------------- 轨迹与物理层 ---------------- */
function drawTrails() {
  const cfg = {
    fl: ['rgba(105,168,255,.75)', 2], fr: ['rgba(105,168,255,.75)', 2],
    rl: ['rgba(255,180,84,.95)', 3], rr: ['rgba(255,180,84,.95)', 3]
  };
  for (const k of ['fl', 'fr', 'rl', 'rr']) {
    const a = state.trails[k]; if (a.length < 2) continue;
    ctx.save(); ctx.strokeStyle = cfg[k][0]; ctx.lineWidth = cfg[k][1];
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.beginPath(); ctx.moveTo(a[0].x, a[0].y);
    for (let i = 1; i < a.length; i++) ctx.lineTo(a[i].x, a[i].y);
    ctx.stroke(); ctx.restore();
  }
  const w = wheelPositions(state.car);
  for (const k of ['fl', 'fr', 'rl', 'rr']) {
    ctx.fillStyle = (k[0] === 'r') ? '#ffb454' : '#69a8ff';
    ctx.beginPath(); ctx.arc(w[k].x, w[k].y, 3.5, 0, Math.PI * 2); ctx.fill();
  }
}
function drawPhysicsOverlay(car) {
  if (!state.showPhysics) return;
  ctx.save();
  if (Math.abs(car.delta) > 0.012) {
    const Rpx = CAR.wb / Math.tan(car.delta) * PX;
    const rx = -Math.sin(car.theta), ry = Math.cos(car.theta);
    const cx = car.x + Rpx * rx, cy = car.y + Rpx * ry;
    ctx.setLineDash([6, 7]); ctx.lineWidth = 1.6;
    ctx.strokeStyle = 'rgba(56,214,198,.55)';
    ctx.beginPath(); ctx.arc(cx, cy, Math.abs(Rpx), 0, Math.PI * 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(56,214,198,.85)'; ctx.lineWidth = 2; ctx.setLineDash([]);
    ctx.beginPath(); ctx.moveTo(car.x, car.y); ctx.lineTo(cx, cy); ctx.stroke();
    ctx.fillStyle = '#38d6c6';
    ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#38d6c6'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx - 12, cy); ctx.lineTo(cx + 12, cy);
    ctx.moveTo(cx, cy - 12); ctx.lineTo(cx, cy + 12); ctx.stroke();
    if (Math.abs(Rpx) < 900) {
      label(`R = ${(Math.abs(Rpx) / PX).toFixed(1)} m`, car.x + (cx - car.x) / 2 + 8, car.y + (cy - car.y) / 2 - 8, '#38d6c6');
      label('转向中心', cx + 12, cy - 12, 'rgba(56,214,198,.75)', 11);
    }
  } else {
    const f = localToWorld(car, 200, 0);
    strokeLine(car.x, car.y, f.x, f.y, 'rgba(56,214,198,.35)', 2, [8, 8]);
    // 小屏放大字号后这行会和实验关卡的半径标注叠在一起，交给侧栏讲
    if (textScale() < 1.8) label('方向回正 → 圆心在无穷远（直行）', car.x + 30, car.y - 48, 'rgba(56,214,198,.7)', 12);
  }
  ctx.restore();
}
function drawCar(car, opts) {
  const o = opts || {};
  ctx.save();
  if (o.ghost) ctx.globalAlpha = 0.55;
  ctx.translate(car.x, car.y);
  ctx.rotate(car.theta);
  const b = -CAR.rear * PX, f = (CAR.wb + CAR.front) * PX, hw = CAR.W / 2 * PX;

  // 车身投影
  ctx.fillStyle = 'rgba(0,0,0,.35)';
  roundRect(b + 4, -hw + 5, f - b, hw * 2, 12); ctx.fill();

  const grad = ctx.createLinearGradient(0, -hw, 0, hw);
  grad.addColorStop(0, o.ghost ? '#9fb3c9' : '#4fd7c7');
  grad.addColorStop(.5, o.ghost ? '#71849b' : '#2bb6a9');
  grad.addColorStop(1, o.ghost ? '#55677d' : '#1c8f88');
  ctx.fillStyle = grad;
  roundRect(b, -hw, f - b, hw * 2, 11); ctx.fill();
  ctx.strokeStyle = o.ghost ? '#cbd7e5' : '#bdf6ec'; ctx.lineWidth = 2;
  if (o.ghost) ctx.setLineDash([6, 5]);
  roundRect(b, -hw, f - b, hw * 2, 11); ctx.stroke();
  ctx.setLineDash([]);

  // 风挡与车灯
  ctx.fillStyle = 'rgba(9,28,36,.55)';
  roundRect(f * .42, -hw + 6, 30, hw * 2 - 12, 5); ctx.fill();
  ctx.fillStyle = '#fff3c4';
  ctx.fillRect(f - 5, -hw + 7, 5, 11); ctx.fillRect(f - 5, hw - 18, 5, 11);
  ctx.fillStyle = '#ff6b72';
  ctx.fillRect(b, -hw + 7, 4, 9); ctx.fillRect(b, hw - 16, 4, 9);

  // 车轮（前轮跟随转角）
  const drawWheel = (x, y, steer) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(steer);
    ctx.fillStyle = '#0d1521'; roundRect(-10, -5, 20, 10, 3); ctx.fill();
    ctx.restore();
  };
  drawWheel(0, -hw - 1, 0); drawWheel(0, hw + 1, 0);
  drawWheel(CAR.wb * PX, -hw - 1, car.delta);
  drawWheel(CAR.wb * PX, hw + 1, car.delta);

  // 后轴中心（转向中心参考点）
  ctx.fillStyle = o.ghost ? 'rgba(255,255,255,.6)' : '#0a101c';
  ctx.beginPath(); ctx.arc(0, 0, 4, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}
function drawCallout(x, y, text) {
  ctx.save();
  const k = textScale();
  const fs = 14 * k, lh = 22 * k, pad = 14;
  ctx.font = `${fs}px system-ui,"PingFang SC","Microsoft YaHei",sans-serif`;
  const maxLineW = Math.min(330 * k, CW - 40);
  const lines = []; let cur = '';
  for (const ch of text) { cur += ch; if (ctx.measureText(cur).width > maxLineW) { lines.push(cur); cur = ''; } }
  if (cur) lines.push(cur);
  const w = maxLineW + pad * 2, h = lh * (lines.length + 1);
  const bx = clamp(x - 40 * k, 12, Math.max(12, CW - w - 12));
  const by = clamp(y - h - 24, 12, Math.max(12, CH - h - 12));
  ctx.fillStyle = 'rgba(12,20,33,.95)'; ctx.strokeStyle = 'rgba(255,180,84,.8)'; ctx.lineWidth = 1.5;
  roundRect(bx, by, w, h, 10); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ffd6a4';
  lines.forEach((ln, i) => ctx.fillText(ln, bx + pad, by + lh + i * lh));
  ctx.restore();
}

/* ---------------- 幽灵车（前进入位失败演示） ---------------- */
function startGhost() {
  state.ghost = {
    car: { x: 400, y: 320, theta: 0, v: 2.4, delta: rad(29) },
    t: 0, hit: null, hitAt: null
  };
  unlock('GHOST_WITNESS');
  const btn = $('btn-ghost');
  if (btn) btn.textContent = '重新演示：前进去位';
}
function updateGhost(rawDt) {
  const g = state.ghost; if (!g || g.hit) return;
  const c = g.car;
  let remain = Math.min(1.0, Math.max(0, rawDt));
  while (remain > 0 && !g.hit) {
    const s = Math.min(0.02, remain);
    c.x += c.v * Math.cos(c.theta) * PX * s;
    c.y += c.v * Math.sin(c.theta) * PX * s;
    c.theta += (c.v * Math.tan(c.delta) / CAR.wb) * s;
    g.t += s; remain -= s;
    const hit = checkCrash(c, levels[2].walls);
    if (hit) {
      g.hit = hit;
      g.hitAt = { x: c.x, y: c.y };
      toast(`前进入位失败：撞到了「${hit}」`, 'bad');
    }
    if (g.t > 4 && !g.hit) {
      g.hit = '车位太窄';
      g.hitAt = { x: c.x, y: c.y };
      toast('前进入位失败：车位太窄，后轮跟不上', 'bad');
    }
  }
}

/* ---------------- UI ---------------- */
/* ---------------- 沉浸训练场 ---------------- */
const arenaEl = $('arena'), arenaBody = $('arena-body'), lobbyEl = $('lobby');
const stageCol = document.querySelector('.stage-col');
const mainEl = document.querySelector('.main');
const sideEl = document.querySelector('.side');
function fitArena() {
  if (!state.arena) return;
  const box = arenaBody.querySelector('.stage');
  if (!box) return;
  // 竞赛模式：整个屏幕都是操作区，画面铺满可用空间，按钮悬浮在两侧
  const availW = Math.max(120, arenaBody.clientWidth - 8);
  const availH = Math.max(120, arenaBody.clientHeight - 8);
  const s = Math.min(availW / CW, availH / CH);
  const w = Math.round(CW * s), h = Math.round(CH * s);
  box.style.width = w + 'px'; box.style.height = h + 'px';
  canvasEl.style.width = w + 'px'; canvasEl.style.height = h + 'px';
}
function isTouchDevice() {
  return (window.matchMedia && matchMedia('(pointer:coarse)').matches) || navigator.maxTouchPoints > 0;
}
async function lockLandscape() {
  if (!isTouchDevice()) return;
  try {
    if (screen.orientation && typeof screen.orientation.lock === 'function') {
      await screen.orientation.lock('landscape');
    }
  } catch (_) { /* Safari/iframe 会拒绝，靠引导层兜底 */ }
}
function checkRotateGate() {
  if (!state.arena || !isTouchDevice()) return;
  const portrait = window.matchMedia && matchMedia('(orientation: portrait)').matches;
  $('rotate-gate').classList.toggle('show', !!portrait && !state.portraitOK);
}
function enterArena() {
  if (state.arena) return;
  hideLobby();
  state.arena = true;
  state.portraitOK = false;
  audio(); sfx.enter();
  arenaBody.appendChild(stageCol);
  arenaEl.classList.add('on');
  arenaEl.setAttribute('aria-hidden', 'false');
  document.body.classList.add('arena-mode', 'race-mode');
  requestAnimationFrame(() => {
    fitArena();
    let p;
    try { p = arenaEl.requestFullscreen && arenaEl.requestFullscreen(); } catch (_) {}
    Promise.resolve(p).catch(() => {}).finally(() => {
      lockLandscape().then(() => setTimeout(checkRotateGate, 350));
    });
  });
}
function exitArena() {
  if (!state.arena) return;
  state.arena = false;
  state.portraitOK = false;
  $('rotate-gate').classList.remove('show');
  const box = arenaBody.querySelector('.stage');
  if (box) { box.style.width = ''; box.style.height = ''; }
  canvasEl.style.width = ''; canvasEl.style.height = '';
  mainEl.insertBefore(stageCol, sideEl);
  arenaEl.classList.remove('on');
  arenaEl.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('arena-mode', 'race-mode');
  try { if (screen.orientation && screen.orientation.unlock) screen.orientation.unlock(); } catch (_) {}
  try { if (document.exitFullscreen) document.exitFullscreen().catch(() => {}); } catch (_) {}
  showLobby();
}
/* ---------- 游戏大厅交互 ---------- */
const INTRO_KEY = 'subject2-lab-intro-seen-v1';
function showLobby() {
  if (!lobbyEl) return;
  lobbyEl.classList.add('on');
  document.body.classList.add('lobby-mode');
  state.arena = false;
  updateRankUI();
}
function hideLobby() {
  if (!lobbyEl) return;
  lobbyEl.classList.remove('on');
  document.body.classList.remove('lobby-mode');
  lobbyDialogClose();
}
function lobbyDialogClose() { const d = $('lobby-dialog'); if (d) d.classList.add('hidden'); }
function lobbyDialog(kicker, title, body) {
  $('ld-kicker').textContent = kicker;
  $('ld-title').textContent = title;
  $('ld-body').innerHTML = body;
  $('lobby-dialog').classList.remove('hidden');
}
function startFromLobby(i, opts) {
  opts = opts || {};
  sfx.tap();
  let seen = {};
  try { seen = JSON.parse(localStorage.getItem(INTRO_KEY) || '{}') || {}; } catch (_) {}
  const intro = opts.intro === true || (opts.intro !== false && !seen[i]);
  setLevel(i, intro);
  if (intro) { seen[i] = 1; try { localStorage.setItem(INTRO_KEY, JSON.stringify(seen)); } catch (_) {} }
  enterArena();
  if (opts.demo && i === 0) {
    state.demo = true;
    $('btn-demo').textContent = '停止演示';
    toast('自动绕圈：看车尾画出的圆', 'good');
  }
}
function setLobbyNav(act) {
  document.querySelectorAll('.l-nav button').forEach(b => b.classList.toggle('active', b.dataset.lobby === act));
}
if (lobbyEl) {
  lobbyEl.addEventListener('click', e => {
    const lv = e.target.closest('[data-level]');
    if (lv) { startFromLobby(Number(lv.dataset.level) || 0, { demo: lv.dataset.demo === '1' }); return; }
    const btn = e.target.closest('[data-lobby]');
    if (!btn) return;
    const act = btn.dataset.lobby;
    sfx.tap();
    if (act === 'home') {
      lobbyDialogClose(); setLobbyNav('home');
      const c = lobbyEl.querySelector('.l-content'); if (c) c.scrollTop = 0;
    } else if (act === 'levels') {
      setLobbyNav('levels');
      const c = lobbyEl.querySelector('.l-content'); if (c) c.scrollTop = c.scrollHeight;
      const t = lobbyEl.querySelector('.l-section-title'); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'center' });
      const grid = lobbyEl.querySelector('.l-levels');
      if (grid) { grid.classList.add('flash'); setTimeout(() => grid.classList.remove('flash'), 900); }
      toast('已定位到经典初级场四大关卡，点卡片即可开始', 'good');
    } else if (act === 'race') {
      startFromLobby(state.index, { intro: false });
    } else if (act === 'incident') {
      window.location.href = 'incidents.html';
    } else if (act === 'help') {
      lobbyDialog('操作指南', '怎么玩',
        `<p>选择关卡卡片后进入<b>全屏操作区</b>，整个屏幕都是驾驶区，没有网页外壳。</p>
         <p><b>键盘</b>：W/A/S/D 或方向键驾驶，C 回正，空格刹停，R 重来，V 切换视角，Esc 返回大厅。</p>
         <p><b>手机</b>：左侧打方向，右侧前进/倒车/刹车，横屏时拇指刚好落在操作区。</p>
         <p><b>手柄</b>：左摇杆转向，RT 前进，LT 倒车，X 回正，Start 暂停菜单。</p>
         <p>核心原理只有一句：<b>只有前轮会转向，后轮永远沿着车身方向走。</b></p>`);
    } else if (act === 'achievements') {
      const got = Object.keys(ACHIEVEMENTS).filter(k => unlocked[k]);
      lobbyDialog('成长记录', '成就与段位',
        `<p>当前段位：<b>${rankOf(totalStars())}</b>　★ ${totalStars()} / 9</p>
         <p>已解锁 ${got.length} / ${Object.keys(ACHIEVEMENTS).length} 个成就：</p>
         <p>${got.length ? got.map(k => '🏆 ' + ACHIEVEMENTS[k]).join('<br>') : '还没有解锁成就。第一关开起来就能拿到「初次上路」和「角度实验家」。'}</p>`);
    } else if (act === 'more') {
      lobbyDialog('关于', '更多内容',
        `<p>版本 v2.2.0 · WebGL2 三维视角 + WASM 物理内核。</p>
         <p>「实战处置」模块有 12 个真实路况险情与保险自费计算器；「转向实验台」可以固定转角看车尾画圆。</p>
         <p>全部资源离线可用，成绩只保存在本机，不上传。</p>`);
    }
  });
  $('ld-close').addEventListener('click', lobbyDialogClose);
  $('lobby-dialog').addEventListener('click', e => { if (e.target === $('lobby-dialog')) lobbyDialogClose(); });
  $('lobby-sound').addEventListener('click', () => {
    state.soundOn = !state.soundOn;
    const b = $('lobby-sound');
    b.textContent = state.soundOn ? '🔊' : '🔇';
    b.classList.toggle('off', !state.soundOn);
    b.title = state.soundOn ? '音效已开' : '音效已关';
    if (state.soundOn) sfx.tap();
  });
  $('lobby-view').addEventListener('click', cycleView);
}

window.addEventListener('resize', () => { fitArena(); checkRotateGate(); });
window.addEventListener('orientationchange', () => setTimeout(() => { fitArena(); checkRotateGate(); }, 200));

function toast(msg, kind) {
  const el = $('toast');
  el.textContent = msg;
  el.className = 'toast show' + (kind ? ' ' + kind : '');
  state.toastTimer = 2600;
}
function showModal(intro, onAction) {
  $('modal-kicker').textContent = intro.kicker;
  $('modal-title').textContent = intro.title;
  $('modal-body').innerHTML = intro.body;
  const box = $('modal-actions'); box.innerHTML = '';
  (intro.actions || [{ label: '明白，开始', primary: true, act: 'close' }]).forEach(a => {
    const b = document.createElement('button');
    b.className = 'modal-btn' + (a.primary ? '' : ' sec');
    b.textContent = a.label;
    b.onclick = () => { if (onAction) onAction(a.act); $('overlay').classList.add('hidden'); };
    box.appendChild(b);
  });
  $('overlay').classList.remove('hidden');
}
function setLevel(i, showIntro) {
  state.index = i;
  state.startTime = performance.now();
  const lv = levels[i];
  state.car = Object.assign({}, lv.start);
  state.trails = { fl: [], fr: [], rl: [], rr: [] };
  state.goalTimer = 0; state.crashTimer = 0; state.won = false; state.demo = false;
  state.ghost = null;
  state.tries = 0;
  document.querySelectorAll('.tab').forEach((t, k) => t.classList.toggle('active', k === i));
  document.querySelectorAll('.arena-tab').forEach((t, k) => t.classList.toggle('active', k === i));
  updateRankUI();
  $('lesson-title').textContent = lv.name;
  $('lesson-body').innerHTML = lv.lesson;
  $('goal-line').textContent = lv.goalText;
  const shortBadges = { lab: '自由练习', reverse: '项目 02', parallel: '项目 03', corner: '项目 04' };
  $('stage-badge').textContent = (canvasEl.clientWidth < 700 && shortBadges[lv.key]) ? shortBadges[lv.key] : lv.badge;
  $('btn-ghost').hidden = (i !== 2);
  $('btn-demo').style.display = (i === 0) ? '' : 'none';
  $('lab-card').style.display = (i === 0) ? '' : 'none';
  $('hud-tries').textContent = '0';
  const r3d = getRenderer();
  if (r3d) r3d.setLevel(lv);
  if (showIntro !== false) {
    showModal(lv.intro, act => { if (act === 'ghost') { startGhost(); toast('幽灵车正在尝试前进入位…'); } });
  }
}
function updateReadouts() {
  const c = state.car, d = c.delta;
  const degv = Math.round(Math.abs(deg(d)));
  const R = Math.abs(d) > 0.012 ? CAR.wb / Math.abs(Math.tan(d)) : Infinity;
  const half = CAR.track / 2;
  const diff = Math.abs(d) > 0.012
    ? Math.sqrt((R + half) ** 2 + CAR.wb ** 2) - (R - half) : 0;
  $('hud-speed').textContent = Math.abs(c.v).toFixed(1);
  $('hud-steer').textContent = degv;
  $('hud-radius').textContent = isFinite(R) ? R.toFixed(1) : '∞';
  const gear = $('race-gear'), speed = $('race-speed');
  const gearText = c.v > 0.05 ? 'D' : c.v < -0.05 ? 'R' : 'N';
  if (gear) gear.textContent = gearText;
  if (speed) speed.textContent = Math.abs(c.v).toFixed(1);
  const h3speed = $('hud3d-speed'), h3time = $('hud3d-time'), h3gear = $('hud3d-gear');
  if (h3speed) h3speed.textContent = (Math.abs(c.v) * 3.6).toFixed(0);
  if (h3time) h3time.textContent = ((performance.now() - state.startTime) / 1000).toFixed(1);
  if (h3gear) h3gear.textContent = gearText;
  $('ro-steer').textContent = degv + '°' + (d < -0.01 ? ' 左' : d > 0.01 ? ' 右' : '');
  $('ro-radius').textContent = isFinite(R) ? R.toFixed(1) + ' m' : '∞（直行）';
  $('ro-diff').textContent = diff.toFixed(2) + ' m';
  $('ro-track').textContent = Math.abs(d) > 0.012 ? '圆弧' : '直线';
}
function updateDemoLabel() {
  const a = state.demoAngle;
  $('demo-angle-val').textContent = a + '°';
  $('demo-radius').textContent = (CAR.wb / Math.tan(rad(a))).toFixed(1);
}

/* ---------------- 主循环 ---------------- */
let lastTime = performance.now();
function loop(now) {
  const rawDt = (now - lastTime) / 1000 || 0;
  const dt = Math.min(0.033, rawDt);
  lastTime = now;
  const lv = levels[state.index], car = state.car;

  // 输入合并（键盘 / 触控 / 手柄）
  pollGamepad();
  const input = {
    left: !!(state.keys.left || state.touch.left || gp.left),
    right: !!(state.keys.right || state.touch.right || gp.right),
    up: !!(state.keys.up || state.touch.up || gp.up),
    down: !!(state.keys.down || state.touch.down || gp.down),
    brake: !!(state.keys.brake || gp.brake),
    center: state.centerPulse
  };
  state.centerPulse = false;
  if ((input.up || input.down) && !unlocked.FIRST_DRIVE) unlock('FIRST_DRIVE');

  if (state.demo && state.index === 0) {
    car.delta = rad(state.demoAngle);
    car.v = Math.max(car.v, 2.2);
    stepVehicle(car, { center: false, left: false, right: false, up: false, down: false }, dt);
  } else if (state.crashTimer <= 0 && !state.won) {
    stepVehicle(car, input, dt);
  }

  if (state.crashTimer > 0) {
    state.crashTimer -= dt;
    if (state.crashTimer <= 0) {
      Object.assign(car, lv.start);
      state.trails = { fl: [], fr: [], rl: [], rr: [] };
      state.goalTimer = 0;
    }
  } else if (state.crashTimer <= 0 && !state.won) {
    const hit = checkCrash(car, lv.walls);
    if (hit) {
      state.tries++;
      sfx.hit();
      $('hud-tries').textContent = state.tries;
      state.crashTimer = 1.1;
      toast(`撞到「${hit}」——重来一次，想想刚才方向打早了还是回晚了`, 'bad');
    } else if (lv.goal && inGoal(car, lv.goal)) {
      state.goalTimer += dt;
      if (state.goalTimer > 0.45) {
        state.won = true;
        sfx.win();
        const stars = starsFor(state.tries);
        const secs = Math.max(0.1, (performance.now() - state.startTime) / 1000);
        const prev = progress[lv.key] || { stars: 0, tries: 999 };
        const isBest = stars > prev.stars || (stars === prev.stars && state.tries < prev.tries);
        if (isBest) {
          progress[lv.key] = { stars, tries: state.tries, time: +secs.toFixed(1) };
          saveProgress();
        }
        updateRankUI();
        const ACH_BY_LEVEL = {
          reverse: 'REVERSE_MASTER', parallel: 'PARALLEL_MASTER', corner: 'CORNER_MASTER'
        };
        if (ACH_BY_LEVEL[lv.key]) unlock(ACH_BY_LEVEL[lv.key]);
        if (stars === 3) unlock('CLEAN_RUN');
        if (SCORED.every(i => starsOf(i) > 0)) unlock('ALL_PROJECTS');
        if (totalStars() >= 9) unlock('LEGEND');
        showModal({
          kicker: '项目通过 · 结算',
          title: stars === 3 ? '完美！一次没撞' : stars === 2 ? '过了，还能更稳' : '过关了，再练一次会更顺',
          body: `<div class="result-stars">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</div>
            <div class="result-grid">
              <div><span>本次碰撞</span><b>${state.tries}</b></div>
              <div><span>用时</span><b>${secs.toFixed(1)}s</b></div>
              <div><span>累计星数</span><b>${totalStars()}/9</b></div>
            </div>
            <div class="result-rank">当前段位：${rankOf(totalStars())}${isBest ? '　· 新纪录！' : ''}</div>
            <p>${lv.success}</p>
            <p>物理层里那两条橙线是<b>后轮轨迹</b>，蓝线是<b>前轮轨迹</b>。它们不重合的那段，就是<span class="hl">内轮差</span>——所有压线事故都发生在这里。</p>`,
          actions: [
            { label: '再来一次', act: 'again' },
            { label: state.index < levels.length - 1 ? '下一关' : '回到训练场', primary: true, act: 'next' }
          ]
        }, act => {
          if (act === 'again') setLevel(state.index, false);
          else setLevel(state.index < levels.length - 1 ? state.index + 1 : 0, true);
        });
      }
    } else {
      state.goalTimer = 0;
    }
  }

  if (state.demo || Math.abs(car.v) > 0.05 || input.left || input.right) pushTrails(car);
  updateGhost(rawDt);
  if (state.toastTimer > 0) {
    state.toastTimer -= dt * 1000;
    if (state.toastTimer <= 0) $('toast').className = 'toast';
  }

  // 绘制：3D 视角与俯视教学视角共用同一套物理状态
  const r3d = state.viewMode === 'top' ? null : getRenderer();
  if (r3d) {
    canvas.style.visibility = 'hidden';
    const c3 = $('game3d');
    c3.style.visibility = 'visible';
    r3d.setLevel(lv);
    if (state.showPhysics) r3d.updateTrails(state.trails);
    else r3d.updateTrails(null);
    r3d.render(car, state.ghost, dt);
    $('hud3d').classList.add('on');
    $('stage').classList.add('view3d');
  } else {
    canvas.style.visibility = '';
    $('game3d').style.visibility = 'hidden';
    $('hud3d').classList.remove('on');
    $('stage').classList.remove('view3d');
    asphalt();
    lv.draw();
    drawGoalZone(lv.goal);
    drawTrails();
    drawPhysicsOverlay(car);
    if (state.crashTimer > 0) {
      ctx.fillStyle = 'rgba(255,107,114,.10)'; ctx.fillRect(0, 0, CW, CH);
    }
    drawCar(car);
    if (state.ghost) {
      drawCar(state.ghost.car, { ghost: true });
      if (state.ghost.hit && state.ghost.hitAt) {
        drawCallout(state.ghost.hitAt.x, state.ghost.hitAt.y,
          '前进入位：前轮会转、后轮不会转。车头刚想扎进车位，后轮还留在车道上，保险杠已经蹭到「' + state.ghost.hit + '」。倒车时正好相反：后轮先进位，前轮在外面摆动。');
      }
    }
  }

  if (state.frame++ % 4 === 0) updateReadouts();
  requestAnimationFrame(loop);
}

/* ---------------- 事件绑定 ---------------- */
document.querySelectorAll('.tab').forEach(btn => {
  btn.addEventListener('click', () => setLevel(parseInt(btn.dataset.level, 10), true));
});
function setPhysics(on) {
  state.showPhysics = !!on;
  $('btn-physics').textContent = '物理层 · ' + (state.showPhysics ? '开' : '关');
  $('btn-physics').classList.toggle('active', state.showPhysics);
  $('chk-physics').checked = state.showPhysics;
  const ab = $('arena-physics');
  ab.classList.toggle('off', !state.showPhysics);
  ab.textContent = state.showPhysics ? '◎' : '◌';
}
/* 视角切换：俯视教学 → 追尾视角 → 第一人称，循环切换 */
function syncViewUI() {
  const v = VIEWS.find(x => x.id === state.viewMode) || VIEWS[1];
  const bv = $('btn-view'); if (bv) bv.textContent = '🎥 ' + v.label + '（V 切换）';
  const ab = $('arena-view');
  if (ab) { ab.textContent = v.icon; ab.title = '当前视角：' + v.label + '（按 V 切换）'; ab.classList.toggle('view-3d', v.id !== 'top'); }
  const lv = $('lobby-view-label'); if (lv) lv.textContent = v.label;
  const lo = $('lobby-view'); if (lo) lo.title = '当前视角：' + v.label + '（点击或按 V 切换）';
  const r = getRenderer(); if (r) r.setView(v.id);
}
function cycleView() {
  const r = getRenderer();
  if (!r) { toast('当前环境不支持 WebGL2，已保持俯视教学视角', 'bad'); return; }
  const i = VIEWS.findIndex(v => v.id === state.viewMode);
  const v = VIEWS[(i + 1) % VIEWS.length];
  state.viewMode = v.id;
  r.setView(v.id);
  syncViewUI();
  toast('视角：' + v.label + (v.id === 'top' ? ' · 教学叠加层可见' : ' · WebGL2 实时渲染') + ' · 按 V 可继续切换', 'good');
}
$('btn-view').addEventListener('click', () => { sfx.tap(); cycleView(); });
$('arena-view').addEventListener('click', () => { sfx.tap(); cycleView(); });

$('btn-restart').addEventListener('click', () => { sfx.tap(); setLevel(state.index, false); });
$('btn-physics').addEventListener('click', () => { sfx.tap(); setPhysics(!state.showPhysics); });
$('chk-physics').addEventListener('change', e => setPhysics(e.target.checked));

$('btn-arena').addEventListener('click', enterArena);
$('btn-quit').addEventListener('click', () => { sfx.tap(); quitGame(); });
$('arena-quit').addEventListener('click', () => { sfx.tap(); quitGame(); });
$('arena-exit').addEventListener('click', () => { sfx.tap(); exitArena(); });
$('arena-physics').addEventListener('click', () => { sfx.tap(); setPhysics(!state.showPhysics); });
$('arena-tabs').addEventListener('click', e => {
  const b = e.target.closest('.arena-tab'); if (!b) return;
  sfx.tap();
  setLevel(parseInt(b.dataset.level, 10), true);
});
$('arena-lesson').addEventListener('click', () => {
  sfx.tap();
  const lv = levels[state.index];
  showModal({
    kicker: '原理速览', title: lv.name, body: lv.lesson,
    actions: [{ label: '继续练习', primary: true, act: 'close' }]
  });
});
$('demo-angle').addEventListener('input', e => {
  state.demoAngle = parseFloat(e.target.value);
  updateDemoLabel();
  if (state.demoAngle >= 35) unlock('TURN_EXPLORER');
});
$('btn-demo').addEventListener('click', () => {
  state.demo = !state.demo;
  $('btn-demo').textContent = state.demo ? '停止演示' : '自动绕圈';
  if (state.demo) {
    state.car = Object.assign({}, levels[0].start);
    state.trails = { fl: [], fr: [], rl: [], rr: [] };
  }
});
$('btn-ghost').addEventListener('click', () => { startGhost(); toast('幽灵车正在尝试前进入位…'); });

const keyMap = {
  w: 'up', W: 'up', ArrowUp: 'up', s: 'down', S: 'down', ArrowDown: 'down',
  a: 'left', A: 'left', ArrowLeft: 'left', d: 'right', D: 'right', ArrowRight: 'right',
  c: 'center', C: 'center', ' ': 'brake'
};
window.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    const d = $('lobby-dialog');
    if (d && !d.classList.contains('hidden')) { lobbyDialogClose(); return; }
    if (state.arena) { exitArena(); return; }
  }
  if (e.key === 'v' || e.key === 'V') { cycleView(); return; }
  const k = keyMap[e.key];
  if (!k) return;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  if (k === 'center') state.centerPulse = true;
  else state.keys[k] = true;
});
window.addEventListener('keyup', e => {
  const k = keyMap[e.key];
  if (k && k !== 'center') state.keys[k] = false;
});
window.addEventListener('blur', () => { state.keys = {}; state.touch = {}; });

const rotateClose = $('rotate-close');
if (rotateClose) rotateClose.addEventListener('click', () => $('rotate-tip').classList.add('dismissed'));

document.querySelectorAll('.ctrl-btn, .race-btn').forEach(btn => {
  const key = btn.dataset.key;
  const on = e => {
    e.preventDefault();
    if (key === 'center') state.centerPulse = true;
    else state.touch[key] = true;
    btn.classList.add('pressed');
    try { btn.setPointerCapture(e.pointerId); } catch (_) {}
  };
  const off = e => {
    e.preventDefault();
    if (key !== 'center') state.touch[key] = false;
    btn.classList.remove('pressed');
  };
  btn.addEventListener('pointerdown', on);
  btn.addEventListener('pointerup', off);
  btn.addEventListener('pointercancel', off);
  btn.addEventListener('lostpointercapture', off);
});

$('rotate-go').addEventListener('click', async () => {
  sfx.tap();
  await lockLandscape();
  setTimeout(checkRotateGate, 350);
});
$('rotate-stay').addEventListener('click', () => {
  sfx.tap();
  state.portraitOK = true;
  $('rotate-gate').classList.remove('show');
  requestAnimationFrame(fitArena);
});

/* ---------------- 移动端手势保护：杜绝误触缩放 ---------------- */
(function preventZoom() {
  // iOS Safari 原生捏合手势（Chrome 无此事件）
  ['gesturestart', 'gesturechange', 'gestureend'].forEach(type => {
    document.addEventListener(type, e => e.preventDefault(), { passive: false });
  });
  // 双指触摸一律拦截
  document.addEventListener('touchstart', e => {
    if (e.touches.length > 1) e.preventDefault();
  }, { passive: false });
  document.addEventListener('touchmove', e => {
    if (e.touches.length > 1) e.preventDefault();
  }, { passive: false });
  // 快速连点被识别成双击缩放：拦截第二次 tap 与 dblclick
  let lastTap = 0, lastX = 0, lastY = 0;
  document.addEventListener('touchend', e => {
    if (e.touches.length) return;
    const t = e.changedTouches[0]; if (!t) return;
    const now = Date.now();
    if (now - lastTap < 350 && Math.hypot(t.clientX - lastX, t.clientY - lastY) < 30) {
      e.preventDefault();
    }
    lastTap = now; lastX = t.clientX; lastY = t.clientY;
  }, { passive: false });
  document.addEventListener('dblclick', e => {
    if (!e.target.closest || !e.target.closest('input, textarea, [contenteditable="true"]')) e.preventDefault();
  });
  // 兜底：iOS 会忽略 user-scalable=no，若已放大则临时改写 viewport 强制复位
  const meta = document.querySelector('meta[name="viewport"]');
  if (window.visualViewport && meta) {
    const original = meta.getAttribute('content');
    let fixing = false;
    window.visualViewport.addEventListener('resize', () => {
      if (window.visualViewport.scale <= 1.01 || fixing) return;
      fixing = true;
      meta.setAttribute('content', original.replace(/user-scalable\s*=\s*no/i, 'user-scalable=yes'));
      requestAnimationFrame(() => requestAnimationFrame(() => {
        meta.setAttribute('content', original);
        fixing = false;
      }));
    });
  }
})();

/* ---------------- 启动 ---------------- */
/* 启动：支持 ?level=2&skip=1&ghost=1 / ?level=0&demo=1 用于截图与演示 */
const params = new URLSearchParams(location.search);
const initialLevel = Math.max(0, Math.min(levels.length - 1, parseInt(params.get('level') || '0', 10) || 0));
const skipIntro = params.get('skip') === '1';

syncViewUI();

$('version-tag-page').textContent = 'v' + VERSION;
$('version-tag-arena').textContent = 'v' + VERSION;
if ($('lobby-ver')) $('lobby-ver').textContent = 'v' + VERSION;
updateDemoLabel();
setLevel(initialLevel, false);
showLobby();
if (params.get('ghost') === '1' && initialLevel === 2) {
  startGhost();
  toast('幽灵车正在尝试前进入位…');
}
if (params.get('demo') === '1' && initialLevel === 0) {
  state.demo = true;
  $('btn-demo').textContent = '停止演示';
}
if (params.get('intro') === '1') showModal(levels[initialLevel].intro);
requestAnimationFrame(loop);
})();
