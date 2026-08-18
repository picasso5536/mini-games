/* ============================================================
 * M-02 불량 진단 — 규칙 코어 (서버 권위 / 오프라인 공용)
 *
 * 3x3x3 블록에서 조각 몇 개가 빠져 있다. 잠깐 보여준 뒤 감추고,
 * 각자 3층 평면 격자에 빠진 칸을 찍어 제출한다.
 *
 * **최후의 1인이 남을 때까지 반복한다.** 매 문항마다 성적이 가장 나쁜 한 명이 탈락하고,
 * 문항이 진행될수록 난이도가 올라간다. 시간 제한은 안전장치일 뿐이다.
 *
 * 공간지각이 개입하는 지점은 "표현이 다르다" 는 것이다 —
 * 눈으로는 3차원 블록을 보고, 손으로는 층 단면에 찍는다.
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
const SHOW_0 = 3000, SHOW_1 = 1100;        // 블록 노출 시간
const SOLVE_0 = 9000, SOLVE_1 = 5200;      // 입력 시간
const GRADE_MS = 2400;                     // 정답 공개
const HOLES_0 = 3, HOLES_1 = 8;            // 빠진 조각 수

const PT_HIT = 20, PT_WRONG = -15, PT_PERFECT = 40;
const PT_RANK = 45;                        // 생존 순위 보너스 (등수 하나당)
const RAMP_MS = 20000;                     // 이 시간이면 난이도가 최고에 도달한다
const SPEED = [30, 20, 10, 0];             // 완벽하게 맞힌 사람들의 제출 순서 보너스

const lerp = (a, b, k) => a + (b - a) * k;

/* 셀 번호 ↔ 좌표.  idx = y*9 + z*3 + x   (y=층 0아래~2위, z=깊이, x=가로) */
const xyz = i => ({ y: Math.floor(i / 9), z: Math.floor((i % 9) / 3), x: i % 3 });
const idx = (x, y, z) => y * 9 + z * 3 + x;

class CubeCore extends GameCore {
  constructor(opts) {
    super(opts);
    this.players.forEach(p => {
      p.score = 0; p.solved = 0; p.hit = 0; p.wrongN = 0;
      p.sub = null; p.wrong = []; p.think = 0;
      p.out = false; p.rank = 0;
    });
    this.round = -1;
    this.nextPuzzle(this.t0);
  }

  roleInfo() { return { kind: 'cube' }; }
  /* 최후 1인까지 가는 구조라 라운드 길이가 고정이 아니다.
     4명이면 탈락 3번, 즉 문항 3개로 끝난다 — 곡선을 그 안에 다 태워야
     "갈수록 어려워진다" 가 보인다. 경과 시간과 문항 수 중 더 조인 쪽을 쓴다. */
  ramp(t) { return clamp(Math.max((t - this.t0) / RAMP_MS, this.round / 2), 0, 1); }
  alive() { return this.players.filter(p => !p.out); }

  /* ---------- 문제 ---------- */
  nextPuzzle(t) {
    this.round++;
    const k = this.ramp(t);
    const need = Math.round(lerp(HOLES_0, HOLES_1, k));

    const pool = Array.from({ length: CELLS }, (_, i) => i);
    this.holes = [];
    for (let i = 0; i < need; i++) this.holes.push(pool.splice(Math.floor(this.rng() * pool.length), 1)[0]);
    this.holes.sort((a, b) => a - b);

    this.answer = this.holes;                 /* 보기와 입력의 좌표계가 같다 */

    this.showMs = lerp(SHOW_0, SHOW_1, k);
    this.solveMs = lerp(SOLVE_0, SOLVE_1, k);
    this.phase = 'show';
    this.phaseEnd = t + this.showMs;
    this.subOrder = 0;
    this.players.forEach(p => { p.sub = null; p.wrong = []; p.think = 0; });
    this.aliveAtStart = this.alive().length;
    this.emit('puzzle', { n: this.round, need });
  }

  /* ---------- 입력 ---------- */
  applyAction(pid, type, payload, t, atRaw) {
    if (this.ended || type !== 'submit' || this.phase !== 'solve') return;
    const p = this.byId[pid];
    if (!p || p.out || p.sub) return;              // 탈락자는 못 내고, 한 문제에 한 번만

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
    if (this.alive().every(x => x.sub)) this.phaseEnd = Math.min(this.phaseEnd, t + 500);
  }

  /* ---------- 탈락 판정 ----------
     매 문항이 끝나면 그 문항 성적이 가장 나쁜 한 명이 탈락한다.
     동점이면 늦게 낸 쪽이 떨어진다 — 빨리 내는 것에 값이 붙는다.
     제출하지 않은 사람은 자동으로 최하위다. */
  eliminate(t) {
    const alive = this.alive();
    if (alive.length <= 1) return;
    let worst = null;
    alive.forEach(p => {
      const s = p.sub ? p.sub.pts : -Infinity;
      const order = p.sub ? p.sub.order : 99;
      if (!worst || s < worst.s || (s === worst.s && order > worst.order)) worst = { p, s, order };
    });
    const p = worst.p;
    p.out = true;
    p.rank = this.alive().length + 1;          // 탈락 시점의 남은 인원 + 자기 자신
    this.emit('bust', { p: p.id, rank: p.rank, pts: p.sub ? p.sub.pts : 0 });
  }

  /* ---------- 봇 ---------- */
  botThink(p, t) {
    if (this.phase !== 'solve' || p.out || p.sub) return;
    if (!p.think) p.think = t + this.rnd(1400, 3400) * (1.5 - p.skill);
    if (t < p.think) return;

    /* 사람과 같은 조건에서 흔들려야 밸런스 측정이 의미가 있다 —
       조각 하나당 볼 수 있었던 시간이 짧을수록 기억이 샌다. */
    const perHole = this.showMs / Math.max(1, this.holes.length);
    const acc = clamp(0.20 + p.skill * 0.40 + clamp(perHole / 900, 0, 1) * 0.45, 0.10, 0.95);
    const cells = [];
    this.answer.forEach(c => { if (this.chance(acc)) cells.push(c); });
    if (this.chance(0.75 - acc * 0.6)) {           // 어려울수록 헛짚는다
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
        this.eliminate(this.phaseEnd);            // 채점과 함께 최하위가 떨어진다
      } else {
        /* 최후의 1인이 남을 때까지 반복한다. 시간 제한은 안전장치일 뿐이다. */
        if (this.alive().length <= 1) { this.finish(); return; }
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
    /* 살아남은 사람들에게 남은 등수를 매긴다 (시간 초과로 여럿이 남았으면 점수순) */
    const alive = this.alive().sort((a, b) => b.score - a.score);
    alive.forEach((p, i) => { p.rank = i + 1; });
    this.players.forEach(p => {
      if (!p.rank) p.rank = this.players.length;
      p.score += (this.players.length - p.rank) * PT_RANK;
    });
    this.emit('over', { winner: alive.length ? alive[0].id : null });
  }

  over() { return this.ended; }

  snapshot(t) {
    return {
      g: 'cube',
      phase: this.phase, phaseEnd: this.phaseEnd, round: this.round,
      need: this.holes.length, alive: this.alive().length,
      /* 노출 단계에서만 3차원 원본을, 채점 단계에서만 입력 좌표계 정답을 보낸다.
         입력 단계에는 어느 쪽도 싣지 않는다 — 실으면 클라이언트가 읽어서 끝난다. */
      holes: this.phase === 'show' ? this.holes : null,
      answer: this.phase === 'grade' ? this.answer : null,
      p: this.players.map(p => ({
        id: p.id, score: Math.round(p.score), out: p.out, rank: p.rank,
        sub: p.sub ? { hit: p.sub.hit, wrong: p.sub.wrong, perfect: p.sub.perfect, pts: p.sub.pts } : null,
        wrong: p.wrong,                            // 오답 공개 — 이 게임의 상호작용
      })),
    };
  }

  results() {
    return this.players.map(p => ({
      playerId: p.id,
      score: Math.round(p.score),
      detail: `${p.rank}위 · 완전정답 ${p.solved} · 적중 ${p.hit}칸`,
    }));
  }
}

export {
  CubeCore, SIDE, CELLS, xyz, idx,
  SHOW_0, SHOW_1, SOLVE_0, SOLVE_1, GRADE_MS, HOLES_0, HOLES_1,
  PT_HIT, PT_WRONG, PT_PERFECT, PT_RANK, SPEED, RAMP_MS,
};
