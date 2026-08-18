/* ============================================================
 * 네트워크 — 서버와 오프라인이 "같은 메시지"를 쓴다
 *
 *   SocketNet  : 실서버(WebSocket) 권위 모드
 *   LocalRoom  : 서버 없이 브라우저 안에서 같은 코어를 돌리는 연습 모드
 *
 *   공통 이벤트 : joined · room · roundStart · snap · ev · roundEnd · matchEnd · err
 *   공통 메서드 : ready(v) · seq(picks) · start() · input(it,payload) · next() · leave()
 * ============================================================ */
import { MODULES } from '../shared/modules.js';
import { PROTOCOL_VERSION } from '../shared/protocol.js';
import { PAINTS, rnd, rndInt } from './core.js';

/* 서버 주소 — 빌드 타임에 VITE_SERVER_URL 을 주면 그것을 쓴다.
   모바일 앱(Capacitor)은 자기 자신이 localhost 라 자동 판별이 통하지 않는다. */
const CONFIGURED_URL = import.meta.env && import.meta.env.VITE_SERVER_URL;

class BaseNet {
  constructor() { this.h = {}; this.offset = 0; this.rtt = 0; }
  on(ev, cb) { (this.h[ev] = this.h[ev] || []).push(cb); return this; }
  off(ev) { delete this.h[ev]; }
  emit(ev, d) { (this.h[ev] || []).forEach(f => f(d)); }
  serverNow() { return Date.now() + this.offset; }
  get online() { return false; }
}

/* ---------- 실서버 ---------- */
class SocketNet extends BaseNet {
  constructor(url) { super(); this.url = url; this.queue = []; }
  get online() { return true; }

  connect({ mode, code, name, colorIdx, token }) {
    return new Promise((resolve, reject) => {
      let ws;
      try { ws = new WebSocket(this.url); } catch (e) { return reject(e); }
      this.ws = ws;
      const timeout = setTimeout(() => reject(new Error('서버 응답 없음')), 8000);

      ws.onopen = () => {
        /* v = 와이어 프로토콜 버전. 서버가 맞춰보고 어긋나면 붙기 전에 돌려보낸다. */
        this.send(mode === 'join' ? { t: 'join', v: PROTOCOL_VERSION, code, name, colorIdx }
          : token ? { t: 'rejoin', v: PROTOCOL_VERSION, code, token }
          : { t: 'create', v: PROTOCOL_VERSION, name, colorIdx });
        this.pingTimer = setInterval(() => this.send({ t: 'ping', c: Date.now(), r: this.rtt }), 3000);
        this.send({ t: 'ping', c: Date.now() });
      };
      ws.onmessage = e => {
        let m; try { m = JSON.parse(e.data); } catch (err) { return; }
        /* 서버가 왕복 시간을 재는 신호 — 지체 없이 되돌려준다.
           이 측정치가 서버에서 내 되감기 허용 폭을 정한다. */
        if (m.t === 'probe') { this.send({ t: 'probeAck', s: m.s }); return; }
        if (m.t === 'pong') {                       /* 서버 시계 추정 */
          const rtt = Date.now() - m.c;
          const off = m.s + rtt / 2 - Date.now();
          this.rtt = rtt;
          /* 왕복이 짧은 표본일수록 오프셋이 정확하다. 지터가 낀 표본은 살짝만 반영하고,
             기준선은 천천히 풀어 실제로 느려진 회선도 결국 따라간다. */
          if (this.bestRtt == null || rtt <= this.bestRtt) { this.bestRtt = rtt; this.offset = off; }
          else { this.bestRtt += 12; this.offset += (off - this.offset) * 0.12; }
          this.emit('ping', { rtt });
          return;
        }
        if (m.t === 'joined') { clearTimeout(timeout); resolve(m); }
        if (m.t === 'err' && !this.joined) {
          clearTimeout(timeout);
          const err = new Error(m.m);
          err.code = m.code;                 /* client_old / server_old 는 화면을 달리 띄운다 */
          err.serverVersion = m.server; err.clientVersion = m.client;
          reject(err);
        }
        if (m.t === 'joined') this.joined = true;
        this.emit(m.t, m);
      };
      ws.onerror = () => { clearTimeout(timeout); reject(new Error('서버에 연결하지 못했다')); };
      ws.onclose = () => { clearInterval(this.pingTimer); this.emit('closed', {}); };
    });
  }

  send(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  ready(v) { this.send({ t: 'ready', v }); }
  seq(picks) { this.send({ t: 'seq', picks }); }
  start() { this.send({ t: 'start' }); }
  /* 탭한 "그 순간"의 서버 추정 시각을 함께 보낸다 → 서버가 되감아 판정.
     lag 은 기기별 오디오·터치 지연 보정값이다(M-05). 그만큼 빼야 실제로 친 순간이 된다. */
  input(it, payload, lag) {
    this.sq = (this.sq || 0) + 1;
    this.send({ t: 'input', it, payload, ct: Math.round(this.serverNow() - (lag || 0)), sq: this.sq });
  }
  next() { this.send({ t: 'next' }); }
  leave() { this.send({ t: 'leave' }); try { this.ws.close(); } catch (e) {} }
}

/* ---------- 오프라인(연습) : 서버 로직을 브라우저에서 그대로 ---------- */
const BOT_NAMES_L = ['콩순이', '말랑이', '꼬물이', '뽀득이', '두부', '오도독', '쫀득이'];
const BRIEF_MS = 4200, COUNTDOWN_MS = 3500, ROUND_GAP = 6500, ROUNDS = 3;

class LocalRoom extends BaseNet {
  connect({ name, colorIdx }) {
    this.code = 'LOCAL0';
    this.you = { id: 'p0', name: name || '나', colorIdx, no: 1, ready: true, isBot: false, connected: true };
    this.players = [this.you];
    this.hostId = 'p0';
    this.picks = []; this.roundIdx = 0; this.totals = { p0: 0 }; this.history = [];
    setTimeout(() => {
      const names = [...BOT_NAMES_L].sort(() => Math.random() - 0.5);
      const used = new Set([colorIdx]);
      for (let i = 0; i < 3; i++) {
        let c; do { c = Math.floor(Math.random() * PAINTS.length); } while (used.has(c));
        used.add(c);
        const b = {
          id: 'b' + (i + 1), name: names[i], colorIdx: c, no: i + 2, ready: false,
          isBot: true, connected: true, skill: rnd(0.42, 0.92), greed: rndInt(2, 5),
        };
        this.players.push(b);
        this.totals[b.id] = 0;
        setTimeout(() => { b.ready = true; this.emitRoom(); }, rnd(700, 2400));
        this.emitRoom();
      }
    }, 400);
    return Promise.resolve({ you: this.you, code: this.code });
  }

  emitRoom() {
    this.emit('room', {
      code: this.code, host: this.hostId, state: this.state || 'lobby',
      picks: this.picks, roundIdx: this.roundIdx, totals: this.totals, players: this.players,
    });
  }

  ready() {}
  seq(picks) { this.picks = picks; this.emitRoom(); }
  next() { clearTimeout(this.gapTimer); this.advance(); }
  leave() { clearInterval(this.timer); clearTimeout(this.gapTimer); }

  start() {
    if (this.picks.length !== ROUNDS) return;
    this.roundIdx = 0; this.history = [];
    this.players.forEach(p => { this.totals[p.id] = 0; });
    this.startRound();
  }

  startRound() {
    const mod = MODULES[this.picks[this.roundIdx]];
    const t = Date.now();
    this.briefUntil = t + BRIEF_MS;
    this.startAt = t + BRIEF_MS + COUNTDOWN_MS;
    this.core = mod.create({
      players: this.players.map(p => ({
        id: p.id, name: p.name, no: p.no, colorIdx: p.colorIdx, isBot: p.isBot,
        skill: p.skill != null ? p.skill : 0.6, greed: p.greed != null ? p.greed : 3,
      })),
      seed: (Math.random() * 1e9) | 0, startAt: this.startAt, duration: mod.duration,
    });
    this.state = 'play';
    this.tickCount = 0;
    this.emit('roundStart', {
      roundIdx: this.roundIdx, module: mod.id, briefUntil: this.briefUntil,
      startAt: this.startAt, role: this.core.roleInfo(), players: this.players,
      totals: this.totals, now: t,
    });
    clearInterval(this.timer);
    this.timer = setInterval(() => this.tick(), 33);
  }

  tick() {
    const t = Date.now();
    this.core.step(t);
    const ev = this.core.drain();
    if (ev.length) this.emit('ev', { e: ev, now: t });
    /* 스냅샷은 서버와 같은 15Hz — 연습 모드만 부드러우면 실전 감각이 어긋난다 */
    if (++this.tickCount % 2 === 0) this.emit('snap', { s: this.core.snapshot(t), now: t, left: this.core.timeLeft(t) });
    if (this.core.over()) this.endRound();
  }

  input(it, payload, lag) {
    const t = Date.now();
    if (this.core) this.core.applyAction(this.you.id, it, payload, t, t - (lag || 0));
  }

  endRound() {
    clearInterval(this.timer);
    const results = this.core.results();
    results.forEach(r => { this.totals[r.playerId] = (this.totals[r.playerId] || 0) + r.score; });
    this.history.push(results);
    const final = this.roundIdx >= ROUNDS - 1;
    this.state = 'roundEnd';
    this.emit('roundEnd', { roundIdx: this.roundIdx, results, totals: this.totals, history: this.history, final, nextAt: Date.now() + ROUND_GAP });
    this.gapTimer = setTimeout(() => this.advance(), ROUND_GAP);
  }

  advance() {
    if (this.roundIdx >= ROUNDS - 1) {
      this.state = 'lobby'; this.picks = []; this.core = null;
      this.emit('matchEnd', { totals: this.totals, history: this.history });
      this.emitRoom();
    } else {
      this.roundIdx++;
      this.startRound();
    }
  }
}

/* 서버 주소 — 지정값 > 같은 호스트 자동 판별 > file:// 이면 로컬 기본값 */
function serverURL() {
  if (CONFIGURED_URL) return CONFIGURED_URL;
  if (location.protocol === 'file:') return 'ws://localhost:8787';
  const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${location.host}`;
}

export { BaseNet, SocketNet, LocalRoom, serverURL };
