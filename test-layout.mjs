/* M-01 반응형 레이아웃 회귀 테스트
 *
 * 기기마다 화면 크기가 다르므로, 배치가 틀어지지 않았는지 좌표로 검증한다.
 * "보기에 괜찮다" 는 기준이 아니라 다음 규칙을 만족하는지를 본다.
 *
 *   1) 접시 4개가 모두 식탁 타원 안에 있다
 *   2) 맞은편 좌석이 식탁 위 테두리에 걸쳐 앉아 있다
 *   3) 어느 좌석도 감독관 관측창을 침범하지 않는다
 *   4) 좌우 좌석이 식탁 중심 높이에 있다
 *   5) 내 좌석이 방 밖으로 나가지 않는다
 *   6) 가로 스크롤이 생기지 않는다
 *   7) 조작 버튼이 화면 안에 있고 손가락이 닿을 크기다
 *
 * 사용법: npm run build && node server/server.js 를 띄운 뒤
 *         PORT=8787 node test-layout.mjs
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
  const R = e => { const r = e.getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left, r: r.right, cx: r.x + r.width / 2, cy: r.y + r.height / 2, w: r.width, h: r.height }; };
  const q = s => document.querySelector(s);
  const tbl = q('.tbl-top'); if (!tbl) return { ready: false };
  const T = R(tbl), a = T.w / 2, b = T.h / 2;
  const inEllipse = e => { const r = R(e); const dx = (r.cx - T.cx) / a, dy = (r.cy - T.cy) / b; return dx * dx + dy * dy; };
  const win = R(q('.ov-window')), room = R(q('.bean-room'));
  const far = R(q('.seat-far')), left = R(q('.seat-left')), right = R(q('.seat-right')), near = R(q('.seat-near'));
  const btn = R(q('.act-btn.pick')), btn2 = R(q('.act-btn.eat'));
  return {
    ready: true,
    dish: ['far', 'left', 'right', 'near'].map(s => +inEllipse(q('.dish-' + s)).toFixed(2)),
    farOverlap: Math.round(far.b - T.t),
    winGap: Math.round(far.t - win.b),
    sideOffset: Math.round(left.cy - T.cy),
    nearOverflow: Math.round(near.b - room.b),
    seatOutLeft: Math.round(room.l - Math.min(left.l, far.l, near.l)),
    seatOutRight: Math.round(Math.max(right.r, far.r, near.r) - room.r),
    hScroll: document.documentElement.scrollWidth - window.innerWidth,
    btnH: Math.round(Math.min(btn.h, btn2.h)),
    btnBottom: Math.round(Math.max(btn.b, btn2.b) - window.innerHeight),
    tableH: Math.round(T.h),
  };
};

const b = await chromium.launch();
let fail = 0;
console.log('M-01 반응형 레이아웃 검증\n');

for (const d of DEVICES) {
  const p = await b.newPage({ viewport: { width: d.w, height: d.h } });
  await p.goto(`http://localhost:${PORT}/`, { waitUntil: 'domcontentloaded' });
  await p.waitForTimeout(1500);
  await p.click('#boot');
  await p.evaluate(() => { window.SFX.on = false; });
  await p.click('#btnSolo');
  await p.waitForTimeout(2600);
  await p.evaluate(() => { window.App.picks = ['bean', 'bean', 'bean']; window.App.pushPicks(); });
  await p.click('#btnStart');
  await p.waitForTimeout(9500);

  const m = await p.evaluate(MEASURE);
  const bad = [];
  if (!m.ready) bad.push('화면이 준비되지 않음');
  else {
    m.dish.forEach((v, i) => { if (v > 1) bad.push(`접시 ${['far','left','right','near'][i]} 가 식탁 밖 (${v})`); });
    if (m.farOverlap < -8 || m.farOverlap > 60) bad.push(`맞은편 좌석이 식탁과 어긋남 (${m.farOverlap}px)`);
    if (m.winGap < 0) bad.push(`좌석이 관측창을 침범 (${m.winGap}px)`);
    if (Math.abs(m.sideOffset) > 46) bad.push(`좌우 좌석이 식탁 중심에서 벗어남 (${m.sideOffset}px)`);
    if (m.nearOverflow > 4) bad.push(`내 좌석이 방 밖으로 나감 (${m.nearOverflow}px)`);
    if (m.seatOutLeft > 4 || m.seatOutRight > 4) bad.push(`좌석이 방 좌우로 넘침 (${m.seatOutLeft}/${m.seatOutRight}px)`);
    if (m.hScroll > 0) bad.push(`가로 스크롤 발생 (${m.hScroll}px)`);
    if (m.btnH < 40) bad.push(`버튼이 너무 낮음 (${m.btnH}px)`);
    if (m.btnBottom > 0) bad.push(`버튼이 화면 밖 (${m.btnBottom}px)`);
  }
  const ok = bad.length === 0;
  if (!ok) fail++;
  console.log(`  ${ok ? 'OK  ' : 'FAIL'} ${d.name.padEnd(18)} ${d.w}x${d.h}` +
    (m.ready ? `  접시 ${m.dish.join('/')} · 겹침 ${m.farOverlap} · 창여백 ${m.winGap} · 중심차 ${m.sideOffset} · 식탁h ${m.tableH} · 버튼h ${m.btnH}` : ''));
  bad.forEach(x => console.log(`       ↳ ${x}`));
  await p.close();
}

await b.close();
console.log(fail ? `\n${fail}개 기기에서 실패` : '\n전 기기 통과');
process.exit(fail ? 1 : 0);
