/* ============================================================
 * M-04 두더지 잡기 — 뷰
 * ============================================================ */
import { HAZ_LOCK as HAZ_LOCK_V } from '../shared/mole-core.js';
import { $, clamp, esc, el, vibrate, PAINTS, paintMnq, SFX } from './core.js';
import { ViewBase } from './view-bean.js';

const GLYPH_V = { valve: '✛', gold: '✦', haz: '⚡' };
const LABEL_V = { valve: '밸브', gold: '과압 밸브', haz: '고전압' };

class MoleView extends ViewBase {
  build() {
    const { root, players } = this.ctx;
    this.ui = {}; this.chips = {}; this.claims = new Map(); this.predLock = 0;
    root.innerHTML = '';
    const stage = el('div', 'stage');

    const head = el('div', 'panel screwed mole-head');
    head.innerHTML = `<div class="label" style="margin-bottom:7px">정비 패널 UNIT-04 · 선착순 타격</div>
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
    stage.appendChild(head);

    const grid = el('div', 'mole-grid');
    this.cellEls = [];
    for (let i = 0; i < 9; i++) {
      const c = el('div', 'mcell');
      c.innerHTML = `<div class="tgt"></div><div class="cell-tag"></div>`;
      c.addEventListener('pointerdown', e => { e.preventDefault(); this.claim(i); });
      this.cellEls.push({ root: c, tgt: $('.tgt', c), tag: $('.cell-tag', c), shown: null });
      grid.appendChild(c);
    }
    stage.appendChild(grid);

    const z = el('div', 'panel screwed mole-console');
    z.innerHTML = `
      <div class="hammer">🔨</div>
      <div style="flex:1;min-width:0">
        <div class="bomb-msg" style="text-align:left">해머 정상</div>
        <div class="bomb-sub" style="text-align:left">밸브 칸을 탭 · 빈 칸은 헛손질</div>
        <div class="gauge lock" style="margin-top:7px"><i style="width:100%"></i></div>
      </div>
      <div class="bomb-score myp">0</div>`;
    Object.assign(this.ui, {
      console: z, hammer: $('.hammer', z), msg: $('.bomb-msg', z), sub: $('.bomb-sub', z),
      lock: $('.lock i', z), lockBox: $('.lock', z), score: $('.myp', z),
    });
    stage.appendChild(z);
    root.appendChild(stage);
  }

  /* 내가 친 칸은 서버 응답을 기다리는 동안 "전송 중"으로 잡아둔다.
     (판정은 서버가 하지만, 왕복 동안 같은 칸을 다시 치는 헛손질을 막는다) */
  claim(i) {
    const t = this.ctx.serverNow();
    const c = this.snap && this.snap.cells[i];
    this.ctx.input('whack', { cell: i });
    this.claims.set(i, { id: c ? c.id : 0, until: t + 500 });
    this.predLock = t + 220;
  }
  claimed(i) {
    const cl = this.claims.get(i);
    if (!cl) return false;
    const t = this.ctx.serverNow();
    const c = this.snap && this.snap.cells[i];
    if (t > cl.until || !c || c.id !== cl.id) { this.claims.delete(i); return false; }
    return true;
  }

  onEvent(e) {
    if (e.k === 'spawn' && e.type === 'gold') SFX.beep();
    if (e.k === 'hit') {
      this.flash(e.cell, e.p, `+${e.pts}`);
      this.ctx.log(`SUBJ-${this.no(e.p)} ${this.name(e.p)} ${LABEL_V[e.type]} 타격 <em>+${e.pts}</em>`);
      if (this.isMe(e.p)) { SFX.beep(); vibrate(10); } else SFX.clack();
    }
    if (e.k === 'late') {
      if (this.isMe(e.p)) { this.flash(e.cell, e.p, '한 발 늦음'); SFX.clack(); }
      return;
    }
    if (e.k === 'miss') {
      this.flash(e.cell, e.p, '헛손질', true);
      if (this.isMe(e.p)) { SFX.fail(); vibrate(18); }
    }
    if (e.k === 'shock') {
      this.flash(e.cell, e.p, `${e.pts}`, true);
      this.ctx.log(`<span class="bad">■ 감전</span> SUBJ-${this.no(e.p)} ${this.name(e.p)} 해머 잠금 1.0초`);
      if (this.isMe(e.p)) { SFX.fail(); vibrate([25, 40, 25]); } else SFX.alarm();
    }
  }

  flash(i, pid, text, bad) {
    const u = this.cellEls[i]; if (!u) return;
    const p = this.ctx.byId[pid];
    const col = PAINTS[(p ? p.colorIdx : 0) % PAINTS.length].c;
    u.root.style.boxShadow = `inset 0 0 0 2px ${col}, 0 0 18px ${col}55`;
    setTimeout(() => { u.root.style.boxShadow = ''; }, 260);
    const f = el('div', 'float' + (bad ? ' bad' : ''), text);
    if (!bad) f.style.color = col;
    u.root.appendChild(f);
    setTimeout(() => f.remove(), 900);
    u.tag.textContent = `SUBJ-${this.no(pid)}`;
    setTimeout(() => { u.tag.textContent = ''; }, 500);
  }

  draw(t) {
    const s = this.snap;
    s.cells.forEach((c, i) => {
      const u = this.cellEls[i];
      const mine = this.claimed(i);
      const key = (c ? c.id + c.type : '') + (mine ? '+c' : '');
      if (u.shown !== key) {
        u.shown = key;
        u.tgt.className = 'tgt' + (c ? ' on ' + c.type : '') + (mine ? ' claimed' : '');
        u.tgt.textContent = c ? GLYPH_V[c.type] : '';
      }
    });
    s.p.forEach(sp => {
      const chip = this.chips[sp.id]; if (!chip) return;
      chip.pt.textContent = sp.score;
      chip.root.classList.toggle('locked', t < sp.lockUntil);
    });
    const me = s.p.find(x => x.id === this.ctx.youId) || { score: 0, lockUntil: 0 };
    const lockUntil = Math.max(me.lockUntil, this.predLock || 0);   // 왕복 동안은 예측 잠금
    const locked = t < lockUntil;
    this.ui.console.classList.toggle('locked', locked);
    this.ui.hammer.style.filter = locked ? 'grayscale(1) brightness(.6)' : '';
    this.ui.msg.textContent = locked ? '해머 잠김' : '해머 정상';
    this.ui.msg.className = 'bomb-msg' + (locked ? ' warn' : '');
    this.ui.sub.textContent = locked ? '잠금이 풀릴 때까지 칠 수 없다' : '밸브 칸을 탭 · 빈 칸은 헛손질';
    this.ui.lockBox.style.visibility = locked ? 'visible' : 'hidden';
    this.ui.lock.style.width = (clamp((lockUntil - t) / HAZ_LOCK_V, 0, 1) * 100) + '%';
    if (t >= me.lockUntil && this.predLock && t >= this.predLock) this.predLock = 0;
    this.ui.score.textContent = me.score;
  }
}

export { MoleView };
