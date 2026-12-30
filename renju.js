/* 오목 · 렌주(Renju) 룰 엔진
 * 15×15 격자, 흑(1) 선공 · 백(2) 후공
 *  - 흑 금수: 장목(6목 이상), 4-4, 3-3 (정확히 5목을 만들면 금수보다 승리가 우선)
 *  - 백: 금수 없음, 5목 이상이면 승리
 *  - 칸마다 돌이 겹쳐 놓일 수 있으며(층), 판정은 항상 맨 위 돌 기준으로 한다.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.Renju = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SIZE = 15;
  const E = 0, B = 1, W = 2;
  const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];
  const MAX_DEPTH = 3;
  const BOWL = { 1: 113, 2: 112 };

  function inb(r, c) { return r >= 0 && r < SIZE && c >= 0 && c < SIZE; }

  // (r,c)를 중심으로 한 길이 13(±6)의 직선. 중심 = index 6. 판 밖 = -1
  function getLine(grid, r, c, dr, dc) {
    const line = new Int8Array(13);
    for (let i = 0; i < 13; i++) {
      const k = i - 6;
      const rr = r + dr * k, cc = c + dc * k;
      line[i] = inb(rr, cc) ? grid[rr][cc] : -1;
    }
    return line;
  }

  function runLength(line, idx) {
    const v = line[idx];
    let l = idx, rr = idx;
    while (l - 1 >= 0 && line[l - 1] === v) l--;
    while (rr + 1 < line.length && line[rr + 1] === v) rr++;
    return rr - l + 1;
  }

  // 한 직선에서 중심(6)의 흑돌을 포함하는 "4"들을 돌 집합 기준으로 묶어 반환.
  // 4 = 5칸 창에 흑 4 + 빈칸 1, 그 빈칸을 채우면 정확히 5목이 되는 것.
  // 돌 집합이 같으면(열린 4 _BBBB_ 의 양 끝) 하나의 4로 센다.
  function foursInLine(line) {
    const map = new Map();
    for (let s = 2; s <= 6; s++) {
      let black = 0, gap = -1, ok = true;
      for (let i = s; i <= s + 4; i++) {
        if (line[i] === B) black++;
        else if (line[i] === E) gap = i;
        else { ok = false; break; }
      }
      if (!ok || black !== 4 || gap < 0) continue;
      let l = gap, r = gap;
      const isB = (i) => i === gap || line[i] === B;
      while (l - 1 >= 0 && isB(l - 1)) l--;
      while (r + 1 < line.length && isB(r + 1)) r++;
      if (r - l + 1 !== 5) continue; // 5목이 아니면(6목 이상이면) 4가 아니다
      const stones = [];
      for (let i = s; i <= s + 4; i++) if (i !== gap) stones.push(i);
      const key = stones.join(',');
      let entry = map.get(key);
      if (!entry) { entry = { stones, gaps: [] }; map.set(key, entry); }
      if (!entry.gaps.includes(gap)) entry.gaps.push(gap);
    }
    return Array.from(map.values());
  }

  // 한 직선에서 중심(6)의 흑돌을 포함하는 진짜 열린 3(活三)들을 반환.
  // 3 = 한 수(q)를 더해 "열린 4"(승리점이 2개인 4)를 만들 수 있는 3.
  // 단 q가 흑 금수이면 가짜 3(거짓 삼)이므로 제외한다(재귀 판정).
  function threesInLine(grid, r, c, dr, dc, depth) {
    const line = getLine(grid, r, c, dr, dc);
    const found = new Map();
    for (let q = 3; q <= 9; q++) {
      if (line[q] !== E) continue;
      const line2 = Int8Array.from(line);
      line2[q] = B;
      const fs = foursInLine(line2);
      let straight = null;
      for (const f of fs) {
        if (f.gaps.length >= 2 && f.stones.includes(q) && f.stones.includes(6)) { straight = f; break; }
      }
      if (!straight) continue;
      const qr = r + dr * (q - 6), qc = c + dc * (q - 6);
      if (!inb(qr, qc)) continue;
      grid[qr][qc] = B;
      const res = analyzeAt(grid, qr, qc, depth + 1);
      grid[qr][qc] = E;
      if (res.forbidden) continue;
      const three = straight.stones.filter((i) => i !== q);
      if (!three.includes(6)) continue;
      const key = three.join(',');
      if (!found.has(key)) found.set(key, three);
    }
    return found;
  }

  // grid[r][c] === B 인 상태에서, 방금 (r,c)에 흑을 둔 수를 분석.
  function analyzeAt(grid, r, c, depth) {
    let win = false;
    const lines = new Array(4);
    for (let d = 0; d < 4; d++) {
      const line = getLine(grid, r, c, DIRS[d][0], DIRS[d][1]);
      lines[d] = line;
      if (runLength(line, 6) === 5) win = true;
    }
    if (win) return { win: true, overline: false, fours: 0, threes: 0, forbidden: false };

    let overline = false;
    for (let d = 0; d < 4; d++) {
      if (runLength(lines[d], 6) >= 6) { overline = true; break; }
    }
    if (overline) return { win: false, overline: true, fours: 0, threes: 0, forbidden: true };

    let fours = 0;
    for (let d = 0; d < 4; d++) fours += foursInLine(lines[d]).length;
    if (fours >= 2) return { win: false, overline: false, fours, threes: 0, forbidden: true };

    let threes = 0;
    if (depth < MAX_DEPTH) {
      for (let d = 0; d < 4; d++) {
        threes += threesInLine(grid, r, c, DIRS[d][0], DIRS[d][1], depth).size;
      }
    }
    if (threes >= 2) return { win: false, overline: false, fours, threes, forbidden: true };

    return { win: false, overline: false, fours, threes, forbidden: false };
  }

  // 현재 판(grid의 Top)에 흑을 (r,c)에 두면? grid는 잠깐 바꿨다 되돌린다.
  function checkBlackMove(grid, r, c) {
    const prev = grid[r][c];
    grid[r][c] = B;
    const res = analyzeAt(grid, r, c, 0);
    grid[r][c] = prev;
    return res;
  }

  // 백은 금수 없음. 5목 이상이면 승리.
  function checkWhiteMove(grid, r, c) {
    const prev = grid[r][c];
    grid[r][c] = W;
    let win = false;
    for (let d = 0; d < 4; d++) {
      const line = getLine(grid, r, c, DIRS[d][0], DIRS[d][1]);
      if (runLength(line, 6) >= 5) { win = true; break; }
    }
    grid[r][c] = prev;
    return { win, forbidden: false };
  }

  // 승리한 줄의 좌표 목록 (없으면 null)
  function getWinLine(grid, r, c, color, exactFive) {
    for (let d = 0; d < 4; d++) {
      const dr = DIRS[d][0], dc = DIRS[d][1];
      let l = 0, rr = r - dr, cc = c - dc;
      while (inb(rr, cc) && grid[rr][cc] === color) { l++; rr -= dr; cc -= dc; }
      let rt = 0; rr = r + dr; cc = c + dc;
      while (inb(rr, cc) && grid[rr][cc] === color) { rt++; rr += dr; cc += dc; }
      const run = l + 1 + rt;
      if (exactFive ? run === 5 : run >= 5) {
        const cells = [];
        for (let k = -l; k <= rt; k++) cells.push([r + dr * k, c + dc * k]);
        return cells;
      }
    }
    return null;
  }

  class Game {
    constructor() {
      this.size = SIZE;
      this.capacity = { 1: BOWL[1], 2: BOWL[2] };
      this.reset();
      this.phase = 'idle'; // 'idle' | 'playing' | 'over'
    }

    reset() {
      this.stacks = [];
      for (let r = 0; r < SIZE; r++) {
        const row = new Array(SIZE);
        for (let c = 0; c < SIZE; c++) row[c] = [];
        this.stacks.push(row);
      }
      this.turn = 1;
      this.remaining = { 1: BOWL[1], 2: BOWL[2] };
      this.phase = 'playing';
      this.result = null;       // null | 'win' | 'draw'
      this.winner = null;       // 1 | 2 | null
      this.winCells = [];
      this.lastMove = null;     // { r, c, player, stacked }
      this.moveCount = 0;
      this.boostOwner = null;   // 통을 먼저 두 번 탭한 플레이어 (1 | 2 | null)
      this._lastTap = { 1: -Infinity, 2: -Infinity };
      this.selection = null;    // { r, c }
      this.forbidden = new Set();
    }

    start() {
      this.reset();
      this.phase = 'playing';
      this.refreshForbidden();
    }

    topAt(r, c) {
      const s = this.stacks[r][c];
      return s.length ? s[s.length - 1] : E;
    }

    grid() {
      const g = new Array(SIZE);
      for (let r = 0; r < SIZE; r++) {
        const row = new Int8Array(SIZE);
        for (let c = 0; c < SIZE; c++) row[c] = this.topAt(r, c);
        g[r] = row;
      }
      return g;
    }

    // 흑 차례일 때, 흑이 둘 수 없는 자리(빈 칸 + 권한이 있으면 백 돌 위)를 계산
    refreshForbidden() {
      this.forbidden = new Set();
      if (this.phase !== 'playing' || this.turn !== 1) return;
      const g = this.grid();
      const canOverlay = this.boostOwner === 1;
      for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) {
          const top = g[r][c];
          if (top === E || (top === W && canOverlay)) {
            const res = checkBlackMove(g, r, c);
            if (res.forbidden) this.forbidden.add(r * SIZE + c);
          }
        }
      }
    }

    canSelect(r, c) {
      if (this.phase !== 'playing' || !inb(r, c)) return false;
      if (this.remaining[this.turn] <= 0) return false;
      const top = this.topAt(r, c);
      if (top === this.turn) return false;
      if (top !== E && this.boostOwner !== this.turn) return false;
      if (this.forbidden.has(r * SIZE + c)) return false;
      return true;
    }

    select(r, c) {
      if (!this.canSelect(r, c)) return false;
      this.selection = { r, c };
      return true;
    }

    clearSelection() { this.selection = null; }

    // 바둑통 탭. 같은 플레이어가 0.05~2.5초 안에 두 번 탭하면 그 플레이어가 권한을 얻는다.
    // (최초 1명만. 아무런 표시도 내지 않는다.)
    tapBowl(player, now) {
      if (this.phase !== 'playing' || this.boostOwner !== null) return false;
      const dt = now - this._lastTap[player];
      if (dt >= 50 && dt <= 2500) {
        this.boostOwner = player;
        this._lastTap[player] = -Infinity;
        this.refreshForbidden();
        return true;
      }
      if (dt < 50) return false; // 튕김 같은 너무 빠른 두 번째 입력은 무시
      this._lastTap[player] = now;
      return false;
    }

    placeSelected() {
      if (!this.selection) return { ok: false, reason: 'no-selection' };
      return this.place(this.selection.r, this.selection.c);
    }

    place(r, c) {
      if (this.phase !== 'playing') return { ok: false, reason: 'not-playing' };
      if (!this.selection || this.selection.r !== r || this.selection.c !== c) {
        return { ok: false, reason: 'no-selection' };
      }
      if (!this.canSelect(r, c)) return { ok: false, reason: 'illegal' };
      const player = this.turn;
      if (this.remaining[player] <= 0) return { ok: false, reason: 'empty-bowl' };
      const stacked = this.topAt(r, c) !== E;
      this.stacks[r][c].push(player);
      this.remaining[player]--;
      this.moveCount++;
      this.lastMove = { r, c, player, stacked };
      this.selection = null;

      const g = this.grid();
      let winCells = null;
      if (player === 1) winCells = getWinLine(g, r, c, B, true);
      else winCells = getWinLine(g, r, c, W, false);

      const type = stacked ? 'stack' : 'stone';
      if (winCells) {
        this.phase = 'over';
        this.result = 'win';
        this.winner = player;
        this.winCells = winCells;
        this.forbidden = new Set();
        return { ok: true, type, outcome: 'win', winner: player, winCells };
      }

      const next = player === 1 ? 2 : 1;
      let boardFull = true;
      outer: for (let rr = 0; rr < SIZE; rr++) {
        for (let cc = 0; cc < SIZE; cc++) {
          if (this.stacks[rr][cc].length === 0) { boardFull = false; break outer; }
        }
      }
      if (boardFull || this.remaining[next] <= 0) {
        this.phase = 'over';
        this.result = 'draw';
        this.winner = null;
        this.winCells = [];
        this.forbidden = new Set();
        return { ok: true, type, outcome: 'draw' };
      }

      this.turn = next;
      this.refreshForbidden();
      return { ok: true, type, outcome: null };
    }

    // 테스트·검증용: 판을 지정한 위치로 세팅
    setPosition(opts) {
      this.reset();
      this.phase = opts.phase || 'playing';
      const put = (list, color) => {
        (list || []).forEach(([r, c]) => { this.stacks[r][c] = [color]; });
      };
      put(opts.B, B);
      put(opts.W, W);
      if (opts.stacks) {
        for (const [r, c, arr] of opts.stacks) this.stacks[r][c] = arr.slice();
      }
      this.turn = opts.turn || 1;
      this.boostOwner = opts.boostOwner != null ? opts.boostOwner : null;
      if (opts.remaining) {
        this.remaining[1] = opts.remaining[1];
        this.remaining[2] = opts.remaining[2];
      }
      this.moveCount = opts.moveCount || 0;
      this.lastMove = opts.lastMove || null;
      this.refreshForbidden();
      return this;
    }
  }

  return {
    SIZE, E, B, W, DIRS, BOWL,
    inb, getLine, runLength, foursInLine, threesInLine, analyzeAt,
    checkBlackMove, checkWhiteMove, getWinLine, Game,
  };
});
