/* ============================================================
 * KONG//PARTY — 콩 시험동  (클라이언트 v0.6 · 실서버 멀티 + 지연 보정)
 *
 *  0) util     - 헬퍼 (clamp·pad2 는 shared 코어와 같은 것을 쓴다)
 *  1) subject  - 마네킨 피험자 SVG / 도색 팔레트
 *  2) sfx      - 기계식 효과음
 * ============================================================ */
import { clamp, pad2 } from '../shared/core-util.js';

/* ---------- 0) util ---------- */
const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const rnd = (a, b) => a + Math.random() * (b - a);
const rndInt = (a, b) => Math.floor(rnd(a, b + 1));
const pick = a => a[Math.floor(Math.random() * a.length)];
const nowMs = () => performance.now();
const wait = ms => new Promise(r => setTimeout(r, ms));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const el = (tag, cls, html) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) n.innerHTML = html;
  return n;
};
const show = id => {
  $$('.screen').forEach(s => s.classList.remove('active'));
  $('#' + id).classList.add('active');
};
const vibrate = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} };

/* ---------- 1) 마네킨 피험자 ---------- */
const PAINTS = [
  { id: 0, c: '#FFB020', name: 'AMBER' },
  { id: 1, c: '#6FA8D6', name: 'STEEL' },
  { id: 2, c: '#E0563F', name: 'RUST'  },
  { id: 3, c: '#9BD152', name: 'ACID'  },
  { id: 4, c: '#A98BE0', name: 'VIOLET'},
  { id: 5, c: '#D9D9D2', name: 'BONE'  },
];

/* 무표정 실험체 마네킨. 앞면엔 광학 센서, 뒷면엔 이음선과 케이블. */
function mnqSVG(paintIdx, no = 1) {
  const p = PAINTS[paintIdx % PAINTS.length].c;
  const uid = 'g' + paintIdx + '_' + no + '_' + Math.floor(Math.random() * 1e6);
  return `
  <svg viewBox="0 0 80 104" style="width:100%;height:100%;overflow:visible">
    <defs>
      <linearGradient id="${uid}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#A7ADB1"/><stop offset=".55" stop-color="#787F84"/><stop offset="1" stop-color="#4E5559"/>
      </linearGradient>
    </defs>
    <ellipse cx="40" cy="99" rx="24" ry="4" fill="rgba(0,0,0,.55)"/>

    <g class="limb arm-l">
      <rect x="9" y="58" width="10" height="30" rx="5" fill="url(#${uid})" stroke="#2B3033" stroke-width="1.5"/>
      <circle cx="14" cy="60" r="4" fill="#5A6165" stroke="#2B3033" stroke-width="1.5"/>
    </g>
    <g class="limb arm-r">
      <rect x="61" y="58" width="10" height="30" rx="5" fill="url(#${uid})" stroke="#2B3033" stroke-width="1.5"/>
      <circle cx="66" cy="60" r="4" fill="#5A6165" stroke="#2B3033" stroke-width="1.5"/>
    </g>

    <g class="torso">
      <path d="M20 96 v-26 q0-16 20-16 q20 0 20 16 v26 z" fill="url(#${uid})" stroke="#2B3033" stroke-width="2"/>
      <path d="M40 56 v40" stroke="#3A4145" stroke-width="1.4" opacity=".8"/>
      <rect x="20" y="62" width="40" height="4" fill="${p}" opacity=".9"/>
      <rect x="29" y="72" width="22" height="13" rx="2" fill="#0D1011" stroke="#3A4145" stroke-width="1"/>
      <text x="40" y="82" text-anchor="middle" font-family="'Share Tech Mono',monospace" font-size="10" fill="${p}">${pad2(no)}</text>
    </g>

    <rect x="35" y="44" width="10" height="12" rx="3" fill="#5A6165" stroke="#2B3033" stroke-width="1.5"/>

    <g class="head">
      <ellipse cx="40" cy="28" rx="17" ry="19" fill="url(#${uid})" stroke="#2B3033" stroke-width="2"/>
      <g class="head-front">
        <circle cx="40" cy="27" r="7.5" fill="#0D1011" stroke="#3A4145" stroke-width="1.5"/>
        <circle class="optic" cx="40" cy="27" r="4" fill="${p}"/>
        <rect x="32" y="39" width="16" height="3" rx="1.5" fill="#0D1011" opacity=".85"/>
      </g>
      <g class="head-back">
        <ellipse cx="40" cy="28" rx="17" ry="19" fill="#6B7276" stroke="#2B3033" stroke-width="2"/>
        <path d="M40 10 v36" stroke="#3A4145" stroke-width="1.6"/>
        <path d="M40 44 q6 8 2 14" stroke="#3A4145" stroke-width="2.4" fill="none" stroke-linecap="round"/>
        <circle cx="40" cy="28" r="4" fill="#4E5559" stroke="#2B3033" stroke-width="1.2"/>
      </g>
    </g>
  </svg>`;
}

function paintMnq(host, paintIdx, no) {
  host.innerHTML = mnqSVG(paintIdx, no);
  return host;
}

/* ---------- 2) 기계식 효과음 ---------- */
const SFX = {
  on: true, ctx: null, noiseBuf: null,
  init() {
    if (this.ctx) return;
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    const len = this.ctx.sampleRate * 0.4;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  },
  tone(freq, dur = .08, type = 'square', vol = .12, slideTo) {
    if (!this.on) return; this.init(); if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(.0008, t + dur);
    o.connect(g); g.connect(this.ctx.destination);
    o.start(t); o.stop(t + dur + .02);
  },
  noise(dur = .06, vol = .1, hp = 900) {
    if (!this.on) return; this.init(); if (!this.ctx || !this.noiseBuf) return;
    const t = this.ctx.currentTime;
    const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = this.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = hp;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(.0008, t + dur);
    s.connect(f); f.connect(g); g.connect(this.ctx.destination);
    s.start(t); s.stop(t + dur);
  },
  clack() { this.tone(110, .05, 'square', .1); this.noise(.045, .07, 1800); },
  beep()  { this.tone(1180, .05, 'square', .05); },
  servo() { this.tone(300, .16, 'sawtooth', .07, 140); },
  fork()  { this.tone(880, .04, 'square', .06); this.noise(.03, .05, 2600); },
  intake(){ this.tone(240, .16, 'sawtooth', .12, 480); },
  scan()  { this.tone(160, .22, 'sawtooth', .12, 90); this.noise(.12, .06, 500); },
  alarm() { this.tone(620, .12, 'square', .12); setTimeout(() => this.tone(420, .18, 'square', .12), 120); },
  fail()  { this.tone(180, .3, 'sawtooth', .14, 70); this.noise(.25, .07, 300); },
  done()  { [330, 440, 660].forEach((f, i) => setTimeout(() => this.tone(f, .14, 'square', .09), i * 120)); },
  /* M-05 대장간 — 망치가 쇠를 때리는 소리(둔탁한 저음 + 금속 잔향) */
  hammer(){ this.tone(96, .07, 'square', .16, 58); this.noise(.05, .10, 700); },
  anvil(hard){ this.tone(hard ? 1560 : 1120, .10, 'square', hard ? .07 : .05, hard ? 900 : 760); this.noise(.03, .04, 3000); },
  quench(){ this.noise(.42, .13, 1400); this.tone(320, .3, 'sine', .06, 90); },
};

export {
  $, $$, rnd, rndInt, pick, clamp, nowMs, wait, esc, el, show, vibrate, pad2,
  PAINTS, mnqSVG, paintMnq, SFX,
};
