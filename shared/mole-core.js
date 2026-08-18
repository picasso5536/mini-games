/* ============================================================
 * M-04 두더지 잡기 — 규칙 코어 (공용 패널 · 선착순)
 * ============================================================ */
import { GameCore, clamp } from './core-util.js';

const M_CELLS = 9;
const PT_VALVE = 12, PT_GOLD = 30, PT_HAZ = -25;
const HIT_LOCK = 220, STREAK_LOCK = 110, STREAK_MAX = 4;
const MISS_LOCK = 400, HAZ_LOCK = 1000;
const LATE_LOCK = 200;   // 남이 먼저 가져간 표적을 친 경우(헛손질보다 가볍게)

class MoleCore extends GameCore {
  constructor(opts) {
    super(opts);
    this.players.forEach(p => {
      p.score = 0; p.hits = 0; p.golds = 0; p.hz = 0; p.miss = 0;
      p.lockUntil = 0; p.streak = 0; p.pending = null; p.cool = 0;
    });
    this.cells = new Array(M_CELLS).fill(null);
    this.spawnAt = this.t0 + 700;
    this.seq = 0;
    this.recent = [];   // 최근 처리된 타격 기록 — 되감기 선점 판정용
  }

  roleInfo() { return { kind: 'panel' }; }
  progress(t) { return clamp((t - this.t0) / this.duration, 0, 1); }

  /* ---------- 입력 (at = 되감을 시각) ---------- */
  applyAction(pid, type, payload, t, atRaw) {
    if (this.ended || t < this.t0 || type !== 'whack') return;
    const p = this.byId[pid];
    const idx = payload && payload.cell;
    if (!p || idx == null || idx < 0 || idx >= M_CELLS) return;
    const at = this.at(t, atRaw);
    if (at < p.lockUntil) return;               // 그 시각엔 해머가 잠겨 있었다

    const c = this.cells[idx];
    if (c && at >= c.spawnAt) return this.resolve(p, idx, c, at, null);

    /* 되감기 선점: 내가 친 시각보다 "나중에" 처리된 타격이 있으면 그 결과를 되돌린다 */
    const rec = this.recent.find(r =>
      r.cell === idx && r.by !== p.id && at >= r.spawnAt && at <= r.end && at < r.resolvedAt);
    if (rec) { this.revert(rec); return this.resolve(p, idx, rec.target, at, rec); }

    /* 그 시각엔 분명히 표적이 있었지만 남이 먼저 가져간 경우 —
       헛손질이 아니라 "한 발 늦음". 핑 높은 쪽만 계속 손해 보지 않게 벌칙을 낮춘다. */
    const taken = this.recent.find(r => r.cell === idx && at >= r.spawnAt && at <= r.end && at >= r.resolvedAt);
    if (taken) {
      p.lockUntil = at + LATE_LOCK;
      this.emit('late', { p: p.id, cell: idx, by: taken.by });
      return;
    }

    p.miss++; p.lockUntil = at + MISS_LOCK;     /* 진짜 헛손질 */
    this.emit('miss', { p: p.id, cell: idx });
  }

  resolve(p, idx, target, at, stolenFrom) {
    this.cells[idx] = null;
    const prevLock = p.lockUntil;
    const prevStreaks = {};
    this.players.forEach(o => { prevStreaks[o.id] = o.streak; });
    let applied;

    if (target.type === 'haz') {
      const before = p.score;
      p.hz++; p.score = Math.max(0, p.score + PT_HAZ); p.lockUntil = at + HAZ_LOCK;
      applied = p.score - before;
      this.emit('shock', { p: p.id, cell: idx, pts: PT_HAZ });
    } else {
      const pts = target.type === 'gold' ? PT_GOLD : PT_VALVE;
      p.hits++; if (target.type === 'gold') p.golds++;
      this.players.forEach(o => { if (o.id !== p.id) o.streak = 0; });
      p.streak++;
      p.score += pts;
      p.lockUntil = at + HIT_LOCK + Math.min(STREAK_MAX, p.streak - 1) * STREAK_LOCK;
      applied = pts;
      this.emit('hit', { p: p.id, cell: idx, type: target.type, pts });
    }

    this.recent.push({
      cell: idx, target, spawnAt: target.spawnAt, end: target.end,
      resolvedAt: at, by: p.id, type: target.type, applied, prevLock, prevStreaks,
    });
    this.recent = this.recent.filter(r => r.resolvedAt > at - 1500);
    if (stolenFrom) this.emit('steal', { p: p.id, from: stolenFrom.by, cell: idx });
  }

  /* 나중에 도착한 판정을 되돌린다 (선점당한 쪽 원상복구) */
  revert(rec) {
    const w = this.byId[rec.by];
    w.score -= rec.applied;
    w.lockUntil = rec.prevLock;
    if (rec.type === 'haz') w.hz--;
    else { w.hits--; if (rec.type === 'gold') w.golds--; }
    Object.entries(rec.prevStreaks).forEach(([id, v]) => { if (this.byId[id]) this.byId[id].streak = v; });
    this.recent = this.recent.filter(r => r !== rec);
    this.emit('revert', { p: rec.by, cell: rec.cell });
  }

  /* ---------- 표적 ---------- */
  spawn(t) {
    const empty = [];
    this.cells.forEach((c, i) => { if (!c) empty.push(i); });
    if (!empty.length) return;
    const idx = this.pick(empty);
    const r = this.rng();
    const type = r < 0.10 ? 'gold' : r < 0.32 ? 'haz' : 'valve';
    const life = type === 'gold' ? this.rnd(750, 1000) : this.rnd(1700, 2100) - this.progress(t) * 500;
    this.cells[idx] = { id: ++this.seq, type, spawnAt: t, end: t + life };
    this.emit('spawn', { cell: idx, type });
  }

  botThink(b, t) {
    if (t < b.lockUntil) return;
    if (b.pending) {
      if (t < b.pending.at) return;
      const c = this.cells[b.pending.cell];
      if (c ? c.type !== 'haz' : this.chance(0.12)) {
        this.applyAction(b.id, 'whack', { cell: b.pending.cell }, t, t);
      }
      b.pending = null; b.cool = t + this.rnd(140, 260);
      return;
    }
    if (t < b.cool) return;
    const live = [];
    this.cells.forEach((c, i) => { if (c) live.push({ c, i }); });
    if (!live.length) return;
    const safe = live.filter(x => x.c.type !== 'haz');
    const gold = live.filter(x => x.c.type === 'gold');
    const target = gold.length ? gold[0] : (safe.length ? this.pick(safe) : live[0]);
    if (target.c.type === 'haz' && this.chance(0.5 + b.skill * 0.45)) return;
    b.pending = {
      cell: target.i, cellId: target.c.id,
      at: t + 300 + (1 - b.skill) * 500 + this.rnd(0, 160),
    };
  }

  /* ---------- 진행 ---------- */
  step(t) {
    if (this.ended || t < this.t0) return;

    if (t >= this.spawnAt) {
      this.spawn(t);
      if (this.progress(t) > .5 && this.chance(.35)) this.spawn(t);
      this.spawnAt = t + this.rnd(780, 1080) - this.progress(t) * 250;
    }
    this.cells.forEach((c, i) => { if (c && t >= c.end) this.cells[i] = null; });
    this.players.forEach(b => { if (b.isBot) this.botThink(b, t); });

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
      g: 'mole',
      cells: this.cells.map(c => c ? { id: c.id, type: c.type, end: c.end } : null),
      p: this.players.map(p => ({ id: p.id, score: p.score, lockUntil: p.lockUntil })),
    };
  }

  results() {
    return this.players.map(p => ({
      playerId: p.id,
      score: p.score,
      detail: `타격 ${p.hits} · 과압 ${p.golds} · 감전 ${p.hz} · 헛손질 ${p.miss}`,
    }));
  }
}


export { MoleCore, M_CELLS, PT_VALVE, PT_GOLD, PT_HAZ, HIT_LOCK, STREAK_LOCK, STREAK_MAX, MISS_LOCK, HAZ_LOCK, LATE_LOCK };
