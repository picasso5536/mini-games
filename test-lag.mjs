/* 지연 보정 A/B — 한쪽 클라이언트에만 200ms 입력 지연을 주고
 * 두더지(선착순) 라운드에서 타격 수/점수를 비교한다. */
import { chromium } from 'playwright';
import { spawn } from 'child_process';
import { wait } from './lib-autoplay.mjs';

const PORT = 8790;
const LAG = Number(process.env.LAG || 200);   // 지연 클라이언트의 편도 지연(ms)
const ROUNDS = 3;

async function runConfig(lagcomp) {
  const srv = spawn('node', ['server/server.js'], {
    cwd: process.cwd(),
    env: { ...process.env, PORT: String(PORT), KP_SPEED: '0.4', KP_LAGCOMP: lagcomp ? '1' : '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  await wait(900);
  const b = await chromium.launch();

  const mk = async (nick) => {
    const p = await b.newPage({ viewport: { width: 390, height: 844 } });
    await p.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
    await wait(1700);
    await p.click('#boot');
    await p.evaluate(() => { window.SFX.on = false; });
    await p.fill('#nickInput', nick);
    return p;
  };
  const A = await mk('무지연');      // 지연 없음
  const B = await mk('고핑');        // 200ms 지연

  await A.click('#btnHost');
  await wait(1000);
  const code = (await A.textContent('#roomCode')).trim();
  await B.fill('#codeInput', code);
  await B.click('#btnJoin');
  await wait(900);
  await B.click('#btnReady');

  /* B 의 입력만 인위적으로 늦게 도착시킨다 (탭 시각 스탬프는 그대로).
     서버 probe 응답도 같이 늦춘다 — 되감기 허용 폭이 "서버가 잰 왕복 시간"에 묶여 있어서,
     입력만 늦추고 probeAck 는 즉답하면 서버 눈에는 무지연 클라이언트로 보여
     되감기가 잘려버린다(실제 고핑 회선에서는 둘 다 늦다). */
  await B.evaluate(lag => {
    const net = window.App.net;
    const rawSend = net.send.bind(net);
    net.send = o => { if (o && o.t === 'probeAck') setTimeout(() => rawSend(o), lag); else rawSend(o); };
    net.input = function (it, payload) {
      const ct = Math.round(this.serverNow());
      setTimeout(() => {
        this.sq = (this.sq || 0) + 1;
        this.send({ t: 'input', it, payload, ct, sq: this.sq });
      }, lag);
    }.bind(net);
  }, LAG);

  await A.evaluate(() => { window.App.picks = ['mole', 'mole', 'mole']; window.App.pushPicks(); });
  await wait(300);
  await A.click('#btnStart');

  /* 두 클라이언트 모두 "보이면 즉시 친다" — 차이는 오직 네트워크 지연 */
  const play = p => p.evaluate(() => {
    const A2 = window.App, g = A2.view;
    if (!g || !g.snap || g.snap.g !== 'mole') return;
    const t = A2.net.serverNow();
    const me = g.snap.p.find(x => x.id === A2.you.id);
    if (!me || t < me.lockUntil) return;
    const i = g.snap.cells.findIndex((c, idx) => c && c.type !== 'haz' && !(g.claimed && g.claimed(idx)));
    if (i >= 0) g.claim ? g.claim(i) : A2.net.input('whack', { cell: i });
  });

  for (const pg of [A, B]) await pg.evaluate(() => {
    window.__sends = 0;
    const n = window.App.net, o = n.input.bind(n);
    n.input = (it, pl) => { window.__sends++; return o(it, pl); };
  });
  await A.evaluate(() => {
    window.__steals = 0;
    const o = window.App.onEvent.bind(window.App);
    window.App.onEvent = e => { if (e.k === 'steal') window.__steals++; o(e); };
  });

  const rows = [];
  for (let r = 0; r < ROUNDS; r++) {
    await wait(9000);
    for (let i = 0; i < 200; i++) {
      /* 매 반복마다 순서를 바꿔 "먼저 평가되는 쪽" 편향을 없앤다 */
      if (i % 2) await Promise.all([play(B), play(A)]);
      else await Promise.all([play(A), play(B)]);
      await wait(70);
      if (await A.evaluate(() => document.querySelector('#result').classList.contains('active'))) break;
    }
    await wait(1200);
    rows.push(await A.evaluate(() => {
      const H = window.App.history[window.App.history.length - 1];
      const byName = {};
      window.App.players.forEach(p => {
        const r = H.find(x => x.playerId === p.id) || {};
        byName[p.name] = { score: r.score, detail: r.detail };
      });
      return byName;
    }));
    if (r < ROUNDS - 1) { await A.click('#btnNext'); await wait(700); }
  }
  const steals = await A.evaluate(() => window.__steals || 0);
  const sends = { A: await A.evaluate(() => window.__sends || 0), B: await B.evaluate(() => window.__sends || 0) };
  console.log('   (입력 전송 횟수 — 무지연:', sends.A, '· 고핑:', sends.B, ')');
  await b.close(); srv.kill();
  return { rows, steals };
}

const parseHits = d => Number((d.detail || '').match(/타격 (\d+)/)?.[1] || 0);
for (const comp of [false, true]) {
  const { rows, steals } = await runConfig(comp);
  const sum = { 무지연: { s: 0, h: 0 }, 고핑: { s: 0, h: 0 } };
  rows.forEach(r => Object.entries(r).forEach(([n, v]) => {
    if (!sum[n]) return;
    sum[n].s += v.score; sum[n].h += parseHits(v);
  }));
  console.log(`지연보정 ${comp ? 'ON ' : 'OFF'} → 무지연 ${sum.무지연.h}타격/${sum.무지연.s}점 · ` +
              `고핑(${LAG}ms) ${sum.고핑.h}타격/${sum.고핑.s}점 · ` +
              `고핑 점유율 ${(100 * sum.고핑.h / Math.max(1, sum.고핑.h + sum.무지연.h)).toFixed(0)}%` +
              ` · 되감기 선점 ${steals}회`);
}
