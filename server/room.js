/* ============================================================
 * Room — 방 하나의 상태와 시험 진행을 소유한다 (서버 권위)
 *
 *  lobby ──start──▶ brief ──▶ play ──▶ roundEnd ──▶ (다음 라운드)
 *                                              └──▶ matchEnd ──▶ lobby
 *  · 게임 규칙은 shared/*-core.js 가 전부 가지고 있고, 여기서는
 *    30Hz 로 step() 을 돌리고 스냅샷/이벤트를 뿌리는 일만 한다.
 * ============================================================ */
import crypto from 'node:crypto';
import { MODULES } from '../shared/modules.js';
import { MAX_REWIND } from '../shared/core-util.js';
import { PROTOCOL_VERSION } from '../shared/protocol.js';

const TICK_MS = 33;             // 30Hz 시뮬레이션
const SNAP_EVERY = 2;           // 스냅샷은 15Hz
const BRIEF_MS = 5000;          // 브리핑 노출 시간
const COUNTDOWN_MS = 3500;      // 3·2·1 카운트다운
const ROUND_GAP_MS = 7000;      // 결과 화면 유지 시간
const GRACE_MS = 20000;         // 끊긴 사람을 봇으로 넘기기까지의 유예
const REJOIN_MS = 90000;        // 토큰으로 복귀 가능한 시간
const LAGCOMP = process.env.KP_LAGCOMP !== '0';   // 지연 보정 스위치
const MAX_PLAYERS = 4;
const ROUNDS = 3;

const BOT_NAMES = ['콩순이', '말랑이', '꼬물이', '뽀득이', '두부', '오도독', '쫀득이'];
const PAINTS = 4;   /* 고를 수 있는 피험자 수 = 정원. 겹치지 않게 배정한다. */

const now = () => Date.now();
const rnd = (a, b) => a + Math.random() * (b - a);
const rndInt = (a, b) => Math.floor(rnd(a, b + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];

let seq = 0;

class Room {
  constructor(code, onEmpty) {
    this.code = code;
    this.onEmpty = onEmpty;
    this.players = [];
    this.hostId = null;
    this.state = 'lobby';
    this.picks = [];
    this.roundIdx = 0;
    this.totals = {};
    this.history = [];
    this.core = null;
    this.timer = null;
    this.tickCount = 0;
    this.closed = false;
  }

  /* ---------- 플레이어 ---------- */
  freeNo() {
    for (let n = 1; n <= MAX_PLAYERS; n++) if (!this.players.some(p => p.no === n)) return n;
    return this.players.length + 1;
  }
  freePaint(want) {
    const used = new Set(this.players.map(p => p.colorIdx));
    if (want != null && !used.has(want)) return want;
    for (let i = 0; i < PAINTS; i++) if (!used.has(i)) return i;
    return rndInt(0, PAINTS - 1);
  }

  humans() { return this.players.filter(p => !p.isBot); }
  connected() { return this.players.filter(p => !p.isBot && p.connected); }

  /* 호스트가 자리를 비우면 접속해 있는 사람에게 넘긴다.
     시험 중 이탈한 사람은 players 에 남기 때문에, 여기서 넘기지 않으면
     시퀀스가 끝나고 로비로 돌아왔을 때 아무도 개시할 수 없다. */
  reassignHost() {
    const cur = this.players.find(x => x.id === this.hostId);
    if (cur && !cur.isBot && cur.connected) return;
    this.hostId = (this.connected()[0] || {}).id || null;
  }

  join(ws, { name, colorIdx }) {
    if (this.state !== 'lobby') return { error: '이미 시험이 진행 중인 방이다' };
    if (this.players.filter(p => !p.isBot).length >= MAX_PLAYERS) return { error: '정원이 찼다' };
    /* 봇이 승계한 유령 자리가 남아 있으면 사람에게 내준다 */
    const botSlot = this.players.findIndex(p => p.isBot);
    if (this.players.length >= MAX_PLAYERS && botSlot >= 0) this.players.splice(botSlot, 1);

    const p = {
      id: 'p' + (++seq), token: 'tk' + crypto.randomBytes(12).toString('base64url'),
      name: (name || '피험자').slice(0, 7), colorIdx: this.freePaint(colorIdx),
      no: this.freeNo(), ready: false, isBot: false, connected: true, ws, lastSeen: now(),
    };
    this.players.push(p);
    this.reassignHost();
    this.totals[p.id] = this.totals[p.id] || 0;
    this.send(p, { t: 'joined', you: this.pub(p), token: p.token, code: this.code, v: PROTOCOL_VERSION });
    this.broadcastRoom();
    return { player: p };
  }

  rejoin(ws, token) {
    const p = this.players.find(x => x.token === token);
    if (!p) return { error: '복귀할 자리를 찾지 못했다' };
    if (now() - p.lastSeen > REJOIN_MS) return { error: '복귀 유예 시간이 지났다' };
    p.ws = ws; p.connected = true; p.isBot = false; p.lastSeen = now();
    /* 클라이언트는 새 연결에서 sq 를 1 부터 다시 매긴다 —
       초기화하지 않으면 복귀 후의 입력이 전부 "역순"으로 버려진다 */
    p.lastSeq = null;
    this.reassignHost();
    if (this.core && this.core.byId[p.id]) this.core.byId[p.id].isBot = false;
    this.send(p, { t: 'joined', you: this.pub(p), token: p.token, code: this.code, rejoined: true, v: PROTOCOL_VERSION });
    this.broadcastRoom();
    if (this.state === 'play' && this.core) {
      this.send(p, {
        t: 'roundStart', roundIdx: this.roundIdx, module: this.picks[this.roundIdx],
        startAt: this.startAt, briefUntil: this.briefUntil, role: this.core.roleInfo(),
        players: this.players.map(x => this.pub(x)), resume: true,
      });
    }
    return { player: p };
  }

  leave(p) {
    p.connected = false; p.ws = null; p.lastSeen = now();
    if (this.state === 'lobby') {
      this.players = this.players.filter(x => x.id !== p.id);
    } else {
      /* 진행 중이면 유예 후 봇이 이어받는다 */
      setTimeout(() => {
        if (this.closed || p.connected) return;
        p.isBot = true; p.skill = 0.6; p.greed = 3;
        if (this.core && this.core.byId[p.id]) Object.assign(this.core.byId[p.id], { isBot: true, skill: 0.6, greed: 3 });
        this.event({ k: 'takeover', p: p.id });
        this.broadcastRoom();
      }, GRACE_MS);
    }
    this.reassignHost();
    this.broadcastRoom();
    if (!this.connected().length) this.scheduleClose();
  }

  scheduleClose() {
    clearTimeout(this.closeTimer);
    this.closeTimer = setTimeout(() => {
      if (this.connected().length) return;
      this.close();
    }, REJOIN_MS);
  }

  close() {
    this.closed = true;
    clearInterval(this.timer);
    clearTimeout(this.nextTimer);
    this.onEmpty(this.code);
  }

  /* ---------- 통신 ---------- */
  pub(p) {
    return {
      id: p.id, name: p.name, colorIdx: p.colorIdx, no: p.no,
      ready: p.ready, isBot: p.isBot, connected: p.isBot ? true : p.connected,
      rtt: Math.round(p.rttS != null ? p.rttS : (p.rtt || 0)),
    };
  }
  send(p, msg) {
    if (!p.ws || p.ws.readyState !== 1) return;
    try { p.ws.send(JSON.stringify(msg)); } catch (e) {}
  }
  broadcast(msg) { this.players.forEach(p => this.send(p, msg)); }
  broadcastRoom() {
    this.broadcast({
      t: 'room', code: this.code, host: this.hostId, state: this.state,
      picks: this.picks, roundIdx: this.roundIdx, totals: this.totals,
      players: this.players.map(p => this.pub(p)),
    });
  }
  event(e) { this.broadcast({ t: 'ev', e: [e], now: now() }); }

  /* ---------- 로비 ---------- */
  setReady(p, v) {
    p.ready = !!v;
    this.broadcastRoom();
  }
  setPicks(p, picks) {
    if (p.id !== this.hostId || this.state !== 'lobby') return;
    this.picks = (picks || []).filter(id => MODULES[id] && MODULES[id].ready).slice(0, ROUNDS);
    this.broadcastRoom();
  }

  start(p) {
    if (p.id !== this.hostId || this.state !== 'lobby') return;
    if (this.picks.length !== ROUNDS) return this.send(p, { t: 'err', m: '모듈 3개를 편성해야 한다' });
    const humans = this.humans();
    if (!humans.every(h => h.ready || h.id === this.hostId)) {
      return this.send(p, { t: 'err', m: '아직 준비되지 않은 피험자가 있다' });
    }
    /* 빈 자리는 봇으로 채운다 */
    const names = BOT_NAMES.filter(n => !this.players.some(x => x.name === n)).sort(() => Math.random() - 0.5);
    while (this.players.length < MAX_PLAYERS) {
      const b = {
        id: 'b' + (++seq), token: null, name: names.pop() || '피험체',
        colorIdx: this.freePaint(), no: this.freeNo(), ready: true, isBot: true,
        connected: true, ws: null, skill: rnd(0.42, 0.92), greed: rndInt(2, 5),
      };
      this.players.push(b);
    }
    this.players.sort((a, b) => a.no - b.no);
    this.players.forEach(x => { this.totals[x.id] = 0; });
    this.history = [];
    this.roundIdx = 0;
    this.startRound();
  }

  /* ---------- 라운드 ---------- */
  startRound() {
    const mod = MODULES[this.picks[this.roundIdx]];
    const t = now();
    this.briefUntil = t + BRIEF_MS;
    this.startAt = t + BRIEF_MS + COUNTDOWN_MS;
    this.state = 'brief';

    this.core = mod.create({
      players: this.players.map(p => ({
        id: p.id, name: p.name, no: p.no, colorIdx: p.colorIdx,
        isBot: p.isBot || (!p.connected), skill: p.skill != null ? p.skill : 0.6, greed: p.greed != null ? p.greed : 3,
      })),
      seed: (Math.random() * 1e9) | 0,
      startAt: this.startAt,
      /* KP_SPEED=0.4 처럼 주면 시험 길이가 짧아진다 (테스트용) */
      duration: mod.duration * (Number(process.env.KP_SPEED) || 1),
    });

    this.broadcast({
      t: 'roundStart', roundIdx: this.roundIdx, module: mod.id,
      briefUntil: this.briefUntil, startAt: this.startAt,
      role: this.core.roleInfo(), players: this.players.map(p => this.pub(p)),
      totals: this.totals, now: t,
    });

    this.state = 'play';
    this.tickCount = 0;
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  /* 입력 — ct 는 "클라이언트가 추정한 서버 시각"(탭한 순간). 서버가 그 시점으로 되감아 판정한다.
     KP_LAGCOMP=0 으로 끄면 도착 시각 기준(구식)으로 판정한다. */
  input(p, it, payload, ct, sq) {
    if (this.state !== 'play' || !this.core) return;
    if (sq != null) {
      if (p.lastSeq != null && sq <= p.lastSeq) return;     // 중복/역순 입력 무시
      p.lastSeq = sq;
    }
    const t = now();
    const at = LAGCOMP && typeof ct === 'number' ? Math.max(ct, t - this.rewindLimit(p)) : null;
    this.core.applyAction(p.id, it, payload, t, at);
  }

  /* 이 플레이어에게 허용할 되감기 폭 — 서버가 직접 잰 왕복 시간(rttS)에 묶는다.
     상한(250ms)을 모두에게 그냥 내주면, 늘 ct=now-250 을 보내는 조작 클라이언트가
     M-04 선점(steal)에서 250ms 를 공짜로 얻는다.

     하한 120ms 는 지터 몫이다. 모바일 회선은 평소 40ms 라도 한 패킷이 200ms 씩 튀는데,
     2초마다 재는 rttS 로는 그 순간을 못 잡는다. 폭을 rttS 에만 묶으면 그 한 번의 튐이
     그대로 판정 손해가 된다 — 조작 여지를 절반으로 줄이는 선에서 타협한다. */
  rewindLimit(p) {
    if (p.rttS == null) return MAX_REWIND;
    return Math.max(120, Math.min(MAX_REWIND, p.rttS * 0.8 + 60));
  }

  tick() {
    const t = now();
    this.core.step(t);
    const ev = this.core.drain();
    if (ev.length) this.broadcast({ t: 'ev', e: ev, now: t });

    if (++this.tickCount % SNAP_EVERY === 0) {
      this.broadcast({ t: 'snap', s: this.core.snapshot(t), now: t, left: this.core.timeLeft(t) });
    }
    if (this.core.over()) this.endRound();
  }

  endRound() {
    clearInterval(this.timer);
    this.state = 'roundEnd';
    const results = this.core.results();
    results.forEach(r => { this.totals[r.playerId] = (this.totals[r.playerId] || 0) + r.score; });
    this.history.push(results);
    const isFinal = this.roundIdx >= ROUNDS - 1;
    this.broadcast({
      t: 'roundEnd', roundIdx: this.roundIdx, results, totals: this.totals,
      history: this.history, final: isFinal, nextAt: now() + ROUND_GAP_MS,
    });
    clearTimeout(this.nextTimer);
    this.nextTimer = setTimeout(() => this.advance(), ROUND_GAP_MS);
  }

  next(p) {                       /* 호스트가 결과 화면을 넘길 때 */
    if (p.id !== this.hostId || this.state !== 'roundEnd') return;
    clearTimeout(this.nextTimer);
    this.advance();
  }

  advance() {
    if (this.closed) return;
    if (this.roundIdx >= ROUNDS - 1) {
      this.state = 'lobby';
      this.picks = [];
      this.core = null;
      /* 봇은 정리하고 사람만 남긴다 */
      this.players = this.players.filter(p => !p.isBot || p.token);
      this.players.forEach(p => { p.ready = false; });
      this.broadcast({ t: 'matchEnd', totals: this.totals, history: this.history });
      this.broadcastRoom();
    } else {
      this.roundIdx++;
      this.startRound();
    }
  }
}

export { Room, TICK_MS, MAX_PLAYERS, ROUNDS, LAGCOMP };
