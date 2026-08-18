/* 지연 보정 단위 검증 — 브라우저 없이 코어만 돌린다.
 * "실제로 먼저 친 사람이 이기는가" 를 200번의 경합으로 확인. */
import { MoleCore } from './shared/mole-core.js';
import { BeanCore } from './shared/bean-core.js';

const P = ['p0', 'p1'].map((id, i) => ({ id, name: id, no: i + 1, colorIdx: i, isBot: false, skill: .7 }));
const LAG = 150;              // p1 의 편도 지연

function race(comp, trials = 200) {
  let ok = 0, contested = 0;
  for (let n = 0; n < trials; n++) {
    const t0 = 1_000_000 + n * 100000;
    const m = new MoleCore({ players: P.map(p => ({ ...p })), seed: n + 1, startAt: t0, duration: 30000 });
    /* 표적 하나를 확실히 띄운다 */
    let t = t0;
    while (!m.cells.some(Boolean) && t < t0 + 5000) { m.step(t); t += 33; }
    const cell = m.cells.findIndex(Boolean);
    if (cell < 0) continue;
    const target = m.cells[cell];
    if (target.type === 'haz') continue;
    contested++;

    /* 두 사람이 각각 (표적 등장 + 반응시간) 에 친다 — 반응시간은 무작위 */
    const tap0 = target.spawnAt + 200 + Math.random() * 300;
    const tap1 = target.spawnAt + 200 + Math.random() * 300;
    const earliest = tap0 < tap1 ? 'p0' : 'p1';

    /* 도착 순서: p0 는 즉시, p1 은 LAG 만큼 늦게 */
    const arrivals = [
      { id: 'p0', tap: tap0, arrive: tap0 },
      { id: 'p1', tap: tap1, arrive: tap1 + LAG },
    ].sort((a, b) => a.arrive - b.arrive);

    let winner = null;
    for (const a of arrivals) {
      m.step(a.arrive);
      m.applyAction(a.id, 'whack', { cell }, a.arrive, comp ? a.tap : a.arrive);
      m.drain().forEach(e => { if (e.k === 'hit' || e.k === 'steal') winner = e.p; });
    }
    if (winner === earliest) ok++;
  }
  return { contested, ok, pct: (100 * ok / Math.max(1, contested)).toFixed(0) };
}

console.log('M-04 선착순 경합 — "먼저 친 사람이 이겼는가"');
for (const comp of [false, true]) {
  const r = race(comp);
  console.log(`  지연보정 ${comp ? 'ON ' : 'OFF'} → ${r.ok}/${r.contested} (${r.pct}%)`);
}

/* M-01: 늦게 도착한 입력이 "억울한 적발"을 당하지 않는가 */
function beanCase(comp) {
  const t0 = 2_000_000;
  const m = new BeanCore({ players: P.concat([{ id: 'p2', name: 'p2', no: 3, colorIdx: 3, isBot: false, skill: .7 }]),
    seed: 7, startAt: t0, duration: 45000, seekerId: 'p0' });
  let t = t0;
  /* p1 은 1.500초에 찍기 시작 → 1.820초에 끝난다.
     감독관도 1.500초에 스캔 → 회전 0.38초 뒤인 1.880초부터 감시.
     즉 "실제로는 스캔 전에 손을 뗐다". 보정이 없으면 0.15초 늦게 적용되어 억울하게 걸린다. */
  const tap = t0 + 1500;
  const arrive = tap + LAG;
  const scanTap = t0 + 1500;
  let caught = false;
  for (; t < t0 + 6000; t += 33) {
    m.step(t);
    if (t >= arrive && !m._done1) { m._done1 = 1; m.applyAction('p1', 'stab', null, t, comp ? tap : t); }
    if (t >= scanTap && !m._done2) { m._done2 = 1; m.applyAction('p0', 'turn', null, t, scanTap); }
    m.drain().forEach(e => { if (e.k === 'catch' && e.p === 'p1') caught = true; });
  }
  return caught;
}
console.log('M-01 늦게 도착한 "찍기"(스캔 전에 끝난 동작) 적발 여부');
console.log(`  지연보정 OFF → ${beanCase(false) ? '적발(억울함)' : '무사'}`);
console.log(`  지연보정 ON  → ${beanCase(true) ? '적발' : '무사(정상)'}`);
