#!/usr/bin/env node
/* ============================================================
 * KONG//PARTY 실멀티 서버
 *   - 정적 서빙 (Vite 빌드 산출물 dist/index.html 하나만)
 *   - WebSocket 권위 서버 (방 · 시험 진행 · 판정)
 *
 *   실행:  npm start                        (기본 포트 8787)
 *          PORT=3000 npm start
 *          KP_ORIGIN=https://a.com,https://b.com   접속 허용 Origin (미지정이면 검사 안 함)
 *          KP_MAX_ROOMS=200                        동시 방 상한
 * ============================================================ */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { Room, MAX_PLAYERS, LAGCOMP } from './room.js';
import { PROTOCOL_VERSION, MIN_CLIENT, checkVersion } from '../shared/protocol.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PORT = process.env.PORT || 8787;
const ROOT = path.join(__dirname, '..', 'dist');   // Vite 빌드 산출물
const CODE_CHARS = 'ACDEFHJKLMNPRTUVWXY3479';
const MAX_ROOMS = Number(process.env.KP_MAX_ROOMS) || 200;
const MAX_MSG = 4096;                    // WS 메시지 상한 (입력 메시지는 100바이트 남짓)
const RATE_WIN = 1000, RATE_MAX = 60;    // 초당 메시지 상한 — 초과분은 파싱 전에 버린다
const PROBE_MS = 2000;                   // 서버가 직접 재는 왕복 시간 주기
const ORIGINS = (process.env.KP_ORIGIN || '').split(',').map(s => s.trim()).filter(Boolean);

/* ---------- 방 관리 ---------- */
const rooms = new Map();
const genCode = () => Array.from({ length: 6 }, () => CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]).join('');
function createRoom() {
  if (rooms.size >= MAX_ROOMS) return null;      // 방 무제한 생성으로 메모리가 새지 않게
  let code; do { code = genCode(); } while (rooms.has(code));
  const room = new Room(code, c => { rooms.delete(c); log(`room ${c} closed (${rooms.size} left)`); });
  rooms.set(code, room);
  log(`room ${code} created (${rooms.size} open)`);
  return room;
}
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

/* ---------- 정적 파일 ----------
 * 빌드 결과물만 내보낸다. 프로젝트 루트를 통째로 서빙하면
 * server/ · src/ · shared/ 소스가 그대로 공개된다. */
const PUBLIC = { '/': 'index.html', '/index.html': 'index.html' };
const server = http.createServer((req, res) => {
  const url = (req.url || '/').split('?')[0];
  if (url === '/health') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({
      ok: true, rooms: rooms.size, up: Math.round(process.uptime()),
      protocol: PROTOCOL_VERSION, minClient: MIN_CLIENT,   // 배포된 서버 버전 확인용
    }));
  }
  const name = PUBLIC[url];
  if (!name) { res.writeHead(404); return res.end('not found'); }
  const full = path.join(ROOT, name);
  if (!fs.existsSync(full)) {
    res.writeHead(500);
    return res.end('dist/index.html 이 없다 — npm run build 를 먼저 돌려라');
  }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  fs.createReadStream(full).pipe(res);
});

/* ---------- WebSocket ---------- */
const wss = new WebSocketServer({
  server,
  maxPayload: MAX_MSG,
  verifyClient: ORIGINS.length
    ? (info, cb) => {
        const ok = ORIGINS.includes(info.origin);
        if (!ok) log('origin 거부:', info.origin);
        cb(ok, 403, 'origin not allowed');
      }
    : undefined,
});

wss.on('connection', ws => {
  let room = null, me = null;
  let winStart = 0, winCount = 0, probeSent = 0;
  const fail = m => ws.send(JSON.stringify({ t: 'err', m }));

  /* 왕복 시간을 서버가 직접 잰다 — 이 값이 되감기 허용 폭을 정한다(room.rewindLimit).
     클라이언트가 신고하는 값과 달리, 늘리려면 실제로 응답을 늦춰야 한다. */
  const probe = () => {
    if (ws.readyState !== 1) return;
    probeSent = Date.now();
    ws.send(JSON.stringify({ t: 'probe', s: probeSent }));
  };
  const probeTimer = setInterval(probe, PROBE_MS);
  probe();

  ws.on('message', raw => {
    const t = Date.now();
    if (t - winStart > RATE_WIN) { winStart = t; winCount = 0; }
    if (++winCount > RATE_MAX) return;                 // 폭주는 파싱 전에 버린다
    let m; try { m = JSON.parse(raw); } catch (e) { return; }

    if (m.t === 'probeAck') {
      if (me && m.s === probeSent) {
        /* 최근 3표본의 최소값 — 한 번 늦게 답한다고 되감기 폭이 늘지는 않고,
           회선이 실제로 나빠지면 6초 안에 따라간다. */
        me.rttHist = (me.rttHist || []).concat(Date.now() - m.s).slice(-3);
        me.rttS = Math.min.apply(null, me.rttHist);
      }
      return;
    }

    /* 시계 동기화 — 클라이언트는 왕복 시간으로 서버 시각을 추정한다 */
    if (m.t === 'ping') {
      if (me && typeof m.r === 'number') me.rtt = Math.round(m.r);   // 클라가 잰 왕복 시간(표시용)
      return ws.send(JSON.stringify({ t: 'pong', c: m.c, s: Date.now() }));
    }

    if (m.t === 'create' || m.t === 'join' || m.t === 'rejoin') {
      /* 한 연결은 방 하나에만 들어간다 — 중복 개설을 허용하면 아무도 없는 방이 쌓인다 */
      if (room) return fail('이미 방에 들어와 있다');

      /* 프로토콜 버전 협상 — 형식이 어긋난 클라이언트는 붙기 전에 돌려보낸다.
         붙여놓고 나중에 깨지면 원인을 알 수 없는 오작동으로 보인다. */
      const vc = checkVersion(m.v);
      if (!vc.ok) {
        log(`version 거부 (${vc.code}): 클라 ${vc.client} / 서버 ${PROTOCOL_VERSION}`);
        return ws.send(JSON.stringify({
          t: 'err', code: vc.code, m: vc.message,
          server: PROTOCOL_VERSION, min: MIN_CLIENT, client: vc.client,
        }));
      }
    }

    if (m.t === 'create') {
      room = createRoom();
      if (!room) return fail('서버가 붐빈다 · 잠시 뒤 다시 시도하라');
      const r = room.join(ws, m);
      if (r.error) { room = null; return fail(r.error); }
      me = r.player;
      return;
    }
    if (m.t === 'join') {
      const code = String(m.code || '').toUpperCase().trim();
      room = rooms.get(code);
      if (!room) return fail('그런 방 코드가 없다');
      const r = room.join(ws, m);
      if (r.error) { room = null; return fail(r.error); }
      me = r.player;
      return;
    }
    if (m.t === 'rejoin') {
      room = rooms.get(String(m.code || '').toUpperCase());
      if (!room) return fail('방이 이미 닫혔다');
      const r = room.rejoin(ws, m.token);
      if (r.error) { room = null; return fail(r.error); }
      me = r.player;
      return;
    }

    if (!room || !me) return;
    switch (m.t) {
      case 'ready': room.setReady(me, m.v); break;
      case 'seq':   room.setPicks(me, m.picks); break;
      case 'start': room.start(me); break;
      case 'input': room.input(me, m.it, m.payload, m.ct, m.sq); break;
      case 'next':  room.next(me); break;
      case 'leave': room.leave(me); room = null; me = null; break;
    }
  });

  ws.on('close', () => {
    clearInterval(probeTimer);
    if (room && me) { log(`leave ${me.name} (${room.code})`); room.leave(me); }
  });
  ws.on('error', () => {});
});

server.listen(PORT, () => {
  log(`KONG//PARTY server on http://localhost:${PORT}  (프로토콜 v${PROTOCOL_VERSION}, 최소 수용 v${MIN_CLIENT}, 최대 ${MAX_PLAYERS}인 / 방, 지연보정 ${LAGCOMP ? 'ON' : 'OFF'}${ORIGINS.length ? ', origin 제한 ON' : ''})`);
});
