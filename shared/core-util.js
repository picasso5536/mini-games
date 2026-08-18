/* ============================================================
 * 공유 유틸 — 서버(Node)와 클라이언트(브라우저) 양쪽에서 그대로 쓴다.
 * 규칙 코드는 DOM·사운드·전역 상태에 의존하지 않는다.
 * ============================================================ */

/* 시드 기반 난수 — 같은 시드면 같은 전개 (리플레이/테스트 재현용) */
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* 지연 보정: 클라이언트가 찍어 보낸 입력 시각을 이 폭 안에서만 인정한다.
   너무 크면 과거 조작 여지가 생기고, 너무 작으면 고핑 플레이어가 손해를 본다. */
export const MAX_REWIND = 250;

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const pad2 = n => String(n).padStart(2, '0');

/* 모든 게임 코어의 공통 뼈대 */
export class GameCore {
  /* opts: { players, seed, startAt, duration } */
  constructor(opts) {
    this.players = opts.players.map(p => ({ ...p }));
    this.byId = Object.fromEntries(this.players.map(p => [p.id, p]));
    this.rng = mulberry32(opts.seed || 1);
    this.t0 = opts.startAt;              // 시험 개시 시각 (호스트 시계 기준 ms)
    this.duration = opts.duration;
    this.endAt = this.t0 + this.duration;
    this.ev = [];
    this.ended = false;
  }
  rnd(a, b) { return a + this.rng() * (b - a); }
  rndInt(a, b) { return Math.floor(this.rnd(a, b + 1)); }
  pick(arr) { return arr[Math.floor(this.rng() * arr.length)]; }
  chance(p) { return this.rng() < p; }
  emit(k, d) { this.ev.push(Object.assign({ k }, d)); }
  drain() { const e = this.ev; this.ev = []; return e; }
  timeLeft(t) { return Math.max(0, this.endAt - t); }
  /* 입력 시각 결정: at 이 없으면 지금, 있으면 [now-MAX_REWIND, now] 로 클램프 */
  at(t, at) {
    if (at == null) return t;
    return Math.max(Math.max(t - MAX_REWIND, this.t0), Math.min(at, t));
  }
  /* 하위 클래스가 구현: step(t) / applyAction(pid,type,payload,t) / snapshot(t) / results() */
}
