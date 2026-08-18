/* ============================================================
 * M-05 과열 젓가락 — 규칙 코어 (서버 권위 / 오프라인 공용)
 *
 * 네 명이 같은 박자를 동시에 친다. 정확히 칠수록 개인 콤보가 오르고,
 * 동시에 **공용 과열 게이지**가 찬다. 과열이 꽉 차면 전원의 템포가 한 단계 빨라진다.
 *
 * 즉 잘할수록 판이 빨라져 자기 목도 조인다 — 이 모듈의 양방향 긴장이다.
 * 최고 실력자가 나머지를 가속에 끌고 들어가고, 못 따라오는 사람부터 콤보가 끊긴다.
 *
 * 판정은 서버가 "탭한 순간"(지연 보정된 at)으로 한다. 도착 시각으로 재면
 * 핑이 높은 쪽이 영영 PERFECT 를 못 받는다.
 *
 * 노트는 서버가 만들어 스냅샷에 실어 보낸다. 템포 상승이 플레이어 성적에 달려 있어
 * 클라이언트가 같은 것을 계산해낼 수 없기 때문이다.
 * ============================================================ */
import { GameCore, clamp } from './core-util.js';

const BPM_0 = 96, BPM_STEP = 14, LEVEL_MAX = 6;
const W_PERFECT = 55, W_GOOD = 110;        // 판정 창(ms)
const PT_PERFECT = 10, PT_GOOD = 4;
const COMBO_PER_MULT = 8, MULT_MAX = 5;    // 콤보 8마다 배수 +1
const HEAT_BASE = 14, HEAT_STEP = 5;       // 레벨이 오를수록 다음 과열이 멀어진다
const HEAT_PERFECT = 2, HEAT_GOOD = 1;
const REST_P = 0.14;                       // 쉼표 비율 — 기계적 연타를 막는다
const LOOKAHEAD = 3200, KEEP_PAST = 900;   // 스냅샷에 실어 보낼 노트 구간

class BeatCore extends GameCore {
  constructor(opts) {
    super(opts);
    this.players.forEach(p => {
      p.score = 0; p.combo = 0; p.best = 0; p.perfect = 0; p.good = 0; p.miss = 0;
      p.next = 0; p.judge = null; p.think = 0;
    });
    this.level = 0;
    this.bpm = BPM_0;
    this.heat = 0;
    this.notes = [];                       // { i, t, rest }
    this.cursor = this.t0 + 1600;          // 첫 노트까지 여유
    this.nextIdx = 0;
    this.ensure(this.t0 + LOOKAHEAD);
  }

  roleInfo() { return { kind: 'beat' }; }
  need() { return HEAT_BASE + this.level * HEAT_STEP; }
  beatMs() { return 60000 / this.bpm; }

  /* 노트를 필요한 만큼 만들어 둔다. 템포가 바뀌면 그 다음 노트부터 새 간격이 적용된다 —
     박자 중간에 간격이 바뀌면 치는 사람이 리듬을 잃는다. */
  ensure(until) {
    while (this.cursor <= until) {
      const prev = this.notes[this.notes.length - 1];
      const rest = !!prev && !prev.rest && this.chance(REST_P);   // 쉼표가 연달아 오지는 않는다
      this.notes.push({ i: this.nextIdx++, t: this.cursor, rest });
      this.cursor += this.beatMs();
    }
  }

  noteById(i) { return this.notes.find(n => n.i === i); }

  /* ---------- 입력 ---------- */
  applyAction(pid, type, payload, t, atRaw) {
    if (this.ended || type !== 'tap') return;
    const p = this.byId[pid];
    if (!p) return;
    const at = this.at(t, atRaw);

    /* 아직 처리하지 않은 노트 중 가장 가까운 것을 찾는다 */
    let hit = null, dist = Infinity;
    for (const n of this.notes) {
      if (n.i < p.next) continue;
      const d = Math.abs(n.t - at);
      if (d < dist) { dist = d; hit = n; }
      if (n.t - at > W_GOOD) break;
    }

    if (!hit || dist > W_GOOD || hit.rest) {
      /* 노트가 없는데 쳤거나, 쉼표를 쳤다 */
      p.combo = 0; p.miss++; p.judge = { k: 'whiff', at };
      if (hit && hit.rest && dist <= W_GOOD) p.next = hit.i + 1;
      this.emit('whiff', { p: p.id });
      return;
    }

    const perfect = dist <= W_PERFECT;
    p.next = hit.i + 1;
    p.combo++;
    p.best = Math.max(p.best, p.combo);
    const mult = Math.min(MULT_MAX, 1 + Math.floor(p.combo / COMBO_PER_MULT));
    const pts = (perfect ? PT_PERFECT : PT_GOOD) * mult;
    p.score += pts;
    if (perfect) p.perfect++; else p.good++;
    p.judge = { k: perfect ? 'perfect' : 'good', at, mult };
    /* d.k 는 emit 의 이벤트 종류를 덮어쓴다 — 판정은 j 로 실어 보낸다 */
    this.emit('hit', { p: p.id, j: perfect ? 'perfect' : 'good', pts, combo: p.combo, mult, off: Math.round(at - hit.t) });

    /* 공용 과열 — 잘 칠수록 판이 빨라진다 */
    this.heat += perfect ? HEAT_PERFECT : HEAT_GOOD;
    if (this.heat >= this.need() && this.level < LEVEL_MAX) {
      this.heat = 0;
      this.level++;
      this.bpm = BPM_0 + this.level * BPM_STEP;
      this.emit('overdrive', { level: this.level, bpm: Math.round(this.bpm) });
    }
  }

  /* ---------- 봇 ---------- */
  botThink(p, t) {
    /* 봇은 다음 노트를 겨냥해 자기 정확도만큼 흔들리게 친다.
       템포가 빨라질수록 사람처럼 흔들림이 커진다. */
    const n = this.notes.find(x => x.i >= p.next && !x.rest);
    if (!n) return;
    if (!p.aim || p.aimFor !== n.i) {
      const sway = (1.25 - p.skill) * 90 * (this.bpm / BPM_0);
      p.aimFor = n.i;
      p.aim = n.t + this.rnd(-sway, sway);
      p.slip = this.chance(0.06 * (1.3 - p.skill) * (this.bpm / BPM_0));   // 가끔 놓친다
    }
    if (t >= p.aim && !p.slip) {
      this.applyAction(p.id, 'tap', null, t, p.aim);
      p.aim = null;
    } else if (p.slip && t > n.t + W_GOOD) {
      p.aim = null;
    }
  }

  /* ---------- 진행 ---------- */
  step(t) {
    if (this.ended || t < this.t0) return;
    this.ensure(t + LOOKAHEAD);

    /* 지나간 노트는 놓친 것으로 처리한다 */
    this.players.forEach(p => {
      for (const n of this.notes) {
        if (n.i < p.next) continue;
        if (n.t + W_GOOD >= t) break;
        p.next = n.i + 1;
        if (!n.rest) {
          p.combo = 0; p.miss++; p.judge = { k: 'miss', at: n.t };
          this.emit('miss', { p: p.id });
        }
      }
    });

    this.players.forEach(p => { if (p.isBot) this.botThink(p, t); });

    /* 오래된 노트는 버린다 */
    const oldest = Math.min(...this.players.map(p => p.next));
    if (this.notes.length > 40) this.notes = this.notes.filter(n => n.i >= oldest - 4 && n.t > t - KEEP_PAST);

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
      g: 'beat',
      bpm: Math.round(this.bpm), level: this.level,
      heat: this.heat, need: this.need(), maxLevel: LEVEL_MAX,
      /* 보이는 구간의 노트만 보낸다 — 템포 상승이 성적에 달려 있어
         클라이언트가 같은 것을 계산해낼 수 없다. */
      n: this.notes.filter(n => n.t > t - KEEP_PAST && n.t < t + LOOKAHEAD)
        .map(n => ({ i: n.i, t: Math.round(n.t), r: n.rest ? 1 : 0 })),
      p: this.players.map(p => ({
        id: p.id, score: p.score, combo: p.combo, next: p.next,
        mult: Math.min(MULT_MAX, 1 + Math.floor(p.combo / COMBO_PER_MULT)),
        judge: p.judge ? { k: p.judge.k, at: Math.round(p.judge.at) } : null,
      })),
    };
  }

  results() {
    return this.players.map(p => ({
      playerId: p.id,
      score: p.score,
      detail: `최고 콤보 ${p.best} · PERFECT ${p.perfect} · GOOD ${p.good} · 실패 ${p.miss}`,
    }));
  }
}

export {
  BeatCore, BPM_0, BPM_STEP, LEVEL_MAX, W_PERFECT, W_GOOD,
  PT_PERFECT, PT_GOOD, COMBO_PER_MULT, MULT_MAX, HEAT_BASE, HEAT_STEP, REST_P, LOOKAHEAD,
};
