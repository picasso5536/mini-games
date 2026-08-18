/* ============================================================
 * M-03 폭탄 돌리기 — 규칙 코어
 *   보유 = 점수 정지 / 전달 소요 시간 / 남은 퓨즈 비례 잠금
 * ============================================================ */
import { GameCore, clamp } from './core-util.js';

const FUSE_MIN = 6000, FUSE_MAX = 14000;
const LOCK_MAX = 700, LOCK_RATE = 0.35, LOCK_MIN = 140;
const HANDOFF_MS = 350, HANDOFF_HOT = 800, HOT_RATIO = 0.30;
const REARM_MS = 1400;
const PT_SEC = 5, PT_PASS = 15, PT_LAST = 120;

class BombCore extends GameCore {
  constructor(opts) {
    super(opts);
    this.players.forEach(p => {
      p.out = false; p.score = 0; p.passes = 0; p.passAt = 0;
    });
    this.holder = null;
    this.rearmAt = this.t0;
    this.lockUntil = 0; this.fuseEnd = 0; this.fuseTotal = 1;
    this.transfer = null;
    this.lastT = this.t0;
  }

  roleInfo() { return { kind: 'bomb' }; }

  alive() { return this.players.filter(p => !p.out); }
  fuseRatio(t) { return this.holder ? clamp((this.fuseEnd - t) / this.fuseTotal, 0, 1) : 0; }

  /* ---------- 입력 ---------- */
  applyAction(pid, type, payload, t, atRaw) {
    if (this.ended || t < this.t0 || type !== 'pass') return;
    const from = this.byId[pid], to = this.byId[payload && payload.to];
    if (!from || !to || from.out || to.out || this.transfer) return;
    /* 되감은 시각 기준으로 "그때 보유자였고 잠금이 풀려 있었는가" 를 본다 */
    const at = this.at(t, atRaw);
    if (this.holder !== from.id || at < this.lockUntil) return;

    const hot = this.fuseRatio(at) < HOT_RATIO;
    const dur = hot ? HANDOFF_HOT : HANDOFF_MS;
    this.transfer = { from: from.id, to: to.id, end: at + dur, total: dur };
    this.emit('handoff', { from: from.id, to: to.id, hot });
    if (this.transfer.end <= t && t < this.fuseEnd) this.finishTransfer(this.transfer.end);
  }

  finishTransfer(t) {
    const tr = this.transfer; this.transfer = null;
    const from = this.byId[tr.from], to = this.byId[tr.to];
    if (!to || to.out) return;
    from.score += PT_PASS; from.passes++;
    this.setHolder(to.id, t);
    this.emit('pass', { from: from.id, to: to.id, pts: PT_PASS });
  }

  setHolder(id, t) {
    this.holder = id;
    const left = Math.max(0, this.fuseEnd - t);
    this.lockUntil = t + clamp(left * LOCK_RATE, LOCK_MIN, LOCK_MAX);
    const p = this.byId[id];
    if (p.isBot) p.passAt = this.lockUntil + this.rnd(100, 700) * (1.5 - p.skill);
  }

  arm(t) {
    const alive = this.alive();
    if (alive.length <= 1) return;
    this.fuseTotal = this.rnd(FUSE_MIN, FUSE_MAX);
    this.fuseEnd = t + this.fuseTotal;
    this.setHolder(this.pick(alive).id, t);
    this.emit('arm', { p: this.holder });
  }

  explode(t) {
    const mid = !!this.transfer;
    const p = this.byId[this.holder];
    this.transfer = null;
    p.out = true;
    this.holder = null;
    this.rearmAt = t + REARM_MS;
    this.emit('boom', { p: p.id, mid });
  }

  /* ---------- 진행 ---------- */
  step(t) {
    if (this.ended || t < this.t0) return;
    const dt = Math.min(120, t - this.lastT); this.lastT = t;

    /* 생존 점수 — 장치를 든 사람은 오르지 않는다 */
    this.players.forEach(p => { if (!p.out && p.id !== this.holder) p.score += PT_SEC * dt / 1000; });

    if (!this.holder) {
      if (t >= this.rearmAt) this.arm(t);
    } else if (t >= this.fuseEnd) {
      this.explode(t);
    } else {
      if (this.transfer && t >= this.transfer.end) this.finishTransfer(t);
      const h = this.byId[this.holder];
      const ratio = this.fuseRatio(t);
      if (h && h.isBot && !this.transfer) {
        if (ratio < .5) h.passAt = Math.min(h.passAt, this.lockUntil + 60);
        if (t >= h.passAt && t >= this.lockUntil) {
          const targets = this.players.filter(p => !p.out && p.id !== h.id);
          if (targets.length) this.applyAction(h.id, 'pass', { to: this.pick(targets).id }, t, t);
        }
      }
    }

    if (this.timeLeft(t) <= 0 || this.alive().length <= 1) this.finish();
  }

  finish() {
    if (this.ended) return;
    this.ended = true;
    const alive = this.alive();
    if (alive.length === 1) alive[0].score += PT_LAST;
    this._lastMan = alive.length === 1;
    this.emit('over', {});
  }
  over() { return this.ended; }

  snapshot(t) {
    return {
      g: 'bomb',
      holder: this.holder,
      fuseEnd: this.fuseEnd, fuseTotal: this.fuseTotal,
      lockUntil: this.lockUntil,
      rearmAt: this.rearmAt,
      tr: this.transfer ? { from: this.transfer.from, to: this.transfer.to, end: this.transfer.end, total: this.transfer.total } : null,
      p: this.players.map(p => ({ id: p.id, score: Math.floor(p.score), out: p.out })),
    };
  }

  results() {
    const last = this._lastMan;
    return this.players.map(p => ({
      playerId: p.id,
      score: Math.floor(p.score),
      detail: `전달 ${p.passes}회 · ${p.out ? '폭발' : (last ? `최후 생존 +${PT_LAST}` : '생존')}`,
    }));
  }
}


export { BombCore, FUSE_MIN, FUSE_MAX, LOCK_MAX, LOCK_RATE, LOCK_MIN, HANDOFF_MS, HANDOFF_HOT, HOT_RATIO, REARM_MS, PT_SEC, PT_PASS, PT_LAST };
