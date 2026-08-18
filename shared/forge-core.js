/* ============================================================
 * M-05 대장간 망치질 — 규칙 코어 (서버 권위 / 오프라인 공용)
 *
 * 장인이 한 마디를 쳐 보이면(시범) 네 명이 그대로 따라 친다(복창).
 * 노트가 흘러오는 게 아니라 **듣고 외워서 재현하는** 구조다.
 *
 *   시범(call) → 복창(echo) → 채점 → 다음 마디 …
 *
 * 정확히 칠수록 가운데 화로가 달아오른다(공용 과열). 꽉 차면 **담금질**이 강제로 열리고,
 * 정해진 박에 쇠를 물에 담가야 한다. 성공하든 실패하든 열은 식고 템포는 한 단계 오른다.
 *
 * 이 담금질이 이 모듈의 마디다. 계속 빨라지기만 하면 무너지는 것 말고 결말이 없는데,
 * "쌓기 → 방출 → 다시 쌓기" 루프가 생기고 그 방출 지점 자체가 실패할 수 있다.
 * 잘 쌓아올린 사람일수록 담금질이 자주 오고, 거기서 놓치면 크게 잃는다.
 *
 * 복창 중에는 정답 패턴을 스냅샷에 싣지 않는다 — 실으면 외울 필요가 없어진다.
 * ============================================================ */
import { GameCore, clamp } from './core-util.js';

const BPM_0 = 84, BPM_STEP = 11, LEVEL_MAX = 5;
const W_PERFECT = 60, W_GOOD = 125;          // 판정 창(ms)
const PT_PERFECT = 12, PT_GOOD = 5;
const PT_PHRASE = 30;                        // 마디를 통째로 맞히면
const PT_QUENCH = 45, PT_QUENCH_FAIL = -25;
const HEAT_PERFECT = 2, HEAT_GOOD = 1;
const HEAT_BASE = 5, HEAT_STEP = 2;   // 1인분 — need() 에서 인원수만큼 곱한다
const HIT_P = 0.72;                          // 각 박이 타격일 확률 (나머지는 쉼)
const GRADE_MS = 1100;
const PHRASE_MIN = 4, PHRASE_MAX = 8;

class ForgeCore extends GameCore {
  constructor(opts) {
    super(opts);
    this.players.forEach(p => {
      p.score = 0; p.combo = 0; p.best = 0;
      p.perfect = 0; p.good = 0; p.miss = 0; p.phrases = 0;
      p.slots = []; p.judge = null; p.aim = null;
    });
    this.level = 0;
    this.bpm = BPM_0;
    this.heat = 0;
    this.phrase = -1;
    this.quenching = false;
    this.nextPhrase(this.t0 + 900);
  }

  roleInfo() { return { kind: 'forge' }; }
  /* 과열은 네 명이 함께 채운다 — 인원수에 비례시키지 않으면 한 마디 만에 꽉 차서
     담금질이 매 마디 터지고 템포가 순식간에 최고로 간다. */
  need() { return (HEAT_BASE + this.level * HEAT_STEP) * this.players.length; }
  beatMs() { return 60000 / this.bpm; }

  /* ---------- 마디 ---------- */
  makePattern() {
    const n = clamp(PHRASE_MIN + Math.round(this.level * 0.9), PHRASE_MIN, PHRASE_MAX);
    const pat = [];
    for (let i = 0; i < n; i++) pat.push(i === 0 ? 1 : (this.chance(HIT_P) ? 1 : 0));
    /* 전부 타격이면 리듬이 아니라 연타가 된다 — 최소 한 박은 쉰다 */
    if (this.level > 0 && pat.every(Boolean)) pat[1 + this.rndInt(0, n - 2)] = 0;
    return pat;
  }

  nextPhrase(at) {
    this.phrase++;
    this.quenching = false;
    this.pat = this.makePattern();
    this.n = this.pat.length;
    this.phase = 'call';
    this.beat0 = at;                                   // 시범 첫 박
    this.phaseEnd = at + this.n * this.beatMs();
    this.players.forEach(p => { p.slots = new Array(this.n).fill(null); p.judge = null; p.aim = null; });
    this.emit('phrase', { n: this.phrase, beats: this.n, bpm: Math.round(this.bpm) });
  }

  startEcho(at) {
    this.phase = 'echo';
    this.beat0 = at + this.beatMs();                   // 한 박 쉬고 따라친다
    this.phaseEnd = this.beat0 + this.n * this.beatMs();
    this.emit('echo', {});
  }

  /* 담금질 — 과열이 꽉 차면 강제로 열린다. 카운트인 두 박 뒤 한 번의 강타. */
  startQuench(at) {
    this.quenching = true;
    this.phase = 'quench';
    this.beat0 = at + 2 * this.beatMs();               // 이 시각에 담가야 한다
    this.phaseEnd = this.beat0 + W_GOOD + 260;
    this.players.forEach(p => { p.slots = [null]; p.judge = null; });
    this.emit('quenchOpen', { at: Math.round(this.beat0) });
  }

  /* ---------- 입력 ---------- */
  applyAction(pid, type, payload, t, atRaw) {
    if (this.ended || type !== 'tap') return;
    const p = this.byId[pid];
    if (!p) return;
    const at = this.at(t, atRaw);

    if (this.phase === 'quench') {
      if (p.slots[0] != null) return;                  // 한 번만
      const d = Math.abs(at - this.beat0);
      const ok = d <= W_GOOD;
      p.slots[0] = ok ? 'q' : 'x';
      p.score = Math.max(0, p.score + (ok ? PT_QUENCH : PT_QUENCH_FAIL));
      if (!ok) p.combo = 0;
      p.judge = { k: ok ? 'quench' : 'burst' };
      this.emit(ok ? 'quenched' : 'burst', { p: p.id, off: Math.round(at - this.beat0) });
      return;
    }

    if (this.phase !== 'echo') {
      /* 시범 중에 치면 성급한 것이다 — 점수를 깎지는 않지만 콤보가 끊긴다 */
      p.combo = 0; p.judge = { k: 'early' };
      this.emit('early', { p: p.id });
      return;
    }

    const i = Math.round((at - this.beat0) / this.beatMs());
    if (i < 0 || i >= this.n) return this.whiff(p);
    const target = this.beat0 + i * this.beatMs();
    const d = Math.abs(at - target);
    if (d > W_GOOD || p.slots[i] != null) return this.whiff(p);

    if (!this.pat[i]) {                                // 쉬어야 할 박을 쳤다
      p.slots[i] = 'x'; p.combo = 0; p.miss++;
      p.judge = { k: 'over' };
      this.emit('over', { p: p.id, i });
      return;
    }

    const perfect = d <= W_PERFECT;
    p.slots[i] = perfect ? 'p' : 'g';
    p.combo++; p.best = Math.max(p.best, p.combo);
    const pts = perfect ? PT_PERFECT : PT_GOOD;
    p.score += pts;
    if (perfect) p.perfect++; else p.good++;
    p.judge = { k: perfect ? 'perfect' : 'good' };
    this.emit('strike', { p: p.id, j: perfect ? 'perfect' : 'good', i, pts, combo: p.combo, off: Math.round(at - target) });

    this.heat += perfect ? HEAT_PERFECT : HEAT_GOOD;
  }

  whiff(p) {
    p.combo = 0; p.miss++; p.judge = { k: 'whiff' };
    this.emit('whiff', { p: p.id });
  }

  /* 복창이 끝나면 채점한다 */
  gradeEcho() {
    this.players.forEach(p => {
      let ok = true;
      for (let i = 0; i < this.n; i++) {
        if (this.pat[i] && (p.slots[i] === null || p.slots[i] === 'x')) { ok = false; p.miss++; }
        if (!this.pat[i] && p.slots[i] === 'x') ok = false;
      }
      if (ok) { p.score += PT_PHRASE; p.phrases++; }
      p.phraseOk = ok;
      this.emit('graded', { p: p.id, ok });
    });
  }

  /* ---------- 봇 ---------- */
  botThink(p, t) {
    if (this.phase === 'quench') {
      if (p.slots[0] != null) return;
      if (!p.aim) p.aim = this.beat0 + this.rnd(-1, 1) * (1.25 - p.skill) * 130;
      if (t >= p.aim) { this.applyAction(p.id, 'tap', null, t, p.aim); p.aim = null; }
      return;
    }
    if (this.phase !== 'echo') return;
    /* 다음으로 쳐야 할 박을 겨냥한다. 실력이 낮으면 흔들리고 가끔 통째로 놓친다. */
    for (let i = 0; i < this.n; i++) {
      if (!this.pat[i] || p.slots[i] != null) continue;
      const target = this.beat0 + i * this.beatMs();
      if (t < target - this.beatMs()) break;
      if (p.aimFor !== i) {
        p.aimFor = i;
        const sway = (1.25 - p.skill) * 105 * (this.bpm / BPM_0);
        p.aim = target + this.rnd(-sway, sway);
        /* 마디가 길수록, 판이 빠를수록 기억이 샌다 */
        p.slip = this.chance((0.05 + this.n * 0.012) * (1.35 - p.skill) * (this.bpm / BPM_0));
      }
      if (!p.slip && t >= p.aim) { this.applyAction(p.id, 'tap', null, t, p.aim); p.aim = null; }
      break;
    }
  }

  /* ---------- 진행 ---------- */
  step(t) {
    if (this.ended || t < this.t0) return;

    let guard = 0;
    while (t >= this.phaseEnd && guard++ < 4) {
      if (this.phase === 'call') {
        this.startEcho(this.phaseEnd);
      } else if (this.phase === 'echo') {
        this.gradeEcho();
        this.phase = 'grade';
        this.phaseEnd = this.phaseEnd + GRADE_MS;
      } else if (this.phase === 'quench') {
        /* 안 친 사람은 실패로 친다 */
        this.players.forEach(p => {
          if (p.slots[0] == null) {
            p.slots[0] = 'x'; p.combo = 0;
            p.score = Math.max(0, p.score + PT_QUENCH_FAIL);
            this.emit('burst', { p: p.id });
          }
        });
        this.heat = 0;
        if (this.level < LEVEL_MAX) { this.level++; this.bpm = BPM_0 + this.level * BPM_STEP; }
        this.emit('reforge', { level: this.level, bpm: Math.round(this.bpm) });
        this.phase = 'grade';
        this.phaseEnd = this.phaseEnd + GRADE_MS;
      } else {
        /* 채점이 끝났다 — 과열이 찼으면 담금질부터 */
        if (!this.quenching && this.heat >= this.need()) this.startQuench(this.phaseEnd);
        else this.nextPhrase(this.phaseEnd);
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
      g: 'forge',
      phase: this.phase, phaseEnd: this.phaseEnd,
      bpm: Math.round(this.bpm), level: this.level, maxLevel: LEVEL_MAX,
      heat: this.heat, need: this.need(),
      phrase: this.phrase, n: this.phase === 'quench' ? 1 : this.n,
      beat0: Math.round(this.beat0), beatMs: Math.round(this.beatMs()),
      /* 정답 패턴은 시범과 채점 때만 보낸다. 복창 중에 실으면 외울 필요가 없어진다. */
      pat: (this.phase === 'call' || this.phase === 'grade') ? this.pat : null,
      p: this.players.map(p => ({
        id: p.id, score: p.score, combo: p.combo,
        slots: p.slots, judge: p.judge ? p.judge.k : null, ok: !!p.phraseOk,
      })),
    };
  }

  results() {
    return this.players.map(p => ({
      playerId: p.id,
      score: p.score,
      detail: `완성 ${p.phrases}마디 · 최고 콤보 ${p.best} · 정타 ${p.perfect}`,
    }));
  }
}

export {
  ForgeCore, BPM_0, BPM_STEP, LEVEL_MAX, W_PERFECT, W_GOOD,
  PT_PERFECT, PT_GOOD, PT_PHRASE, PT_QUENCH, HEAT_BASE, HEAT_STEP, PHRASE_MIN, PHRASE_MAX,
};
