/* M-01 연타 간격 회귀 테스트 — 브라우저·의존성 없이 코어만.
 *
 * 동작 종료는 30Hz step() 에서만 처리되므로, 그 틱을 기다리는 사이에 도착한 입력이
 * 버려지면 연타 간격이 규칙(STAB_MS)의 배수로 벌어진다. 그 회귀를 잡는다.
 * 실제와 같이 시뮬레이션 틱(30Hz)과 입력을 분리한다. 입력은 틱 사이에도 도착한다.
 * 감독관을 사람으로 두고 스캔을 보내지 않으므로 적발은 일어나지 않는다. */
import { BeanCore, STAB_MS } from './shared/bean-core.js';

const P = [
  { id: 'p0', name: 'seeker', no: 1, colorIdx: 0, isBot: false, skill: .7, greed: 3 },
  { id: 'p1', name: 'me',     no: 2, colorIdx: 1, isBot: false, skill: .7, greed: 3 },
];
const TICK = 33;

function run({ tapEvery, ms = 12000 }) {
  const t0 = 1_000_000;
  const core = new BeanCore({ players: P.map(p => ({ ...p })), seed: 5, startAt: t0, duration: 60000, seekerId: 'p0' });
  const me = core.byId['p1'];
  const picks = [];
  let lastFork = 0, nextTick = t0, nextTap = t0, dropped = 0, sent = 0;

  for (let t = t0; t < t0 + ms; t++) {
    if (t >= nextTick) { core.step(t); nextTick += TICK; core.drain(); }
    if (t >= nextTap) {
      const before = me.act;
      core.applyAction('p1', me.fork >= 5 ? 'eat' : 'stab', null, t, t);
      sent++;
      if (!before && me.act === null) dropped++;      /* 놀고 있었는데도 안 먹힌 입력 */
      nextTap += tapEvery;
    }
    if (me.fork > lastFork) picks.push(t);
    lastFork = me.fork;
  }
  const gaps = [];
  for (let i = 1; i < picks.length; i++) gaps.push(picks[i] - picks[i - 1]);
  const 연속 = gaps.filter(g => g < 900);
  const avg = a => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null;
  return { 집기: picks.length, 평균: avg(연속), 최소: 연속.length ? Math.min(...연속) : null, 표본: 연속.length };
}

console.log(`STAB_MS = ${STAB_MS}ms → 연타 시 이론상 최소 간격 ${STAB_MS}ms\n`);
for (const tapEvery of [60, 80, 120, 200]) {
  const r = run({ tapEvery });
  console.log(`  ${String(tapEvery).padStart(3)}ms 연타 → 집기 ${String(r.집기).padStart(3)}회 · 평균 간격 ${String(r.평균).padStart(4)}ms (최소 ${r.최소}ms, 표본 ${r.표본})`);
}
