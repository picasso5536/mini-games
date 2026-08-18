/* ============================================================
 * M-02 불량 진단 — 뷰 (서버 스냅샷을 그리기만 한다)
 *
 * 위: 문제 블록(노출·채점 때만 보인다)   가운데: 3층 입력 격자   아래: 제출
 *
 * 최후의 1인이 남을 때까지 반복한다 — 매 문항 최하위 한 명이 탈락한다.
 *
 * 보기는 입력 격자와 **같은 정방향·같은 배열**로 그린다.
 * 처음엔 아이소메트릭(45도)으로 그렸는데 두 가지가 한꺼번에 어긋났다 —
 * 뒤쪽 칸이 앞 칸에 가려 아예 고를 수 없었고, 보는 축과 찍는 축이 45도 틀어져 있었다.
 * 층을 세 장으로 펴서 나란히 보여주면 27칸이 전부 보이고 축도 일치한다.
 * 층마다 살짝 어긋나게 띄워 한 덩어리라는 것만 남긴다.
 *
 * 표시한 칸은 내 화면에만 있다(서버로 보내지 않는다). 제출 버튼을 누를 때
 * 한 번에 보내고, 채점은 서버가 한다 — 정답은 입력 중에 클라이언트로 오지 않는다.
 * ============================================================ */
import { CELLS, SIDE } from '../shared/cube-core.js';
import { $, $$, clamp, esc, el, vibrate, pad2, paintCritter, SFX } from './core.js';
import { ViewBase } from './view-bean.js';

const LAYER_NAME = ['아래층', '중간층', '위층'];
/* 위층이 왼쪽 — 보기와 입력이 같은 순서여야 한다 */
const ORDER = [2, 1, 0];

class CubeView extends ViewBase {
  build() {
    const { root, players } = this.ctx;
    this.ui = {}; this.chips = {}; this.marks = new Set(); this.shownRound = -1;
    root.innerHTML = '';
    const stage = el('div', 'stage cube-stage');

    /* 상단 — 진행 상태와 점수 */
    const head = el('div', 'panel screwed cube-head');
    head.innerHTML = `<div class="cube-top">
        <span class="label">불량 진단 · DEFECT SCAN</span>
        <span class="cube-need">—</span>
      </div>
      <div class="score-strip"></div>`;
    const strip = $('.score-strip', head);
    players.forEach(p => {
      const c = el('div', 'sc-chip' + (this.isMe(p.id) ? ' me' : ''));
      c.innerHTML = `<svg class="mnq"></svg>
        <div class="sc-info"><div class="sc-nm">${esc(p.name)}</div><div class="sc-pt">0</div></div>`;
      paintCritter($('.mnq', c), p.colorIdx, p.no);
      this.chips[p.id] = { root: c, pt: $('.sc-pt', c) };
      strip.appendChild(c);
    });
    Object.assign(this.ui, { head, need: $('.cube-need', head) });
    stage.appendChild(head);

    /* 문제 블록 — 입력 격자와 같은 배열 */
    const box = el('div', 'cube-box');
    box.innerHTML = '<div class="cube-view"></div><div class="cube-msg">기억하라</div>';
    const view = $('.cube-view', box);
    this.viewCells = new Array(CELLS);
    ORDER.forEach(y => {
      const g = el('div', 'vlayer vlayer-' + y);
      g.innerHTML = `<div class="layer-nm">${LAYER_NAME[y]}</div><div class="vgrid"></div>`;
      const gr = $('.vgrid', g);
      for (let z = 0; z < SIDE; z++) for (let x = 0; x < SIDE; x++) {
        const c = el('i', 'vcell');
        this.viewCells[y * 9 + z * 3 + x] = c;
        gr.appendChild(c);
      }
      view.appendChild(g);
    });
    Object.assign(this.ui, { box, view, msg: $('.cube-msg', box) });
    stage.appendChild(box);

    /* 입력 격자 — 보기와 같은 순서(위층이 왼쪽) */
    const grids = el('div', 'cube-grids');
    this.cellEls = new Array(CELLS);
    ORDER.forEach(y => {
      const g = el('div', 'layer');
      g.innerHTML = `<div class="layer-nm">${LAYER_NAME[y]}</div><div class="layer-grid"></div>`;
      const gr = $('.layer-grid', g);
      for (let z = 0; z < SIDE; z++) for (let x = 0; x < SIDE; x++) {
        const i = y * 9 + z * 3 + x;
        const c = el('button', 'ccell');
        c.addEventListener('pointerdown', e => { e.preventDefault(); this.toggle(i); });
        this.cellEls[i] = c;
        gr.appendChild(c);
      }
      grids.appendChild(g);
    });
    stage.appendChild(grids);

    /* 하단 — 제출 */
    const z = el('div', 'panel screwed cube-console');
    z.innerHTML = `
      <div class="cube-state">대기</div>
      <button class="act-btn submit"><span class="cap">제 출</span><span class="sub">SUBMIT</span></button>`;
    const cover = el('div', 'dead-cover', '탈락<small>ELIMINATED</small>');
    cover.style.display = 'none';
    z.appendChild(cover);
    Object.assign(this.ui, { console: z, state: $('.cube-state', z), btn: $('.submit', z), cover });
    this.ui.btn.addEventListener('pointerdown', e => { e.preventDefault(); this.submit(); });
    stage.appendChild(z);

    root.appendChild(stage);
  }

  /* ---------- 입력 ---------- */
  toggle(i) {
    const s = this.snap;
    if (!s || s.phase !== 'solve' || this.submitted) return;
    const me = s.p.find(x => x.id === this.ctx.youId);
    if (me && me.out) return;                       /* 탈락자는 못 찍는다 */
    if (this.marks.has(i)) this.marks.delete(i); else this.marks.add(i);
    SFX.clack();
    vibrate(6);
  }

  submit() {
    const s = this.snap;
    if (!s || s.phase !== 'solve' || this.submitted) return;
    this.submitted = true;
    this.ctx.input('submit', { cells: [...this.marks] });
    SFX.beep(); vibrate(14);
  }

  /* ---------- 이벤트 ---------- */
  onEvent(e) {
    if (e.k === 'puzzle') { SFX.servo(); this.ctx.log(`문항 ${e.n + 1} · 결손 <em>${e.need}</em>개`); }
    if (e.k === 'solve') SFX.alarm();
    if (e.k === 'over') {
      const mine = e.winner === this.ctx.youId;
      this.ctx.log(e.winner ? `<span class="${mine ? 'good' : ''}">■ 최후 생존</span> ${this.name(e.winner)}` : '시간 종료');
      if (mine) SFX.done();
    }
    if (e.k === 'bust') {
      this.ctx.log(`<span class="bad">■ 탈락</span> ${this.name(e.p)} · ${e.rank}위`);
      if (this.isMe(e.p)) { SFX.fail(); vibrate([30, 40, 60]); } else SFX.alarm();
    }
    if (e.k === 'submit') {
      const tag = e.perfect ? '<em>완전정답</em>' : `적중 ${e.hit} · 오답 ${e.wrong}`;
      this.ctx.log(`${this.name(e.p)} 제출 · ${tag} <em>${e.pts >= 0 ? '+' : ''}${e.pts}</em>`);
      if (this.isMe(e.p)) { e.perfect ? SFX.done() : SFX.clack(); } else SFX.beep();
    }
  }

  /* HUD — 라운드 남은 시간이 아니라 "몇 명 남았나" 를 보여준다.
     이 모듈은 최후 1인이 남으면 끝나므로, 시계를 그대로 두면 50초가 남은 채
     라운드가 끝나 게임이 고장난 것처럼 보인다. */
  hud(m, el) {
    const s = m.s, total = this.ctx.players.length;
    const ratio = clamp((s.alive - 1) / Math.max(1, total - 1), 0, 1);
    el.bar.style.width = (ratio * 100) + '%';
    el.gauge.classList.toggle('warn', s.alive <= 2);
    el.time.textContent = String(s.alive);
    el.time.title = '남은 인원';
  }

  /* ---------- 그리기 ---------- */
  draw(t) {
    const s = this.snap;
    const left = Math.max(0, s.phaseEnd - t);

    /* 새 문제가 나오면 내 표시를 비운다 */
    if (s.round !== this.shownRound) {
      this.shownRound = s.round;
      this.marks.clear();
      this.submitted = false;
      this.viewKey = null;
    }

    /* 문제 블록 — 노출과 채점 때만 보인다 */
    const shown = s.holes || (s.phase === 'grade' ? s.answer : null);
    const key = s.phase + ':' + s.round + ':' + (shown ? shown.join(',') : '');
    if (this.viewKey !== key) {
      this.viewKey = key;
      const set = new Set(shown || []);
      for (let i = 0; i < CELLS; i++) {
        this.viewCells[i].className = 'vcell' + (shown ? (set.has(i) ? ' hole' : '') : ' blank');
      }
    }
    this.ui.box.className = 'cube-box ' + s.phase;
    this.ui.msg.textContent = s.phase === 'show' ? '빠진 칸을 기억하라'
      : s.phase === 'solve' ? '아래 격자에 찍어라' : '정답';
    this.ui.need.textContent = `결손 ${s.need}개 · 표시 ${this.marks.size}개 · ${(left / 1000).toFixed(1)}초`;

    /* 남들이 제출하며 공개된 오답 — 이 게임의 상호작용 */
    const leak = new Map();
    s.p.forEach(sp => { if (sp.id !== this.ctx.youId) sp.wrong.forEach(c => leak.set(c, sp.id)); });
    const ans = s.answer ? new Set(s.answer) : null;

    for (let i = 0; i < CELLS; i++) {
      const c = this.cellEls[i];
      let cls = 'ccell';
      if (this.marks.has(i)) cls += ' on';
      if (leak.has(i)) cls += ' leak';
      if (ans) cls += ans.has(i) ? ' ans' : (this.marks.has(i) ? ' bad' : '');
      if (c.className !== cls) c.className = cls;
      if (leak.has(i)) {
        const p = this.ctx.byId[leak.get(i)];
        const col = p ? PAINT_OF(p.colorIdx) : '#888';
        if (c.style.borderColor !== col) c.style.borderColor = col;
      } else if (c.style.borderColor) c.style.borderColor = '';
    }

    s.p.forEach(sp => {
      const chip = this.chips[sp.id]; if (!chip) return;
      chip.pt.textContent = sp.score;
      chip.root.classList.toggle('done', !!sp.sub);
      chip.root.classList.toggle('bust', !!sp.out);
    });

    const me = s.p.find(x => x.id === this.ctx.youId);
    const iAmOut = !!(me && me.out);
    this.ui.cover.style.display = iAmOut ? 'grid' : 'none';
    const canSubmit = s.phase === 'solve' && !iAmOut && !(me && me.sub) && !this.submitted;
    this.ui.btn.disabled = !canSubmit;
    /* 승패는 단계 문구보다 우선한다 — 마지막 탈락이 '채점' 중에 일어나므로
       단계를 먼저 보면 우승자가 "채점" 만 보고 라운드가 끝난다. */
    this.ui.state.textContent = (s.alive === 1 && !iAmOut) ? '최후 생존 · 우승'
      : iAmOut ? `탈락 · ${me.rank}위`
      : s.phase === 'show' ? '블록을 기억하라'
      : s.phase === 'grade' ? '채점'
      : (me && me.sub) ? `제출 완료 · 적중 ${me.sub.hit} · 오답 ${me.sub.wrong}`
      : `표시 ${this.marks.size} / ${s.need}`;
    this.ui.console.classList.toggle('done', !!(me && me.sub));
    this.ui.console.classList.toggle('win', s.alive === 1 && !iAmOut);
  }
}

/* core.js 의 PAINTS 를 직접 쓰면 순환이 생겨 색만 뽑아 쓴다 */
const PAINT_COLS = ['#FFB020', '#6FA8D6', '#E0563F', '#9BD152', '#A98BE0', '#D9D9D2'];
const PAINT_OF = i => PAINT_COLS[i % PAINT_COLS.length];

export { CubeView };
