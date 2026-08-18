/* M-01 반응형 레이아웃 회귀 테스트
 *
 * 기기마다 화면 크기가 다르므로, 배치가 틀어지지 않았는지 좌표로 검증한다.
 * "보기에 괜찮다" 는 기준이 아니라 다음 규칙을 만족하는지를 본다.
 *
 *   1) 접시 4개가 모두 사다리꼴 상판 안에 있다
 *   2) 네 명이 좌 2 · 우 2 로 앉는다 (참고 구도의 착석 규칙)
 *   3) 각자의 접시가 자기 쪽에 있고 자리에서 멀지 않다
 *   4) 안쪽 두 자리는 상판에 하반신이 물린다 (떠 있지도, 잠기지도 않는다)
 *   5) 어느 좌석도 감독관 관측창을 가리지 않는다
 *   6) 좌석이 방 밖으로 나가지 않는다
 *   7) 가로 스크롤이 생기지 않는다
 *   8) 조작 버튼이 화면 안에 있고 손가락이 닿을 크기다
 *
 * 상판 사다리꼴은 .tbl 의 커스텀 속성(--far-l 등)이 유일한 정의다.
 * 이 테스트는 그 값을 읽어서 검사한다 — 좌표를 여기 또 적으면 반드시 어긋난다.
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

const SLOTS = ['farL', 'farR', 'nearL', 'nearR'];

const MEASURE = () => {
  const R = e => { const r = e.getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left, r: r.right, cx: r.x + r.width / 2, cy: r.y + r.height / 2, w: r.width, h: r.height }; };
  const q = s => document.querySelector(s);
  const tbl = q('.tbl'); if (!tbl) return { ready: false };
  const T = R(tbl), cs = getComputedStyle(tbl);
  const pct = n => parseFloat(cs.getPropertyValue(n)) / 100;

  /* 상판 사다리꼴 — CSS 가 clip-path 에 쓰는 바로 그 값을 읽는다 */
  const farL = pct('--far-l'), farR = pct('--far-r');
  const nearL = pct('--near-l'), nearR = pct('--near-r');
  const yFar = pct('--top-far'), yNear = pct('--top-near');
  /* 화면 좌표를 상판 기준 (u,v) 로 — u 는 가로 비율, v 는 깊이(0 먼 쪽 · 1 가까운 쪽) */
  const uv = p => ({ u: (p.cx - T.l) / T.w, v: ((p.cy - T.t) / T.h - yFar) / (yNear - yFar) });
  /* 상판 밖으로 얼마나 벗어났는지 — 0 이면 안, 양수면 벗어난 비율 */
  const outside = e => {
    const r = R(e), { u, v } = uv(r), hw = r.w / 2 / T.w;
    if (v < 0 || v > 1) return 1;
    const l = farL + v * (nearL - farL), rr = farR + v * (nearR - farR);
    return +Math.max(0, l - (u - hw), (u + hw) - rr).toFixed(3);
  };

  /* 옆에 앉은 자리는 "상판 윗변에서 몇 px" 이 아니라 "제 깊이에서 상판 옆변을 얼마나 파고들었나"
     로 봐야 한다. 앞의 기준을 쓰면 화면이 세로로 길수록 상판이 커져 인물이 통째로 잠긴다. */
  const sideBite = (e, side) => {
    const r = R(e), v = ((r.cy - T.t) / T.h - yFar) / (yNear - yFar);
    const x = T.l + (side === 'l' ? farL + v * (nearL - farL) : farR + v * (nearR - farR)) * T.w;
    return +((side === 'l' ? r.r - x : x - r.l) / r.w).toFixed(2);
  };

  const win = R(q('.ov-window')), room = R(q('.bean-room'));
  const seat = {}, dish = {};
  for (const s of ['farL', 'farR', 'nearL', 'nearR']) { seat[s] = R(q('.seat-' + s)); dish[s] = R(q('.dish-' + s)); }
  const btn = R(q('.act-btn.pick')), btn2 = R(q('.act-btn.eat'));
  const seats = Object.values(seat);
  return {
    ready: true,
    dishOut: ['farL', 'farR', 'nearL', 'nearR'].map(s => outside(q('.dish-' + s))),
    /* 좌우 착석 — 왼쪽 자리 중심이 방 중앙보다 왼쪽, 오른쪽 자리는 오른쪽 */
    sideOk: seat.farL.cx < room.cx && seat.nearL.cx < room.cx && seat.farR.cx > room.cx && seat.nearR.cx > room.cx,
    /* 접시가 자기 자리와 같은 쪽인지 + 자리에서 떨어진 거리(방 폭 대비) */
    dishSideOk: ['farL', 'nearL'].every(s => dish[s].cx < room.cx) && ['farR', 'nearR'].every(s => dish[s].cx > room.cx),
    dishGap: ['farL', 'farR', 'nearL', 'nearR'].map(s => +(Math.hypot(dish[s].cx - seat[s].cx, dish[s].cy - seat[s].cy) / room.w).toFixed(2)),
    /* 안쪽 자리가 상판 옆변을 파고든 정도 (좌석 폭 대비) */
    farBite: [sideBite(q('.seat-farL'), 'l'), sideBite(q('.seat-farR'), 'r')],
    winOverlap: Math.round(Math.min(seat.farL.r, win.r) - Math.max(seat.farL.l, win.l)),
    seatOutLeft: Math.round(room.l - Math.min(...seats.map(s => s.l))),
    seatOutRight: Math.round(Math.max(...seats.map(s => s.r)) - room.r),
    seatOutBottom: Math.round(Math.max(...seats.map(s => s.b)) - room.b),
    hScroll: document.documentElement.scrollWidth - window.innerWidth,
    btnH: Math.round(Math.min(btn.h, btn2.h)),
    btnBottom: Math.round(Math.max(btn.b, btn2.b) - window.innerHeight),
    tableH: Math.round(T.h),
  };
};

/* 번들된 브라우저 빌드가 없는 환경에서는 CHROMIUM_PATH 로 실행 파일을 지정한다 */
const CHROMIUM_PATH = process.env.CHROMIUM_PATH;
const b = await chromium.launch(CHROMIUM_PATH ? { executablePath: CHROMIUM_PATH } : {});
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
    m.dishOut.forEach((v, i) => { if (v > 0.02) bad.push(`접시 ${SLOTS[i]} 가 상판 밖 (${v})`); });
    if (!m.sideOk) bad.push('좌 2 · 우 2 착석이 깨짐');
    if (!m.dishSideOk) bad.push('접시가 자기 자리 반대쪽에 있음');
    m.dishGap.forEach((v, i) => { if (v > 0.42) bad.push(`접시 ${SLOTS[i]} 가 자리에서 너무 멂 (${v})`); });
    m.farBite.forEach((v, i) => {
      if (v < 0.05) bad.push(`안쪽 좌석 ${['farL','farR'][i]} 가 상판에서 떠 있음 (${v})`);
      if (v > 0.95) bad.push(`안쪽 좌석 ${['farL','farR'][i]} 가 상판에 잠김 (${v})`);
    });
    if (m.winOverlap > 0) bad.push(`좌석이 관측창을 가림 (${m.winOverlap}px)`);
    if (m.seatOutLeft > 4 || m.seatOutRight > 4) bad.push(`좌석이 방 좌우로 넘침 (${m.seatOutLeft}/${m.seatOutRight}px)`);
    if (m.seatOutBottom > 4) bad.push(`좌석이 방 아래로 넘침 (${m.seatOutBottom}px)`);
    if (m.hScroll > 0) bad.push(`가로 스크롤 발생 (${m.hScroll}px)`);
    if (m.btnH < 40) bad.push(`버튼이 너무 낮음 (${m.btnH}px)`);
    if (m.btnBottom > 0) bad.push(`버튼이 화면 밖 (${m.btnBottom}px)`);
  }
  const ok = bad.length === 0;
  if (!ok) fail++;
  console.log(`  ${ok ? 'OK  ' : 'FAIL'} ${d.name.padEnd(18)} ${d.w}x${d.h}` +
    (m.ready ? `  접시밖 ${m.dishOut.join('/')} · 거리 ${m.dishGap.join('/')} · 물림 ${m.farBite.join('/')} · 식탁h ${m.tableH} · 버튼h ${m.btnH}` : ''));
  bad.forEach(x => console.log(`       ↳ ${x}`));
  await p.close();
}

await b.close();
console.log(fail ? `\n${fail}개 기기에서 실패` : '\n전 기기 통과');
process.exit(fail ? 1 : 0);
