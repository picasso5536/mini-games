/* ============================================================
 * M-01 몰래 콩 먹기 — 규칙 코어 (서버 권위 / 오프라인 공용)
 * ============================================================ */
import { GameCore } from './core-util.js';

const CHANTS = [
  '정 량 을 지 키 십 시 오',
  '배 급 은 공 평 합 니 다',
  '잘 익 은 콩 이 맛 있 습 니 다',
  '무 궁 화 꽃 이 피 었 습 니 다',
  '움 직 임 을 기 록 합 니 다',
];
const STAB_MS = 320;
const EAT_MS = n => 380 + 140 * n;
const TURN_MS = 380;      // 회전(경고) 구간
const MIN_AWAY = 900;     // 감독관이 스캔 가능해지는 최소 대기
const MAX_FORK = 5;
const PT_BEAN = 10, PT_CATCH = 100, PT_SURVIVE = 40, PT_PERFECT = 60;

class BeanCore extends GameCore {
  constructor(opts) {
    super(opts);
    const seeker = opts.seekerId
      ? this.byId[opts.seekerId]
      : this.pick(this.players);
    this.seekerId = seeker.id;
    this.players.forEach(p => {
      p.isSeeker = p.id === this.seekerId;
      p.fork = 0; p.eaten = 0; p.score = 0; p.out = false;
      p.act = null; p.nextThink = 0;
    });
    this.eaters = this.players.filter(p => !p.isSeeker);
    this.seeker = this.byId[this.seekerId];
    this.phase = 'away'; this.phaseEnd = 0;
    this.scans = [];        // 지난 스캔 구간 [{start,end}] — 되감기 판정용
    this.scanOpen = null;   // 진행 중인 스캔 구간
    this.startAway(this.t0);
  }

  roleInfo() { return { kind: 'seeker', seekerId: this.seekerId }; }

  /* ---------- 입력 (at = 되감을 시각) ---------- */
  applyAction(pid, type, payload, t, atRaw) {
    if (this.ended || t < this.t0) return;
    const p = this.byId[pid];
    if (!p) return;
    const at = this.at(t, atRaw);

    if (type === 'turn') {
      if (p.isSeeker && this.phase === 'away' && at - this.awayStart >= MIN_AWAY) this.startTurning(at, t);
      return;
    }
    /* 이미 끝난 동작이 아직 정리되지 않았을 뿐이면 여기서 마무리하고 새 입력을 받는다.
       동작 종료는 30Hz step() 에서만 처리되므로, 그 틱을 기다리는 사이에 들어온 입력이
       통째로 버려져 연타 간격이 규칙(0.32초)의 두 배로 벌어졌다. 판정 시각은 그대로다. */
    if (p.act && at >= p.act.end) this.finishAct(p);
    if (p.out || p.isSeeker || p.act) return;

    if (type === 'stab') {
      if (p.fork >= MAX_FORK) return;
      p.act = { type: 'stab', start: at, end: at + STAB_MS };
      this.emit('stab', { p: p.id });
    } else if (type === 'eat') {
      if (p.fork <= 0) return;
      p.act = { type: 'eat', start: at, end: at + EAT_MS(p.fork), n: p.fork };
      this.emit('intake', { p: p.id });
    } else return;

    /* 되감은 동작이 이미 지나간 스캔 구간과 겹치면 소급 적발된다 */
    if (this.overlapsScan(p.act)) { this.catchPlayer(p); return; }
    if (p.act.end <= t) this.finishAct(p);        // 이미 끝난 동작이면 즉시 완료
  }

  overlapsScan(act) {
    const wins = this.scanOpen ? this.scans.concat([{ start: this.scanOpen.start, end: Infinity }]) : this.scans;
    return wins.some(w => act.start < w.end && act.end > w.start);
  }

  finishAct(p) {
    const a = p.act; p.act = null;
    if (a.type === 'stab') {
      p.fork = Math.min(MAX_FORK, p.fork + 1);
    } else {
      p.eaten += a.n; p.score += a.n * PT_BEAN; p.fork = 0;
      this.emit('eat', { p: p.id, n: a.n, pts: a.n * PT_BEAN });
    }
  }

  /* ---------- 감독관 상태 머신 ---------- */
  startAway(t) {
    if (this.scanOpen) {                     // 스캔 구간 종료 기록
      this.scans.push({ start: this.scanOpen.start, end: t });
      this.scanOpen = null;
      this.scans = this.scans.filter(w => w.end > t - 4000);
    }
    this.phase = 'away';
    this.awayStart = Math.max(t, this.t0);
    this.chant = this.pick(CHANTS);
    this.awayDur = this.seeker.isBot ? this.rnd(900, 3400) : 3200;
  }
  /* at = 회전을 시작한 시각(되감기 가능), t = 지금 */
  startTurning(at, t) {
    this.phase = 'turning';
    this.phaseEnd = at + TURN_MS;
    this.emit('turn', {});
    if (t != null && t >= this.phaseEnd) this.startWatching(this.phaseEnd, t);
  }
  startWatching(at, t) {
    this.phase = 'watching';
    this.scanOpen = { start: at };
    this.phaseEnd = at + (this.seeker.isBot ? this.rnd(1100, 2300) : 1700);
    this.emit('scan', {});
    /* 스캔이 열린 시점에 동작 중이던(또는 그 구간과 겹치는) 피험자를 적발 */
    this.eaters.forEach(p => { if (!p.out && p.act && this.overlapsScan(p.act)) this.catchPlayer(p); });
    if (t != null && t >= this.phaseEnd) this.startAway(this.phaseEnd);
  }
  catchPlayer(p) {
    p.out = true; p.act = null;
    this.seeker.score += PT_CATCH;
    this.emit('catch', { p: p.id, by: this.seekerId, pts: PT_CATCH });
  }

  /* ---------- 봇 ---------- */
  botThink(p, t) {
    if (p.out || p.act || t < p.nextThink) return;
    p.nextThink = t + this.rnd(90, 260);
    if (this.phase !== 'away') return;

    const trueLeft = this.seeker.isBot
      ? (this.awayStart + this.awayDur) - t
      : (this.awayStart + this.awayDur * 0.8) - t;      // 사람 감독관은 예측 불가
    const err = 1 + this.rnd(-0.55, 0.35) * (1.15 - p.skill);
    const felt = trueLeft * err;

    const timeLeft = this.endAt - t;
    const wantEat = p.fork >= p.greed || p.fork >= MAX_FORK || (timeLeft < 6000 && p.fork > 0);
    const cost = wantEat ? EAT_MS(p.fork) : STAB_MS;
    const margin = 60 + (1 - p.skill) * 200;
    const impulse = this.chance(0.05 * (1.25 - p.skill));

    if (impulse || felt > cost + TURN_MS * 0.5 + margin) {
      this.applyAction(p.id, wantEat ? 'eat' : 'stab', null, t, t);
    }
  }

  /* ---------- 진행 ---------- */
  step(t) {
    if (this.ended || t < this.t0) return;

    if (this.phase === 'away') {
      if (this.seeker.isBot && t - this.awayStart >= this.awayDur) this.startTurning(this.awayStart + this.awayDur, t);
    }
    /* 경계 시각을 기준으로 넘긴다 — 틱 간격만큼 밀리지 않게 */
    let guard = 0;
    while (this.phase !== 'away' && t >= this.phaseEnd && guard++ < 4) {
      if (this.phase === 'turning') this.startWatching(this.phaseEnd, t);
      else this.startAway(this.phaseEnd);
    }

    this.players.forEach(p => { if (p.act && t >= p.act.end) this.finishAct(p); });

    if (this.phase === 'watching') {
      this.eaters.forEach(p => { if (!p.out && p.act) this.catchPlayer(p); });
    }

    this.eaters.forEach(p => { if (p.isBot) this.botThink(p, t); });

    if (this.timeLeft(t) <= 0 || this.eaters.every(p => p.out)) this.finish();
  }

  finish() {
    if (this.ended) return;
    this.ended = true;
    const survivors = this.eaters.filter(p => !p.out);
    survivors.forEach(p => { p.score += PT_SURVIVE; });
    if (!survivors.length) this.seeker.score += PT_PERFECT;
    this._survivors = survivors.length;
    this.emit('over', {});
  }

  over() { return this.ended; }

  snapshot(t) {
    return {
      g: 'bean',
      seeker: this.seekerId,
      phase: this.phase,
      chant: this.chant,
      awayStart: this.awayStart,
      awayDur: this.awayDur,
      phaseEnd: this.phaseEnd,
      p: this.players.map(p => ({
        id: p.id, fork: p.fork, eaten: p.eaten, score: p.score, out: p.out,
        act: p.act ? { type: p.act.type, end: p.act.end } : null,
      })),
    };
  }

  results() {
    const surv = this._survivors == null ? this.eaters.filter(p => !p.out).length : this._survivors;
    return this.players.map(p => ({
      playerId: p.id,
      score: Math.round(p.score),
      detail: p.isSeeker
        ? `적발 ${3 - surv}건${surv ? '' : ' · 전원 검거 +' + PT_PERFECT}`
        : (p.out ? `섭취 ${p.eaten} · 무효 처리` : `섭취 ${p.eaten} · 완주 +${PT_SURVIVE}`),
    }));
  }
}


export { BeanCore, CHANTS, MAX_FORK, STAB_MS, EAT_MS, TURN_MS, MIN_AWAY, PT_BEAN, PT_CATCH, PT_SURVIVE, PT_PERFECT };
