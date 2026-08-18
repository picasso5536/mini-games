/* 테스트 공용: 현재 화면의 모듈에 맞춰 한 번 입력한다 */
export const autoplay = p => p.evaluate(() => {
  const A = window.App, g = A.view;
  if (!g || !g.snap) return;
  const t = A.net.serverNow(), s = g.snap;
  if (s.g === 'bean') {
    const me = s.p.find(x => x.id === A.you.id);
    if (s.seeker === A.you.id) {
      if (s.phase === 'away' && t - s.awayStart > 1200 && Math.random() < .25) A.net.input('turn');
    } else if (me && !me.out && !(me.act && t < me.act.end)) {
      A.net.input(me.fork >= 3 ? 'eat' : 'stab');
    }
  } else if (s.g === 'bomb') {
    if (s.holder === A.you.id && !s.tr && t >= s.lockUntil) {
      const tg = s.p.filter(x => !x.out && x.id !== A.you.id);
      if (tg.length) A.net.input('pass', { to: tg[Math.floor(Math.random() * tg.length)].id });
    }
  } else if (s.g === 'mole') {
    const me = s.p.find(x => x.id === A.you.id);
    if (me && t >= me.lockUntil) {
      const i = s.cells.findIndex(c => c && c.type !== 'haz');
      if (i >= 0) A.net.input('whack', { cell: i });
    }
  }
});
export const wait = ms => new Promise(r => setTimeout(r, ms));
