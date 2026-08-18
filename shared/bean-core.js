/* ============================================================
 * M-01 몰래 열매 먹기 — 규칙 코어 (서버 권위 / 오프라인 공용)
 *
 * 진행자는 플레이어가 아니라 NPC 다. 네 명 모두 열매를 먹고, 진행자에게
 * 걸리면 그 자리에서 탈락한다. 사람끼리 술래를 정하지 않으므로
 * "누가 술래냐" 로 유불리가 갈리지 않는다.
 *
 * 감독관은 무작위로 검사하되 시간이 지날수록 조여든다 —
 * 등 돌린 시간은 짧아지고, 감시는 길어지고, 검사 직전 경고 모션도 짧아진다.
 * 경고 모션(tell)이 유일한 예고다. 화면에 구호 문구는 띄우지 않는다.
 * ============================================================ */
import { GameCore, clamp } from './core-util.js';

/* 열매 집기 동작 시간. 하한은 스냅샷 주기(15Hz · 66.7ms)가 정한다 —
   동작이 최소 두 스냅샷에 걸쳐야 남의 화면에 "동작 중" 으로 잡히기 때문이다(≈133ms).
   그보다 짧으면 아무도 못 보는 동작이 생겨 서로 감시한다는 전제가 무너진다. */
const STAB_MS = 150;
/* 먹기 동작 시간. 포크에 든 열매가 많을수록 길어진다 — 한 번에 많이 먹는 대신
   그만큼 오래 노출되는 것이 이 게임의 트레이드오프다.
   다만 예고 모션(최소 260ms)에 비해 지나치게 길면 도박이 아니라 그냥 손해라
   집기(150ms)를 줄인 비율에 맞춰 함께 줄였다. (5개 기준 1080 → 640 → 320ms) */
const EAT_MS = n => 120 + 40 * n;
const MAX_FORK = 5;
/* 먹기가 빨라져 섭취량이 두 배가 됐다. 콩 값을 낮춰 모듈 간 점수 범위를 맞춘다 —
   최종 순위가 모듈 점수 합산이라 한 모듈만 커지면 나머지가 무의미해진다. */
const PT_BEAN = 4, PT_SURVIVE = 40;

/* ---- 감독관 난이도 곡선 (라운드 시작 → 종료) ----
   너무 쉬우면 아무도 안 걸려서 긴장이 없고, 너무 어려우면 초반에 전멸한다.
   시작은 넉넉하게, 끝은 빡빡하게 간다. */
/* 등 돌리고 있는 시간 — 평균만 정하고 실제 간격은 지수분포에서 뽑는다.
   균등분포로 뽑으면 폭이 좁아 "이쯤이면 올 때가 됐다" 가 통하고,
   평균이 매 턴 줄어드는 것까지 리듬으로 읽힌다.
   지수분포는 메모리리스다 — 지금까지 안 왔다는 사실이 다음을 전혀 알려주지 않는다.
   난이도는 평균으로만 조이고, 개별 타이밍은 끝까지 예측 불가능하게 둔다. */
const AWAY_MEAN_0 = 1350, AWAY_MEAN_1 = 500;
const AWAY_MIN = 420, AWAY_MAX = 4600;               // 즉시 연타·무한 대기 방지
const TELL_0 = 700, TELL_1 = 300;                    // 검사 직전 경고 모션 (예고)
const SCAN_0 = [900, 1400], SCAN_1 = [1300, 2100];   // 감시 지속 시간

const lerp = (a, b, k) => a + (b - a) * k;

class BeanCore extends GameCore {
  constructor(opts) {
    super(opts);
    this.players.forEach(p => {
      p.fork = 0; p.eaten = 0; p.score = 0; p.out = false;
      p.act = null; p.nextThink = 0;
    });
    this.phase = 'away'; this.phaseEnd = 0;
    this.scans = [];        // 지난 감시 구간 [{start,end}] — 되감기 판정용
    this.scanOpen = null;   // 진행 중인 감시 구간
    this.startAway(this.t0);
  }

  roleInfo() { return { kind: 'bean' }; }

  /* 라운드 진행률 0 → 1 */
  ramp(t) { return clamp((t - this.t0) / this.duration, 0, 1); }

  alive() { return this.players.filter(p => !p.out); }

  /* ---------- 입력 (at = 되감을 시각) ---------- */
  applyAction(pid, type, payload, t, atRaw) {
    if (this.ended || t < this.t0) return;
    const p = this.byId[pid];
    if (!p) return;
    const at = this.at(t, atRaw);

    /* 이미 끝난 동작이 아직 정리되지 않았을 뿐이면 여기서 마무리하고 새 입력을 받는다.
       동작 종료는 30Hz step() 에서만 처리되므로, 그 틱을 기다리는 사이에 들어온 입력이
       통째로 버려져 연타 간격이 규칙(STAB_MS)의 두 배로 벌어졌다. 판정 시각은 그대로다. */
    if (p.act && at >= p.act.end) this.finishAct(p);
    if (p.out || p.act) return;

    if (type === 'stab') {
      if (p.fork >= MAX_FORK) return;
      p.act = { type: 'stab', start: at, end: at + STAB_MS };
      this.emit('stab', { p: p.id });
    } else if (type === 'eat') {
      if (p.fork <= 0) return;
      p.act = { type: 'eat', start: at, end: at + EAT_MS(p.fork), n: p.fork };
      this.emit('intake', { p: p.id });
    } else return;

    /* 되감은 동작이 이미 지나간 감시 구간과 겹치면 소급 적발된다 */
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
      /* 먹기는 포크의 열매를 전부 한 번에 섭취한다 */
      p.eaten += a.n; p.score += a.n * PT_BEAN; p.fork = 0;
      this.emit('eat', { p: p.id, n: a.n, pts: a.n * PT_BEAN });
    }
  }

  /* ---------- 감독관(NPC) 상태 머신 ---------- */
  startAway(t) {
    if (this.scanOpen) {                     // 감시 구간 종료 기록
      this.scans.push({ start: this.scanOpen.start, end: t });
      this.scanOpen = null;
      this.scans = this.scans.filter(w => w.end > t - 4000);
    }
    this.phase = 'away';
    this.awayStart = Math.max(t, this.t0);
    const k = this.ramp(this.awayStart);
    /* 지수분포: -ln(U) * 평균. 표준편차가 평균과 같아 간격이 크게 흔들린다.
       하한은 잘라내지 않고 더한다 — 잘라내면 그 값에 표본이 쌓여
       "가장 흔한 간격" 이 생기고, 그게 다시 읽히는 리듬이 된다.
       상한은 드물게만 걸리므로 다시 뽑는다. */
    const mean = lerp(AWAY_MEAN_0, AWAY_MEAN_1, k);
    let d, guard = 0;
    do { d = AWAY_MIN - Math.log(1 - this.rng()) * mean; } while (d > AWAY_MAX && guard++ < 8);
    this.awayDur = Math.min(d, AWAY_MAX);
    this.tellDur = lerp(TELL_0, TELL_1, k);   // 이번 검사의 예고 길이
    this.phaseEnd = this.awayStart + this.awayDur;
  }

  /* 검사 직전 경고 모션 — 유일한 예고다. 길면 게임이 시시해지고 짧으면 반응이 불가능하다. */
  startTurning(at, t) {
    this.phase = 'turning';
    this.phaseEnd = at + this.tellDur;
    this.emit('turn', { ms: Math.round(this.tellDur) });
    if (t != null && t >= this.phaseEnd) this.startWatching(this.phaseEnd, t);
  }

  startWatching(at, t) {
    this.phase = 'watching';
    this.scanOpen = { start: at };
    const k = this.ramp(at);
    this.phaseEnd = at + this.rnd(lerp(SCAN_0[0], SCAN_1[0], k), lerp(SCAN_0[1], SCAN_1[1], k));
    this.emit('scan', {});
    /* 감시가 열린 시점에 동작 중이던(또는 그 구간과 겹치는) 피험자를 적발 */
    this.players.forEach(p => { if (!p.out && p.act && this.overlapsScan(p.act)) this.catchPlayer(p); });
    if (t != null && t >= this.phaseEnd) this.startAway(this.phaseEnd);
  }

  catchPlayer(p) {
    p.out = true; p.act = null;
    this.emit('catch', { p: p.id });
  }

  /* ---------- 봇 ----------
     사람과 같은 정보만 준다. 예전 봇은 감독관이 언제 돌아볼지(awayDur)를 알고 피했는데,
     사람은 예고 모션밖에 못 본다. 그 차이 때문에 봇 기준 밸런스가 실제 체감과 어긋났다.
     지금 봇은 (1) 등 돌린 동안 계속 손을 대고 (2) 예고를 본 뒤 반응 시간이 지나야 멈춘다. */
  botThink(p, t) {
    if (p.out || p.act || t < p.nextThink) return;

    if (this.phase === 'turning') {
      /* 예고를 봤다 — 반응 시간 안에는 아직 손이 멈추지 않는다 */
      const react = 110 + (1 - p.skill) * 260;
      if (t - (this.phaseEnd - this.tellDur) >= react) return;
    } else if (this.phase !== 'away') {
      return;                                   // 감시 중에는 아무도 움직이지 않는다
    }

    p.nextThink = t + this.rnd(60, 170);

    const timeLeft = this.endAt - t;
    const wantEat = p.fork >= p.greed || p.fork >= MAX_FORK || (timeLeft < 4000 && p.fork > 0);

    /* 오래 안 걸렸으면 슬슬 불안해진다. 지수분포에서는 사실 비합리적인 직감이지만
       사람은 그렇게 느끼므로 봇도 그렇게 둔다 — 다만 예전보다 약하게. */
    const nervous = (t - this.awayStart) / 1600 * p.skill;
    if (this.chance(clamp(nervous - 0.30, 0, 0.45))) return;

    this.applyAction(p.id, wantEat ? 'eat' : 'stab', null, t, t);
  }

  /* ---------- 진행 ---------- */
  step(t) {
    if (this.ended || t < this.t0) return;

    if (this.phase === 'away' && t >= this.awayStart + this.awayDur) {
      this.startTurning(this.awayStart + this.awayDur, t);
    }
    /* 경계 시각을 기준으로 넘긴다 — 틱 간격만큼 밀리지 않게 */
    let guard = 0;
    while (this.phase !== 'away' && t >= this.phaseEnd && guard++ < 4) {
      if (this.phase === 'turning') this.startWatching(this.phaseEnd, t);
      else this.startAway(this.phaseEnd);
    }

    this.players.forEach(p => { if (p.act && t >= p.act.end) this.finishAct(p); });

    if (this.phase === 'watching') {
      this.players.forEach(p => { if (!p.out && p.act) this.catchPlayer(p); });
    }

    this.players.forEach(p => { if (p.isBot) this.botThink(p, t); });

    if (this.timeLeft(t) <= 0 || !this.alive().length) this.finish();
  }

  finish() {
    if (this.ended) return;
    this.ended = true;
    const survivors = this.alive();
    survivors.forEach(p => { p.score += PT_SURVIVE; });
    this._survivors = survivors.length;
    this.emit('over', {});
  }

  over() { return this.ended; }

  snapshot(t) {
    return {
      g: 'bean',
      phase: this.phase,
      awayStart: this.awayStart,
      awayDur: this.awayDur,
      tellDur: Math.round(this.tellDur),
      phaseEnd: this.phaseEnd,
      p: this.players.map(p => ({
        id: p.id, fork: p.fork, eaten: p.eaten, score: p.score, out: p.out,
        act: p.act ? { type: p.act.type, end: p.act.end } : null,
      })),
    };
  }

  results() {
    return this.players.map(p => ({
      playerId: p.id,
      score: Math.round(p.score),
      detail: p.out ? `섭취 ${p.eaten} · 적발됨` : `섭취 ${p.eaten} · 완주 +${PT_SURVIVE}`,
    }));
  }
}

export {
  BeanCore, MAX_FORK, STAB_MS, EAT_MS, PT_BEAN, PT_SURVIVE,
  AWAY_MEAN_0, AWAY_MEAN_1, AWAY_MIN, AWAY_MAX, TELL_0, TELL_1, SCAN_0, SCAN_1,
};
