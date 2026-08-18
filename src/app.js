/* ============================================================
 * 앱 흐름 — 서버 메시지에 반응하는 얇은 클라이언트
 *   부팅 → 타이틀(개설/입장/연습) → 로비 → (브리핑 → 시험 → 리포트) x3 → 최종 평가
 * ============================================================ */
import { MODULES, READY_MODULES } from '../shared/modules.js';
import { $, $$, clamp, esc, el, show, wait, vibrate, pad2, PAINTS, CRITTERS, paintCritter, SFX } from './core.js';
import { SocketNet, LocalRoom, serverURL } from './net.js';
import { BeanView } from './view-bean.js';
import { BombView } from './view-bomb.js';
import { MoleView } from './view-mole.js';
import { CubeView } from './view-cube.js';
import { ForgeView } from './view-forge.js';

/* 기기별 오디오·터치 지연 보정값 (M-05 리듬 모듈에서 쓴다).
   소리가 스피커로 나오기까지, 손가락이 화면에 닿아 이벤트가 되기까지 기기마다 40~200ms 가 든다.
   이 값을 재두지 않으면 "정확히 쳤는데 늦었다" 는 판정이 계속 나온다. */
const calib = {
  get() { const v = Number(store.get('kp.calib')); return Number.isFinite(v) ? clamp(v, -100, 250) : 0; },
  set(v) { store.set('kp.calib', String(Math.round(clamp(v, -100, 250)))); },
  has() { return store.get('kp.calib') != null; },
};

/* 복귀 토큰 저장소 — 앱이 완전히 종료됐다 다시 떠도 90초 안이면 복귀할 수 있어야 하므로
   sessionStorage(탭이 닫히면 사라진다) 가 아니라 localStorage 를 쓴다. */
const store = {
  get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} },
  del: k => { try { localStorage.removeItem(k); } catch (e) {} },
};

/* 모듈 id → 뷰. 새 미니게임을 붙일 때 여기에 한 줄 추가한다. */
const VIEWS = { bean: BeanView, bomb: BombView, mole: MoleView, cube: CubeView, forge: ForgeView };
const BOOT_LINES = [
  '[ OK ] 전원 계통 안정화 ................ 220V',
  '[ OK ] 시험대 UNIT-04 연결 ............. LINK',
  '[ OK ] 피험자 베이 점검 ................ 4 / 4',
  '[ !! ] 안전 프로토콜 검증 .............. SKIP',
  '[ OK ] 모듈 M-01/03/04 적재 ........... READY',
  '',
  'KONG//PARTY  v0.6   콩 시험동 제어 단말',
];

const App = {
  profile: { name: '나', colorIdx: 0 },
  net: null, mode: 'offline', you: null, players: [], byId: {},
  hostId: null, picks: [], totals: {}, history: [], roundIdx: 0,
  view: null, moduleId: null, connecting: false,

  init() {
    this.boot();
    this.watchResume();

    /* 고르는 것은 색이 아니라 캐릭터다 — 넷 중 하나. 정원과 같은 수라
       한 방에서 겹치지 않는다(서버 freePaint / 오프라인 net.js 가 막는다). */
    const pr = $('#paintRow');
    CRITTERS.forEach((c, i) => {
      const b = el('button', 'paint' + (i === 0 ? ' on' : ''));
      b.style.setProperty('--pick', PAINTS[i].c);
      b.innerHTML = `<svg class="mnq"></svg><span>${c.ko}</span>`;
      paintCritter($('.mnq', b), i, 1);
      b.onclick = () => {
        this.profile.colorIdx = i;
        $$('.paint').forEach(x => x.classList.remove('on'));
        b.classList.add('on');
        paintCritter($('#homeMnq'), i, 1);
        SFX.clack();
      };
      pr.appendChild(b);
    });
    paintCritter($('#homeMnq'), 0, 1);

    $('#nickInput').oninput = e => this.profile.name = e.target.value.trim() || '나';
    $('#codeInput').oninput = e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6); };
    $('#btnHost').onclick = () => this.connect('create');
    $('#btnJoin').onclick = () => this.connect('join');
    $('#btnSolo').onclick = () => this.connect('offline');
    $('#btnHowto').onclick = () => this.howto();
    $('#btnCalib').onclick = () => this.calibrate();
    $('#lobbyBack').onclick = () => { SFX.clack(); this.leave(); };
    $('#btnCopy').onclick = () => this.copyCode();
    $('#btnRandom').onclick = () => this.randomPicks();
    $('#btnStart').onclick = () => this.startMatch();
    $('#btnReady').onclick = () => this.toggleReady();
    $('#btnNext').onclick = () => { SFX.clack(); this.net && this.net.next(); };
    $('#btnSound').onclick = e => {
      SFX.on = !SFX.on;
      e.currentTarget.textContent = SFX.on ? '♪' : '✕';
      if (SFX.on) SFX.beep();
    };
  },

  boot() {
    const log = $('#bootLog');
    $('#boot').onclick = () => { SFX.init(); SFX.clack(); show('home'); };
    let i = 0;
    const step = () => {
      if (i >= BOOT_LINES.length) return;
      const line = BOOT_LINES[i++];
      log.appendChild(el('div', line.includes('!!') ? 'w' : '', line || '&nbsp;'));
      if (line) SFX.beep();
      setTimeout(step, line ? 230 : 110);
    };
    step();
  },

  /* ---------- 공용 UI ---------- */
  modal(html) {
    const w = el('div', 'overlay'); w.style.zIndex = 190;
    const c = el('div', 'panel screwed', html);
    c.style.cssText = 'padding:18px;max-width:330px;margin:0 18px';
    const b = el('button', 'btn dark sm', '닫기');
    b.style.marginTop = '14px'; b.style.width = '100%';
    b.onclick = () => { SFX.clack(); w.remove(); };
    c.appendChild(b); w.appendChild(c); $('#app').appendChild(w);
  },
  toast(msg) {
    const t = el('div', '', msg);
    t.style.cssText = 'position:absolute;left:50%;bottom:76px;transform:translateX(-50%);' +
      'background:#0D1011;border:1px solid var(--line-2);color:var(--ink);padding:8px 14px;' +
      'border-radius:3px;font-size:11.5px;letter-spacing:.08em;z-index:180;animation:fadeIn .18s;max-width:86%;text-align:center';
    $('#app').appendChild(t);
    setTimeout(() => t.remove(), 1900);
  },
  /* 박자 보정 — 기기마다 소리가 스피커로 나오기까지, 손가락이 화면에 닿아
     이벤트가 되기까지 걸리는 시간이 다르다(40~200ms). 재두지 않으면 M-05 에서
     정확히 쳐도 늦게 찍힌다. 메트로놈에 맞춰 여덟 번 치게 하고 중앙값을 쓴다.
     평균이 아니라 중앙값인 이유는 한두 번 크게 빗나간 탭이 값을 통째로 흔들기 때문이다. */
  calibrate() {
    SFX.init();
    const cur = calib.get();
    const w = el('div', 'overlay'); w.style.zIndex = 200;
    const c = el('div', 'panel screwed calib');
    c.innerHTML = `
      <div class="label">박자 보정 · AUDIO CALIBRATION</div>
      <div class="hr"></div>
      <div class="calib-msg">소리가 날 때마다 아래 버튼을 눌러라<br><span class="dim">여덟 번 치면 끝난다</span></div>
      <div class="calib-dots"></div>
      <div class="calib-val">현재 보정값 <b>${cur}</b> ms</div>
      <button class="btn calib-tap">치 기</button>
      <div class="calib-act">
        <button class="btn dark sm calib-reset">0 으로</button>
        <button class="btn dark sm calib-close">닫기</button>
      </div>`;
    w.appendChild(c); $('#app').appendChild(w);

    const dots = $('.calib-dots', c), val = $('.calib-val b', c), msg = $('.calib-msg', c);
    const N = 8, PERIOD = 900;
    let beats = [], taps = [], timer = null, started = 0;
    for (let i = 0; i < N; i++) dots.appendChild(el('i', 'cd'));

    const stop = () => { clearInterval(timer); timer = null; };
    const start = () => {
      stop(); beats = []; taps = []; started = performance.now();
      $$('.cd', dots).forEach(d => { d.className = 'cd'; });
      let i = 0;
      const tick = () => {
        if (i >= N + 1) { stop(); finish(); return; }
        if (i < N) { beats.push(performance.now()); SFX.beep(); $$('.cd', dots)[i].classList.add('on'); }
        i++;
      };
      tick();
      timer = setInterval(tick, PERIOD);
    };
    const finish = () => {
      if (taps.length < 3) { msg.innerHTML = '탭이 너무 적다 · 다시 시도하라'; return start(); }
      /* 각 탭에서 가장 가까운 박자를 찾아 그 차이를 모은다 */
      const offs = taps.map(tp => {
        let best = Infinity;
        beats.forEach(b => { if (Math.abs(tp - b) < Math.abs(best)) best = tp - b; });
        return best;
      }).filter(v => Math.abs(v) < PERIOD / 2).sort((x, y) => x - y);
      if (!offs.length) { msg.innerHTML = '측정 실패 · 다시 시도하라'; return start(); }
      const med = offs[Math.floor(offs.length / 2)];
      calib.set(med);
      val.textContent = calib.get();
      msg.innerHTML = `보정 완료 · <b>${calib.get()}ms</b><br><span class="dim">다시 치면 새로 측정한다</span>`;
      SFX.done();
    };

    $('.calib-tap', c).addEventListener('pointerdown', e => {
      e.preventDefault();
      if (!timer && !taps.length) return start();
      taps.push(performance.now());
      const i = Math.min(N - 1, taps.length - 1);
      const d = $$('.cd', dots)[i]; if (d) d.classList.add('tapped');
      vibrate(6);
    });
    $('.calib-reset', c).onclick = () => { calib.set(0); val.textContent = '0'; msg.innerHTML = '0 으로 되돌렸다'; };
    $('.calib-close', c).onclick = () => { stop(); w.remove(); SFX.clack(); };
    msg.innerHTML = '버튼을 눌러 시작한다<br><span class="dim">소리가 날 때마다 같이 친다</span>';
  },

  howto() {
    this.modal(`
      <div class="label">시험 개요 · OVERVIEW</div>
      <div class="hr"></div>
      <div style="font-size:12.5px;line-height:1.75;color:var(--ink-2)">
        피험자 <b>4명</b>이 미니게임 모듈 <b>3개</b>를 순서대로 통과하고,
        각 시험 점수를 <b>합산</b>해 최종 순위를 산출한다.<br><br>
        <b>방 개설</b> 후 방 코드를 친구에게 주면 같은 방에서 함께 플레이한다.
        빈 자리는 봇이 채우고, 접속이 끊기면 봇이 이어받는다.<br><br>
        <b>연습 모드</b>는 서버 없이 봇하고만 플레이한다.
      </div>`);
  },
  copyCode() {
    const code = this.roomCode || '';
    try { navigator.clipboard.writeText(code); } catch (e) {}
    SFX.beep(); this.toast('방 코드 복사됨 · ' + code);
  },

  /* ---------- 접속 ---------- */
  async connect(mode) {
    if (this.connecting) return;
    SFX.init(); SFX.clack();
    this.mode = mode;
    const name = this.profile.name, colorIdx = this.profile.colorIdx;

    if (mode === 'offline') {
      this.net = new LocalRoom();
      this.bind();
      const r = await this.net.connect({ name, colorIdx });
      this.you = r.you; this.roomCode = r.code;
      this.afterJoin();
      return;
    }

    const code = $('#codeInput').value.trim();
    if (mode === 'join' && code.length < 4) return this.toast('방 코드를 입력하라');

    this.connecting = true;
    this.toast(mode === 'create' ? '서버에 방을 만드는 중…' : '방을 찾는 중…');
    this.net = new SocketNet(serverURL());
    this.bind();
    try {
      const r = await this.net.connect({ mode, code, name, colorIdx });
      this.you = r.you; this.roomCode = r.code;
      store.set('kp', JSON.stringify({ code: r.code, token: r.token }));
      this.afterJoin();
    } catch (e) {
      if (e.code === 'client_old' || e.code === 'server_old') this.versionModal(e);
      else {
        this.toast('연결 실패 · ' + (e.message || '서버를 확인하라'));
        this.modal(`<div class="label">연결 실패</div><div class="hr"></div>
          <div style="font-size:12px;line-height:1.7;color:var(--ink-2)">
          서버에 닿지 못했다. 서버를 켠 뒤 다시 시도하거나,
          <b>연습 모드</b>로 봇과 플레이할 수 있다.<br><br>
          <span class="dim">서버 실행: <b>npm start</b></span></div>`);
      }
    } finally { this.connecting = false; }
  },

  /* 프로토콜 버전이 어긋난 경우 — "서버가 죽었나" 로 오해하지 않게 원인을 분명히 말한다.
     앱은 새로고침으로 해결되지 않으므로 스토어 업데이트를 안내한다. */
  versionModal(e) {
    const old = e.code === 'client_old';
    this.toast(old ? '클라이언트가 오래됐다' : '서버가 아직 갱신되지 않았다');
    this.modal(`<div class="label">버전 불일치 · VERSION MISMATCH</div><div class="hr"></div>
      <div style="font-size:12px;line-height:1.7;color:var(--ink-2)">
      ${old
        ? '이 클라이언트는 서버보다 <b>오래된 형식</b>을 쓴다.<br>앱이면 <b>스토어에서 업데이트</b>하고, 웹이면 <b>새로고침</b>하라.'
        : '서버가 이 클라이언트보다 <b>오래된 형식</b>을 쓴다.<br>서버 배포가 끝나면 정상 접속된다.'}
      <br><br>그동안 <b>연습 모드</b>는 서버 없이 그대로 된다.<br><br>
      <span class="dim">클라이언트 v${e.clientVersion ?? '?'} · 서버 v${e.serverVersion ?? '?'}</span></div>`);
  },

  afterJoin() {
    this.renderModules();
    show('lobby');
    $('#roomCode').textContent = this.roomCode;
    $('#netMode').textContent = this.mode === 'offline' ? '연습 · 봇' : '온라인';
    this.refreshStart();
  },

  leave() {
    if (this.net) this.net.leave();
    this.net = null; this.players = []; this.byId = {};
    store.del('kp');
    show('home');
  },

  bind() {
    const n = this.net;
    n.on('room', m => this.onRoom(m));
    n.on('roundStart', m => this.onRoundStart(m));
    n.on('snap', m => this.onSnap(m));
    n.on('ev', m => m.e.forEach(e => this.onEvent(e)));
    n.on('roundEnd', m => this.onRoundEnd(m));
    n.on('matchEnd', m => this.onMatchEnd(m));
    n.on('err', m => this.toast(m.m));
    n.on('ping', m => { $('#pingTag').textContent = m.rtt + 'ms'; });
    n.on('closed', () => this.onClosed());
  },

  onClosed() {
    if (this.mode === 'offline') return;
    this.toast('서버와의 연결이 끊겼다 · 복귀 시도 중…');
    setTimeout(() => this.reconnect(), 800);
  },

  /* 앱이 백그라운드로 내려가면 소켓이 끊긴다. 그런데 그때 close 이벤트를 못 받는 경우가 있어
     (JS 가 얼어붙은 채 프로세스가 멈춘다) 화면이 돌아온 시점에 상태를 직접 확인해야 한다.
     웹에서도 탭을 오래 놔두면 같은 일이 생긴다. */
  watchResume() {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState !== 'visible') return;
      if (this.mode === 'offline' || !this.net) return;
      const ws = this.net.ws;
      if (!ws || ws.readyState !== 1) this.reconnect();
    });
  },

  /* 복귀 — 'closed' 이벤트와 앱 복귀 양쪽에서 부른다. 중복 진입을 막는다. */
  async reconnect() {
    if (this._reconnecting || this.mode === 'offline') return;
    const saved = JSON.parse(store.get('kp') || '{}');
    if (!saved.token) return;

    this._reconnecting = true;
    try {
      for (let tries = 1; tries <= 3; tries++) {
        try {
          this.net = new SocketNet(serverURL());
          this.bind();
          const r = await this.net.connect({ mode: 'rejoin', code: saved.code, token: saved.token });
          this.you = r.you; this.roomCode = r.code;
          return this.toast('복귀 성공');
        } catch (e) {
          /* 버전이 어긋난 것이라면 재시도해도 소용없다 */
          if (e.code === 'client_old' || e.code === 'server_old') return this.versionModal(e);
          await wait(700 * tries);
        }
      }
      /* 여기까지 왔다는 것은 복귀할 "자리" 가 없다는 뜻이다.
         로비에서 끊긴 경우가 대표적인데(서버는 로비 이탈자를 즉시 내보낸다),
         앱에서는 아주 흔하다 — 방 코드를 메신저로 보내러 나갔다 돌아오는 흐름이다.
         방 자체는 아직 살아 있으므로 코드로 다시 들어간다. */
      if (saved.code) {
        try {
          this.net = new SocketNet(serverURL());
          this.bind();
          const r = await this.net.connect({
            mode: 'join', code: saved.code,
            name: this.profile.name, colorIdx: this.profile.colorIdx,
          });
          this.you = r.you; this.roomCode = r.code;
          store.set('kp', JSON.stringify({ code: r.code, token: r.token }));
          this.afterJoin();
          return this.toast('방에 다시 들어왔다 · ' + r.code);
        } catch (e) { /* 방도 닫혔다면 아래로 */ }
      }
      store.del('kp');
      this.toast('복귀 실패 · 처음 화면으로');
      show('home');
    } finally { this._reconnecting = false; }
  },

  /* ---------- 로비 ---------- */
  onRoom(m) {
    this.players = m.players; this.hostId = m.host;
    this.byId = Object.fromEntries(this.players.map(p => [p.id, p]));
    this.picks = m.picks || []; this.totals = m.totals || {};
    this.roomCode = m.code || this.roomCode;
    $('#roomCode').textContent = this.roomCode;
    this.renderBays(); this.renderSeq();
    if (m.state === 'lobby' && !$('#lobby').classList.contains('active')) show('lobby');
  },

  isHost() { return !this.you || this.you.id === this.hostId; },

  renderBays() {
    const host = $('#bays'); host.innerHTML = '';
    for (let i = 0; i < 4; i++) {
      const p = this.players[i];
      const b = el('div', 'panel bay' + (!p ? ' empty' : '') + (p && this.you && p.id === this.you.id ? ' me' : ''));
      const led = !p ? '' : (p.isBot ? 'a' : p.connected === false ? 'r blink' : p.ready ? 'g' : 'a blink');
      const tags = [];
      if (p) {
        tags.push(p.isBot ? 'BOT' : p.connected === false ? 'LOST' : p.ready ? 'READY' : 'STANDBY');
        if (p.id === this.hostId) tags.push('HOST');
        if (this.you && p.id === this.you.id) tags.push('YOU');
        if (p.rtt) tags.push(p.rtt + 'ms');
      }
      b.innerHTML = `
        <i class="led ${led} bay-led"></i>
        <svg class="mnq"></svg>
        <div class="bay-info">
          <div class="bay-name">${p ? esc(p.name) : '대기 중'}</div>
          <div class="bay-sub">${p ? tags.join(' · ') : `EMPTY BAY 0${i + 1}`}</div>
        </div>`;
      if (p) paintCritter($('.mnq', b), p.colorIdx, p.no);
      else $('.mnq', b).style.opacity = .12;
      host.appendChild(b);
    }
  },

  renderModules() {
    const host = $('#moduleList'); host.innerHTML = '';
    this.moduleEls = {};
    Object.values(MODULES).forEach(g => {
      const m = el('button', 'panel module' + (g.ready ? '' : ' off'));
      m.innerHTML = `
        <div class="em">${g.emoji}</div>
        <div class="module-info">
          <div class="nm">${g.code} · ${g.name}</div>
          <div class="dc">${g.en} — ${g.tagline}</div>
          <div class="st"><i class="led ${g.ready ? 'g' : ''}"></i>${g.ready ? 'ONLINE' : 'OFFLINE · 설치 예정'}</div>
        </div>`;
      m.onclick = () => {
        if (!this.isHost()) return this.toast('시퀀스 편성은 호스트만 한다');
        if (!g.ready) { SFX.fail(); return this.toast('해당 모듈은 아직 설치되지 않았다'); }
        if (this.picks.length >= 3) return this.toast('시퀀스는 3개까지 편성된다');
        this.picks = this.picks.concat(g.id); SFX.clack();
        this.pushPicks();
      };
      this.moduleEls[g.id] = m;
      host.appendChild(m);
    });
    this.renderSeq();
  },

  pushPicks() { this.renderSeq(); this.net && this.net.seq(this.picks); },

  renderSeq() {
    const row = $('#seqSlots'); row.innerHTML = '';
    for (let i = 0; i < 3; i++) {
      const g = this.picks[i] ? MODULES[this.picks[i]] : null;
      const s = el('button', 'seq-slot' + (g ? ' filled' : ''));
      s.innerHTML = g
        ? `<div class="em">${g.emoji}</div><div class="nm">${g.name}</div><div style="font-size:8.5px;color:var(--muted)">${g.code}</div>`
        : `<div class="em" style="opacity:.35">＋</div><div>SLOT ${i + 1}</div>`;
      s.onclick = () => {
        if (!g || !this.isHost()) return;
        this.picks = this.picks.filter((_, k) => k !== i); SFX.clack(); this.pushPicks();
      };
      row.appendChild(s);
    }
    Object.entries(this.moduleEls || {}).forEach(([id, m]) => {
      const n = this.picks.filter(x => x === id).length;
      let tag = $('.cnt', m);
      if (n > 0) { if (!tag) { tag = el('div', 'cnt'); m.appendChild(tag); } tag.textContent = '×' + n; }
      else if (tag) tag.remove();
    });
    this.refreshStart();
  },

  randomPicks() {
    if (!this.isHost()) return this.toast('시퀀스 편성은 호스트만 한다');
    const pool = READY_MODULES();
    this.picks = [0, 1, 2].map(() => pool[Math.floor(Math.random() * pool.length)].id);
    SFX.clack(); this.pushPicks();
  },

  toggleReady() {
    const me = this.you && this.byId[this.you.id];
    const v = !(me && me.ready);
    if (me) me.ready = v;
    this.net && this.net.ready(v);
    SFX.clack();
    this.renderBays(); this.refreshStart();
  },

  startMatch() {
    if (!this.isHost()) return;
    if (this.picks.length !== 3) return this.toast('모듈 3개를 편성해야 한다');
    SFX.clack();
    this.net.start();
  },

  refreshStart() {
    const host = this.isHost();
    const me = this.you && this.byId[this.you.id];
    $('#btnStart').style.display = host ? 'flex' : 'none';
    $('#btnReady').style.display = host ? 'none' : 'flex';
    $('#btnStart').disabled = this.picks.length !== 3;
    $('#btnStart').textContent = this.picks.length !== 3
      ? `모듈 ${3 - this.picks.length}개 더 편성`
      : (this.mode === 'offline' ? '시퀀스 개시' : `시퀀스 개시 · 인원 ${this.players.length}/4`);
    $('#btnReady').textContent = me && me.ready ? '준비 취소' : '준비 완료';
    $('#hostHint').textContent = host ? '호스트 · 모듈 편성과 개시 권한' : '호스트가 개시하면 시작된다';
  },

  /* ---------- 라운드 ---------- */
  onRoundStart(m) {
    const mod = MODULES[m.module];
    this.moduleId = m.module; this.roundIdx = m.roundIdx;
    if (m.players) {
      this.players = m.players;
      this.byId = Object.fromEntries(this.players.map(p => [p.id, p]));
    }
    if (m.totals) this.totals = m.totals;
    this.role = m.role; this.startAt = m.startAt; this.briefUntil = m.briefUntil;

    $('#introRound').textContent = `TRIAL ${m.roundIdx + 1} / 3`;
    $('#introEm').textContent = mod.emoji;
    $('#introName').textContent = mod.name;
    $('#introTag').textContent = `${mod.code} · ${mod.en}`;
    $('#introRules').innerHTML = mod.rules.map(r => `<li>${r}</li>`).join('');

    if (m.resume) return this.enterPlay();      /* 재접속 복귀 */

    show('intro');
    clearInterval(this.briefTimer);
    const tick = () => {
      const left = Math.ceil((this.briefUntil - this.net.serverNow()) / 1000);
      $('#introSeeker').innerHTML = left > 0
        ? `개시까지 <b>${left}</b>초`
        : '개시';
      if (left <= 0) { clearInterval(this.briefTimer); this.enterPlay(); }
    };
    tick();
    this.briefTimer = setInterval(tick, 200);
  },

  enterPlay() {
    const mod = MODULES[this.moduleId];
    show('play');
    $('#hudRound').textContent = 'T' + (this.roundIdx + 1);
    $('#logLine').innerHTML = '';
    const V = VIEWS[this.moduleId];
    if (this.view) this.view.destroy();
    this.view = new V({
      root: $('#gameRoot'),
      players: this.players, byId: this.byId, youId: this.you.id, role: this.role,
      serverNow: () => this.net.serverNow(),
      input: (it, payload, lag) => this.net.input(it, payload, lag),
      calib: () => calib.get(),
      log: msg => { $('#logLine').innerHTML = `<div>${msg}</div>`; },
    });
    this.view.mount();
    this.countdown();
  },

  countdown() {
    const w = el('div', 'overlay');
    const info = this.roleText();
    w.innerHTML = `<div class="center">
        <div class="label">${info.label}</div>
        <div class="assign-role" style="margin-top:10px">${info.title}</div>
        <div class="assign-sub">${info.sub}</div>
      </div>`;
    $('#play').appendChild(w);
    SFX.servo();
    clearInterval(this.cdTimer);
    this.cdTimer = setInterval(() => {
      const left = Math.ceil((this.startAt - this.net.serverNow()) / 1000);
      if (left <= 0) { clearInterval(this.cdTimer); w.remove(); SFX.alarm(); return; }
      if (left <= 3) {
        if (w.dataset.n !== String(left)) {
          w.dataset.n = String(left);
          w.innerHTML = `<div class="count-num">${left}</div>`;
          SFX.clack();
        }
      }
    }, 120);
  },

  roleText() {
    const r = this.role || {};
    if (r.kind === 'bean') return {
      label: '시험 개시 · TABLE MANNERS',
      title: '전원 <b>피험자</b>',
      sub: '감독관은 무작위로 검사한다<br>돌아보는 짧은 모션이 유일한 예고다',
    };
    if (r.kind === 'forge') return {
      label: '작업 개시 · FORGE',
      title: '화로를 <b>따라 쳐라</b>',
      sub: '시범을 듣고 같은 박자로 복창한다<br>화로가 달아오르면 담금질이 열린다',
    };
    if (r.kind === 'cube') return {
      label: '검사 개시 · DEFECT SCAN',
      title: '3x3x3 <b>불량 블록</b>',
      sub: '빠진 조각을 기억해 층 격자에 찍어라<br>내 오답은 전원에게 공개된다',
    };
    if (r.kind === 'bomb') return {
      label: '장치 배정 · DEVICE ASSIGNMENT',
      title: '기폭 장치 <b>무작위 배정</b>',
      sub: '들고 있는 동안에는 점수가 오르지 않는다<br>전달에도 시간이 걸린다',
    };
    return {
      label: '패널 배정 · PANEL ASSIGNMENT',
      title: '공용 정비 패널 <b>선착순</b>',
      sub: '먼저 친 사람이 가져간다<br>고전압 셀과 헛손질은 해머가 잠긴다',
    };
  },

  onSnap(m) {
    if (!this.view) return;
    this.view.applySnap(m.s);
    /* 남은 시간이 의미 없는 모듈이 있다 — M-02 는 최후 1인이 남으면 끝나므로
       시계에 50초가 남은 채 라운드가 끝난다. 그런 모듈은 뷰가 HUD 를 직접 그린다. */
    if (this.view.hud) return this.view.hud(m, { gauge: $('#hudGauge'), bar: $('#hudGauge i'), time: $('#hudTime') });
    const mod = MODULES[this.moduleId];
    const ratio = clamp(m.left / mod.duration, 0, 1);
    $('#hudGauge i').style.width = (ratio * 100) + '%';
    $('#hudGauge').classList.toggle('warn', ratio < .3);
    $('#hudTime').textContent = pad2(Math.ceil(m.left / 1000));
  },

  onEvent(e) {
    if (e.k === 'takeover') {
      const p = this.byId[e.p];
      this.toast(`${p ? esc(p.name) : '피험자'} 접속 끊김 · 봇이 이어받는다`);
      return;
    }
    if (this.view && this.view.onEvent) this.view.onEvent(e);
  },

  onRoundEnd(m) {
    clearInterval(this.cdTimer);
    if (this.view) { this.view.destroy(); this.view = null; }
    this.totals = m.totals; this.history = m.history || [];
    this.showResult(m.results, m.final, m.nextAt);
  },

  showResult(results, isFinal, nextAt) {
    const rows = this.players.map(p => {
      const r = results.find(x => x.playerId === p.id) || { score: 0, detail: '' };
      return {
        p, round: r.score,
        detail: isFinal
          ? this.history.map((h, i) => `T${i + 1} ${(h.find(x => x.playerId === p.id) || {}).score || 0}`).join(' · ')
          : r.detail,
        total: this.totals[p.id] || 0,
      };
    }).sort((a, b) => isFinal ? b.total - a.total : b.round - a.round);

    $('#resTitle').textContent = isFinal ? '최종 평가' : '평가 리포트';
    $('#resSub').textContent = isFinal ? 'FINAL EVALUATION' : `TRIAL ${this.roundIdx + 1} / 3`;

    const list = $('#rankList'); list.innerHTML = '';
    rows.forEach((r, i) => {
      const it = el('div', 'rank-row' + (i === 0 ? ' first' : '') + (this.you && r.p.id === this.you.id ? ' me' : ''));
      it.style.animationDelay = (i * 70) + 'ms';
      it.innerHTML = `
        <div class="pos">${pad2(i + 1)}</div>
        <svg class="mnq"></svg>
        <div style="flex:1;min-width:0">
          <div class="nm">${esc(r.p.name)}${this.you && r.p.id === this.you.id ? ' <span class="dim">· YOU</span>' : ''}${r.p.isBot ? ' <span class="dim">· BOT</span>' : ''}</div>
          <div class="detail">${r.detail}</div>
        </div>
        <div>
          <div class="pts">${isFinal ? r.total : '+' + r.round}</div>
          <div class="sum">${isFinal ? 'TOTAL' : '누적 ' + r.total}</div>
        </div>`;
      paintCritter($('.mnq', it), r.p.colorIdx, r.p.no);
      list.appendChild(it);
    });

    show('result');
    if (isFinal) SFX.done(); else SFX.beep();

    /* 서버가 정한 시각에 자동으로 넘어간다 — 호스트는 즉시 넘길 수 있다 */
    clearInterval(this.nextTimer);
    const btn = $('#btnNext');
    btn.style.display = this.isHost() ? 'flex' : 'none';
    const label = isFinal ? '시퀀스 재편성' : `다음 시험 (${this.roundIdx + 2}/3)`;
    this.nextTimer = setInterval(() => {
      const left = Math.max(0, Math.ceil((nextAt - this.net.serverNow()) / 1000));
      btn.textContent = `${label} · ${left}`;
      $('#resWait').textContent = this.isHost() ? '' : `${left}초 후 자동 진행`;
      if (left <= 0) clearInterval(this.nextTimer);
    }, 200);
  },

  onMatchEnd(m) {
    clearInterval(this.nextTimer);
    this.totals = m.totals; this.history = m.history;
    this.toast('시퀀스 종료 · 로비로 복귀');
    setTimeout(() => { this.picks = []; this.renderSeq(); show('lobby'); }, 900);
  },
};

/* 초기화 — 문서가 이미 파싱된 뒤에 스크립트가 실행되는 경우도 대비 */
function bootApp() {
  try { App.init(); }
  catch (e) { showFatal(e && e.message ? e.message : String(e)); }
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootApp);
else bootApp();

function showFatal(msg) {
  const log = document.getElementById('bootLog');
  if (log) {
    const d = document.createElement('div');
    d.style.color = '#FF4A3D';
    d.textContent = '[ ERR ] ' + msg;
    log.appendChild(d);
  }
}
window.addEventListener('error', e => showFatal(e.message));
window.addEventListener('unhandledrejection', e => showFatal('promise: ' + (e.reason && e.reason.message || e.reason)));

/* 디버깅/테스트용 */
window.App = App; window.MODULES = MODULES; window.SFX = SFX;
