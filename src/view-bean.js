/* ============================================================
 * M-01 몰래 콩 먹기 — 뷰 (서버 스냅샷을 그리기만 한다)
 * ============================================================ */
import { $, $$, clamp, esc, el, vibrate, pad2, paintMnq, SFX } from './core.js';

class ViewBase {
  constructor(ctx) { this.ctx = ctx; this.snap = null; this.raf = null; }
  mount() {
    this.build();
    const loop = () => { this.raf = requestAnimationFrame(loop); if (this.snap) this.draw(this.ctx.serverNow()); };
    this.raf = requestAnimationFrame(loop);
  }
  applySnap(s) { this.snap = s; }
  destroy() { cancelAnimationFrame(this.raf); $('#alarm').classList.remove('on'); }
  name(id) { const p = this.ctx.byId[id]; return p ? esc(p.name) : '?'; }
  no(id) { const p = this.ctx.byId[id]; return p ? pad2(p.no) : '00'; }
  isMe(id) { return id === this.ctx.youId; }
}

class BeanView extends ViewBase {
  build() {
    const { root, players, role } = this.ctx;
    this.seekerId = role.seekerId;
    this.iAmSeeker = this.isMe(this.seekerId);
    this.ui = {};
    root.innerHTML = '';
    const stage = el('div', 'stage');

    /* 감독관 유닛 */
    const sk = this.ctx.byId[this.seekerId];
    const oz = el('div', 'panel screwed overseer');
    oz.innerHTML = `
      <svg class="mnq"></svg>
      <div class="ov-info">
        <div class="ov-top">
          <i class="led g"></i>감독관 <b>${esc(sk.name)}</b>${this.iAmSeeker ? ' <span class="dim">· YOU</span>' : ''}
          <span class="ov-score">0</span>
        </div>
        <div class="ticker"></div>
        <div class="ov-state"><span class="st">대기 · 후방 주시</span></div>
      </div>`;
    Object.assign(this.ui, {
      zone: oz, mnq: $('.mnq', oz), ticker: $('.ticker', oz),
      st: $('.st', oz), led: $('.led', oz), skScore: $('.ov-score', oz),
    });
    paintMnq(this.ui.mnq, sk.colorIdx, sk.no);
    stage.appendChild(oz);

    /* 시험대 */
    const table = el('div', 'table-area');
    this.seats = {};
    players.filter(p => p.id !== this.seekerId && !this.isMe(p.id))
      .forEach(p => table.appendChild(this.buildSubj(p)));
    table.appendChild(el('div', 'table-center', '<span class="pot">🍲</span>배급 용기'));
    table.appendChild(el('div', 'near-seat', this.iAmSeeker
      ? '관측 콘솔 · OVERSEER STATION'
      : `내 자리 · SUBJ-${this.no(this.ctx.youId)} ${this.name(this.ctx.youId)}`));
    table.appendChild(el('div', 'rivets'));
    table.appendChild(el('div', 'table-tag', 'TEST TABLE · UNIT 04'));
    stage.appendChild(table);

    stage.appendChild(this.iAmSeeker ? this.buildOvConsole() : this.buildConsole());
    root.appendChild(stage);
  }

  buildSubj(p) {
    const s = el('div', 'subj');
    s.innerHTML = `
      <div class="motion"><i class="led"></i>MOTION</div>
      <svg class="mnq idle"></svg>
      <div class="nm">${esc(p.name)}</div>
      <div class="no">SUBJ-${pad2(p.no)}</div>
      <div class="tray"><div class="beans"></div></div>
      <div class="fork-row"></div>
      <div class="sc">0</div>`;
    const u = {
      root: s, mnq: $('.mnq', s), led: $('.motion .led', s), forkRow: $('.fork-row', s),
      score: $('.sc', s), tray: $('.beans', s), no: $('.no', s),
    };
    paintMnq(u.mnq, p.colorIdx, p.no);
    fillForkRow(u.forkRow, 5);
    fillTray(u.tray);
    this.seats[p.id] = u;
    return s;
  }

  buildConsole() {
    const me = this.ctx.byId[this.ctx.youId];
    const z = el('div', 'panel screwed console');
    z.innerHTML = `
      <button class="big-btn fork">
        <div class="tray"><div class="beans"></div></div>
        <div class="cap">콩 찍기</div><div class="sub">FORK</div>
      </button>
      <div class="console-mid">
        <div class="fork-row"></div>
        <div class="my-score">0</div>
        <div class="my-state">정지</div>
      </div>
      <button class="big-btn eat">
        <svg class="mnq"></svg>
        <div class="cap">삼키기</div><div class="sub">INTAKE</div>
      </button>`;
    const u = {
      root: z, mnq: $('.mnq', z), forkRow: $('.fork-row', z), score: $('.my-score', z),
      tray: $('.beans', z), state: $('.my-state', z),
    };
    u.cover = el('div', 'dead-cover', '무효 처리<small>SUBJECT DISQUALIFIED</small>');
    u.cover.style.display = 'none';
    z.appendChild(u.cover);
    paintMnq(u.mnq, me.colorIdx, me.no);
    fillForkRow(u.forkRow, 5);
    fillTray(u.tray);
    this.seats[me.id] = u;
    /* 입력은 서버가 판정하지만, 내 동작 표시는 왕복을 기다리지 않고 먼저 보여준다.
       (서버 스냅샷이 오면 그걸로 덮어쓴다 — 낙관적 표시일 뿐 판정에는 영향 없음) */
    const tap = (sel, type) => $(sel, z)
      .addEventListener('pointerdown', e => {
        e.preventDefault();
        this.ctx.input(type);
        const me = this.snap && this.snap.p.find(x => x.id === this.ctx.youId);
        const dur = type === 'stab' ? 320 : 380 + 140 * ((me && me.fork) || 1);
        this.pred = { type, end: this.ctx.serverNow() + dur };
      });
    tap('.fork', 'stab');
    tap('.eat', 'eat');
    return z;
  }

  buildOvConsole() {
    const z = el('div', 'panel screwed ov-console');
    z.innerHTML = `
      <button class="btn danger scan-btn">■ 스 캔</button>
      <div class="ov-hint">구호가 끝나기 전 아무 때나 스캔할 수 있다<br>동작 중인 피험자 적발 시 <b>100점</b></div>`;
    this.ui.scanBtn = $('.scan-btn', z);
    this.ui.scanBtn.addEventListener('pointerdown', e => { e.preventDefault(); this.ctx.input('turn'); });
    return z;
  }

  /* ---------- 이벤트(연출) ---------- */
  onEvent(e) {
    if (e.k === 'stab' && this.isMe(e.p)) { SFX.fork(); vibrate(8); }
    if (e.k === 'intake' && this.isMe(e.p)) { SFX.intake(); vibrate(12); }
    if (e.k === 'eat') {
      this.float(e.p, `+${e.pts}`);
      this.ctx.log(`SUBJ-${this.no(e.p)} ${this.name(e.p)} 섭취 ${e.n} <em>+${e.pts}</em>`);
      if (this.isMe(e.p)) SFX.beep();
    }
    if (e.k === 'turn') { SFX.servo(); if (this.iAmSeeker) vibrate(18); }
    if (e.k === 'scan') { SFX.scan(); }
    if (e.k === 'catch') {
      this.float(e.p, 'DETECTED', true);
      this.ctx.log(`<span class="bad">■ 동작 감지</span> SUBJ-${this.no(e.p)} ${this.name(e.p)} 무효 처리 · 감독관 <em>+${e.pts}</em>`);
      if (this.isMe(e.p)) { SFX.fail(); vibrate([30, 40, 60]); } else SFX.alarm();
    }
  }

  float(id, text, bad) {
    const u = this.seats[id]; if (!u) return;
    const f = el('div', 'float' + (bad ? ' bad' : ''), text);
    u.root.appendChild(f);
    setTimeout(() => f.remove(), 950);
  }

  /* ---------- 그리기 ---------- */
  draw(t) {
    const s = this.snap;
    const prog = s.phase === 'away' ? clamp((t - s.awayStart) / s.awayDur, 0, 1) : 1;
    const cut = Math.round(s.chant.length * prog);
    const txt = s.phase === 'away'
      ? `${s.chant.slice(0, cut)}<span class="off">${s.chant.slice(cut)}</span>`
      : (s.phase === 'turning' ? '▶ 회 전 중 …' : '■ 스 캔 중 · 정 지 하 라');
    if (this.ui.ticker.innerHTML !== txt) this.ui.ticker.innerHTML = txt;

    this.ui.st.textContent = s.phase === 'away' ? '대기 · 후방 주시'
      : s.phase === 'turning' ? '회전 중 · 경고' : '스캔 중 · 동작 감지';
    this.ui.led.className = 'led ' + (s.phase === 'away' ? 'g' : s.phase === 'turning' ? 'a' : 'r blink');
    this.ui.zone.className = 'panel screwed overseer' + (s.phase === 'away' ? '' : ' ' + s.phase);
    this.ui.mnq.classList.toggle('away', s.phase === 'away');
    this.ui.mnq.classList.toggle('scan', s.phase === 'watching');
    $('#alarm').classList.toggle('on', s.phase === 'watching');

    if (this.ui.scanBtn) this.ui.scanBtn.disabled = !(s.phase === 'away' && t - s.awayStart >= 900);

    s.p.forEach(sp => {
      if (sp.id === s.seeker) { this.ui.skScore.textContent = sp.score; return; }
      const u = this.seats[sp.id]; if (!u) return;
      let moving = !!sp.act && t < sp.act.end;
      if (sp.id === this.ctx.youId) {
        if (moving) this.pred = null;                       // 서버가 확인해줬다
        else if (this.pred && t < this.pred.end) moving = true;   // 아직 왕복 중 — 미리 표시
        else this.pred = null;
      }
      u.root.classList.toggle('moving', moving);
      u.root.classList.toggle('out', sp.out);
      if (u.led) u.led.className = 'led' + (sp.out ? '' : moving ? ' r blink' : ' g');
      if (u.no && sp.out) u.no.textContent = 'OFFLINE';
      if (u.mnq) {
        u.mnq.classList.toggle('act-stab', moving && sp.act.type === 'stab');
        u.mnq.classList.toggle('act-eat', moving && sp.act.type === 'eat');
        u.mnq.classList.toggle('dead', sp.out);
      }
      $$('.fork-cell', u.forkRow).forEach((c, i) => c.classList.toggle('on', i < sp.fork));
      u.score.textContent = sp.score;
      if (u.cover) u.cover.style.display = sp.out ? 'grid' : 'none';
      if (u.state) {
        u.state.textContent = sp.out ? '무효' : moving ? '동작 중' : '정지';
        u.state.className = 'my-state' + (sp.out ? ' dead' : moving ? ' move' : '');
      }
      if (u.root.classList.contains('console')) u.root.classList.toggle('moving', moving);
    });
  }
}

/* 공용 조각 */
function fillForkRow(row, n) {
  row.innerHTML = '';
  for (let i = 0; i < n; i++) row.appendChild(el('i', 'fork-cell'));
}
const TRAY_SPOTS = [[24, 20], [56, 16], [14, 50], [42, 42], [70, 44], [28, 70], [58, 68]];
function fillTray(host) {
  host.innerHTML = '';
  TRAY_SPOTS.forEach(([x, y]) => {
    const b = el('i', 'bean');
    b.style.left = x + '%'; b.style.top = y + '%';
    host.appendChild(b);
  });
}

export { ViewBase, BeanView };
