/* 오목 · 렌주 — 화면 · 입력 · 효과음
 * 룰 판정은 renju.js (window.Renju)
 */
(function () {
  'use strict';

  const Renju = window.Renju;
  const SIZE = Renju.SIZE;
  const E = Renju.E;
  const game = new Renju.Game();
  game.phase = 'idle';

  const $ = (id) => document.getElementById(id);

  /* ═══════════════ 효과음 (Web Audio 합성) ═══════════════ */
  const Sound = (function () {
    let ac = null;
    let enabled = true;

    function ensure() {
      if (!enabled) return null;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      if (!ac) {
        try { ac = new AC(); } catch (e) { return null; }
      }
      if (ac.state === 'suspended') { try { ac.resume(); } catch (e) {} }
      return ac;
    }

    function unlock() { ensure(); }

    // 돌 놓는 '딱'
    function place() {
      const a = ensure(); if (!a) return;
      const t = a.currentTime + 0.001;
      const o = a.createOscillator();
      const g = a.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(1150, t);
      o.frequency.exponentialRampToValueAtTime(185, t + 0.06);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.55, t + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.085);
      o.connect(g); g.connect(a.destination);
      o.start(t); o.stop(t + 0.11);

      const n = Math.floor(a.sampleRate * 0.032);
      const buf = a.createBuffer(1, n, a.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
      const src = a.createBufferSource(); src.buffer = buf;
      const bp = a.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 1.0;
      const ng = a.createGain();
      ng.gain.setValueAtTime(0.42, t);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.032);
      src.connect(bp); bp.connect(ng); ng.connect(a.destination);
      src.start(t);
    }

    // 승리 팡파레
    function win() {
      const a = ensure(); if (!a) return;
      const t = a.currentTime + 0.03;
      const seq = [
        [523.25, 0.00, 0.16], [659.25, 0.10, 0.16], [783.99, 0.20, 0.16],
        [1046.5, 0.30, 0.24], [1318.51, 0.46, 0.85],
      ];
      seq.forEach(function (it) {
        const f = it[0], st = it[1], dur = it[2];
        [['triangle', 0.30], ['sine', 0.22]].forEach(function (v) {
          const o = a.createOscillator(); const g = a.createGain();
          o.type = v[0]; o.frequency.value = f;
          const s = t + st;
          g.gain.setValueAtTime(0.0001, s);
          g.gain.exponentialRampToValueAtTime(v[1], s + 0.012);
          g.gain.exponentialRampToValueAtTime(0.0001, s + dur + 0.25);
          o.connect(g); g.connect(a.destination);
          o.start(s); o.stop(s + dur + 0.32);
        });
      });
      [1046.5, 1318.51, 1567.98].forEach(function (f) {
        const o = a.createOscillator(); const g = a.createGain();
        o.type = 'sine'; o.frequency.value = f;
        const s = t + 0.5;
        g.gain.setValueAtTime(0.0001, s);
        g.gain.exponentialRampToValueAtTime(0.15, s + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, s + 1.1);
        o.connect(g); g.connect(a.destination);
        o.start(s); o.stop(s + 1.2);
      });
    }

    // 무승부 — 부드러운 두 음
    function drawTone() {
      const a = ensure(); if (!a) return;
      const t = a.currentTime + 0.02;
      [[392.0, 0.0], [293.66, 0.22]].forEach(function (it) {
        const o = a.createOscillator(); const g = a.createGain();
        o.type = 'sine'; o.frequency.value = it[0];
        const s = t + it[1];
        g.gain.setValueAtTime(0.0001, s);
        g.gain.exponentialRampToValueAtTime(0.22, s + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, s + 0.55);
        o.connect(g); g.connect(a.destination);
        o.start(s); o.stop(s + 0.6);
      });
    }

    // 금수 칸을 눌렀을 때의 둔탁한 짧은 소리
    function invalid() {
      const a = ensure(); if (!a) return;
      const t = a.currentTime + 0.001;
      const o = a.createOscillator(); const g = a.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(170, t);
      o.frequency.exponentialRampToValueAtTime(90, t + 0.07);
      g.gain.setValueAtTime(0.22, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.08);
      o.connect(g); g.connect(a.destination);
      o.start(t); o.stop(t + 0.1);
    }

    return {
      unlock, place, win, drawTone, invalid,
      isEnabled: function () { return enabled; },
      setEnabled: function (v) { enabled = !!v; if (enabled) ensure(); },
      toggle: function () { enabled = !enabled; if (enabled) ensure(); return enabled; },
    };
  })();

  /* ═══════════════ 보드 캔버스 ═══════════════ */
  const boardWrap = $('boardWrap');
  const boardCanvas = $('board');
  const bctx = boardCanvas.getContext('2d');
  const baseCanvas = document.createElement('canvas');
  const geom = { S: 0, m: 0, cell: 0, dpr: 1 };

  function roundRectPath(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y);
    c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r);
    c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h);
    c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r);
    c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }

  // 정적 레이어: 원목 판 + 격자 + 화점 + 좌표
  function renderBase() {
    const S = geom.S, m = geom.m, cell = geom.cell, dpr = geom.dpr;
    if (!S) return;
    baseCanvas.width = boardCanvas.width;
    baseCanvas.height = boardCanvas.height;
    const c = baseCanvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);

    const radius = S * 0.045;
    c.save();
    roundRectPath(c, 0, 0, S, S, radius);
    c.clip();

    // 원목 바탕
    const g0 = c.createLinearGradient(0, 0, S, S);
    g0.addColorStop(0, '#e8b56c');
    g0.addColorStop(0.35, '#da9c50');
    g0.addColorStop(0.7, '#cf8f45');
    g0.addColorStop(1, '#bd7a34');
    c.fillStyle = g0;
    c.fillRect(0, 0, S, S);

    // 나뭇결 (결정적 난수)
    let seed = 20261230;
    function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
    c.lineCap = 'round';
    for (let i = 0; i < 78; i++) {
      const y = rnd() * S;
      const amp = 1.2 + rnd() * 5;
      const freq = 0.006 + rnd() * 0.01;
      const ph = rnd() * Math.PI * 2;
      const alpha = 0.035 + rnd() * 0.08;
      c.strokeStyle = rnd() < 0.7
        ? 'rgba(110,62,20,' + alpha.toFixed(3) + ')'
        : 'rgba(255,228,176,' + alpha.toFixed(3) + ')';
      c.lineWidth = 0.5 + rnd() * 1.6;
      c.beginPath();
      for (let x = -10; x <= S + 10; x += 8) {
        const yy = y + Math.sin(x * freq + ph) * amp + Math.sin(x * freq * 2.7 + ph * 1.7) * amp * 0.4;
        if (x === -10) c.moveTo(x, yy); else c.lineTo(x, yy);
      }
      c.stroke();
    }
    // 옹이
    for (let i = 0; i < 3; i++) {
      const kx = rnd() * S, ky = rnd() * S, kr = 9 + rnd() * 22;
      for (let k = 0; k < 4; k++) {
        c.beginPath();
        c.ellipse(kx, ky, kr * (1 - k * 0.18), kr * 0.48 * (1 - k * 0.18), 0.25, 0, Math.PI * 2);
        c.strokeStyle = 'rgba(110,62,20,' + (0.05 + k * 0.012).toFixed(3) + ')';
        c.lineWidth = 1;
        c.stroke();
      }
    }
    // 은은한 광택 + 비네트
    const gl = c.createRadialGradient(S * 0.32, S * 0.24, S * 0.04, S * 0.5, S * 0.5, S * 0.86);
    gl.addColorStop(0, 'rgba(255,242,208,0.22)');
    gl.addColorStop(0.45, 'rgba(255,242,208,0.02)');
    gl.addColorStop(1, 'rgba(70,35,8,0.24)');
    c.fillStyle = gl;
    c.fillRect(0, 0, S, S);
    c.restore();

    // 판 테두리
    c.save();
    roundRectPath(c, 0.75, 0.75, S - 1.5, S - 1.5, radius);
    c.strokeStyle = 'rgba(80,44,14,0.85)';
    c.lineWidth = 1.5;
    c.stroke();
    c.restore();

    // 격자선
    c.strokeStyle = 'rgba(46,26,8,0.82)';
    for (let i = 0; i < 15; i++) {
      const p = m + i * cell;
      c.lineWidth = (i === 0 || i === 14) ? Math.max(1.4, cell * 0.075) : Math.max(0.8, cell * 0.042);
      c.beginPath(); c.moveTo(m, p); c.lineTo(S - m, p); c.stroke();
      c.beginPath(); c.moveTo(p, m); c.lineTo(p, S - m); c.stroke();
    }

    // 화점 5개
    const stars = [[3, 3], [3, 11], [7, 7], [11, 3], [11, 11]];
    c.fillStyle = 'rgba(40,22,6,0.9)';
    for (let i = 0; i < stars.length; i++) {
      const sr = stars[i][0], sc = stars[i][1];
      c.beginPath();
      c.arc(m + sc * cell, m + sr * cell, Math.max(2.1, cell * 0.105), 0, Math.PI * 2);
      c.fill();
    }

    // 좌표 (A~O / 1~15) — 아래·왼쪽은 Player 1 시점, 위·오른쪽은 180° 회전해 Player 2 시점
    const fs = Math.max(8, Math.round(cell * 0.40));
    c.font = '600 ' + fs + 'px Pretendard, "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
    c.fillStyle = 'rgba(72,40,12,0.64)';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const off = m * 0.48;
    const letters = 'ABCDEFGHIJKLMNO';
    for (let i = 0; i < 15; i++) {
      const p = m + i * cell;
      c.fillText(letters[i], p, S - off + 0.5);
      c.save(); c.translate(p, off); c.rotate(Math.PI); c.fillText(letters[i], 0, 0.5); c.restore();
      c.fillText(String(i + 1), off, p);
      c.save(); c.translate(S - off, p); c.rotate(Math.PI); c.fillText(String(i + 1), 0, 0); c.restore();
    }
  }

  function drawStone(c, x, y, color, r, alpha, boost) {
    c.save();
    c.globalAlpha = alpha == null ? 1 : alpha;
    c.shadowColor = 'rgba(20,10,0,0.46)';
    c.shadowBlur = r * (boost ? 0.8 : 0.46);
    c.shadowOffsetX = r * 0.14;
    c.shadowOffsetY = r * (boost ? 0.36 : 0.24);
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    let g;
    if (color === 1) {
      g = c.createRadialGradient(x - r * 0.36, y - r * 0.4, r * 0.06, x + r * 0.05, y + r * 0.08, r * 1.1);
      g.addColorStop(0, '#8f8f97');
      g.addColorStop(0.22, '#3c3c43');
      g.addColorStop(0.6, '#151518');
      g.addColorStop(1, '#030304');
    } else {
      g = c.createRadialGradient(x - r * 0.36, y - r * 0.42, r * 0.05, x + r * 0.06, y + r * 0.1, r * 1.12);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.45, '#fbf8ef');
      g.addColorStop(0.78, '#e3dcc9');
      g.addColorStop(1, '#b9ad94');
    }
    c.fillStyle = g;
    c.fill();
    c.shadowColor = 'transparent';
    c.shadowBlur = 0;
    c.shadowOffsetX = 0;
    c.shadowOffsetY = 0;
    c.lineWidth = Math.max(0.6, r * 0.05);
    c.strokeStyle = color === 1 ? 'rgba(0,0,0,0.5)' : 'rgba(118,106,82,0.48)';
    c.stroke();
    // 유리질 광택
    c.beginPath();
    c.ellipse(x - r * 0.34, y - r * 0.38, r * 0.22, r * 0.125, -0.7, 0, Math.PI * 2);
    c.fillStyle = color === 1 ? 'rgba(255,255,255,0.34)' : 'rgba(255,255,255,0.85)';
    c.fill();
    c.restore();
  }

  function drawStack(c, x, y, st, rad, cell) {
    const n = st.length;
    if (n === 1) { drawStone(c, x, y, st[0], rad, 1, false); return; }
    const peek = Math.min(n - 1, 2);
    for (let k = peek; k >= 1; k--) {
      const color = st[n - 1 - k];
      drawStone(c, x + k * cell * 0.105, y + k * cell * 0.135, color, rad, 1, false);
    }
    drawStone(c, x, y, st[n - 1], rad, 1, true);
  }

  function drawDynamic(t) {
    if (!geom.S) return;
    t = t || 0;
    const S = geom.S, m = geom.m, cell = geom.cell, dpr = geom.dpr;
    const c = bctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, boardCanvas.width, boardCanvas.height);
    c.drawImage(baseCanvas, 0, 0);
    c.setTransform(dpr, 0, 0, dpr, 0, 0);

    const g = game;
    if (g.phase === 'idle') return;

    const rad = cell * 0.455;

    // 돌 (층 포함)
    for (let r = 0; r < SIZE; r++) {
      for (let cc = 0; cc < SIZE; cc++) {
        const st = g.stacks[r][cc];
        if (st.length) drawStack(c, m + cc * cell, m + r * cell, st, rad, cell);
      }
    }

    // 승리 줄 황금 하이라이트
    if (g.phase === 'over' && g.result === 'win' && g.winCells.length) {
      const pulse = 0.5 + 0.5 * Math.sin(t / 280);
      for (let i = 0; i < g.winCells.length; i++) {
        const wr = g.winCells[i][0], wc = g.winCells[i][1];
        const x = m + wc * cell, y = m + wr * cell;
        c.save();
        c.beginPath();
        c.arc(x, y, rad + cell * 0.14 + pulse * cell * 0.05, 0, Math.PI * 2);
        c.strokeStyle = 'rgba(255,209,92,' + (0.75 + pulse * 0.25).toFixed(3) + ')';
        c.lineWidth = Math.max(2.2, cell * 0.11);
        c.shadowColor = 'rgba(255,190,50,0.95)';
        c.shadowBlur = 9 + pulse * 8;
        c.stroke();
        c.restore();
      }
    }

    // 최근 수 마커
    if (g.lastMove) {
      const lm = g.lastMove;
      const x = m + lm.c * cell, y = m + lm.r * cell;
      const top = g.topAt(lm.r, lm.c);
      c.save();
      c.beginPath();
      c.arc(x, y, Math.max(2.4, cell * 0.13), 0, Math.PI * 2);
      c.strokeStyle = top === 1 ? 'rgba(255,232,160,0.95)' : 'rgba(225,62,40,0.95)';
      c.lineWidth = Math.max(1.5, cell * 0.062);
      c.stroke();
      c.restore();
    }

    // 선택 미리보기
    if (g.phase === 'playing' && g.selection) {
      const sr = g.selection.r, sc = g.selection.c;
      const x = m + sc * cell, y = m + sr * cell;
      const occupied = g.topAt(sr, sc) !== E;
      const pulse = 0.5 + 0.5 * Math.sin(t / 240);
      if (occupied) {
        drawStone(c, x - cell * 0.02, y - cell * 0.03, g.turn, rad, 0.68, true);
      } else {
        drawStone(c, x, y, g.turn, rad, 0.58, false);
      }
      c.save();
      c.beginPath();
      c.arc(x, y, rad + cell * 0.10 + pulse * cell * 0.035, 0, Math.PI * 2);
      c.strokeStyle = 'rgba(64,162,255,' + (0.72 + pulse * 0.25).toFixed(3) + ')';
      c.lineWidth = Math.max(1.8, cell * 0.085);
      c.shadowColor = 'rgba(90,180,255,0.85)';
      c.shadowBlur = 5 + pulse * 4;
      c.stroke();
      c.restore();
    }

    // 금수 X (흑 차례)
    if (g.phase === 'playing' && g.turn === 1 && g.forbidden.size) {
      const d = cell * 0.30;
      c.save();
      c.lineCap = 'round';
      c.strokeStyle = 'rgba(206,34,24,0.92)';
      c.lineWidth = Math.max(2.1, cell * 0.10);
      c.shadowColor = 'rgba(255,246,236,0.6)';
      c.shadowBlur = 2;
      for (const key of g.forbidden) {
        const r = Math.floor(key / SIZE), cc = key % SIZE;
        const x = m + cc * cell, y = m + r * cell;
        c.beginPath();
        c.moveTo(x - d, y - d); c.lineTo(x + d, y + d);
        c.moveTo(x + d, y - d); c.lineTo(x - d, y + d);
        c.stroke();
      }
      c.restore();
    }
  }

  function resizeBoard() {
    const rect = boardWrap.getBoundingClientRect();
    const availW = rect.width - 8;
    const availH = rect.height - 6;
    const S = Math.max(200, Math.floor(Math.min(availW, availH)));
    const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));
    geom.S = S;
    geom.dpr = dpr;
    geom.m = Math.round(S * 0.048);
    geom.cell = (S - 2 * geom.m) / 14;
    boardCanvas.style.width = S + 'px';
    boardCanvas.style.height = S + 'px';
    boardCanvas.width = Math.round(S * dpr);
    boardCanvas.height = Math.round(S * dpr);
    renderBase();
    drawDynamic(0);
    sizeConfetti();
  }

  function clientOf(r, c) {
    const rect = boardCanvas.getBoundingClientRect();
    const scale = rect.width / geom.S;
    return {
      x: rect.left + (geom.m + c * geom.cell) * scale,
      y: rect.top + (geom.m + r * geom.cell) * scale,
    };
  }

  function hitTest(clientX, clientY) {
    const rect = boardCanvas.getBoundingClientRect();
    if (!rect.width) return null;
    const scale = geom.S / rect.width;
    const x = (clientX - rect.left) * scale;
    const y = (clientY - rect.top) * scale;
    const c = Math.round((x - geom.m) / geom.cell);
    const r = Math.round((y - geom.m) / geom.cell);
    if (r < 0 || r > 14 || c < 0 || c > 14) return null;
    const dx = x - (geom.m + c * geom.cell);
    const dy = y - (geom.m + r * geom.cell);
    if (Math.sqrt(dx * dx + dy * dy) > geom.cell * 0.74) return null;
    return { r: r, c: c };
  }

  /* ═══════════════ 바둑통 ═══════════════ */
  const BOWL_SIZE = 72;
  const BOWL_SLOTS = (function () {
    const slots = [];
    const spacing = 7.0;
    for (let iy = -3; iy <= 3; iy++) {
      for (let ix = -3; ix <= 3; ix++) {
        const x = ix * spacing + (Math.abs(iy) % 2 ? spacing / 2 : 0);
        const y = iy * spacing * 0.92;
        const d = Math.sqrt(x * x + y * y);
        if (d <= 20.6) slots.push({ x: x, y: y, d: d });
      }
    }
    slots.sort(function (a, b) { return a.d - b.d; });
    return slots.slice(0, 24);
  })();

  function drawMiniStone(c, x, y, color, r) {
    c.save();
    c.shadowColor = 'rgba(0,0,0,0.5)';
    c.shadowBlur = 2.4;
    c.shadowOffsetY = 1;
    const g = c.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.05);
    if (color === 1) {
      g.addColorStop(0, '#9d9da6');
      g.addColorStop(0.35, '#3d3d45');
      g.addColorStop(1, '#08080a');
    } else {
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.55, '#f8f4e9');
      g.addColorStop(1, '#bfb497');
    }
    c.beginPath();
    c.arc(x, y, r, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();
    c.restore();
  }

  function drawBowl(p, force) {
    const cv = $('bowl-' + p);
    const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 3));
    const px = Math.round(BOWL_SIZE * dpr);
    if (cv.width !== px) { cv.width = px; cv.height = px; }
    const key = game.remaining[p] + '|' + px;
    if (!force && cv._lastKey === key) return;
    cv._lastKey = key;

    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, BOWL_SIZE, BOWL_SIZE);
    const cx = BOWL_SIZE / 2, cy = BOWL_SIZE / 2;
    const R = 34.5, Ri = 26.8;

    // 그림자
    c.save();
    c.beginPath();
    c.arc(cx, cy + 1.5, R, 0, Math.PI * 2);
    c.fillStyle = 'rgba(0,0,0,0.5)';
    c.shadowColor = 'rgba(0,0,0,0.55)';
    c.shadowBlur = 6;
    c.shadowOffsetY = 3;
    c.fill();
    c.restore();

    // 나무 통 몸체
    const g = c.createRadialGradient(cx - 11, cy - 13, 3, cx, cy, R + 2);
    g.addColorStop(0, '#e0a860');
    g.addColorStop(0.4, '#b0732f');
    g.addColorStop(0.78, '#7c471a');
    g.addColorStop(1, '#542b0c');
    c.beginPath();
    c.arc(cx, cy, R, 0, Math.PI * 2);
    c.fillStyle = g;
    c.fill();

    // 나뭇결 링
    c.save();
    c.beginPath(); c.arc(cx, cy, R, 0, Math.PI * 2); c.clip();
    for (let i = 0; i < 4; i++) {
      c.beginPath();
      c.arc(cx, cy, R - 1.5 - i * 2.6, 0, Math.PI * 2);
      c.strokeStyle = 'rgba(60,28,6,' + (0.22 + i * 0.05).toFixed(2) + ')';
      c.lineWidth = 0.9;
      c.stroke();
    }
    c.restore();

    // 안쪽 우묵한 부분
    const gi = c.createRadialGradient(cx - 3, cy - 4, 2, cx, cy, Ri + 1);
    gi.addColorStop(0, '#4d2d13');
    gi.addColorStop(0.65, '#2c1909');
    gi.addColorStop(1, '#180c04');
    c.beginPath();
    c.arc(cx, cy, Ri, 0, Math.PI * 2);
    c.fillStyle = gi;
    c.fill();

    // 돌 더미 (남은 개수에 비례해 줄어듦)
    const cap = game.capacity[p];
    const rem = game.remaining[p];
    const MAXV = 24;
    const visible = rem <= 0 ? 0 : Math.max(1, Math.round(MAXV * Math.min(1, rem / cap)));
    c.save();
    c.beginPath(); c.arc(cx, cy, Ri, 0, Math.PI * 2); c.clip();
    for (let i = visible - 1; i >= 0; i--) {
      const s = BOWL_SLOTS[i];
      drawMiniStone(c, cx + s.x, cy + s.y + 0.5, p, 4.9);
    }
    c.restore();

    // 테두리 하이라이트
    c.beginPath();
    c.arc(cx, cy, Ri + 0.8, 0, Math.PI * 2);
    c.strokeStyle = 'rgba(255,212,150,0.5)';
    c.lineWidth = 1.3;
    c.stroke();
    c.beginPath();
    c.arc(cx, cy, R - 1.3, Math.PI * 1.03, Math.PI * 1.62);
    c.strokeStyle = 'rgba(255,232,185,0.55)';
    c.lineWidth = 2.1;
    c.lineCap = 'round';
    c.stroke();
  }

  /* ═══════════════ UI 갱신 ═══════════════ */
  function updateUI() {
    const g = game;
    const playing = g.phase === 'playing';
    for (let p = 1; p <= 2; p++) {
      const panel = $('panel-' + p);
      const active = playing && g.turn === p;
      panel.classList.toggle('active', active);
      $('lamp-' + p).classList.toggle('on', active);
      const t = $('turn-' + p);
      if (g.phase === 'idle') t.textContent = '대기';
      else if (g.phase === 'over') t.textContent = '종료';
      else t.textContent = active ? '내 차례' : '상대 차례';
      const btn = $('place-' + p);
      btn.disabled = !(active && g.selection && g.remaining[p] > 0);
      const cEl = $('count-' + p);
      const val = String(g.remaining[p]);
      if (cEl.textContent !== val) cEl.textContent = val;
      drawBowl(p, false);
    }
  }

  let animRaf = 0;
  function needAnim() {
    return (game.phase === 'playing' && !!game.selection) ||
      (game.phase === 'over' && game.result === 'win');
  }
  function ensureAnim() {
    if (!animRaf && needAnim()) {
      const loop = function (now) {
        if (!needAnim()) { animRaf = 0; drawDynamic(0); return; }
        drawDynamic(now);
        animRaf = requestAnimationFrame(loop);
      };
      animRaf = requestAnimationFrame(loop);
    } else if (animRaf && !needAnim()) {
      cancelAnimationFrame(animRaf);
      animRaf = 0;
      drawDynamic(0);
    }
  }

  function afterStateChange() {
    drawDynamic(performance.now());
    updateUI();
    ensureAnim();
  }

  function bumpBoard() {
    boardCanvas.classList.remove('bump');
    void boardCanvas.offsetWidth;
    boardCanvas.classList.add('bump');
    try { if (navigator.vibrate) navigator.vibrate(8); } catch (e) {}
  }

  /* ═══════════════ 컨페티 ═══════════════ */
  const confettiCanvas = $('confetti');
  const cctx = confettiCanvas.getContext('2d');
  const CONFETTI_COLORS = ['#ffd166', '#ff6b6b', '#4ecdc4', '#ffffff', '#ff9f1c', '#c77dff', '#7ae582', '#ffd6e0'];
  const conf = {
    active: false, raf: 0, particles: [], w: 0, h: 0, dpr: 1,
    startAt: 0, lastT: 0, bursts: [], burstIdx: 0,
  };

  function sizeConfetti() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth, h = window.innerHeight;
    confettiCanvas.width = Math.round(w * dpr);
    confettiCanvas.height = Math.round(h * dpr);
    confettiCanvas.style.width = w + 'px';
    confettiCanvas.style.height = h + 'px';
    conf.w = w; conf.h = h; conf.dpr = dpr;
  }

  function addParticle(x, y, angle, speed, spread, kind) {
    const a = angle + (Math.random() - 0.5) * spread;
    const v = speed * (0.45 + Math.random() * 0.75);
    conf.particles.push({
      x: x, y: y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v,
      w: kind === 'circle' ? 6 + Math.random() * 4 : 6 + Math.random() * 6,
      h: kind === 'circle' ? 6 + Math.random() * 4 : 9 + Math.random() * 9,
      color: CONFETTI_COLORS[(Math.random() * CONFETTI_COLORS.length) | 0],
      shape: kind || (Math.random() < 0.25 ? 'circle' : 'rect'),
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 14,
      sway: 20 + Math.random() * 40,
      swayFreq: 1.4 + Math.random() * 2.2,
      phase: Math.random() * Math.PI * 2,
      life: 0,
      maxLife: 2.2 + Math.random() * 1.6,
    });
  }

  function startConfetti() {
    conf.particles = [];
    conf.bursts = [];
    conf.burstIdx = 0;
    conf.active = true;
    conf.startAt = performance.now();
    conf.lastT = conf.startAt;
    const w = conf.w, h = conf.h;
    // 좌우 대포
    for (let i = 0; i < 70; i++) addParticle(w * 0.03, h * 0.94, -Math.PI / 2.55, 900, 0.55);
    for (let i = 0; i < 70; i++) addParticle(w * 0.97, h * 0.94, -Math.PI + Math.PI / 2.55, 900, 0.55);
    // 중앙 폭발
    for (let i = 0; i < 90; i++) addParticle(w * 0.5, h * 0.42, Math.random() * Math.PI * 2, 560, 0.4);
    // 추가 버스트 예약
    conf.bursts = [
      { t: 420, x: w * 0.5, y: h * 0.5, n: 60 },
      { t: 820, x: w * 0.22, y: h * 0.7, n: 45 },
      { t: 1150, x: w * 0.78, y: h * 0.7, n: 45 },
      { t: 1550, x: w * 0.5, y: h * 0.38, n: 60 },
      { t: 2000, x: w * 0.5, y: h * 0.45, n: 40 },
    ];
    if (!conf.raf) {
      conf.raf = requestAnimationFrame(confettiLoop);
    }
  }

  function confettiLoop(now) {
    if (!conf.active) { conf.raf = 0; return; }
    const w = conf.w, h = conf.h;
    let dt = (now - conf.lastT) / 1000;
    conf.lastT = now;
    if (dt > 0.04) dt = 0.04;
    if (dt < 0) dt = 0;
    const elapsed = now - conf.startAt;

    while (conf.burstIdx < conf.bursts.length && elapsed >= conf.bursts[conf.burstIdx].t) {
      const b = conf.bursts[conf.burstIdx++];
      for (let i = 0; i < b.n; i++) addParticle(b.x, b.y, Math.random() * Math.PI * 2, 600, 0.3);
    }

    cctx.setTransform(conf.dpr, 0, 0, conf.dpr, 0, 0);
    cctx.clearRect(0, 0, w, h);

    const time = elapsed / 1000;
    for (let i = conf.particles.length - 1; i >= 0; i--) {
      const p = conf.particles[i];
      p.life += dt;
      if (p.life > p.maxLife || p.y > h + 40) { conf.particles.splice(i, 1); continue; }
      p.vy += 980 * dt;
      p.vx *= Math.pow(0.985, dt * 60);
      p.vy *= Math.pow(0.99, dt * 60);
      p.x += p.vx * dt + Math.sin(p.phase + time * p.swayFreq) * p.sway * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      if (p.x < -30) p.x = -30;
      if (p.x > w + 30) p.x = w + 30;

      const fade = Math.max(0, Math.min(1, (p.maxLife - p.life) / 0.45));
      cctx.save();
      cctx.globalAlpha = fade;
      cctx.translate(p.x, p.y);
      cctx.rotate(p.rot);
      cctx.fillStyle = p.color;
      if (p.shape === 'circle') {
        cctx.beginPath();
        cctx.arc(0, 0, p.w / 2, 0, Math.PI * 2);
        cctx.fill();
      } else {
        const flip = Math.abs(Math.cos(p.life * p.vr * 0.6 + p.phase));
        cctx.fillRect(-p.w / 2, -p.h * (0.25 + 0.75 * flip) / 2, p.w, p.h * (0.25 + 0.75 * flip));
      }
      cctx.restore();
    }

    if (conf.particles.length === 0 && conf.burstIdx >= conf.bursts.length) {
      conf.active = false;
      conf.raf = 0;
      cctx.setTransform(1, 0, 0, 1, 0, 0);
      cctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
      return;
    }
    conf.raf = requestAnimationFrame(confettiLoop);
  }

  function stopConfetti() {
    conf.active = false;
    if (conf.raf) { cancelAnimationFrame(conf.raf); conf.raf = 0; }
    conf.particles = [];
    conf.bursts = [];
    cctx.setTransform(1, 0, 0, 1, 0, 0);
    cctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
  }

  /* ═══════════════ 승리 / 무승부 표시 ═══════════════ */
  const winOverlay = $('winOverlay');
  const winTitleTop = $('winTitleTop');
  const winTitleBottom = $('winTitleBottom');
  const winSideTop = $('winSideTop');
  const winSideBottom = $('winSideBottom');

  function styleWinTitle(el, cls) {
    el.classList.remove('win-big', 'win-small', 'win-draw');
    el.style.animation = 'none';
    void el.offsetWidth;
    el.style.animation = '';
    el.classList.add('win-' + cls);
  }

  function styleWinSide(el, cls) {
    el.classList.remove('side-big', 'side-small', 'side-draw');
    el.classList.add('side-' + cls);
  }

  function showResult(result) {
    if (result.outcome === 'draw') {
      winTitleTop.textContent = '무승부';
      winTitleBottom.textContent = '무승부';
      styleWinTitle(winTitleTop, 'draw');
      styleWinTitle(winTitleBottom, 'draw');
      styleWinSide(winSideTop, 'draw');
      styleWinSide(winSideBottom, 'draw');
      winOverlay.classList.add('show');
      Sound.drawTone();
    } else {
      const w = result.winner;
      const label = 'Player ' + w + ' Win!';
      winTitleTop.textContent = label;
      winTitleBottom.textContent = label;
      // 위쪽은 Player 2, 아래쪽은 Player 1이 정방향으로 읽는다
      styleWinTitle(winTitleTop, w === 2 ? 'big' : 'small');
      styleWinTitle(winTitleBottom, w === 1 ? 'big' : 'small');
      styleWinSide(winSideTop, w === 2 ? 'big' : 'small');
      styleWinSide(winSideBottom, w === 1 ? 'big' : 'small');
      winOverlay.classList.add('show');
      Sound.win();
      startConfetti();
    }
  }

  /* ═══════════════ 게임 진행 ═══════════════ */
  const startOverlay = $('startOverlay');

  function startGame() {
    Sound.unlock();
    startOverlay.classList.add('hide');
    game.start();
    drawBowl(1, true);
    drawBowl(2, true);
    afterStateChange();
  }

  function newGame() {
    stopConfetti();
    winOverlay.classList.remove('show');
    startOverlay.classList.add('hide');
    game.start();
    drawBowl(1, true);
    drawBowl(2, true);
    afterStateChange();
  }

  function onBoardTap(clientX, clientY) {
    if (game.phase !== 'playing') return;
    const hit = hitTest(clientX, clientY);
    if (!hit) return;
    const r = hit.r, c = hit.c;
    // 같은 칸을 다시 탭하면 선택 해제
    if (game.selection && game.selection.r === r && game.selection.c === c) {
      game.clearSelection();
      afterStateChange();
      return;
    }
    if (game.canSelect(r, c)) {
      game.select(r, c);
      afterStateChange();
      return;
    }
    // 금수 칸: 가벼운 진동/튕김만
    if (game.forbidden.has(r * SIZE + c)) {
      bumpBoard();
      Sound.invalid();
    }
    // 그 밖(내 돌, 권한 없는 상대 돌 등)는 반응 없음
  }

  function onPlaceTap(player) {
    if (game.phase !== 'playing' || game.turn !== player) return;
    if (!game.selection) return;
    const res = game.placeSelected();
    if (!res.ok) return;
    Sound.place();
    drawDynamic(performance.now());
    updateUI();
    if (res.outcome === 'win' || res.outcome === 'draw') {
      ensureAnim();
      showResult(res);
    } else {
      ensureAnim();
    }
  }

  /* ═══════════════ 이벤트 연결 ═══════════════ */
  boardCanvas.addEventListener('pointerdown', function (e) {
    e.preventDefault();
    onBoardTap(e.clientX, e.clientY);
  });
  boardCanvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  [1, 2].forEach(function (p) {
    $('place-' + p).addEventListener('click', function () { onPlaceTap(p); });
    $('bowl-' + p).addEventListener('pointerdown', function (e) {
      e.preventDefault();
      // 바둑통 탭 — 아무런 표시도 내지 않는다
      game.tapBowl(p, performance.now());
    });
    $('bowl-' + p).addEventListener('contextmenu', function (e) { e.preventDefault(); });
  });

  $('startBtn').addEventListener('click', startGame);
  $('againTop').addEventListener('click', newGame);
  $('againBottom').addEventListener('click', newGame);
  $('restartBtn').addEventListener('click', newGame);

  $('soundBtn').addEventListener('click', function () {
    const on = Sound.toggle();
    document.body.classList.toggle('muted', !on);
  });

  // 우측 상단 투명 전체화면 버튼
  $('fsBtn').addEventListener('click', function () {
    try {
      const d = document;
      const el = d.documentElement;
      const fsEl = d.fullscreenElement || d.webkitFullscreenElement;
      if (fsEl) {
        const exit = d.exitFullscreen || d.webkitExitFullscreen;
        if (exit) exit.call(d);
      } else {
        const req = el.requestFullscreen || el.webkitRequestFullscreen;
        if (req) {
          const p = req.call(el, { navigationUI: 'hide' });
          if (p && p.catch) p.catch(function () {});
        }
      }
    } catch (e) {}
  });

  document.addEventListener('contextmenu', function (e) { e.preventDefault(); });

  let resizeRaf = 0;
  window.addEventListener('resize', function () {
    if (resizeRaf) return;
    resizeRaf = requestAnimationFrame(function () {
      resizeRaf = 0;
      resizeBoard();
      updateUI();
      ensureAnim();
    });
  });

  window.addEventListener('orientationchange', function () {
    setTimeout(function () { resizeBoard(); updateUI(); ensureAnim(); }, 220);
  });

  /* ═══════════════ 초기화 ═══════════════ */
  resizeBoard();
  sizeConfetti();
  drawBowl(1, true);
  drawBowl(2, true);
  updateUI();
  drawDynamic(0);

  // 검증용 핸들 (화면에는 보이지 않음)
  window.__omokDebug = {
    game: game,
    geom: function () { return { S: geom.S, m: geom.m, cell: geom.cell, dpr: geom.dpr }; },
    clientOf: clientOf,
    hitTest: hitTest,
    render: function () { drawDynamic(performance.now()); updateUI(); ensureAnim(); },
    afterStateChange: afterStateChange,
    setPosition: function (opts) {
      game.setPosition(opts);
      drawBowl(1, true);
      drawBowl(2, true);
      afterStateChange();
    },
    newGame: newGame,
    stackAt: function (r, c) { return game.stacks[r][c].slice(); },
    state: function () {
      return {
        phase: game.phase, turn: game.turn, remaining: { 1: game.remaining[1], 2: game.remaining[2] },
        winner: game.winner, result: game.result, winCells: game.winCells.slice(),
        selection: game.selection, boostOwner: game.boostOwner, moveCount: game.moveCount,
        forbidden: Array.from(game.forbidden).map(function (k) { return [Math.floor(k / SIZE), k % SIZE]; }),
        lastMove: game.lastMove,
      };
    },
  };
})();
