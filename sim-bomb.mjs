/* 폭탄 돌리기 지배전략 검증 (연습 모드에서 3라운드 x 4페이지 = 전략당 12표본)
 *  A = 막판 던지기(퓨즈 6%까지 보유), B = 잠금 풀리는 대로 즉시 전달 */
import { chromium } from 'playwright';
import { wait } from './lib-autoplay.mjs';

const b = await chromium.launch();

async function trial(strategy) {
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const out = [];
  await p.goto('file://' + process.cwd() + '/dist/index.html', { waitUntil: 'domcontentloaded' });
  await wait(1700);
  await p.click('#boot');
  await p.evaluate(() => { window.SFX.on = false; window.MODULES.bomb.duration = 18000; });
  await p.click('#btnSolo');
  await wait(3200);
  await p.evaluate(() => { window.App.picks = ['bomb', 'bomb', 'bomb']; window.App.pushPicks(); });
  await p.click('#btnStart');

  for (let r = 0; r < 3; r++) {
    await wait(8200);
    for (let i = 0; i < 230; i++) {
      const done = await p.evaluate(strat => {
        const A = window.App, g = A.view;
        if (document.querySelector('#result').classList.contains('active')) return true;
        if (!g || !g.snap) return false;
        const s = g.snap, t = A.net.serverNow();
        if (s.holder === A.you.id && !s.tr && t >= s.lockUntil) {
          const ratio = (s.fuseEnd - t) / s.fuseTotal;
          if (strat === 'B' || ratio < 0.06) {
            const tg = s.p.filter(x => !x.out && x.id !== A.you.id);
            if (tg.length) A.net.input('pass', { to: tg[Math.floor(Math.random() * tg.length)].id });
          }
        }
        return false;
      }, strategy);
      if (done) break;
      await wait(90);
    }
    await wait(1300);
    out.push(await p.evaluate(() => {
      const A = window.App, last = A.history[A.history.length - 1];
      const sorted = [...last].sort((x, y) => y.score - x.score);
      const mine = last.find(x => x.playerId === A.you.id);
      return { my: mine.score, rank: sorted.findIndex(x => x.playerId === A.you.id) + 1, detail: mine.detail };
    }));
    if (r < 2) { await p.click('#btnNext'); await wait(600); }
  }
  await p.close();
  return out;
}

for (const strat of ['A', 'B']) {
  const runs = (await Promise.all([0, 1, 2, 3].map(() => trial(strat)))).flat();
  const ranks = runs.map(r => r.rank);
  console.log(`전략 ${strat}: 표본 ${runs.length} · 1위 ${ranks.filter(r => r === 1).length}회 · ` +
    `평균 순위 ${(ranks.reduce((a, c) => a + c, 0) / ranks.length).toFixed(2)} · ` +
    `평균 점수 ${Math.round(runs.reduce((a, c) => a + c.my, 0) / runs.length)} · ` +
    `폭발 ${runs.filter(r => r.detail.includes('폭발')).length}회`);
}
await b.close();
