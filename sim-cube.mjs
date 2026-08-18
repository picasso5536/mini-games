/* M-02 불량 진단 — 난이도 곡선 측정
 *
 * "점점 어려워진다" 는 말은 결과가 아니라 조건으로 확인해야 한다.
 * 문항 순서별로 노출 시간 · 결손 수 · 조각당 볼 수 있는 시간 · 정답률을 잰다. */
import { CubeCore } from './shared/cube-core.js';

const N = 80;
const byIdx = [];                     // 문항 순서별 집계

for (let r = 0; r < N; r++) {
  const players = [0, 1, 2, 3].map(i => ({
    id: 'p' + i, name: 'p' + i, no: i + 1, colorIdx: i,
    isBot: true, skill: 0.45 + (i * 0.15) % 0.5, greed: 3,
  }));
  const t0 = 1_000_000;
  const core = new CubeCore({ players, seed: r + 1, startAt: t0, duration: 45000 });
  let seen = -1;

  for (let t = t0; !core.over() && t < t0 + 46000; t += 33) {
    core.step(t);
    if (core.round !== seen) {
      seen = core.round;
      byIdx[seen] = byIdx[seen] || { n: 0, show: 0, holes: 0, solve: 0, hit: 0, wrong: 0, perfect: 0, subs: 0, pts: 0 };
      const s = byIdx[seen];
      s.n++; s.show += core.showMs; s.holes += core.holes.length; s.solve += core.solveMs;
    }
    core.drain().forEach(e => {
      if (e.k === 'submit') {
        const s = byIdx[core.round];
        s.subs++; s.hit += e.hit; s.wrong += e.wrong; s.pts += e.pts;
        if (e.perfect) s.perfect++;
      }
    });
  }
}

console.log(`M-02 난이도 곡선 — ${N}판, 문항 순서별 평균\n`);
console.log('  문항   노출     결손   조각당    적중률   오답    완전정답   평균점수');
byIdx.forEach((s, i) => {
  if (!s || s.n < N * 0.3) return;                 // 드물게만 나온 후반 문항은 제외
  const holes = s.holes / s.n;
  const show = s.show / s.n;
  const hitRate = s.subs ? (s.hit / s.subs) / holes : 0;
  console.log(
    `  ${String(i + 1).padStart(2)}    ${String(Math.round(show)).padStart(4)}ms   ` +
    `${holes.toFixed(1)}개   ${String(Math.round(show / holes)).padStart(4)}ms   ` +
    `${(hitRate * 100).toFixed(0).padStart(4)}%   ${(s.wrong / Math.max(1, s.subs)).toFixed(1)}칸   ` +
    `${((s.perfect / Math.max(1, s.subs)) * 100).toFixed(0).padStart(4)}%      ` +
    `${Math.round(s.pts / Math.max(1, s.subs))}점`);
});

const tot = byIdx.filter(Boolean).reduce((a, s) => ({ subs: a.subs + s.subs, pts: a.pts + s.pts }), { subs: 0, pts: 0 });
console.log(`\n  라운드당 문항 ${(byIdx.filter(s => s && s.n >= N * 0.3).length)}개 · 제출당 평균 ${Math.round(tot.pts / tot.subs)}점`);
