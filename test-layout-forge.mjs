/* M-05 대장간 반응형 레이아웃 회귀 테스트
 *
 * 화면이 좁아지면 대장장이 넷과 화로가 서로 겹치거나 방 밖으로 밀려난다.
 * "보기에 괜찮다" 가 아니라 아래 규칙을 좌표로 검증한다.
 *
 *   1) 대장장이 넷이 모두 대장간 안에 있다
 *   2) 어느 대장장이도 화로를 덮지 않는다
 *   3) 좌우 대장장이가 화로 중심 높이에 있다
 *   4) 박자 칸이 최대 8박에서도 한 줄에 들어가고 손가락이 구분할 폭이 남는다
 *   5) 가로 스크롤이 생기지 않는다
 *   6) 망치 버튼이 화면 안에 있고 충분히 크다
 *
 * 사용법: npm run build && PORT=8787 node server/server.js 를 띄운 뒤
 *         PORT=8787 node test-layout-forge.mjs
 */
import { chromium } from 'playwright';

const PORT = process.env.PORT || 8787;
const DEVICES = [
  { name: 'iPhone SE (1세대)', w: 320, h: 568 },
  { name: 'iPhone SE (2/3세대)', w: 375, h: 667 },
  { name: 'Galaxy S8',          w: 360, h: 740 },
  { name: 'iPhone 12/13/14',    w: 390, h: 844 },
  { name: 'Pixel 5',            w: 393, h: 851 },
  { name: 'iPhone 14 Pro Max',  w: 430, h: 932 },
  { name: 'iPad mini (세로)',    w: 768, h: 1024 },
];

const MEASURE = () => {
  const R = e => { const r = e.getBoundingClientRect();
    return { t:r.top, b:r.bottom, l:r.left, r:r.right, cx:r.x+r.width/2, cy:r.y+r.height/2, w:r.width, h:r.height }; };
  const q = s => document.querySelector(s);
  const room = q('.forge-room'); if (!room) return { ready: false };
  window.App.view.fitSlots(8);                       // 최대 길이 마디로 재본다
  const M = R(room), H = R(q('.hearth'));
  const S = { far:R(q('.smith-far')), left:R(q('.smith-left')), right:R(q('.smith-right')), near:R(q('.smith-near')) };
  const over = a => Math.round(Math.max(0, Math.min(a.r,H.r)-Math.max(a.l,H.l)) * Math.max(0, Math.min(a.b,H.b)-Math.max(a.t,H.t)));
  const slots = [...document.querySelectorAll('.bslot')].map(R);
  const btn = R(q('.hammer-btn'));
  return {
    ready: true,
    outL: Math.round(M.l - Math.min(S.far.l, S.left.l, S.near.l)),
    outR: Math.round(Math.max(S.far.r, S.right.r, S.near.r) - M.r),
    outT: Math.round(M.t - S.far.t),
    outB: Math.round(S.near.b - M.b),
    hearthOverlap: Math.max(...Object.values(S).map(over)),
    sideOffset: Math.round(S.left.cy - H.cy),
    slotN: slots.length,
    slotW: Math.round(Math.min(...slots.map(s => s.w))),
    stripRows: new Set(slots.map(s => Math.round(s.t))).size,
    hScroll: document.documentElement.scrollWidth - window.innerWidth,
    btnH: Math.round(btn.h),
    btnBottom: Math.round(btn.b - window.innerHeight),
  };
};

/* 번들된 브라우저 빌드가 없는 환경에서는 CHROMIUM_PATH 로 실행 파일을 지정한다 */
const CHROMIUM_PATH = process.env.CHROMIUM_PATH;
const b = await chromium.launch(CHROMIUM_PATH ? { executablePath: CHROMIUM_PATH } : {});
let fail = 0;
console.log('M-05 대장간 반응형 레이아웃 검증\n');

for (const d of DEVICES) {
  const p = await b.newPage({ viewport: { width: d.w, height: d.h } });
  const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(1200);
  await p.click('#boot');
  await p.evaluate(() => { window.SFX.on = false; });
  await p.click('#btnSolo');
  await p.waitForTimeout(2400);
  await p.evaluate(() => { window.App.picks = ['forge','forge','forge']; window.App.pushPicks(); });
  await p.click('#btnStart');
  await p.waitForTimeout(7000);
  const m = await p.evaluate(MEASURE);

  const rules = m.ready ? [
    ['대장장이가 방 안에',      m.outL <= 2 && m.outR <= 2 && m.outT <= 2 && m.outB <= 2,
      `밖으로 ←${m.outL} →${m.outR} ↑${m.outT} ↓${m.outB}px`],
    ['화로를 덮지 않음',        m.hearthOverlap === 0, `겹침 ${m.hearthOverlap}px²`],
    ['좌우가 화로 높이에',      Math.abs(m.sideOffset) <= 34, `어긋남 ${m.sideOffset}px`],
    ['8박이 한 줄에',           m.stripRows === 1 && m.slotN === 8, `${m.stripRows}줄 / ${m.slotN}칸`],
    ['칸 폭 확보',              m.slotW >= 18, `${m.slotW}px`],
    ['가로 스크롤 없음',        m.hScroll <= 0, `${m.hScroll}px`],
    ['망치 버튼 화면 안',       m.btnBottom <= 0 && m.btnH >= 44, `높이 ${m.btnH}px · 하단 ${m.btnBottom}px`],
  ] : [['화면 생성', false, '.forge-room 없음']];

  const bad = rules.filter(r => !r[1]);
  fail += bad.length;
  console.log(`${bad.length ? '✗' : '✓'} ${d.name} (${d.w}×${d.h})`);
  rules.forEach(([n, ok, v]) => { if (!ok) console.log(`    ✗ ${n} — ${v}`); });
  if (errs.length) { fail++; console.log(`    ✗ 오류 ${errs[0]}`); }
  await p.close();
}
await b.close();
console.log(fail ? `\n실패 ${fail}건` : '\n모든 기기에서 통과');
process.exit(fail ? 1 : 0);
