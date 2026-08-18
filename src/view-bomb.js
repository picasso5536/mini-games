/* ============================================================
 * M-03 폭탄 돌리기 — 뷰
 * ============================================================ */
import { HOT_RATIO as HOT_R, LOCK_MAX as LOCK_MAXV } from '../shared/bomb-core.js';
import { $, clamp, esc, el, vibrate, pad2, paintMnq, SFX } from './core.js';
import { ViewBase } from './view-bean.js';

class BombView extends ViewBase {
  build() {
    const { root, players } = this.ctx;
    this.ui = {}; this.seats = {};
    root.innerHTML = '';
    const stage = el('div', 'stage');

    const head = el('div', 'panel screwed bomb-head');
    head.innerHTML = `
      <div class="bmb">💣</div>
      <div class="bomb-info">
        <div class="bomb-top"><i class="led a"></i>보유자 <b class="hn">—</b><span class="ov-score">FUSE</span></div>
        <div class="gauge fuse"><i></i></div>
        <div class="bomb-state">장전 중 · ARMING</div>
      </div>`;
    Object.assign(this.ui, {
      head, name: $('.hn', head), fuse: $('.fuse i', head),
      state: $('.bomb-state', head), led: $('.led', head),
    });
    stage.appendChild(head);

    const table = el('div', 'table-area mid');
    players.filter(p => !this.isMe(p.id)).forEach(p => table.appendChild(this.buildSubj(p)));
    table.appendChild(el('div', 'near-seat', `내 자리 · SUBJ-${this.no(this.ctx.youId)} ${this.name(this.ctx.youId)}`));
    table.appendChild(el('div', 'rivets'));
    table.appendChild(el('div', 'table-tag', 'TEST TABLE · UNIT 04'));
    stage.appendChild(table);

    const me = this.ctx.byId[this.ctx.youId];
    const z = el('div', 'panel screwed bomb-console');
    z.innerHTML = `
      <svg class="mnq idle myfig" style="width:54px;height:66px"></svg>
      <div class="bomb-big" style="display:none">💣</div>
      <div class="bomb-msg">대기 중</div>
      <div class="bomb-sub">장치를 받으면 위쪽 카드를 탭해 넘겨라</div>
      <div class="gauge lock" style="width:70%"><i style="width:100%"></i></div>
      <div class="bomb-score">0</div>`;
    Object.assign(this.ui, {
      console: z, myBig: $('.bomb-big', z), myFig: $('.myfig', z), myMsg: $('.bomb-msg', z),
      mySub: $('.bomb-sub', z), myLock: $('.lock i', z), myLockBox: $('.lock', z), myScore: $('.bomb-score', z),
    });
    paintMnq(this.ui.myFig, me.colorIdx, me.no);
    this.ui.cover = el('div', 'dead-cover', '폭발 · 탈락<small>SUBJECT DESTROYED</small>');
    this.ui.cover.style.display = 'none';
    z.appendChild(this.ui.cover);
    stage.appendChild(z);

    root.appendChild(stage);
  }

  buildSubj(p) {
    const s = el('div', 'subj');
    s.innerHTML = `
      <div class="hold-badge" style="display:none">💣</div>
      <svg class="mnq idle"></svg>
      <div class="nm">${esc(p.name)}</div>
      <div class="no">SUBJ-${pad2(p.no)}</div>
      <div class="stt">안전</div>
      <div class="sc">0</div>
      <div class="tap-hint"></div>`;
    const u = {
      root: s, mnq: $('.mnq', s), badge: $('.hold-badge', s), score: $('.sc', s),
      no: $('.no', s), hint: $('.tap-hint', s), stt: $('.stt', s),
    };
    paintMnq(u.mnq, p.colorIdx, p.no);
    s.addEventListener('pointerdown', e => { e.preventDefault(); this.ctx.input('pass', { to: p.id }); });
    this.seats[p.id] = u;
    return s;
  }

  onEvent(e) {
    if (e.k === 'arm') this.ctx.log(`기폭 장치 장전 · 보유 SUBJ-${this.no(e.p)}`);
    if (e.k === 'handoff') {
      this.ctx.log(`SUBJ-${this.no(e.from)} <em>→</em> SUBJ-${this.no(e.to)} 전달 시도${e.hot ? ' <span class="bad">· 과열</span>' : ''}`);
      if (this.isMe(e.from)) { SFX.servo(); vibrate(10); }
    }
    if (e.k === 'pass') {
      this.ctx.log(`SUBJ-${this.no(e.from)} <em>→</em> SUBJ-${this.no(e.to)} 전달 완료 <em>+${e.pts}</em>`);
      if (this.isMe(e.from)) SFX.intake(); else SFX.clack();
    }
    if (e.k === 'boom') {
      this.ctx.log(`<span class="bad">■ 폭발</span> SUBJ-${this.no(e.p)} ${this.name(e.p)} 탈락${e.mid ? ' · 전달 실패' : ''}`);
      const flash = el('div', 'boom-flash');
      $('#play').appendChild(flash);
      setTimeout(() => flash.remove(), 500);
      SFX.fail(); SFX.alarm();
      if (this.isMe(e.p)) vibrate([40, 60, 90]);
    }
  }

  draw(t) {
    const s = this.snap;
    const holder = s.holder;
    const ratio = holder ? clamp((s.fuseEnd - t) / s.fuseTotal, 0, 1) : 0;
    const hot = !!holder && ratio < HOT_R;
    const tr = s.tr;
    const shown = hot
      ? clamp(ratio + Math.sin(t / 55) * .05 + (Math.random() - .5) * .035, 0, 1)
      : ratio;

    this.ui.name.textContent = holder ? `${this.name(holder)} (SUBJ-${this.no(holder)})` : '재장전';
    this.ui.fuse.style.width = (shown * 100) + '%';
    this.ui.state.textContent = !holder ? '재장전 중 · REARMING'
      : tr ? `전달 중 · → SUBJ-${this.no(tr.to)}`
      : hot ? '임계 · 과열 · 전달이 느려진다' : '카운트다운 · 전달하라';
    this.ui.led.className = 'led ' + (!holder ? 'a blink' : hot ? 'r blink' : 'r');
    this.ui.head.classList.toggle('hot', hot);
    $('#alarm').classList.toggle('on', hot);

    const iHold = holder === this.ctx.youId;
    const canPass = iHold && !tr && t >= s.lockUntil;
    const meSnap = s.p.find(x => x.id === this.ctx.youId) || { score: 0, out: false };

    s.p.forEach(sp => {
      const u = this.seats[sp.id]; if (!u) return;
      u.root.classList.toggle('out', sp.out);
      u.root.classList.toggle('holder', holder === sp.id);
      u.root.classList.toggle('target', !!canPass && !sp.out);
      u.root.classList.toggle('incoming', !!tr && tr.to === sp.id);
      u.badge.style.display = holder === sp.id ? 'block' : 'none';
      u.score.textContent = sp.score;
      u.mnq.classList.toggle('dead', sp.out);
      if (sp.out) u.no.textContent = 'OFFLINE';
      u.hint.textContent = (canPass && !sp.out) ? '탭하여 전달' : '';
      u.stt.textContent = sp.out ? 'OFFLINE'
        : (tr && tr.to === sp.id) ? '수신 중'
        : (holder === sp.id) ? '장치 보유 (점수 정지)' : '안전';
    });

    this.ui.myScore.textContent = meSnap.score;
    this.ui.console.classList.toggle('holding', !!iHold);
    this.ui.cover.style.display = meSnap.out ? 'grid' : 'none';
    this.ui.myBig.style.display = iHold ? 'block' : 'none';
    this.ui.myFig.style.display = iHold ? 'none' : 'block';
    this.ui.myFig.classList.toggle('dead', meSnap.out);

    if (iHold) {
      if (tr) {
        const prog = clamp(1 - (tr.end - t) / tr.total, 0, 1);
        this.ui.myMsg.textContent = '전달 중…';
        this.ui.myMsg.className = 'bomb-msg warn';
        this.ui.mySub.textContent = hot ? '과열 — 전달이 느리다. 터지면 내 책임' : '손을 떠나기 전까지는 내 것이다';
        this.ui.myLockBox.style.visibility = 'visible';
        this.ui.myLock.style.width = (prog * 100) + '%';
      } else {
        const lockLeft = clamp((s.lockUntil - t) / LOCK_MAXV, 0, 1);
        this.ui.myMsg.textContent = lockLeft > 0 ? '잠금 해제 중…' : '내가 들고 있다!';
        this.ui.myMsg.className = 'bomb-msg warn';
        this.ui.mySub.textContent = lockLeft > 0 ? '수령 직후에는 전달할 수 없다'
          : hot ? '과열 — 지금 던지면 0.8초가 걸린다' : '들고 있으면 점수가 멈춘다 · 빨리 넘겨라';
        this.ui.myLockBox.style.visibility = lockLeft > 0 ? 'visible' : 'hidden';
        this.ui.myLock.style.width = (lockLeft * 100) + '%';
      }
    } else {
      this.ui.myMsg.textContent = meSnap.out ? '탈락' : '안전';
      this.ui.myMsg.className = 'bomb-msg';
      this.ui.mySub.textContent = meSnap.out ? '' : '장치를 받으면 위쪽 카드를 탭해 넘겨라';
      this.ui.myLockBox.style.visibility = 'hidden';
    }
  }
}

export { BombView };
