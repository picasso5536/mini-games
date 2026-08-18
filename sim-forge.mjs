/* M-05 대장간 — 마디·담금질·템포가 한 라운드에 어떻게 흘러가는가 */
import { ForgeCore } from './shared/forge-core.js';
const N = 60;
let phr = 0, qn = 0, lv = 0, dur = 0;
const scores = [];
for (let r = 0; r < N; r++) {
  const players = [0,1,2,3].map(i => ({ id:'p'+i, name:'p'+i, no:i+1, colorIdx:i, isBot:true, skill:0.45+(i*0.15)%0.5, greed:3 }));
  const t0 = 1_000_000;
  const core = new ForgeCore({ players, seed: r+1, startAt: t0, duration: 45000 });
  let q = 0, ph = 0;
  for (let t = t0; !core.over() && t < t0 + 47000; t += 33) {
    core.step(t);
    core.drain().forEach(e => { if (e.k === 'phrase') ph++; if (e.k === 'quenchOpen') q++; });
  }
  phr += ph; qn += q; lv += core.level;
  scores.push(core.results().map(x => x.score).sort((a,b)=>b-a));
}
const avg = i => Math.round(scores.reduce((a,x)=>a+x[i],0)/N);
console.log(`대장간 밸런스 — ${N}판 평균`);
console.log(`  라운드당 마디      ${(phr/N).toFixed(1)}개`);
console.log(`  라운드당 담금질    ${(qn/N).toFixed(1)}회`);
console.log(`  도달 템포 레벨     ${(lv/N).toFixed(1)} / 5`);
console.log(`  등수별 점수        1위 ${avg(0)} · 2위 ${avg(1)} · 3위 ${avg(2)} · 4위 ${avg(3)}`);
