/* ============================================================
 * M-02 불량 진단 — 규칙 코어 (서버 권위 / 오프라인 공용)
 *
 * 3x3x3 블록에서 조각 몇 개가 빠져 있다. 잠깐 보여준 뒤 감추고,
 * 각자 3층 평면 격자에 빠진 칸을 찍어 제출한다.
 *
 * 공간지각이 개입하는 지점은 "표현이 다르다" 는 것이다 —
 * 눈으로는 3차원 블록을 보고, 손으로는 층 단면에 찍는다.
 * 후반 문제에서는 블록이 90도 돌아간 상태로 입력해야 해서 멘탈 로테이션이 더해진다.
 *
 * 파티 게임으로 만드는 장치는 "오답 공개" 다.
 * 제출하면 내가 틀린 칸이 전원에게 공개된다(맞은 칸은 공개되지 않는다).
 * 즉 먼저 제출하면 순서 보너스를 얻지만, 내 실수가 남에게 단서가 된다.
 *
 * 정답은 입력 단계(solve)의 스냅샷에 절대 싣지 않는다 — 클라이언트가 읽으면 게임이 끝난다.
 * ============================================================ */
import { GameCore, clamp } from './core-util.js';

const SIDE = 3;
const CELLS = SIDE * SIDE * SIDE;          // 27

/* 라운드가 진행될수록 조여든다 (M-01 과 같은 방식) */
const SHOW_0 = 3000, SHOW_1 = 1700;        // 블록 노출 시간
const SOLVE_0 = 9000, SOLVE_1 = 6500;      // 입력 시간
const GRADE_MS = 2400;                     // 정답 공개
const HOLES_0 = 3, HOLES_1 = 6;            // 빠진 조각 수
const ROT_FROM = 2;                        // 세 번째 문제부터 회전이 붙는다

const PT_HIT = 20, PT_WRONG = -15, PT_PERFECT = 40;
const SPEED = [30, 20, 10, 0];             // 완벽하게 맞힌 사람들의 제출 순서 보너스

const lerp = (a, b, k) => a + (b - a) * k;

/* 셀 번호 ↔ 좌표.  idx = y*9 + z*3 + x   (y=층 0아래~2위, z=깊이, x=가로) */
const xyz = i => ({ y: Math.floor(i / 9), z: Math.floor((i % 9) / 3), x: i % 3 });
const idx = (x, y, z) => y * 9 + z * 3 + x;

/* 수직축 기준 90도 회전. yaw 1 = 시계방향, 3 = 반시계방향 */
function rotate(i, yaw) {
  const { x, y, z } = xyz(i);
  if (yaw === 1) return idx(SIDE - 1 - z, y, x);
  if (yaw === 3) return idx(z, y, SIDE - 1 - x);
  return i;
}

class CubeCore extends GameCore {
  constructor(opts) {
    super(opts);
    this.players.forEach(p => {
      p.score = 0; p.solved = 0; p.hit = 0; p.wrongN = 0;
      p.sub = null; p.wrong = []; p.think = 0;
    });
    this.round = -1;
    this.nextPuzzle(this.t0);
  }

  roleInfo() { return { kind: 'cube' }; }
  ramp(t) { return clamp((t - this.t0) / this.duration, 0, 1); }

  /* ---------- 문제 ---------- */
  nextPuzzle(t) {
    this.round++;
    const k = this.ramp(t);
    const need = Math.round(lerp(HOLES_0, HOLES_1, k));

    const pool = Array.from({ length: CELLS }, (_, i) => i);
    this.holes = [];
    for (let i = 0; i < need; i++) this.holes.push(pool.splice(Math.floor(this.rng() * pool.length), 1)[0]);
    this.holes.sort((a, b) => a - b);

    this.yaw = this.round >= ROT_FROM ? (this.chance(0.5) ? 1 : 3) : 0;
    /* 입력 좌표계에서의 정답 */
    this.answer = this.holes.map(i => rotate(i, this.yaw)).sort((a, b) => a - b);

    this.showMs = lerp(SHOW_0, SHOW_1, k);
    this.solveMs = lerp(SOLVE_0, SOLVE_1, k);
    this.phase = 'show';
    this.phaseEnd = t + this.showMs;
    this.subOrder = 0;
    this.players.forEach(p => { p.sub = null; p.wrong = []; p.think = 0; });
    this.emit('puzzle', { n: this.round, need, yaw: this.yaw });
  }

  /* ---------- 입력 ---------- */
  applyAction(pid, type, payload, t, atRaw) {
    if (this.ended || type !== 'submit' || this.phase !== 'solve') return;
    const p = this.byId[pid];
    if (!p || p.sub) return;                       // 한 문제에 한 번만

    const seen = new Set();
    const cells = (payload && Array.isArray(payload.cells) ? payload.cells : [])
      .filter(n => Number.isInteger(n) && n >= 0 && n < CELLS && !seen.has(n) && seen.add(n))
      .slice(0, CELLS);

    const ans = new Set(this.answer);
    const hit = cells.filter(c => ans.has(c)).length;
    const wrong = cells.filter(c => !ans.has(c));
    const perfect = hit === ans.size && wrong.length === 0;

    let pts = hit * PT_HIT + wrong.length * PT_WRONG;
    if (perfect) pts += PT_PERFECT + (SPEED[this.subOrder] || 0);

    p.score = Math.max(0, p.score + pts);
    p.hit += hit; p.wrongN += wrong.length;
    if (perfect) p.solved++;
    p.sub = { hit, wrong: wrong.length, perfect, pts, order: this.subOrder };
    p.wrong = wrong;                               // 틀린 칸만 전원에게 공개된다
    this.subOrder++;
    this.emit('submit', { p: p.id, hit, wrong: wrong.length, perfect, pts });

    /* 전원이 냈으면 굳이 시간을 다 쓰지 않는다 */
    if (this.players.every(x => x.sub)) this.phaseEnd = Math.min(this.phaseEnd, t + 500);
  }

  /* ---------- 봇 ---------- */
  botThink(p, t) {
    if (this.phase !== 'solve' || p.sub) return;
    if (!p.think) p.think = t + this.rnd(1400, 3400) * (1.5 - p.skill);
    if (t < p.think) return;

    const cells = [];
    this.answer.forEach(c => { if (this.chance(0.42 + p.skill * 0.52)) cells.push(c); });
    if (this.chance(0.55 - p.skill * 0.4)) {       // 가끔 엉뚱한 칸을 찍는다
      const ans = new Set(this.answer);
      let c, guard = 0;
      do { c = this.rndInt(0, CELLS - 1); } while (ans.has(c) && guard++ < 30);
      if (!ans.has(c)) cells.push(c);
    }
    this.applyAction(p.id, 'submit', { cells }, t, t);
  }

  /* ---------- 진행 ---------- */
  step(t) {
    if (this.ended || t < this.t0) return;

    let guard = 0;
    while (t >= this.phaseEnd && guard++ < 4) {
      if (this.phase === 'show') {
        this.phase = 'solve'; this.phaseEnd = this.phaseEnd + this.solveMs;
        this.emit('solve', {});
      } else if (this.phase === 'solve') {
        this.phase = 'grade'; this.phaseEnd = this.phaseEnd + GRADE_MS;
        this.emit('grade', { answer: this.answer.length });
      } else {
        if (this.timeLeft(this.phaseEnd) > 4000) this.nextPuzzle(this.phaseEnd);
        else { this.finish(); return; }
      }
    }

    this.players.forEach(p => { if (p.isBot) this.botThink(p, t); });
    if (this.timeLeft(t) <= 0) this.finish();
  }

  finish() {
    if (this.ended) return;
    this.ended = true;
    this.emit('over', {});
  }
  over() { return this.ended; }

  snapshot(t) {
    return {
      g: 'cube',
      phase: this.phase, phaseEnd: this.phaseEnd, round: this.round,
      need: this.holes.length, yaw: this.yaw,
      /* 노출 단계에서만 3차원 원본을, 채점 단계에서만 입력 좌표계 정답을 보낸다.
         입력 단계에는 어느 쪽도 싣지 않는다 — 실으면 클라이언트가 읽어서 끝난다. */
      holes: this.phase === 'show' ? this.holes : null,
      answer: this.phase === 'grade' ? this.answer : null,
      p: this.players.map(p => ({
        id: p.id, score: Math.round(p.score),
        sub: p.sub ? { hit: p.sub.hit, wrong: p.sub.wrong, perfect: p.sub.perfect, pts: p.sub.pts } : null,
        wrong: p.wrong,                            // 오답 공개 — 이 게임의 상호작용
      })),
    };
  }

  results() {
    return this.players.map(p => ({
      playerId: p.id,
      score: Math.round(p.score),
      detail: `완전정답 ${p.solved} · 적중 ${p.hit}칸 · 오답 ${p.wrongN}칸`,
    }));
  }
}

export {
  CubeCore, SIDE, CELLS, xyz, idx, rotate,
  SHOW_0, SHOW_1, SOLVE_0, SOLVE_1, GRADE_MS, HOLES_0, HOLES_1, ROT_FROM,
  PT_HIT, PT_WRONG, PT_PERFECT, SPEED,
};
