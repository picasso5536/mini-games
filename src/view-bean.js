/* ============================================================
 * M-01 몰래 열매 먹기 — 뷰 (서버 스냅샷을 그리기만 한다)
 *
 * 하나의 식탁을 4명이 둘러앉고 네 명 모두 열매를 먹는다.
 * 진행자는 플레이어가 아니라 동산 위 무대에 선 펭귄이다.
 *
 * 화면에 구호 문구는 띄우지 않는다. 검사가 온다는 것을 알리는 신호는
 * **감독관이 돌아보는 짧은 모션 하나뿐**이고, 그 길이는 라운드가 갈수록 짧아진다.
 *
 * 동작은 CSS 키프레임이 아니라 서버 시각으로 매 프레임 계산한다.
 * 소요 시간을 코어에서 그대로 가져오므로(STAB_MS / EAT_MS) 화면의 팔 동작과
 * 서버의 판정 구간이 정확히 겹친다 — "멈춘 것처럼 보였는데 걸렸다" 가 없다.
 * ============================================================ */
import { STAB_MS, EAT_MS, MAX_FORK } from '../shared/bean-core.js';
import { $, $$, clamp, esc, el, vibrate, pad2, paintCritter, paintHost, SFX } from './core.js';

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

/* 좌석 배치 — 긴 식탁을 머리맡에서 내려다보는 1점 투시다.
   가까운 두 자리(nearL·nearR)는 카메라에 등을 보이고 크게, 먼 두 자리는 작게 마주 본다.
   순서가 곧 그리는 순서다 — 먼 자리를 먼저 넣어야 상판이 하반신을 가린다. */
const SLOTS = ['farL', 'farR', 'nearL', 'nearR'];
const IS_NEAR = s => s[0] === 'n';
/* 왼쪽 변에 앉으면 오른쪽을, 오른쪽 변에 앉으면 왼쪽을 본다 — 넷이 서로 마주 본다 */
const FACING = s => (s.endsWith('L') ? 'r' : 'l');

/* 식탁에 얹는 소품 — 통조림과 포크. 좌표는 상판(.tbl-top) 기준 % 다.
   d 는 깊이(0 = 먼 쪽, 1 = 가까운 쪽) — 원근에 맞춰 크기를 준다. */
const PROPS = [
  { k: 'cup',  x: 50, y:  8, d: .06 },
  { k: 'cup',  x: 44, y: 20, d: .16 },
  { k: 'fork', x: 57, y: 22, d: .18 },
  { k: 'cup',  x: 39, y: 32, d: .28 },
  { k: 'cup',  x: 61, y: 36, d: .32 },
  { k: 'fork', x: 33, y: 44, d: .40 },
  { k: 'cup',  x: 52, y: 48, d: .44 },
  { k: 'cup',  x: 68, y: 54, d: .50 },
  { k: 'fork', x: 44, y: 66, d: .62 },
  { k: 'cup',  x: 50, y: 74, d: .70 },
  { k: 'cup',  x: 22, y: 82, d: .78 },
  { k: 'fork', x: 78, y: 88, d: .84 },
];

class BeanView extends ViewBase {
  build() {
    const { root } = this.ctx;
    this.seats = {};
    this.ui = {};
    root.innerHTML = '';
    const stage = el('div', 'stage bean-stage');
    stage.appendChild(this.buildRoom());
    stage.appendChild(this.buildConsole());
    root.appendChild(stage);
  }

  /* 좌석 배정은 번호순이다 — 01 과 04 가 마주 보고, 02 와 03 이 마주 본다.
     "나" 를 항상 앞자리에 앉히면 접속 순서에 따라 짝이 달라진다.
     내 자리는 좌석 테두리(.is-me)와 하단 콘솔로 알린다. */
  seatPlan() {
    const [p1, p2, p3, p4] = [...this.ctx.players].sort((a, b) => a.no - b.no);
    return { nearR: p1, farL: p2, farR: p3, nearL: p4 };
  }

  /* ---------- 식탁이 놓인 방 ---------- */
  buildRoom() {
    const room = el('div', 'bean-room');
    room.innerHTML = `
      <div class="rm-sky">
        <div class="rm-sun"></div>
        <div class="rm-cloud c1"></div>
        <div class="rm-cloud c2"></div>
        <div class="rm-hill h1"></div>
        <div class="rm-hill h2"></div>
        <div class="rm-tree t1"></div>
        <div class="rm-tree t2"></div>
        <div class="rm-tree t3"></div>
        <div class="ov-window">
          <svg class="mnq ov-mnq away"></svg>
          <div class="ov-glass"></div>
          <div class="ov-label">진행자 · HOST</div>
          <div class="tell"><i></i></div>
        </div>
      </div>
      <div class="rm-floor"></div>
      <div class="room-lamp"></div>
      <div class="tbl">
        <div class="tbl-side"></div>
        <div class="tbl-top">
          <div class="tbl-surface"></div>
          <div class="tbl-sheen"></div>
          <div class="tbl-tag">TEST TABLE · UNIT 04</div>
        </div>
      </div>`;
    Object.assign(this.ui, {
      room,
      ovWin: $('.ov-window', room),
      ovMnq: $('.ov-mnq', room),
      tell: $('.tell', room),
      tellBar: $('.tell i', room),
    });
    paintHost(this.ui.ovMnq, 0);                   /* 진행자는 펭퀸 — 피험자가 아니다 */
    fillMeadow(room);

    /* 접시·소품·먼 좌석은 "식탁의 자식" 이다.
       방 기준 퍼센트로 두면 화면 비율이 달라질 때마다 식탁과 어긋난다
       (실제로 iPad 세로에서 맞은편 좌석이 식탁에서 23px 떠버렸다).
       먼 좌석은 식탁보다 먼저 넣어야 상판에 하반신이 가린다. */
    const tbl = $('.tbl', room), top = $('.tbl-top', room);
    PROPS.forEach(p => top.appendChild(buildProp(p)));
    const plan = this.seatPlan();
    SLOTS.forEach(slot => {
      const p = plan[slot];
      if (!p) return;
      top.appendChild(this.buildDish(slot));
      const seat = this.buildSeat(p, slot);
      if (IS_NEAR(slot)) room.appendChild(seat);
      else tbl.insertBefore(seat, tbl.firstChild);
    });
    return room;
  }

  /* 배급 접시 — 각자 앞에 하나씩 놓인다 (열매를 집는 목표 지점) */
  buildDish(slot) {
    const d = el('div', 'dish dish-' + slot);
    d.innerHTML = '<u></u><i></i><i></i><i></i><i></i><i></i><i></i>';
    (this.dishes = this.dishes || {})[slot] = d;
    return d;
  }

  buildSeat(p, slot) {
    /* 네 자리 모두 식탁 쪽(안쪽)을 본다. 좌우 반전은 SVG 안에서 처리하므로
       자세 계산(poseSeat)은 방향을 따지지 않는다 — 부호를 두 군데서 뒤집으면 반드시 어긋난다. */
    const dir = FACING(slot);
    const d = el('div', 'seat seat-' + slot + (this.isMe(p.id) ? ' is-me' : ''));
    /* 이름표·포크·점수를 .tag 하나로 묶는다 — 자리마다 인물 위/아래 어디에 붙일지가
       다르므로(앞자리는 몸이 화면 밖으로 잘린다) 통째로 옮길 수 있어야 한다. */
    d.innerHTML = `
      <div class="fig">
        <svg class="mnq"></svg>
        <div class="stamp">적발</div>
      </div>
      <div class="tag">
        <div class="plaque">
          <i class="led g"></i>
          <span class="nm">${esc(p.name)}</span>
        </div>
        <div class="pips"></div>
        <div class="pt">0</div>
      </div>`;

    const mnq = $('.mnq', d);
    paintCritter(mnq, p.colorIdx, p.no, dir);
    const u = {
      root: d, slot, dir, mnq,
      armL: $('.arm-l', mnq), armR: $('.arm-r', mnq),
      torso: $('.torso', mnq), head: $('.head', mnq),
      led: $('.plaque .led', d), pips: $('.pips', d), pt: $('.pt', d),
    };
    fillPips(u.pips, MAX_FORK);
    this.seats[p.id] = u;
    return d;
  }

  /* ---------- 하단 : 콘솔 (네 명 모두 같다) ---------- */
  buildConsole() {
    const z = el('div', 'panel screwed bean-console');
    z.innerHTML = `
      <div class="myrow">
        <div class="pips big"></div>
        <div class="mystate">정지</div>
        <div class="mypt">0</div>
      </div>
      <div class="btnrow">
        <button class="act-btn pick"><span class="cap">열매 집기</span><span class="sub">PICK</span><i class="cool"></i></button>
        <button class="act-btn eat"><span class="cap">먹 기</span><span class="sub">EAT</span><i class="cool"></i></button>
      </div>`;
    const cover = el('div', 'dead-cover', '적발 · 탈락<small>SUBJECT DISQUALIFIED</small>');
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
       규칙(동작 시간 STAB_MS)은 그대로고, 그 사이 손가락이 헛도는 시간만 없앤다. */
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

  /* ---------- 이벤트(연출) ---------- */
  onEvent(e) {
    if (e.k === 'stab') {
      this.pulseDish(e.p);
      if (this.isMe(e.p)) { SFX.fork(); vibrate(8); }
    }
    if (e.k === 'intake' && this.isMe(e.p)) { SFX.intake(); vibrate(12); }
    if (e.k === 'eat') {
      this.float(e.p, `+${e.pts}`);
      this.ctx.log(`${this.name(e.p)} 섭취 ${e.n} <em>+${e.pts}</em>`);
      if (this.isMe(e.p)) SFX.beep();
    }
    /* 검사 예고 — 화면에 글자를 띄우지 않으므로 소리와 진동이 모션을 거든다 */
    if (e.k === 'turn') { SFX.servo(); vibrate(14); }
    if (e.k === 'scan') { SFX.scan(); }
    if (e.k === 'catch') {
      this.float(e.p, '적발', true);
      this.ctx.log(`<span class="bad">■ 동작 감지</span> ${this.name(e.p)} 탈락`);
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
    let k = 0, type = null;
    if (act && t < act.end) {
      type = act.type;
      const dur = act.dur || (type === 'stab' ? STAB_MS : EAT_MS(Math.max(1, fork)));
      k = Math.sin(Math.PI * clamp(1 - (act.end - t) / dur, 0, 1));
    }
    /* 방향 부호는 두지 않는다 — 왼쪽 자리는 SVG(.dir)가 통째로 반전돼 있어
       같은 회전값이 알아서 식탁 쪽으로 간다. */
    const s = 1;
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
    /* 먹기는 포크의 열매를 "전부" 한 번에 섭취하는 동작이다.
       하나씩 줄어드는 것처럼 보이면 규칙을 잘못 읽게 되므로,
       동작 내내 그대로 두었다가 끝나는 순간 통째로 비운다(서버가 fork 를 0 으로 준다). */
    return fork;
  }

  /* 감독관 — 돌아보는 모션이 유일한 예고다.
     등 → 옆(납작) → 정면 으로 훑고 지나가면서, 남은 시간이 띠로 줄어든다. */
  poseOverseer(s, t) {
    const mnq = this.ui.ovMnq;
    if (s.phase === 'turning') {
      const prog = clamp(1 - Math.max(0, s.phaseEnd - t) / (s.tellDur || 1), 0, 1);
      mnq.style.transform = `scaleX(${Math.max(0.12, Math.abs(Math.cos(Math.PI * prog)))})`;
      mnq.classList.toggle('away', prog < 0.5);
      mnq.classList.remove('scan');
      this.ui.tell.style.opacity = '1';
      this.ui.tellBar.style.transform = `scaleX(${1 - prog})`;
    } else {
      mnq.style.transform = '';
      mnq.classList.toggle('away', s.phase === 'away');
      mnq.classList.toggle('scan', s.phase === 'watching');
      this.ui.tell.style.opacity = '0';
      this.ui.tellBar.style.transform = 'scaleX(0)';
    }
    this.ui.ovWin.className = 'ov-window ' + s.phase;
  }

  /* ---------- 그리기 ---------- */
  draw(t) {
    const s = this.snap;
    this.poseOverseer(s, t);
    this.ui.room.className = 'bean-room ' + s.phase;
    $('#alarm').classList.toggle('on', s.phase === 'watching');

    s.p.forEach(sp => {
      const u = this.seats[sp.id];
      if (!u) return;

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
      u.mnq.classList.toggle('dead', sp.out);
      setPips(u.pips, lit);
      u.pt.textContent = sp.score;

      if (sp.id === this.ctx.youId) {
        setPips(this.ui.myPips, lit);
        this.ui.myPt.textContent = sp.score;
        this.ui.myState.textContent = sp.out ? '탈락' : moving ? '동작 중' : '정지';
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
        /* 포크가 가득 차도 버튼을 막지 않는다 — 연타 중에 버튼이 죽으면 리듬이 끊긴다.
           눌러도 동작이 나가지 않을 뿐이고, 가득 찼다는 것은 표시로만 알린다. */
        this.ui.btnPick.classList.toggle('full', sp.fork >= MAX_FORK);
        this.ui.btnPick.disabled = sp.out;
        this.ui.btnEat.disabled = sp.out || (sp.fork <= 0 && !moving);
      }
    });
  }
}

/* 식탁 소품 — 원근에 맞춰 깊이(d)로 크기를 준다 (먼 쪽 0.62배 → 가까운 쪽 1.0배) */
function buildProp({ k, x, y, d }) {
  const n = el('div', 'prop prop-' + k);
  n.style.left = x + '%';
  n.style.top = y + '%';
  n.style.setProperty('--s', (0.62 + 0.38 * d).toFixed(3));
  if (k === 'cup') n.innerHTML = '<b></b>';
  return n;
}

/* 들꽃 — 잔디밭에 흩뿌린다. 배경 소품이라 규칙과 무관하다.
   좌표는 고정값이다. 매번 무작위로 뿌리면 라운드마다 배경이 튀어 산만하다. */
const FLOWERS = [
  [6, 12], [17, 34], [31, 8], [44, 26], [58, 14], [72, 36], [86, 10], [94, 30],
  [11, 62], [23, 84], [38, 70], [52, 92], [64, 76], [79, 88], [91, 66], [3, 46],
];
function fillMeadow(room) {
  const g = $('.rm-floor', room);
  if (!g) return;
  FLOWERS.forEach(([x, y], i) => {
    const f = el('i', 'bloom b' + (i % 3));
    f.style.left = x + '%';
    f.style.top = y + '%';
    g.appendChild(f);
  });
}

/* 포크에 찍힌 열매 개수 표시 */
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
