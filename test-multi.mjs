/* 실서버 멀티 통합 테스트: 브라우저 2대가 한 방에서 3판을 완주한다 */
import { chromium } from 'playwright';
import { spawn } from 'child_process';

const PORT = 8788;
const srv = spawn('node', ['server/server.js'], {
  cwd: process.cwd(),
  env: { ...process.env, PORT: String(PORT), KP_SPEED: '0.35' },
  stdio: ['ignore', 'pipe', 'pipe'],
});
srv.stdout.on('data', d => process.stdout.write('  [srv] ' + d));
srv.stderr.on('data', d => process.stdout.write('  [srv!] ' + d));
await new Promise(r => setTimeout(r, 900));

const b = await chromium.launch();
const errs = [];
async function mk(tag) {
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  p.on('pageerror', e => errs.push(`${tag} PAGEERROR: ${e.message}`));
  p.on('console', m => { if (m.type() === 'error' && !m.text().includes('favicon')) errs.push(`${tag}: ${m.text()}`); });
  await p.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(1800);
  await p.click('#boot');
  await p.evaluate(() => { window.SFX.on = false; });
  return p;
}
const autoplay = async p => p.evaluate(() => {
  const g = window.App.view, A = window.App;
  if (!g || !g.snap) return;
  const t = A.net.serverNow(), s = g.snap;
  if (s.g === 'bean') {
    const me = s.p.find(x => x.id === A.you.id);
    if (s.seeker === A.you.id) { if (s.phase === 'away' && t - s.awayStart > 1200 && Math.random() < .25) A.net.input('turn'); }
    else if (me && !me.out && !(me.act && t < me.act.end)) A.net.input(me.fork >= 3 ? 'eat' : 'stab');
  } else if (s.g === 'bomb') {
    if (s.holder === A.you.id && !s.tr && t >= s.lockUntil) {
      const tg = s.p.filter(x => !x.out && x.id !== A.you.id);
      if (tg.length) A.net.input('pass', { to: tg[Math.floor(Math.random() * tg.length)].id });
    }
  } else if (s.g === 'mole') {
    const me = s.p.find(x => x.id === A.you.id);
    if (me && t >= me.lockUntil) {
      const i = s.cells.findIndex(c => c && c.type !== 'haz');
      if (i >= 0) A.net.input('whack', { cell: i });
    }
  }
});

const A = await mk('A');
const B = await mk('B');

await A.fill('#nickInput', '호스트');
await A.click('#btnHost');
await A.waitForTimeout(1200);
const code = await A.textContent('#roomCode');
console.log('방 코드:', code);
await A.screenshot({ path: 'n-1host-lobby.png' });

await B.fill('#nickInput', '친구');
await B.fill('#codeInput', code.trim());
await B.click('#btnJoin');
await B.waitForTimeout(1000);
await B.click('#btnReady');
await B.waitForTimeout(400);
await B.screenshot({ path: 'n-2guest-lobby.png' });

const seen = await A.evaluate(() => window.App.players.map(p => p.name));
console.log('호스트가 보는 참가자:', seen.join(', '));

await A.evaluate(() => { window.App.picks = ['bean', 'bomb', 'mole']; window.App.pushPicks(); });
await A.waitForTimeout(300);
await A.screenshot({ path: 'n-3seq.png' });
await A.click('#btnStart');

for (let round = 0; round < 3; round++) {
  await A.waitForTimeout(9000);                       // 브리핑 + 카운트다운
  if (round === 0) { await A.screenshot({ path: 'n-4play-A.png' }); await B.screenshot({ path: 'n-5play-B.png' }); }
  for (let i = 0; i < 120; i++) {
    await Promise.all([autoplay(A), autoplay(B)]);
    await p_wait(180);
    const done = await A.evaluate(() => document.querySelector('#result').classList.contains('active'));
    if (done) break;
  }
  await A.waitForTimeout(1200);
  const st = await A.evaluate(() => ({
    screen: [...document.querySelectorAll('.screen')].find(s => s.classList.contains('active')).id,
    totals: window.App.totals,
  }));
  const stB = await B.evaluate(() => window.App.totals);
  const same = JSON.stringify(st.totals) === JSON.stringify(stB);
  console.log(`R${round + 1} → ${st.screen} · 합계 ${JSON.stringify(st.totals)} · 두 클라이언트 일치=${same}`);
  if (round === 0) await A.screenshot({ path: 'n-6report.png' });
  if (round < 2) { await A.click('#btnNext'); await A.waitForTimeout(600); }
}
await A.waitForTimeout(3000);
await A.screenshot({ path: 'n-7final.png' });
console.log('최종 화면:', await A.evaluate(() => [...document.querySelectorAll('.screen')].find(s => s.classList.contains('active')).id));

/* 이탈 → 봇 승계 확인 */
await B.close();
console.log('B 접속 종료 — 서버가 봇으로 승계하는지 확인');
await A.waitForTimeout(2500);
console.log('A가 보는 플레이어:', await A.evaluate(() => window.App.players.map(p => `${p.name}${p.isBot ? '(bot)' : ''}${p.connected === false ? '(lost)' : ''}`).join(', ')));

console.log('ERRORS:', errs.length ? errs : 'none');
await b.close();
srv.kill();
function p_wait(ms) { return new Promise(r => setTimeout(r, ms)); }
