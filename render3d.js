/* =========================================================================
 * render3d.js — 原生 WebGL2 赛道渲染器（无第三方库、可离线运行）
 * 视角：chase（追尾，参考赛车游戏）/ cockpit（第一人称驾驶舱）
 * 物理坐标沿用 game.js：PX=30 像素/米，theta=0 朝 +X，y 向下对应 +Z
 * ========================================================================= */
(function (global) {
  'use strict';

  const PX = 30;
  const TAU = Math.PI * 2;

  /* ---------- 最小矩阵库 ---------- */
  const M4 = {
    ident() {
      return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    },
    perspective(fovy, aspect, near, far) {
      const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
      return new Float32Array([
        f / aspect, 0, 0, 0,
        0, f, 0, 0,
        0, 0, (far + near) * nf, -1,
        0, 0, 2 * far * near * nf, 0
      ]);
    },
    lookAt(eye, center, up) {
      let zx = eye[0] - center[0], zy = eye[1] - center[1], zz = eye[2] - center[2];
      let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
      let xx = up[1] * zz - up[2] * zy, xy = up[2] * zx - up[0] * zz, xz = up[0] * zy - up[1] * zx;
      l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
      const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
      return new Float32Array([
        xx, yx, zx, 0,
        xy, yy, zy, 0,
        xz, yz, zz, 0,
        -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
        -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
        -(zx * eye[0] + zy * eye[1] + zz * eye[2]), 1
      ]);
    },
    model(x, y, z, theta) {
      const c = Math.cos(theta), s = Math.sin(theta);
      // 车头局部 +X，绕 Y 轴旋转 -theta 后指向 (cos theta, 0, sin theta)
      return new Float32Array([
        c, 0, -s, 0,
        0, 1, 0, 0,
        s, 0, c, 0,
        x, y, z, 1
      ]);
    }
  };

  /* ---------- 顶点格式：pos3 + normal3 + color4 ---------- */
  const STRIDE = 10 * 4;
  function pushVertex(a, x, y, z, nx, ny, nz, c) {
    a.push(x, y, z, nx, ny, nz, c[0], c[1], c[2], c.length > 3 ? c[3] : 1);
  }
  function pushQuad(a, p0, p1, p2, p3, c) {
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p3[0] - p0[0], vy = p3[1] - p0[1], vz = p3[2] - p0[2];
    // v × u：让水平面的法线朝上（+Y）
    let nx = vy * uz - vz * uy, ny = vz * ux - vx * uz, nz = vx * uy - vy * ux;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    pushVertex(a, ...p0, nx, ny, nz, c);
    pushVertex(a, ...p1, nx, ny, nz, c);
    pushVertex(a, ...p2, nx, ny, nz, c);
    pushVertex(a, ...p0, nx, ny, nz, c);
    pushVertex(a, ...p2, nx, ny, nz, c);
    pushVertex(a, ...p3, nx, ny, nz, c);
  }
  function pushBox(a, cx, cy, cz, w, h, d, c) {
    const x0 = cx - w / 2, x1 = cx + w / 2;
    const y0 = cy, y1 = cy + h;
    const z0 = cz - d / 2, z1 = cz + d / 2;
    pushQuad(a, [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], c);
    pushQuad(a, [x1, y0, z0], [x0, y0, z0], [x0, y0, z1], [x1, y0, z1], c);
    pushQuad(a, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], c);
    pushQuad(a, [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], c);
    pushQuad(a, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], c);
    pushQuad(a, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], c);
  }
  function pushFlatRect(a, x1, z1, x2, z2, y, c) {
    // 从上方看逆时针，避免被背面剔除
    pushQuad(a, [x1, y, z1], [x1, y, z2], [x2, y, z2], [x2, y, z1], c);
  }
  function pushOutline(a, x1, z1, x2, z2, y, h, c) {
    pushBox(a, (x1 + x2) / 2, y, z1, x2 - x1, h, 0.12, c);
    pushBox(a, (x1 + x2) / 2, y, z2, x2 - x1, h, 0.12, c);
    pushBox(a, x1, y, (z1 + z2) / 2, 0.12, h, z2 - z1, c);
    pushBox(a, x2, y, (z1 + z2) / 2, 0.12, h, z2 - z1, c);
  }

  /* ---------- 着色器 ---------- */
  const VS_MAIN = `#version 300 es
  in vec3 aPos; in vec3 aNormal; in vec4 aColor;
  uniform mat4 uProj, uView, uModel;
  out vec3 vNormal; out vec4 vColor; out vec3 vWorld;
  void main() {
    vec4 w = uModel * vec4(aPos, 1.0);
    vWorld = w.xyz;
    vNormal = mat3(uModel) * aNormal;
    vColor = aColor;
    gl_Position = uProj * uView * w;
  }`;

  const FS_MAIN = `#version 300 es
  precision highp float;
  in vec3 vNormal; in vec4 vColor; in vec3 vWorld;
  uniform vec3 uCam; uniform vec3 uLight; uniform float uFogStart; uniform float uAlpha;
  out vec4 fragColor;
  void main() {
    vec3 n = normalize(vNormal);
    vec3 l = normalize(uLight);
    float diff = max(dot(n, l), 0.0);
    vec3 v = normalize(uCam - vWorld);
    vec3 h = normalize(l + v);
    float spec = pow(max(dot(n, h), 0.0), 28.0) * 0.22;
    vec3 col = vColor.rgb * (0.62 + diff * 0.55) + vec3(spec);
    float dist = length(uCam - vWorld);
    float fog = clamp((dist - uFogStart) / 220.0, 0.0, 0.78);
    col = mix(col, vec3(0.69, 0.85, 0.98), fog);
    fragColor = vec4(col, vColor.a * uAlpha);
  }`;

  const VS_SKY = `#version 300 es
  out vec2 vUv;
  void main() {
    vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
    vUv = p;
    gl_Position = vec4(p * 2.0 - 1.0, 0.999, 1.0);
  }`;

  const FS_SKY = `#version 300 es
  precision highp float;
  in vec2 vUv;
  out vec4 fragColor;
  void main() {
    float t = clamp(vUv.y, 0.0, 1.0);
    vec3 sky = mix(vec3(0.93, 0.97, 1.0), vec3(0.25, 0.58, 0.92), t);
    // 简单程序化云带
    float band = sin(vUv.x * 9.0 + sin(vUv.x * 21.0) * 0.6) * 0.5 + 0.5;
    float cloud = smoothstep(0.72, 0.93, band) * smoothstep(0.30, 0.55, t) * (1.0 - smoothstep(0.68, 0.86, t));
    sky = mix(sky, vec3(1.0), cloud * 0.85);
    fragColor = vec4(sky, 1.0);
  }`;

  function compile(gl, type, src) {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error('Shader 编译失败: ' + gl.getShaderInfoLog(sh));
    }
    return sh;
  }
  function program(gl, vs, fs) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
    gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error('Shader 链接失败: ' + gl.getProgramInfoLog(p));
    }
    return p;
  }

  /* ---------- 静态场景生成 ---------- */
  const COLORS = {
    grass: [0.34, 0.58, 0.30], asphalt: [0.17, 0.19, 0.23],
    line: [0.92, 0.94, 0.96], curbA: [0.92, 0.24, 0.20], curbB: [0.95, 0.95, 0.96],
    wall: [0.98, 0.62, 0.16], wallTop: [0.99, 0.85, 0.42],
    goal: [0.16, 0.86, 0.52, 0.34], goalEdge: [0.16, 0.95, 0.58],
    stand: [0.12, 0.32, 0.62], standAlt: [0.16, 0.46, 0.78],
    building: [0.78, 0.36, 0.26], building2: [0.88, 0.72, 0.42],
    pole: [0.70, 0.74, 0.78], lamp: [1.0, 0.94, 0.68],
    tree: [0.16, 0.48, 0.24], shadow: [0.05, 0.08, 0.12, 0.30]
  };

  const ROADS = {
    lab: [{ x1: 9, z1: 11, x2: 25, z2: 22 }],
    reverse: [
      { x1: 8, z1: 15, x2: 27, z2: 23 },
      { x1: 13.6, z1: 7.5, x2: 19.6, z2: 15.3 }
    ],
    parallel: [{ x1: 2, z1: 9, x2: 34, z2: 17 }],
    corner: [
      { x1: 1, z1: 12.3, x2: 24, z2: 16.4 },
      { x1: 18.6, z1: 5, x2: 24, z2: 13 }
    ]
  };

  // 用固定种子生成装饰，保证每次布局一致
  function seeded(seed) {
    let s = seed >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  function buildScene(key, walls, goal, start) {
    const v = [];
    // 地面
    pushFlatRect(v, -60, -60, 90, 80, 0, COLORS.grass);

    // 赛道
    const roads = ROADS[key] || ROADS.lab;
    roads.forEach(r => {
      pushFlatRect(v, r.x1, r.z1, r.x2, r.z2, 0.012, COLORS.asphalt);
      // 路缘（红白相间）
      const n = Math.max(4, Math.floor((r.x2 - r.x1) / 1.6));
      for (let i = 0; i < n; i++) {
        const a = r.x1 + (r.x2 - r.x1) * i / n;
        const b = r.x1 + (r.x2 - r.x1) * (i + 1) / n;
        const c = i % 2 ? COLORS.curbA : COLORS.curbB;
        pushBox(v, (a + b) / 2, 0.012, r.z1 - 0.12, b - a, 0.10, 0.24, c);
        pushBox(v, (a + b) / 2, 0.012, r.z2 + 0.12, b - a, 0.10, 0.24, c);
      }
      const m = Math.max(4, Math.floor((r.z2 - r.z1) / 1.6));
      for (let i = 0; i < m; i++) {
        const a = r.z1 + (r.z2 - r.z1) * i / m;
        const b = r.z1 + (r.z2 - r.z1) * (i + 1) / m;
        const c = i % 2 ? COLORS.curbA : COLORS.curbB;
        pushBox(v, r.x1 - 0.12, 0.012, (a + b) / 2, 0.24, 0.10, b - a, c);
        pushBox(v, r.x2 + 0.12, 0.012, (a + b) / 2, 0.24, 0.10, b - a, c);
      }
      // 中心虚线（沿长边）
      if (r.z2 - r.z1 > r.x2 - r.x1) {
        for (let z = r.z1 + 1; z < r.z2 - 1; z += 2.4) {
          pushBox(v, (r.x1 + r.x2) / 2, 0.022, z, 0.10, 0.012, 1.1, COLORS.line);
        }
      } else {
        for (let x = r.x1 + 1; x < r.x2 - 1; x += 2.4) {
          pushBox(v, x, 0.022, (r.z1 + r.z2) / 2, 1.1, 0.012, 0.10, COLORS.line);
        }
      }
    });

    // 关卡墙 / 车辆障碍
    (walls || []).forEach(w => {
      const x = w.x / PX, z = w.y / PX, wid = w.w / PX, dep = w.h / PX;
      if (/车/.test(w.label || '')) {
        const body = /前车/.test(w.label) ? [0.86, 0.22, 0.18] : [0.20, 0.32, 0.62];
        pushBox(v, x, 0.02, z, wid, 0.72, dep, body);
        pushBox(v, x, 0.74, z + dep * 0.05, wid * 0.56, 0.34, dep * 0.86, [0.10, 0.16, 0.28]);
        pushBox(v, x - wid * 0.46, 0.30, z - dep * 0.5 - 0.02, 0.12, 0.16, 0.08, [1.0, 0.86, 0.42]);
        pushBox(v, x + wid * 0.46, 0.30, z - dep * 0.5 - 0.02, 0.12, 0.16, 0.08, [1.0, 0.86, 0.42]);
      } else {
        pushBox(v, x, 0.012, z, wid, 0.32, dep, COLORS.wall);
        pushBox(v, x, 0.34, z, wid, 0.06, dep, COLORS.wallTop);
      }
    });

    // 目标区域
    if (goal) {
      const gx1 = goal.x1 / PX, gx2 = goal.x2 / PX, gz1 = goal.y1 / PX, gz2 = goal.y2 / PX;
      pushFlatRect(v, gx1, gz1, gx2, gz2, 0.03, COLORS.goal);
      pushOutline(v, gx1, gz1, gx2, gz2, 0.032, 0.16, COLORS.goalEdge);
    }

    // 起点格线
    if (start) {
      const sx = start.x / PX, sz = start.y / PX;
      for (let i = -2; i <= 2; i++) {
        pushBox(v, sx, 0.028, sz + i * 0.34, 0.34, 0.012, 0.34,
          i % 2 ? [0.95, 0.95, 0.96] : [0.10, 0.12, 0.16]);
      }
    }

    // 场景装饰：看台、灯塔、远处建筑、树
    const rnd = seeded(1337);
    const cx = (roads[0].x1 + roads[0].x2) / 2;
    const cz = (roads[0].z1 + roads[0].z2) / 2;
    for (let i = 0; i < 7; i++) {
      const bx = cx - 22 + i * 7.2;
      const c = i % 2 ? COLORS.stand : COLORS.standAlt;
      pushBox(v, bx, 0, cz - 11.5, 5.6, 1.8 + rnd() * 0.8, 2.0, c);
      pushBox(v, bx, 2.0, cz - 11.5, 5.8, 0.18, 2.2, COLORS.line);
      pushBox(v, bx, 0, cz + 12.5, 5.6, 1.6 + rnd() * 0.9, 2.0, c);
    }
    for (let i = 0; i < 4; i++) {
      const px = cx - 18 + i * 12;
      const pz = i % 2 ? cz - 13.5 : cz + 14.5;
      pushBox(v, px, 0, pz, 0.22, 7.5, 0.22, COLORS.pole);
      pushBox(v, px, 7.5, pz, 1.5, 0.22, 0.7, COLORS.lamp);
    }
    for (let i = 0; i < 16; i++) {
      const bx = -40 + rnd() * 110;
      const bz = -38 + rnd() * 95;
      if (Math.abs(bx - cx) < 22 && Math.abs(bz - cz) < 18) continue;
      const h = 5 + rnd() * 14;
      const c = rnd() > 0.5 ? COLORS.building : COLORS.building2;
      pushBox(v, bx, 0, bz, 3 + rnd() * 5, h, 3 + rnd() * 5, c);
    }
    for (let i = 0; i < 18; i++) {
      const tx = -30 + rnd() * 90, tz = -28 + rnd() * 80;
      if (Math.abs(tx - cx) < 18 && Math.abs(tz - cz) < 16) continue;
      pushBox(v, tx, 0, tz, 0.35, 2.6, 0.35, [0.36, 0.22, 0.12]);
      pushBox(v, tx, 1.4, tz, 2.0, 2.4, 2.0, COLORS.tree);
    }
    return new Float32Array(v);
  }

  function buildCarMesh(ghost) {
    const v = [];
    const body = ghost ? [0.52, 0.36, 0.96, 0.48] : [0.10, 0.48, 0.96];
    const glass = ghost ? [0.70, 0.58, 1.0, 0.42] : [0.06, 0.14, 0.30];
    const trim = ghost ? [0.62, 0.50, 1.0, 0.44] : [0.92, 0.95, 1.0];
    const tire = ghost ? [0.32, 0.28, 0.48, 0.5] : [0.08, 0.09, 0.11];
    // 车身（局部 +X 为车头）
    pushBox(v, 0, 0.16, 0, 4.6, 0.52, 1.82, body);
    pushBox(v, -0.35, 0.68, 0, 2.1, 0.42, 1.48, glass);
    pushBox(v, 2.05, 0.20, 0, 0.5, 0.40, 1.72, trim);
    pushBox(v, -2.18, 0.20, 0, 0.36, 0.38, 1.72, trim);
    // 车轮
    [[1.32, 0.86], [1.32, -0.86], [-1.32, 0.86], [-1.32, -0.86]].forEach(p => {
      pushBox(v, p[0], 0.02, p[1], 0.72, 0.46, 0.34, tire);
    });
    // 头灯 / 尾灯
    [0.58, -0.58].forEach(z => {
      pushBox(v, 2.28, 0.32, z, 0.10, 0.18, 0.34, ghost ? [0.72, 0.70, 1.0, 0.5] : [1.0, 0.96, 0.72]);
      pushBox(v, -2.28, 0.34, z, 0.10, 0.20, 0.36, ghost ? [0.82, 0.56, 1.0, 0.5] : [1.0, 0.12, 0.10]);
    });
    // 底部辉光
    pushBox(v, 0, 0.012, 0, 4.3, 0.02, 1.55,
      ghost ? [0.62, 0.34, 1.0, 0.4] : [0.15, 0.85, 1.0, 0.55]);
    return new Float32Array(v);
  }

  /* ---------- 渲染器 ---------- */
  class TrackRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      const gl = canvas.getContext('webgl2', {
        antialias: true, alpha: false, depth: true, powerPreference: 'high-performance'
      });
      if (!gl) throw new Error('WebGL2 不可用');
      this.gl = gl;
      this.prog = program(gl, VS_MAIN, FS_MAIN);
      this.sky = program(gl, VS_SKY, FS_SKY);
      this.skyVao = gl.createVertexArray();
      this.loc = {
        pos: gl.getAttribLocation(this.prog, 'aPos'),
        nor: gl.getAttribLocation(this.prog, 'aNormal'),
        col: gl.getAttribLocation(this.prog, 'aColor'),
        proj: gl.getUniformLocation(this.prog, 'uProj'),
        view: gl.getUniformLocation(this.prog, 'uView'),
        model: gl.getUniformLocation(this.prog, 'uModel'),
        cam: gl.getUniformLocation(this.prog, 'uCam'),
        light: gl.getUniformLocation(this.prog, 'uLight'),
        fog: gl.getUniformLocation(this.prog, 'uFogStart'),
        alpha: gl.getUniformLocation(this.prog, 'uAlpha')
      };
      this.sceneMesh = null;
      this.carMesh = this.makeMesh(buildCarMesh(false));
      this.ghostMesh = this.makeMesh(buildCarMesh(true));
      this.trailMesh = { vao: gl.createVertexArray(), buf: gl.createBuffer(), count: 0 };
      gl.bindVertexArray(this.trailMesh.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.trailMesh.buf);
      gl.enableVertexAttribArray(this.loc.pos);
      gl.vertexAttribPointer(this.loc.pos, 3, gl.FLOAT, false, STRIDE, 0);
      gl.enableVertexAttribArray(this.loc.nor);
      gl.vertexAttribPointer(this.loc.nor, 3, gl.FLOAT, false, STRIDE, 12);
      gl.enableVertexAttribArray(this.loc.col);
      gl.vertexAttribPointer(this.loc.col, 4, gl.FLOAT, false, STRIDE, 24);
      gl.bindVertexArray(null);
      this.camPos = [0, 4, 20];
      this.camTarget = [0, 1, 15];
      this.viewMode = 'chase';
      gl.enable(gl.DEPTH_TEST);
      gl.enable(gl.CULL_FACE);
      gl.cullFace(gl.BACK);
      this.ready = true;
    }

    makeMesh(data) {
      const gl = this.gl;
      const vao = gl.createVertexArray(), buf = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(this.loc.pos);
      gl.vertexAttribPointer(this.loc.pos, 3, gl.FLOAT, false, STRIDE, 0);
      gl.enableVertexAttribArray(this.loc.nor);
      gl.vertexAttribPointer(this.loc.nor, 3, gl.FLOAT, false, STRIDE, 12);
      gl.enableVertexAttribArray(this.loc.col);
      gl.vertexAttribPointer(this.loc.col, 4, gl.FLOAT, false, STRIDE, 24);
      gl.bindVertexArray(null);
      return { vao, buf, count: data.length / 10 };
    }

    setLevel(level) {
      if (!level || (this.currentKey === level.key && this.sceneMesh)) return;
      if (this.sceneMesh) this.gl.deleteBuffer(this.sceneMesh.buf), this.gl.deleteVertexArray(this.sceneMesh.vao);
      this.currentKey = level.key;
      this.sceneMesh = this.makeMesh(buildScene(level.key, level.walls, level.goal, level.start));
      this.camPos = null;
    }

    setView(mode) { this.viewMode = mode; }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(this.canvas.clientWidth * dpr));
      const h = Math.max(1, Math.round(this.canvas.clientHeight * dpr));
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w; this.canvas.height = h;
      }
      this.gl.viewport(0, 0, w, h);
    }

    updateTrails(trails) {
      const v = [];
      const add = (arr, color) => {
        if (!arr || arr.length < 2) return;
        for (let i = 1; i < arr.length; i++) {
          const a = arr[i - 1], b = arr[i];
          pushVertex(v, a.x / PX, 0.07, a.y / PX, 0, 1, 0, color);
          pushVertex(v, b.x / PX, 0.07, b.y / PX, 0, 1, 0, color);
        }
      };
      if (trails) {
        add(trails.fl, [0.22, 0.72, 1.0, 0.95]);
        add(trails.fr, [0.22, 0.72, 1.0, 0.95]);
        add(trails.rl, [1.0, 0.56, 0.16, 0.95]);
        add(trails.rr, [1.0, 0.56, 0.16, 0.95]);
      }
      const gl = this.gl;
      gl.bindBuffer(gl.ARRAY_BUFFER, this.trailMesh.buf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.DYNAMIC_DRAW);
      this.trailMesh.count = v.length / 10;
    }

    updateCamera(car, dt) {
      const x = car.x / PX, z = car.y / PX, th = car.theta;
      const fx = Math.cos(th), fz = Math.sin(th);
      let eye, target;
      if (this.viewMode === 'cockpit') {
        // 相机放在车头前缘略上方，避免自己的车头挡住下半屏
        eye = [x + fx * 2.35, 1.22, z + fz * 2.35];
        target = [x + fx * 16, 1.05, z + fz * 16];
      } else {
        const back = 7.2 + Math.min(2.4, Math.abs(car.v) * 0.7);
        eye = [x - fx * back, 3.7, z - fz * back];
        target = [x + fx * 5.5, 1.2, z + fz * 5.5];
      }
      if (!this.camPos) { this.camPos = eye; this.camTarget = target; }
      const k = 1 - Math.exp(-(this.viewMode === 'cockpit' ? 16 : 7) * Math.min(dt, 0.1));
      for (let i = 0; i < 3; i++) {
        this.camPos[i] += (eye[i] - this.camPos[i]) * k;
        this.camTarget[i] += (target[i] - this.camTarget[i]) * k;
      }
    }

    render(car, ghost, dt) {
      if (!this.ready) return;
      const gl = this.gl;
      this.resize();
      this.updateCamera(car, dt || 0.016);
      const aspect = this.canvas.width / this.canvas.height;
      const fov = (this.viewMode === 'cockpit' ? 72 : 64) * Math.PI / 180;
      const proj = M4.perspective(fov, aspect, 0.1, 400);
      const view = M4.lookAt(this.camPos, this.camTarget, [0, 1, 0]);

      gl.clearColor(0.75, 0.89, 0.98, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      // 天空：关闭深度写入
      gl.useProgram(this.sky);
      gl.bindVertexArray(this.skyVao);
      gl.depthMask(false);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.depthMask(true);

      gl.useProgram(this.prog);
      gl.uniformMatrix4fv(this.loc.proj, false, proj);
      gl.uniformMatrix4fv(this.loc.view, false, view);
      gl.uniform3fv(this.loc.cam, this.camPos);
      gl.uniform3f(this.loc.light, 0.48, 0.80, -0.36);
      gl.uniform1f(this.loc.fog, this.viewMode === 'cockpit' ? 65 : 85);
      gl.uniform1f(this.loc.alpha, 1);

      // 静态场景
      if (this.sceneMesh) {
        gl.uniformMatrix4fv(this.loc.model, false, M4.ident());
        gl.bindVertexArray(this.sceneMesh.vao);
        gl.drawArrays(gl.TRIANGLES, 0, this.sceneMesh.count);
      }

      // 轨迹线
      if (this.trailMesh.count) {
        gl.uniformMatrix4fv(this.loc.model, false, M4.ident());
        gl.bindVertexArray(this.trailMesh.vao);
        gl.drawArrays(gl.LINES, 0, this.trailMesh.count);
      }

      // 幽灵车 / 玩家车
      if (ghost) {
        gl.uniform1f(this.loc.alpha, 0.75);
        gl.uniformMatrix4fv(this.loc.model, false,
          M4.model(ghost.car.x / PX, 0, ghost.car.y / PX, -ghost.car.theta));
        gl.bindVertexArray(this.ghostMesh.vao);
        gl.drawArrays(gl.TRIANGLES, 0, this.ghostMesh.count);
        gl.uniform1f(this.loc.alpha, 1);
      }
      gl.uniformMatrix4fv(this.loc.model, false,
        M4.model(car.x / PX, 0, car.y / PX, -car.theta));
      gl.bindVertexArray(this.carMesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, this.carMesh.count);
      gl.bindVertexArray(null);
    }
  }

  global.TrackRenderer3D = TrackRenderer;
})(window);
