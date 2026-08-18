/* M-01 밸런스 측정 — 봇 4명 전원 피험자. 감독관은 NPC 다. 45초 라운드를 반복한다. */
import { BeanCore, STAB_MS } from './shared/bean-core.js';

const N = 60;
let catches = 0, eaterPts = 0, seekerPts = 0, eaten = 0, perfect = 0;
const 구간 = [0,0,0];      // 라운드를 3등분해 적발이 언제 나는지
let 검사수 = 0, 예고합 = 0;

for (let s = 0; s < N; s++) {
  const players = [0, 1, 2, 3].map(i => ({
    id: 'p' + i, name: 'p' + i, no: i + 1, colorIdx: i,
    isBot: true, skill: 0.42 + (i * 0.17) % 0.5, greed: 2 + (i % 4),
  }));
  const t0 = 1_000_000;
  const core = new BeanCore({ players, seed: s + 1, startAt: t0, duration: 45000 });
  for (let t = t0; !core.over() && t < t0 + 47000; t += 33) {
    core.step(t);
    core.drain().forEach(e => {
      if (e.k === 'catch') { catches++; 구간[Math.min(2, Math.floor(core.ramp(t) * 3))]++; }
      if (e.k === 'turn') { 검사수++; 예고합 += e.ms; }
    });
  }
  const res = core.results();
  res.forEach(r => { eaterPts += r.score; });
  core.players.forEach(p => { eaten += p.eaten; });
  if (core._survivors === 0) perfect++;
}

console.log(`STAB_MS = ${STAB_MS}ms · ${N}판 평균`);
console.log(`  라운드당 적발      ${(catches / N).toFixed(2)}회`);
console.log(`  피험자 1인 점수    ${Math.round(eaterPts / N / 4)}점`);

console.log(`  피험자 1인 섭취    ${(eaten / N / 4).toFixed(1)}개`);
console.log(`  전원 탈락          ${((perfect / N) * 100).toFixed(0)}%`);
console.log(`  라운드당 검사      ${(검사수 / N).toFixed(1)}회 · 평균 예고 ${Math.round(예고합 / 검사수)}ms`);
console.log(`  적발 시점 (초반/중반/후반)  ${구간.map(v => (v / catches * 100).toFixed(0) + "%").join(" / ")}`);

/* ---- 난이도 곡선이 실제로 조여드는가 ----
   봇은 예고가 짧아지면 스스로 조심해지므로 "적발 분포" 로는 확인되지 않는다.
   그래서 결과가 아니라 감독관이 만들어내는 조건 자체를 라운드 3등분해 잰다. */
const A = [[], [], []], T = [[], [], []], S = [[], [], []];
for (let r = 0; r < N; r++) {
  const players = [0, 1, 2, 3].map(i => ({ id: 'p' + i, name: 'p' + i, no: i + 1, colorIdx: i, isBot: true, skill: 0.6, greed: 3 }));
  const t0 = 1_000_000;
  const core = new BeanCore({ players, seed: r + 501, startAt: t0, duration: 45000 });
  let phase = null;
  for (let t = t0; t < t0 + 45000; t += 33) {
    core.step(t); core.drain();
    if (core.phase !== phase) {
      const i = Math.min(2, Math.floor(core.ramp(t) * 3));
      if (core.phase === 'turning') { A[i].push(core.awayDur); T[i].push(core.tellDur); }
      if (core.phase === 'watching') S[i].push(core.phaseEnd - t);
      phase = core.phase;
    }
  }
}
const avg = a => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : 0;
console.log(`\n감독관 난이도 곡선 (라운드 3등분 · ${N}판 평균)`);
console.log('  구간    등 돌린 시간   예고 모션   감시 지속');
['초반', '중반', '후반'].forEach((n, i) => {
  console.log(`  ${n}    ${String(avg(A[i])).padStart(7)}ms ${String(avg(T[i])).padStart(9)}ms ${String(avg(S[i])).padStart(9)}ms`);
});
