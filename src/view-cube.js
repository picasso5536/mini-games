/* ============================================================
 * M-02 불량 진단 — 뷰 (서버 스냅샷을 그리기만 한다)
 *
 * 위: 3차원 블록(노출·채점 때만 보인다)   가운데: 3층 평면 격자   아래: 제출
 *
 * 블록은 층을 살짝 띄운 분해도로 그린다. 한 덩어리로 붙여 그리면 안쪽 조각이
 * 다른 조각에 가려 보이지 않아, 애초에 풀 수 없는 문제가 나온다.
 *
 * 표시한 칸은 내 화면에만 있다(서버로 보내지 않는다). 제출 버튼을 누를 때
 * 한 번에 보내고, 채점은 서버가 한다 — 정답은 입력 중에 클라이언트로 오지 않는다.
 * ============================================================ */
import { CELLS, SIDE, xyz } from '../shared/cube-core.js';
import { $, $$, clamp, esc, el, vibrate, pad2, paintMnq, SFX } from './core.js';
import { ViewBase } from './view-bean.js';

const LAYER_NAME = ['아래층', '중간층', '위층'];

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
      paintMnq($('.mnq', c), p.colorIdx, p.no);
      this.chips[p.id] = { root: c, pt: $('.sc-pt', c) };
      strip.appendChild(c);
    });
    Object.assign(this.ui, { head, need: $('.cube-need', head) });
    stage.appendChild(head);

    /* 가운데 위 — 블록 */
    const box = el('div', 'cube-box');
    box.innerHTML = `<svg class="iso" viewBox="0 0 200 190" preserveAspectRatio="xMidYMid meet"></svg>
      <div class="cube-msg">기억하라</div>
      <div class="rot-badge"><span></span></div>`;
    Object.assign(this.ui, { box, iso: $('.iso', box), msg: $('.cube-msg', box), rot: $('.rot-badge', box), rotTxt: $('.rot-badge span', box) });
    stage.appendChild(box);

    /* 가운데 아래 — 3층 격자 (위층이 왼쪽) */
    const grids = el('div', 'cube-grids');
    this.cellEls = new Array(CELLS);
    for (let y = SIDE - 1; y >= 0; y--) {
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
    }
    stage.appendChild(grids);

    /* 하단 — 제출 */
    const z = el('div', 'panel screwed cube-console');
    z.innerHTML = `
      <div class="cube-state">대기</div>
      <button class="act-btn submit"><span class="cap">제 출</span><span class="sub">SUBMIT</span></button>`;
    Object.assign(this.ui, { console: z, state: $('.cube-state', z), btn: $('.submit', z) });
    this.ui.btn.addEventListener('pointerdown', e => { e.preventDefault(); this.submit(); });
    stage.appendChild(z);

    root.appendChild(stage);
  }

  /* ---------- 입력 ---------- */
  toggle(i) {
    const s = this.snap;
    if (!s || s.phase !== 'solve' || this.submitted) return;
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

  /* ---------- 블록 그리기 ---------- */
  /* 층을 띄운 아이소메트릭 분해도. 빠진 자리는 소켓(빈 자국)으로 표시한다. */
  drawIso(holes, mode) {
    const W = 17, H = 15, GAP = 12, OX = 100, OY = 46;
    const set = new Set(holes || []);
    const parts = [];
    for (let y = 0; y < SIDE; y++) {
      const cells = [];
      for (let z = 0; z < SIDE; z++) for (let x = 0; x < SIDE; x++) cells.push({ x, y, z, i: y * 9 + z * 3 + x });
      cells.sort((a, b) => (a.x + a.z) - (b.x + b.z));       // 뒤쪽부터 그려야 겹침이 맞다
      cells.forEach(c => {
        const cx = OX + (c.x - c.z) * W;
        const cy = OY + (c.x + c.z) * (W / 2) - c.y * (H + GAP);
        const hole = set.has(c.i);
        parts.push(hole ? socket(cx, cy, W, H, mode) : cube(cx, cy, W, H));
      });
    }
    this.ui.iso.innerHTML = parts.join('');
  }

  /* ---------- 이벤트 ---------- */
  onEvent(e) {
    if (e.k === 'puzzle') { SFX.servo(); this.ctx.log(`문항 ${e.n + 1} · 결손 <em>${e.need}</em>개${e.yaw ? ' · <span class="bad">회전</span>' : ''}`); }
    if (e.k === 'solve') SFX.alarm();
    if (e.k === 'submit') {
      const tag = e.perfect ? '<em>완전정답</em>' : `적중 ${e.hit} · 오답 ${e.wrong}`;
      this.ctx.log(`${this.name(e.p)} 제출 · ${tag} <em>${e.pts >= 0 ? '+' : ''}${e.pts}</em>`);
      if (this.isMe(e.p)) { e.perfect ? SFX.done() : SFX.clack(); } else SFX.beep();
    }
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
      this.isoKey = null;
    }

    /* 블록 — 노출과 채점 때만 보인다 */
    const key = s.phase + ':' + s.round + ':' + (s.holes ? s.holes.join(',') : '');
    if (this.isoKey !== key) {
      this.isoKey = key;
      if (s.phase === 'show') this.drawIso(s.holes, 'show');
      else if (s.phase === 'grade') this.drawIso(null, 'grade');
      else this.ui.iso.innerHTML = '';
    }
    this.ui.box.className = 'cube-box ' + s.phase;
    this.ui.msg.textContent = s.phase === 'show' ? '기억하라'
      : s.phase === 'solve' ? '빠진 칸을 찍어라' : '정답';
    this.ui.rot.style.display = s.yaw && s.phase !== 'show' ? 'block' : 'none';
    this.ui.rotTxt.textContent = s.yaw === 1 ? '↻ 90° 회전됨' : s.yaw === 3 ? '↺ 90° 회전됨' : '';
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
    });

    const me = s.p.find(x => x.id === this.ctx.youId);
    const canSubmit = s.phase === 'solve' && !(me && me.sub) && !this.submitted;
    this.ui.btn.disabled = !canSubmit;
    this.ui.state.textContent = s.phase === 'show' ? '블록을 기억하라'
      : s.phase === 'grade' ? '채점'
      : (me && me.sub) ? `제출 완료 · 적중 ${me.sub.hit} · 오답 ${me.sub.wrong}`
      : `표시 ${this.marks.size} / ${s.need}`;
    this.ui.console.classList.toggle('done', !!(me && me.sub));
  }
}

/* 아이소메트릭 조각 하나 */
function cube(cx, cy, W, H) {
  return `<path d="M${cx},${cy} L${cx + W},${cy + W / 2} L${cx},${cy + W} L${cx - W},${cy + W / 2} Z" fill="#78838A"/>
    <path d="M${cx - W},${cy + W / 2} L${cx},${cy + W} L${cx},${cy + W + H} L${cx - W},${cy + W / 2 + H} Z" fill="#3D464C"/>
    <path d="M${cx + W},${cy + W / 2} L${cx},${cy + W} L${cx},${cy + W + H} L${cx + W},${cy + W / 2 + H} Z" fill="#556069"/>`;
}
/* 빠진 자리 */
function socket(cx, cy, W, H, mode) {
  const col = mode === 'grade' ? '#FFB020' : '#141A1D';
  const op = mode === 'grade' ? '.9' : '.75';
  return `<path d="M${cx},${cy} L${cx + W},${cy + W / 2} L${cx},${cy + W} L${cx - W},${cy + W / 2} Z"
    fill="none" stroke="${col}" stroke-width="1.6" stroke-dasharray="3 2" opacity="${op}"/>`;
}

/* core.js 의 PAINTS 를 직접 쓰면 순환이 생겨 색만 뽑아 쓴다 */
const PAINT_COLS = ['#FFB020', '#6FA8D6', '#E0563F', '#9BD152', '#A98BE0', '#D9D9D2'];
const PAINT_OF = i => PAINT_COLS[i % PAINT_COLS.length];

export { CubeView };
