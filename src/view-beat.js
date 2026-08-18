/* ============================================================
 * M-05 과열 젓가락 — 뷰 (서버 스냅샷을 그리기만 한다)
 *
 * 위: 과열 게이지와 템포   가운데: 노트가 내려오는 레인   아래: 큰 탭 버튼
 *
 * 노트 위치는 스냅샷이 아니라 **서버 시각으로 매 프레임 계산**한다.
 * 스냅샷은 15Hz 라 그대로 그리면 노트가 66ms 단위로 튄다.
 * 서버가 준 것은 노트의 "판정 시각" 이고, 화면 위치는 (노트 시각 - 지금) 으로 만든다.
 *
 * 탭할 때는 기기 보정값만큼 시각을 당겨 보낸다. 소리를 듣고 치는 게임이라
 * 기기의 오디오·터치 지연을 빼지 않으면 정확히 쳐도 늦게 찍힌다.
 * ============================================================ */
import { W_PERFECT, W_GOOD, LOOKAHEAD } from '../shared/beat-core.js';
import { $, $$, clamp, esc, el, vibrate, pad2, paintMnq, SFX } from './core.js';
import { ViewBase } from './view-bean.js';

/* 레인에서 노트가 보이기 시작하는 시간(ms). 이 값이 곧 낙하 속도다. */
const FALL_MS = 1700;

class BeatView extends ViewBase {
  build() {
    const { root, players } = this.ctx;
    this.ui = {}; this.chips = {}; this.noteEls = new Map();
    root.innerHTML = '';
    const stage = el('div', 'stage beat-stage');

    /* 상단 — 과열 게이지 · 템포 */
    const head = el('div', 'panel screwed beat-head');
    head.innerHTML = `
      <div class="beat-top">
        <span class="label">과열 젓가락 · OVERDRIVE</span>
        <span class="bpm">— BPM</span>
      </div>
      <div class="heat"><i></i><span class="heat-tag">과열</span></div>
      <div class="score-strip"></div>`;
    const strip = $('.score-strip', head);
    players.forEach(p => {
      const c = el('div', 'sc-chip' + (this.isMe(p.id) ? ' me' : ''));
      c.innerHTML = `<svg class="mnq"></svg>
        <div class="sc-info"><div class="sc-nm">${esc(p.name)}</div><div class="sc-pt">0</div></div>
        <div class="cmb">0</div>`;
      paintMnq($('.mnq', c), p.colorIdx, p.no);
      this.chips[p.id] = { root: c, pt: $('.sc-pt', c), cmb: $('.cmb', c) };
      strip.appendChild(c);
    });
    Object.assign(this.ui, { head, bpm: $('.bpm', head), heat: $('.heat i', head), heatTag: $('.heat-tag', head) });
    stage.appendChild(head);

    /* 가운데 — 노트 레인 */
    const lane = el('div', 'beat-lane');
    lane.innerHTML = `
      <div class="lane-notes"></div>
      <div class="lane-line"><i></i></div>
      <div class="judge"></div>
      <div class="combo-big"></div>`;
    Object.assign(this.ui, {
      lane, notes: $('.lane-notes', lane), line: $('.lane-line', lane),
      judge: $('.judge', lane), comboBig: $('.combo-big', lane),
    });
    stage.appendChild(lane);

    /* 하단 — 탭 */
    const z = el('div', 'panel screwed beat-console');
    z.innerHTML = `<button class="tap-btn"><span class="chop">🥢</span><span class="cap">치 기</span></button>`;
    Object.assign(this.ui, { console: z, btn: $('.tap-btn', z) });
    this.ui.btn.addEventListener('pointerdown', e => { e.preventDefault(); this.tap(); });
    stage.appendChild(z);

    root.appendChild(stage);
  }

  /* 판정선 높이(레인 상단에서의 비율) */
  hitY() { return 0.78; }

  tap() {
    const lag = this.ctx.calib ? this.ctx.calib() : 0;
    this.ctx.input('tap', null, lag);
    SFX.fork();
    vibrate(8);
    this.ui.line.classList.remove('hit');
    void this.ui.line.offsetWidth;
    this.ui.line.classList.add('hit');
  }

  /* ---------- 이벤트(연출) ---------- */
  onEvent(e) {
    if (e.k === 'hit') {
      if (this.isMe(e.p)) { this.showJudge({ k: e.j, off: e.off }); SFX.beep(); }
      else if (e.j === 'perfect') SFX.clack();
    }
    if (e.k === 'miss' && this.isMe(e.p)) { this.showJudge({ k: 'miss' }); SFX.fail(); vibrate(20); }
    if (e.k === 'whiff' && this.isMe(e.p)) { this.showJudge({ k: 'whiff' }); SFX.fail(); vibrate(14); }
    if (e.k === 'overdrive') {
      this.ctx.log(`<span class="bad">■ 과열</span> 템포 상승 · <em>${e.bpm} BPM</em> (LV ${e.level})`);
      SFX.alarm(); vibrate([20, 40, 20]);
      this.ui.lane.classList.remove('surge');
      void this.ui.lane.offsetWidth;
      this.ui.lane.classList.add('surge');
    }
  }

  showJudge(e) {
    const map = { perfect: ['PERFECT', 'perfect'], good: ['GOOD', 'good'], miss: ['MISS', 'bad'], whiff: ['헛손질', 'bad'] };
    const m = map[e.k] || map.whiff;
    const j = this.ui.judge;
    j.textContent = m[0] + (e.off != null && e.k !== 'miss' && e.k !== 'whiff' ? `  ${e.off > 0 ? '+' : ''}${e.off}ms` : '');
    j.className = 'judge show ' + m[1];
    clearTimeout(this._jt);
    this._jt = setTimeout(() => { j.className = 'judge'; }, 420);
  }

  /* ---------- 그리기 ---------- */
  draw(t) {
    const s = this.snap;
    const me = s.p.find(x => x.id === this.ctx.youId) || { combo: 0, mult: 1, next: 0 };
    const lag = this.ctx.calib ? this.ctx.calib() : 0;
    const now = t - lag;                       /* 내가 "듣는" 시각 기준으로 그린다 */

    this.ui.bpm.textContent = `${s.bpm} BPM · LV ${s.level}`;
    this.ui.heat.style.width = clamp(s.heat / s.need, 0, 1) * 100 + '%';
    this.ui.heatTag.textContent = s.level >= s.maxLevel ? '최대 과열' : `과열 ${s.heat}/${s.need}`;
    this.ui.head.classList.toggle('hot', s.heat / s.need > 0.7);

    /* 노트 — 판정 시각과 현재 시각의 차이로 위치를 만든다 */
    const seen = new Set();
    s.n.forEach(n => {
      const dt = n.t - now;
      if (dt > FALL_MS || dt < -260) return;
      seen.add(n.i);
      let d = this.noteEls.get(n.i);
      if (!d) {
        d = el('i', 'note' + (n.r ? ' rest' : ''));
        this.ui.notes.appendChild(d);
        this.noteEls.set(n.i, d);
      }
      const y = (1 - dt / FALL_MS) * this.hitY();
      d.style.top = (y * 100) + '%';
      d.classList.toggle('done', n.i < me.next);
      d.classList.toggle('near', !n.r && Math.abs(dt) <= W_GOOD);
    });
    this.noteEls.forEach((d, i) => { if (!seen.has(i)) { d.remove(); this.noteEls.delete(i); } });

    /* 콤보 */
    this.ui.comboBig.textContent = me.combo >= 4 ? `${me.combo}` : '';
    this.ui.comboBig.className = 'combo-big' + (me.mult >= 3 ? ' hot' : '') + (me.combo >= 4 ? ' on' : '');

    s.p.forEach(sp => {
      const chip = this.chips[sp.id]; if (!chip) return;
      chip.pt.textContent = sp.score;
      chip.cmb.textContent = sp.combo > 0 ? `x${sp.mult}` : '—';
      chip.root.classList.toggle('hot', sp.mult >= 3);
    });
  }
}

export { BeatView };
