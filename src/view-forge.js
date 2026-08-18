/* ============================================================
 * M-05 대장간 망치질 — 뷰 (서버 스냅샷을 그리기만 한다)
 *
 * 식탁 대신 가운데 **화로**가 있고 네 명이 각자 모루 앞에 선다(M-01 과 같은 배치).
 * 시범은 사람이 아니라 화로가 낸다 — 다섯 번째 인물을 세우지 않아도 되고,
 * 공용 과열이 곧 화로의 불빛이라 게이지를 따로 읽을 필요가 없다.
 *
 *   시범(call)  화로가 박마다 불똥을 튀긴다 · 아래 박자 칸이 켜진다
 *   복창(echo)  박자 칸에 커서만 흐르고 **어느 박이 타격인지는 알려주지 않는다**
 *   채점(grade) 맞은 칸과 틀린 칸이 함께 드러난다
 *
 * 망치질 애니메이션은 서버 판정을 기다리지 않고 이벤트에 바로 반응한다.
 * 정확도는 서버가 책임지고, 화면은 손맛만 담당한다.
 * ============================================================ */
import { W_GOOD } from '../shared/forge-core.js';
import { $, $$, clamp, esc, el, vibrate, pad2, paintCritter, SFX } from './core.js';
import { ViewBase } from './view-bean.js';

const SLOTS = ['far', 'left', 'right', 'near'];

class ForgeView extends ViewBase {
  build() {
    const { root } = this.ctx;
    this.smiths = {}; this.ui = {}; this.shownPhrase = -1; this.litUntil = 0;
    root.innerHTML = '';
    const stage = el('div', 'stage forge-stage');
    stage.appendChild(this.buildHead());
    stage.appendChild(this.buildRoom());
    stage.appendChild(this.buildStrip());
    stage.appendChild(this.buildConsole());
    root.appendChild(stage);
  }

  seatPlan() {
    const me = this.ctx.byId[this.ctx.youId];
    const rest = this.ctx.players.filter(p => p.id !== this.ctx.youId);
    return { near: me, far: rest[0], left: rest[1], right: rest[2] };
  }

  buildHead() {
    const h = el('div', 'panel screwed forge-head');
    h.innerHTML = `
      <div class="forge-top">
        <span class="label">대장간 · FORGE</span>
        <span class="forge-bpm">— BPM</span>
      </div>
      <div class="heat"><i></i><span class="heat-tag">화로</span></div>`;
    Object.assign(this.ui, { head: h, bpm: $('.forge-bpm', h), heat: $('.heat i', h), heatTag: $('.heat-tag', h) });
    return h;
  }

  /* ---------- 대장간 ---------- */
  buildRoom() {
    const room = el('div', 'forge-room');
    room.innerHTML = `
      <div class="hearth">
        <div class="fire"></div>
        <div class="master-anvil"><span>⚒</span></div>
        <div class="sparks"></div>
        <div class="hearth-tag">화로 · HEARTH</div>
      </div>
      <div class="phase-tag">시범</div>`;
    Object.assign(this.ui, {
      room, fire: $('.fire', room), hearth: $('.hearth', room),
      sparks: $('.sparks', room), phaseTag: $('.phase-tag', room),
    });
    const plan = this.seatPlan();
    SLOTS.forEach(s => { const p = plan[s]; if (p) room.appendChild(this.buildSmith(p, s)); });
    return room;
  }

  buildSmith(p, slot) {
    /* 크리터는 앞/뒤통수가 없다 — 뒤돌아 세우는 대신 모루 쪽을 보게 방향을 준다 */
    const dir = slot === 'right' ? 'l' : 'r';
    const d = el('div', 'smith smith-' + slot + (this.isMe(p.id) ? ' is-me' : ''));
    d.innerHTML = `
      <div class="fig">
        <svg class="mnq"></svg>
        <div class="hammer">🔨</div>
      </div>
      <div class="anvil"><i class="blade"></i></div>
      <div class="plaque"><span class="nm">${esc(p.name)}</span><span class="cmb">0</span></div>
      <div class="pt">0</div>`;
    const mnq = $('.mnq', d);
    paintCritter(mnq, p.colorIdx, p.no, dir);
    this.smiths[p.id] = {
      root: d, slot, mnq, blade: $('.blade', d), anvil: $('.anvil', d),
      hammer: $('.hammer', d), cmb: $('.cmb', d), pt: $('.pt', d),
      armR: $('.arm-r', mnq), torso: $('.torso', mnq),
    };
    return d;
  }

  /* ---------- 박자 칸 ---------- */
  buildStrip() {
    const s = el('div', 'beat-strip');
    Object.assign(this.ui, { strip: s });
    this.slotEls = [];
    return s;
  }

  fitSlots(n) {
    if (this.slotEls.length === n) return;
    this.ui.strip.innerHTML = '';
    this.slotEls = [];
    for (let i = 0; i < n; i++) {
      const b = el('i', 'bslot');
      this.ui.strip.appendChild(b);
      this.slotEls.push(b);
    }
  }

  buildConsole() {
    const z = el('div', 'panel screwed forge-console');
    z.innerHTML = `<button class="hammer-btn"><span class="ic">🔨</span><span class="cap">망 치</span></button>`;
    Object.assign(this.ui, { console: z, btn: $('.hammer-btn', z) });
    this.ui.btn.addEventListener('pointerdown', e => { e.preventDefault(); this.strike(); });
    return z;
  }

  strike() {
    const lag = this.ctx.calib ? this.ctx.calib() : 0;
    this.ctx.input('tap', null, lag);
    this.swing(this.ctx.youId);
    SFX.hammer();
    vibrate(12);
  }

  /* 망치를 한 번 휘두른다 (서버 응답을 기다리지 않는다) */
  swing(id) {
    const u = this.smiths[id]; if (!u) return;
    u.root.classList.remove('swing');
    void u.root.offsetWidth;
    u.root.classList.add('swing');
  }

  /* ---------- 이벤트 ---------- */
  onEvent(e) {
    if (e.k === 'phrase') {
      this.ctx.log(`${e.n + 1}번째 마디 · <em>${e.beats}박</em> · ${e.bpm} BPM`);
      SFX.servo();
    }
    if (e.k === 'echo') { SFX.beep(); this.ui.room.classList.add('echoing'); }
    if (e.k === 'strike') {
      if (!this.isMe(e.p)) this.swing(e.p);
      if (this.isMe(e.p)) { this.judge(e.j, e.off); SFX.anvil(e.j === 'perfect'); }
    }
    if (e.k === 'over' || e.k === 'whiff') {
      if (!this.isMe(e.p)) this.swing(e.p);
      if (this.isMe(e.p)) { this.judge(e.k === 'over' ? 'over' : 'whiff'); SFX.fail(); vibrate(20); }
    }
    if (e.k === 'early' && this.isMe(e.p)) { this.judge('early'); SFX.fail(); }
    if (e.k === 'graded' && this.isMe(e.p)) { if (e.ok) { this.judge('phrase'); SFX.done(); } }
    if (e.k === 'quenchOpen') { this.ctx.log('<span class="bad">■ 담금질</span> 두 박 뒤에 담가라'); SFX.alarm(); vibrate([15, 40, 15]); }
    if (e.k === 'quenched' && this.isMe(e.p)) { this.judge('quench'); SFX.quench(); vibrate(24); }
    if (e.k === 'burst' && this.isMe(e.p)) { this.judge('burst'); SFX.fail(); vibrate([30, 40, 30]); }
    if (e.k === 'reforge') {
      this.ctx.log(`<span class="bad">■ 재가열</span> 템포 상승 · <em>${e.bpm} BPM</em> (LV ${e.level})`);
      this.ui.room.classList.remove('surge'); void this.ui.room.offsetWidth;
      this.ui.room.classList.add('surge');
    }
  }

  judge(k, off) {
    const map = {
      perfect: ['정타', 'perfect'], good: ['적중', 'good'],
      over: ['쉴 박을 침', 'bad'], whiff: ['헛손질', 'bad'], early: ['성급하다', 'bad'],
      phrase: ['마디 완성', 'perfect'], quench: ['담금질 성공', 'perfect'], burst: ['쇠가 깨졌다', 'bad'],
    };
    const m = map[k] || map.whiff;
    const j = this.ui.phaseTag;
    j.textContent = m[0] + (off != null && (k === 'perfect' || k === 'good') ? `  ${off > 0 ? '+' : ''}${off}ms` : '');
    j.className = 'phase-tag judge ' + m[1];
    clearTimeout(this._jt);
    this._jt = setTimeout(() => { j.className = 'phase-tag'; this._phaseTxt = null; }, 500);
  }

  spark() {
    const s = el('i', 'spark');
    s.style.setProperty('--a', (Math.random() * 360) + 'deg');
    s.style.setProperty('--d', (18 + Math.random() * 26) + 'px');
    this.ui.sparks.appendChild(s);
    setTimeout(() => s.remove(), 460);
  }

  /* ---------- 그리기 ---------- */
  draw(t) {
    const s = this.snap;
    this.fitSlots(s.n);

    this.ui.bpm.textContent = `${s.bpm} BPM · LV ${s.level}`;
    const hr = clamp(s.heat / s.need, 0, 1);
    this.ui.heat.style.width = hr * 100 + '%';
    this.ui.heatTag.textContent = s.phase === 'quench' ? '담금질' : `화로 ${s.heat}/${s.need}`;
    this.ui.head.classList.toggle('hot', hr > 0.7);
    /* 화로 불빛이 곧 과열 게이지다 */
    this.ui.fire.style.opacity = (0.35 + hr * 0.65).toFixed(2);
    this.ui.fire.style.filter = `saturate(${1 + hr}) brightness(${0.9 + hr * 0.5})`;
    this.ui.room.className = 'forge-room ' + s.phase + (this.ui.room.classList.contains('surge') ? ' surge' : '');

    if (!this._jt || this.ui.phaseTag.className === 'phase-tag') {
      this.ui.phaseTag.textContent = s.phase === 'call' ? '시범 — 잘 들어라'
        : s.phase === 'echo' ? '복창 — 따라 쳐라'
        : s.phase === 'quench' ? '담금질 — 두 박 뒤' : '채점';
    }

    /* 박자 칸 */
    const cur = Math.floor((t - s.beat0) / s.beatMs);
    const me = s.p.find(x => x.id === this.ctx.youId) || { slots: [], combo: 0 };
    this.slotEls.forEach((b, i) => {
      let cls = 'bslot';
      if (s.pat && s.pat[i]) cls += ' hit';                      /* 시범·채점에서만 보인다 */
      if (s.phase !== 'call' && me.slots[i]) cls += ' m-' + me.slots[i];
      if (i === cur && t >= s.beat0 && t < s.phaseEnd) cls += ' now';
      if (b.className !== cls) b.className = cls;
    });

    /* 시범 중에는 화로가 박마다 불똥을 튀긴다 */
    if (s.phase === 'call' && s.pat) {
      const i = Math.round((t - s.beat0) / s.beatMs);
      if (i >= 0 && i < s.n && s.pat[i] && this.litUntil !== s.phrase * 100 + i) {
        if (Math.abs(t - (s.beat0 + i * s.beatMs)) < 90) {
          this.litUntil = s.phrase * 100 + i;
          for (let k = 0; k < 7; k++) this.spark();
          this.ui.hearth.classList.remove('bang'); void this.ui.hearth.offsetWidth;
          this.ui.hearth.classList.add('bang');
          SFX.hammer();
        }
      }
    }

    s.p.forEach(sp => {
      const u = this.smiths[sp.id]; if (!u) return;
      u.pt.textContent = sp.score;
      u.cmb.textContent = sp.combo > 0 ? `x${sp.combo}` : '—';
      u.root.classList.toggle('hot', sp.combo >= 6);
      /* 칼이 달아오른 정도 = 공용 화로를 따라간다 */
      u.blade.style.background = `linear-gradient(90deg,#5A6165,${hr > .6 ? '#FF7A2A' : hr > .3 ? '#C86A1E' : '#7A8288'})`;
      u.blade.style.boxShadow = hr > .3 ? `0 0 ${Math.round(hr * 14)}px rgba(255,130,40,${(hr * .8).toFixed(2)})` : '';
    });
  }
}

export { ForgeView };
