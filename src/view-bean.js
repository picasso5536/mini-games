/* ============================================================
 * M-01 몰래 콩 먹기 — 뷰 (서버 스냅샷을 그리기만 한다)
 *
 * 하나의 식탁을 4명이 둘러앉는다. 화면을 나누지 않는다 —
 * 누가 지금 손을 움직이고 있는지가 이 게임의 전부이기 때문에,
 * 네 사람의 동작이 같은 화면에 동시에 보여야 한다.
 *
 *   좌석 배치        먼 쪽(far) = 감독관 (등을 돌리고 있다)
 *                    가까운 쪽(near) = 나  (뒤통수만 보인다 — 시점이 내 어깨 너머다)
 *                    좌/우 = 나머지 피험자
 *
 * 동작은 CSS 키프레임이 아니라 **서버 시각으로 매 프레임 계산**한다.
 * 소요 시간을 코어에서 그대로 가져오므로(STAB_MS / EAT_MS) 화면의 팔 동작과
 * 서버의 판정 구간이 정확히 겹친다 — "멈춘 것처럼 보였는데 걸렸다" 가 없다.
 * ============================================================ */
import { STAB_MS, EAT_MS, MAX_FORK } from '../shared/bean-core.js';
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

const SLOTS = ['far', 'left', 'right', 'near'];

class BeanView extends ViewBase {
  build() {
    const { root, role } = this.ctx;
    this.seekerId = role.seekerId;
    this.iAmSeeker = this.isMe(this.seekerId);
    this.seats = {};
    this.ui = {};
    root.innerHTML = '';

    const stage = el('div', 'stage bean-stage');
    stage.appendChild(this.buildStrip());
    stage.appendChild(this.buildRoom());
    stage.appendChild(this.iAmSeeker ? this.buildSeekerConsole() : this.buildConsole());
    root.appendChild(stage);
  }

  /* 좌석 배정 — 감독관은 늘 맞은편, 나는 늘 화면 앞쪽에 앉는다. */
  seatPlan() {
    const subs = this.ctx.players.filter(p => p.id !== this.seekerId);
    const near = this.iAmSeeker ? subs[0] : this.ctx.byId[this.ctx.youId];
    const rest = subs.filter(p => p.id !== near.id);
    return { far: this.ctx.byId[this.seekerId], left: rest[0], right: rest[1], near };
  }

  /* ---------- 상단 : 감독관 구호 표시기 ---------- */
  buildStrip() {
    const sk = this.ctx.byId[this.seekerId];
    const s = el('div', 'panel screwed ov-strip');
    s.innerHTML = `
      <i class="led g"></i>
      <div class="ov-who">감독관 <b>${esc(sk.name)}</b>${this.iAmSeeker ? '<span class="dim"> · YOU</span>' : ''}</div>
      <div class="ticker"></div>
      <div class="ov-pt">0</div>`;
    Object.assign(this.ui, {
      strip: s, led: $('.led', s), ticker: $('.ticker', s), skScore: $('.ov-pt', s),
    });
    return s;
  }

  /* ---------- 가운데 : 식탁 ---------- */
  buildRoom() {
    const room = el('div', 'bean-room');
    room.innerHTML = `
      <div class="room-lamp"></div>
      <div class="tbl">
        <div class="tbl-side"></div>
        <div class="tbl-top">
          <div class="tbl-sheen"></div>
          <div class="tbl-tag">TEST TABLE · UNIT 04</div>
        </div>
      </div>`;
    this.ui.room = room;
    const plan = this.seatPlan();
    SLOTS.forEach(slot => {
      const p = plan[slot];
      if (!p) return;
      room.appendChild(this.buildDish(slot));
      room.appendChild(this.buildSeat(p, slot));
    });
    return room;
  }

  /* 배급 접시 — 각자 앞에 하나씩 놓인다 (콩을 집는 목표 지점) */
  buildDish(slot) {
    const d = el('div', 'dish dish-' + slot);
    d.innerHTML = '<i></i><i></i><i></i><i></i><i></i><i></i>';
    (this.dishes = this.dishes || {})[slot] = d;
    return d;
  }

  buildSeat(p, slot) {
    const seeker = p.id === this.seekerId;
    const back = seeker || slot === 'near';        /* 감독관과 나는 뒤통수가 보인다 */
    const d = el('div', 'seat seat-' + slot + (seeker ? ' is-seeker' : '') + (this.isMe(p.id) ? ' is-me' : ''));
    d.innerHTML = `
      <div class="fig">
        <svg class="mnq${back ? ' away' : ''}"></svg>
        <div class="stamp">무효</div>
      </div>
      <div class="plaque">
        <i class="led g"></i>
        <span class="nm">${esc(p.name)}</span>
        <span class="no">${seeker ? '감독관' : 'SUBJ-' + pad2(p.no)}</span>
      </div>
      ${seeker ? '' : '<div class="pips"></div>'}
      <div class="pt">0</div>`;

    const mnq = $('.mnq', d);
    paintMnq(mnq, p.colorIdx, p.no);
    const u = {
      root: d, slot, back, seeker, mnq,
      armL: $('.arm-l', mnq), armR: $('.arm-r', mnq),
      torso: $('.torso', mnq), head: $('.head', mnq),
      led: $('.plaque .led', d), no: $('.no', d), pips: $('.pips', d), pt: $('.pt', d),
    };
    if (u.pips) fillPips(u.pips, MAX_FORK);
    this.seats[p.id] = u;
    return d;
  }

  /* ---------- 하단 : 콘솔 ---------- */
  buildConsole() {
    const z = el('div', 'panel screwed bean-console');
    z.innerHTML = `
      <div class="myrow">
        <div class="pips big"></div>
        <div class="mystate">정지</div>
        <div class="mypt">0</div>
      </div>
      <div class="btnrow">
        <button class="act-btn pick"><span class="cap">콩 집기</span><span class="sub">PICK</span><i class="cool"></i></button>
        <button class="act-btn eat"><span class="cap">먹 기</span><span class="sub">EAT</span><i class="cool"></i></button>
      </div>`;
    const cover = el('div', 'dead-cover', '무효 처리<small>SUBJECT DISQUALIFIED</small>');
    cover.style.display = 'none';
    z.appendChild(cover);
    Object.assign(this.ui, {
      console: z, myPips: $('.pips', z), myState: $('.mystate', z),
      myPt: $('.mypt', z), cover,
      btnPick: $('.pick', z), btnEat: $('.eat', z),
      coolPick: $('.pick .cool', z), coolEat: $('.eat .cool', z),
    });
    fillPips(this.ui.myPips, MAX_FORK);

    /* 동작 중에 누른 탭을 버린다면 연타가 끊겨 실제보다 훨씬 굼떠 보인다.
       버튼을 막는 대신 마지막 입력 하나를 물고 있다가, 동작이 끝나는 프레임에 곧바로 내보낸다.
       규칙(동작 0.32초)은 그대로고, 그 사이 손가락이 헛도는 시간만 없앤다. */
    const tap = (btn, type) => btn.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (this.acting) { this.queued = type; return; }
      this.fire(type);
    });
    tap(this.ui.btnPick, 'stab');
    tap(this.ui.btnEat, 'eat');
    return z;
  }

  /* 입력은 서버가 판정하지만, 내 동작 표시는 왕복을 기다리지 않고 먼저 보여준다.
     (서버 스냅샷이 오면 그걸로 덮어쓴다 — 낙관적 표시일 뿐 판정에는 영향 없음) */
  fire(type) {
    const me = this.snap && this.snap.p.find(x => x.id === this.ctx.youId);
    if (!me || me.out) return;
    if (type === 'stab' && me.fork >= MAX_FORK) return;
    if (type === 'eat' && me.fork <= 0) return;
    this.ctx.input(type);
    const dur = type === 'stab' ? STAB_MS : EAT_MS(me.fork || 1);
    this.pred = { type, end: this.ctx.serverNow() + dur, dur };
    this.acting = true;
  }

  buildSeekerConsole() {
    const z = el('div', 'panel screwed bean-console seeker');
    z.innerHTML = `
      <button class="btn danger scan-btn">■ 스 캔</button>
      <div class="ov-hint">구호가 끝나기 전 아무 때나 스캔할 수 있다 · 동작 중인 피험자 적발 시 <b>100점</b></div>`;
    this.ui.console = z;
    this.ui.scanBtn = $('.scan-btn', z);
    this.ui.scanBtn.addEventListener('pointerdown', e => { e.preventDefault(); this.ctx.input('turn'); });
    return z;
  }

  /* ---------- 이벤트(연출) ---------- */
  onEvent(e) {
    if (e.k === 'stab') {
      this.pulseDish(e.p);
      if (this.isMe(e.p)) { SFX.fork(); vibrate(8); }
    }
    if (e.k === 'intake' && this.isMe(e.p)) { SFX.intake(); vibrate(12); }
    if (e.k === 'eat') {
      this.float(e.p, `+${e.pts}`);
      this.ctx.log(`SUBJ-${this.no(e.p)} ${this.name(e.p)} 섭취 ${e.n} <em>+${e.pts}</em>`);
      if (this.isMe(e.p)) SFX.beep();
    }
    if (e.k === 'turn') { SFX.servo(); if (this.iAmSeeker) vibrate(18); }
    if (e.k === 'scan') { SFX.scan(); }
    if (e.k === 'catch') {
      this.float(e.p, '적발', true);
      this.ctx.log(`<span class="bad">■ 동작 감지</span> SUBJ-${this.no(e.p)} ${this.name(e.p)} 무효 처리 · 감독관 <em>+${e.pts}</em>`);
      if (this.isMe(e.p)) { SFX.fail(); vibrate([30, 40, 60]); } else SFX.alarm();
    }
  }

  pulseDish(id) {
    const u = this.seats[id]; if (!u) return;
    const d = this.dishes[u.slot]; if (!d) return;
    d.classList.remove('hit');
    void d.offsetWidth;                       /* 애니메이션 재시작 */
    d.classList.add('hit');
  }

  float(id, text, bad) {
    const u = this.seats[id]; if (!u) return;
    const f = el('div', 'float' + (bad ? ' bad' : ''), text);
    u.root.appendChild(f);
    setTimeout(() => f.remove(), 950);
  }

  /* ---------- 동작 ----------
     서버가 준 act.end 와 코어의 소요 시간으로 진행률을 역산한다.
     k = 0→1→0 (sin) 이라 팔이 나갔다가 제자리로 돌아온다. */
  poseSeat(u, act, fork, t) {
    let k = 0, type = null, prog = 0;
    if (act && t < act.end) {
      type = act.type;
      const dur = act.dur || (type === 'stab' ? STAB_MS : EAT_MS(Math.max(1, fork)));
      prog = clamp(1 - (act.end - t) / dur, 0, 1);
      k = Math.sin(Math.PI * prog);
    }
    const s = u.back ? -1 : 1;                /* 뒤통수가 보이는 좌석은 팔 방향이 반대다 */
    if (type === 'stab') {
      /* 접시 쪽으로 팔을 뻗는다 — 상체도 따라 기운다 */
      if (u.armR) u.armR.style.transform = `rotate(${-62 * k * s}deg) translate(${2 * k * s}px, ${5 * k}px)`;
      if (u.armL) u.armL.style.transform = `rotate(${8 * k * s}deg)`;
      if (u.torso) u.torso.style.transform = `translateY(${3.2 * k}px)`;
      if (u.head) u.head.style.transform = `translateY(${2.4 * k}px)`;
    } else if (type === 'eat') {
      /* 입으로 가져간다 — 고개가 살짝 젖혀진다 */
      if (u.armR) u.armR.style.transform = `rotate(${-104 * k * s}deg) translate(${-3 * k * s}px, ${-9 * k}px)`;
      if (u.armL) u.armL.style.transform = `rotate(${18 * k * s}deg)`;
      if (u.torso) u.torso.style.transform = `translateY(${-1.5 * k}px)`;
      if (u.head) u.head.style.transform = `rotate(${-7 * k * s}deg) translateY(${-1.5 * k}px)`;
    } else {
      if (u.armR) u.armR.style.transform = '';
      if (u.armL) u.armL.style.transform = '';
      if (u.torso) u.torso.style.transform = '';
      if (u.head) u.head.style.transform = '';
    }
    u.root.classList.toggle('acting', !!type);
    u.root.classList.toggle('act-eat', type === 'eat');
    /* 먹는 동안 포크의 콩이 줄어드는 것이 보인다 */
    return type === 'eat' ? Math.ceil(fork * (1 - prog)) : fork;
  }

  /* ---------- 그리기 ---------- */
  draw(t) {
    const s = this.snap;

    /* 구호 — 진행률만큼 글자가 켜진다 */
    const prog = s.phase === 'away' ? clamp((t - s.awayStart) / s.awayDur, 0, 1) : 1;
    const cut = Math.round(s.chant.length * prog);
    const txt = s.phase === 'away'
      ? `${s.chant.slice(0, cut)}<span class="off">${s.chant.slice(cut)}</span>`
      : (s.phase === 'turning' ? '▶ 회 전 중 …' : '■ 스 캔 중 · 정 지 하 라');
    if (this.ui.ticker.innerHTML !== txt) this.ui.ticker.innerHTML = txt;

    this.ui.led.className = 'led ' + (s.phase === 'away' ? 'g' : s.phase === 'turning' ? 'a' : 'r blink');
    this.ui.strip.className = 'panel screwed ov-strip ' + s.phase;
    this.ui.room.className = 'bean-room ' + s.phase;
    $('#alarm').classList.toggle('on', s.phase === 'watching');
    if (this.ui.scanBtn) this.ui.scanBtn.disabled = !(s.phase === 'away' && t - s.awayStart >= 900);

    s.p.forEach(sp => {
      const u = this.seats[sp.id];
      if (!u) return;

      /* 감독관 — 등을 돌린 상태 / 회전 / 감시 */
      if (sp.id === s.seeker) {
        this.ui.skScore.textContent = sp.score;
        u.pt.textContent = sp.score;
        u.mnq.classList.toggle('away', s.phase === 'away');
        u.mnq.classList.toggle('scan', s.phase === 'watching');
        u.root.classList.toggle('turning', s.phase === 'turning');
        u.root.classList.toggle('watching', s.phase === 'watching');
        if (u.torso) u.torso.style.transform = s.phase === 'turning' ? 'translateY(1px)' : '';
        return;
      }

      /* 피험자 */
      let act = sp.act && t < sp.act.end ? sp.act : null;
      if (sp.id === this.ctx.youId) {
        if (act) this.pred = null;                          /* 서버가 확인해줬다 */
        else if (this.pred && t < this.pred.end) act = this.pred;   /* 아직 왕복 중 — 미리 보여준다 */
        else this.pred = null;
      }
      const lit = this.poseSeat(u, act, sp.fork, t);
      const moving = !!act;

      u.root.classList.toggle('out', sp.out);
      u.led.className = 'led' + (sp.out ? '' : moving ? ' r blink' : ' g');
      if (sp.out) u.no.textContent = 'OFFLINE';
      u.mnq.classList.toggle('dead', sp.out);
      setPips(u.pips, lit);
      u.pt.textContent = sp.score;

      if (sp.id === this.ctx.youId && this.ui.console) {
        setPips(this.ui.myPips, lit);
        this.ui.myPt.textContent = sp.score;
        this.ui.myState.textContent = sp.out ? '무효' : moving ? '동작 중' : '정지';
        this.ui.myState.className = 'mystate' + (sp.out ? ' dead' : moving ? ' move' : '');
        this.ui.console.classList.toggle('moving', moving);
        this.ui.cover.style.display = sp.out ? 'grid' : 'none';

        /* 동작이 끝나는 바로 그 프레임에 대기 중인 입력을 내보낸다 → 연타가 끊기지 않는다 */
        this.acting = moving;
        if (!moving && this.queued && !sp.out) {
          const q = this.queued; this.queued = null;
          this.fire(q);
        }

        /* 버튼은 막지 않는다(막으면 그 사이 탭이 버려진다).
           대신 남은 동작 시간을 버튼 위에 띠로 보여준다. */
        const left = act ? Math.max(0, act.end - t) : 0;
        const dur = act ? (act.dur || (act.type === 'stab' ? STAB_MS : EAT_MS(Math.max(1, sp.fork)))) : 1;
        const ratio = clamp(left / dur, 0, 1);
        this.ui.coolPick.style.transform = `scaleX(${act && act.type === 'stab' ? ratio : 0})`;
        this.ui.coolEat.style.transform = `scaleX(${act && act.type === 'eat' ? ratio : 0})`;
        this.ui.btnPick.classList.toggle('queued', this.queued === 'stab');
        this.ui.btnEat.classList.toggle('queued', this.queued === 'eat');
        this.ui.btnPick.disabled = sp.out || sp.fork >= MAX_FORK;
        this.ui.btnEat.disabled = sp.out || (sp.fork <= 0 && !moving);
      }
    });
  }
}

/* 포크에 찍힌 콩 개수 표시 */
function fillPips(row, n) {
  if (!row) return;
  row.innerHTML = '';
  for (let i = 0; i < n; i++) row.appendChild(el('i', 'pip'));
}
function setPips(row, n) {
  if (!row) return;
  const cells = row.children;
  for (let i = 0; i < cells.length; i++) cells[i].classList.toggle('on', i < n);
}

export { ViewBase, BeanView };
