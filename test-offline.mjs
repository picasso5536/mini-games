/* 연습(오프라인) 모드 — 서버 없이 3개 모듈을 모두 도는지 확인 */
import { chromium } from 'playwright';
import { autoplay, wait } from './lib-autoplay.mjs';

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const errs = [];
p.on('pageerror', e => errs.push('PAGEERROR: ' + e.message));
p.on('console', m => { if (m.type() === 'error' && !/favicon|ERR_/.test(m.text())) errs.push(m.text()); });

await p.goto('file://' + process.cwd() + '/dist/index.html', { waitUntil: 'domcontentloaded' });
await wait(1900);
await p.click('#boot');
await p.evaluate(() => { window.SFX.on = false; });
await p.screenshot({ path: 'o-1home.png' });
await p.click('#btnSolo');
await wait(3200);
await p.screenshot({ path: 'o-2lobby.png' });
await p.evaluate(() => { window.App.picks = ['bean', 'bomb', 'mole']; window.App.pushPicks(); });
await p.click('#btnStart');

for (let r = 0; r < 3; r++) {
  await wait(8200);
  await p.screenshot({ path: `o-3play-r${r + 1}.png` });
  for (let i = 0; i < 300; i++) {
    await autoplay(p);
    await wait(160);
    if (await p.evaluate(() => document.querySelector('#result').classList.contains('active'))) break;
  }
  await wait(900);
  const st = await p.evaluate(() => ({
    screen: [...document.querySelectorAll('.screen')].find(s => s.classList.contains('active')).id,
    totals: window.App.totals,
  }));
  console.log(`R${r + 1} → ${st.screen} · ${JSON.stringify(st.totals)}`);
  if (r < 2) { await p.click('#btnNext'); await wait(500); }
}
await wait(2500);
await p.screenshot({ path: 'o-4final.png' });
console.log('ERRORS:', errs.length ? errs : 'none');
await b.close();
