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

/* ---------- 1-2) 파티 크리터 ----------
 * 콩 시험동 피험자 — 토끼 · 곰 · 여우 세 종. 도안의 그림을 그대로 옮겼다.
 * 펭귄은 피험자가 아니라 진행자(감독관)라 여기 없다 → hostSVG 참조.
 *
 * 식탁 좌·우에 마주 앉으므로 옆을 보는 3/4 자세로 그린다. 기본은 오른쪽을
 * 보는 모습이고 dir='l' 이면 통째로 좌우 반전한다. 번호표만 반전 안에서
 * x=40(정중앙)을 축으로 한 번 더 뒤집는다 — 자리는 그대로면서 글자만 바로 선다.
 *
 * 부위 클래스(.arm-l · .arm-r · .torso · .head)는 마네킨과 같은 이름을 쓴다.
 * 뷰가 매 프레임 이 이름으로 자세를 주므로 이름이 어긋나면 동작이 죽는다.
 *
 * 입체감은 네 겹이다 — 왼쪽 위를 광원으로 삼은 방사 그라디언트, 아래쪽 안쪽
 * 그림자, 오른쪽 가장자리 반사광, 바닥 타원 그림자. 단색으로 두면 접시·통조림과
 * 같은 평면으로 보여 누가 앞이고 누가 뒤인지 읽히지 않는다.
 *
 * 3/4 는 세 가지로 만든다: 이목구비를 보는 쪽으로 몰고, 먼 쪽 눈·귀를 작게 하고,
 * 주둥이를 머리 실루엣 밖으로 내민다. 하나라도 빠지면 정면으로 읽힌다.
 * 주둥이는 머리 "뒤" 에 깐다 — 앞에 얹으면 튀어나온 타원이 따로 떠 보인다.
 */
const INK = '#3A342C';                    /* 공통 외곽선 — 도안의 두꺼운 펜선 */
const CRITTERS = [
  { id: 'fox',    ko: '여우', ear: 'point', snout: 1,
    body: '#EE9E4F', dark: '#B4621C', lite: '#FFC98F', belly: '#FBDCC2', tip: '#4A3527' },
  { id: 'rabbit', ko: '토끼', ear: 'long',  snout: 0,
    body: '#D9DBD8', dark: '#959B97', lite: '#F7F8F6', belly: '#F6C9CC', tip: '#7E837F' },
  { id: 'bear',   ko: '곰',   ear: 'round', snout: 0,
    body: '#8A6A50', dark: '#513A26', lite: '#B08A6A', belly: '#F2C6AE', tip: '#4A3527' },
  { id: 'fox2',   ko: '여우', ear: 'point', snout: 1,
    body: '#F3B978', dark: '#C48434', lite: '#FFDCB2', belly: '#FCE4CE', tip: '#574230' },
  { id: 'rabbit2',ko: '토끼', ear: 'long',  snout: 0,
    body: '#E5D8BE', dark: '#A99672', lite: '#FAF3E4', belly: '#F6C9CC', tip: '#9C8D74' },
  { id: 'bear2',  ko: '곰',   ear: 'round', snout: 0,
    body: '#B79A7A', dark: '#7E6244', lite: '#D8BEA0', belly: '#F5D5BE', tip: '#5A4634' },
];

/* 귀 — 머리 뒤에 먼저 깔린다 (머리 타원이 밑동을 덮어야 붙어 보인다).
   먼 쪽 귀는 작고 뒤로, 가까운 쪽 귀는 크게 — 이것도 3/4 를 만드는 몫이다. */
function critterEars(c) {
  if (c.ear === 'long') return `
    <g stroke="${INK}" stroke-width="2">
      <ellipse cx="31" cy="11" rx="4.4" ry="12.5" fill="${c.dark}" transform="rotate(-13 31 11)"/>
      <ellipse cx="48" cy="6"  rx="5.6" ry="15"   fill="${c.body}" transform="rotate(6 48 6)"/>
      <ellipse cx="48" cy="7"  rx="2.5" ry="9"    fill="${c.belly}" stroke="none" transform="rotate(6 48 7)"/>
    </g>`;
  if (c.ear === 'round') return `
    <g stroke="${INK}" stroke-width="2">
      <circle cx="30" cy="19" r="6.4" fill="${c.dark}"/>
      <circle cx="53" cy="14" r="8"   fill="${c.body}"/>
      <circle cx="53" cy="14" r="3.6" fill="${c.belly}" stroke="none"/>
    </g>`;
  return `
    <g stroke="${INK}" stroke-width="2" stroke-linejoin="round">
      <path d="M29 21 L30 6 L41 13 Z" fill="${c.dark}"/>
      <path d="M56 16 L55 -1 L42 10 Z" fill="${c.body}"/>
      <path d="M55.4 4 L55 -1 L50.6 2.6 Z" fill="${c.tip}" stroke="none"/>
    </g>`;
}

/* 얼굴 — 도안처럼 짧은 선 두 개가 눈이다. 여우만 주둥이 끝에 코가 있다. */
function critterFace(c) {
  return `
    <g stroke="${INK}" stroke-width="2.6" stroke-linecap="round">
      <path d="M39.5 29 h3.4"/>
      <path d="M51 30 h5.2"/>
    </g>
    ${c.snout
      ? `<ellipse cx="63.5" cy="33.5" rx="3.2" ry="2.5" fill="${c.tip}" stroke="${INK}" stroke-width="1.2"/>
         <path d="M60.5 37.6 q2.8 2.4 5.4 .2" stroke="${INK}" stroke-width="1.5" fill="none" stroke-linecap="round"/>`
      : `<path d="M52 37 q3 2.8 6 .2" stroke="${INK}" stroke-width="1.8" fill="none" stroke-linecap="round"/>`}
    <ellipse cx="42" cy="38.5" rx="3.4" ry="2.2" fill="#F09AA2" opacity=".45"/>`;
}

function critterSVG(paintIdx, no = 1, dir = 'r') {
  const c = CRITTERS[paintIdx % CRITTERS.length];
  const paint = PAINTS[paintIdx % PAINTS.length].c;
  const u = 'k' + paintIdx + '_' + no + '_' + Math.floor(Math.random() * 1e6);
  /* 왼쪽 자리는 통째로 뒤집는다. x=40 을 축으로 잡아 좌석 중심이 흔들리지 않는다. */
  const flip = dir === 'l' ? ' transform="translate(80,0) scale(-1,1)"' : '';

  return `
  <svg viewBox="0 0 80 104" style="width:100%;height:100%;overflow:visible">
    <defs>
      <radialGradient id="b${u}" cx="32%" cy="22%" r="82%">
        <stop offset="0" stop-color="${c.lite}"/>
        <stop offset=".56" stop-color="${c.body}"/>
        <stop offset="1" stop-color="${c.dark}"/>
      </radialGradient>
      <radialGradient id="h${u}" cx="30%" cy="20%" r="80%">
        <stop offset="0" stop-color="${c.lite}"/>
        <stop offset=".52" stop-color="${c.body}"/>
        <stop offset="1" stop-color="${c.dark}"/>
      </radialGradient>
      <linearGradient id="s${u}" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stop-color="#000" stop-opacity="0"/>
        <stop offset="1" stop-color="#000" stop-opacity=".34"/>
      </linearGradient>
    </defs>

    <ellipse cx="40" cy="99.5" rx="21" ry="4.2" fill="rgba(0,0,0,.5)"/>

    <g class="dir"${flip}>
      <g class="limb arm-l">
        <ellipse cx="24" cy="71" rx="5" ry="10" fill="${c.dark}"
          stroke="${INK}" stroke-width="2" transform="rotate(14 24 71)"/>
      </g>

      <g class="torso">
        <g stroke="${INK}" stroke-width="2">
          <ellipse cx="32" cy="93" rx="5.6" ry="6.4" fill="${c.dark}"/>
          <ellipse cx="48" cy="94" rx="6"   ry="6.6" fill="${c.body}"/>
        </g>
        <path d="M40 48 c13.5 0 21.5 12 21.5 25.5 c0 13 -9.2 21.5 -21.5 21.5
                 c-12.3 0 -21.5 -8.5 -21.5 -21.5 c0 -13.5 8 -25.5 21.5 -25.5 z"
          fill="url(#b${u})" stroke="${INK}" stroke-width="2.2"/>
        <ellipse cx="45" cy="73" rx="8.6" ry="12" fill="${c.belly}" opacity=".92"
          stroke="${INK}" stroke-width="1.5"/>
        <path d="M18.5 74 c0 13 9.2 21.5 21.5 21.5 c12.3 0 21.5 -8.5 21.5 -21.5
                 c0 14 -9 22 -21.5 22 c-12.5 0 -21.5 -8 -21.5 -22 z" fill="url(#s${u})" stroke="none"/>
        <path d="M28 49 q12 7.5 24 0 l2.2 6 q-14.2 8.4 -28.4 0 z" fill="${paint}"
          stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
        <g class="badge"${flip}>
          <rect x="31" y="80" width="18" height="10.5" rx="3" fill="#14160F" opacity=".82"
            stroke="${INK}" stroke-width="1.2"/>
          <text x="40" y="88" text-anchor="middle" font-family="'Share Tech Mono',monospace"
            font-size="8" fill="${paint}">${pad2(no)}</text>
        </g>
      </g>

      <g class="head">
        ${critterEars(c)}
        <ellipse cx="57" cy="34" rx="9.6" ry="7.8" fill="${c.body}" stroke="${INK}" stroke-width="2"/>
        <ellipse cx="44" cy="30" rx="19" ry="17.6" fill="url(#h${u})" stroke="${INK}" stroke-width="2.2"/>
        <path d="M25 30 a19 17.6 0 0 1 14 -17 a24 20 0 0 0 0 34 a19 17.6 0 0 1 -14 -17 z"
          fill="#000" opacity=".16" stroke="none"/>
        ${critterFace(c)}
      </g>

      <g class="limb arm-r">
        <ellipse cx="57" cy="71" rx="5.4" ry="11" fill="${c.body}"
          stroke="${INK}" stroke-width="2" transform="rotate(-10 57 71)"/>
        <ellipse cx="56" cy="66" rx="2.4" ry="4.4" fill="${c.lite}" opacity=".5" stroke="none"/>
      </g>
    </g>
  </svg>`;
}

/* ---------- 1-3) 진행자 펭귄 ----------
 * 도안의 펭퀸/펭킹. 피험자가 아니라 시험을 진행하는 감독관이다.
 * 관측창 안에서 등 → 옆 → 정면으로 돌아보는 것이 이 게임의 유일한 예고라,
 * 마네킨과 같은 .head-front / .head-back 두 겹과 .optic(검사 중 붉게)을 갖춘다.
 * 정면상이라 좌우 대칭으로 그린다 — poseOverseer 가 scaleX 로 납작하게 눌러 돌린다.
 */
const HOSTS = [
  { id: 'peng', ko: '펭퀸', body: '#2F4E6C', dark: '#152738', lite: '#5183AB',
    belly: '#F5F2E9', beak: '#F2A03C', hat: '#9B93E0', band: '#E88FA0' },
  { id: 'king', ko: '펭킹', body: '#1F5B5E', dark: '#0C2F32', lite: '#38878B',
    belly: '#F5F2E9', beak: '#F2A03C', hat: '#7E8AD8', band: '#5E56A8' },
];

function hostSVG(idx = 0) {
  const c = HOSTS[idx % HOSTS.length];
  const u = 'p' + idx + '_' + Math.floor(Math.random() * 1e6);
  return `
  <svg viewBox="0 0 80 104" style="width:100%;height:100%;overflow:visible">
    <defs>
      <radialGradient id="pb${u}" cx="34%" cy="22%" r="80%">
        <stop offset="0" stop-color="${c.lite}"/>
        <stop offset=".55" stop-color="${c.body}"/>
        <stop offset="1" stop-color="${c.dark}"/>
      </radialGradient>
    </defs>
    <ellipse cx="40" cy="99.5" rx="20" ry="4" fill="rgba(0,0,0,.5)"/>

    <g class="limb arm-l">
      <path d="M22 58 q-6 12 -2 24 q5 -4 7 -14 z" fill="${c.dark}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
    </g>
    <g class="limb arm-r">
      <path d="M58 58 q6 12 2 24 q-5 -4 -7 -14 z" fill="${c.dark}" stroke="${INK}" stroke-width="2" stroke-linejoin="round"/>
    </g>

    <g class="torso">
      <g stroke="${INK}" stroke-width="1.8" stroke-linejoin="round">
        <path d="M32 90 l-8 7 h13 z" fill="${c.beak}"/>
        <path d="M48 90 l8 7 h-13 z" fill="${c.beak}"/>
      </g>
      <path d="M40 46 c14 0 22 12 22 26 c0 13 -9.6 22 -22 22 c-12.4 0 -22 -9 -22 -22
               c0 -14 8 -26 22 -26 z" fill="url(#pb${u})" stroke="${INK}" stroke-width="2.2"/>
      <g class="side-front">
        <ellipse cx="40" cy="74" rx="14" ry="17.5" fill="${c.belly}" stroke="${INK}" stroke-width="1.5"/>
      </g>
      <g class="side-back">
        <path d="M40 52 v40" stroke="${c.dark}" stroke-width="2.4" opacity=".7" stroke-linecap="round"/>
      </g>
    </g>

    <g class="head">
      <g stroke="${INK}" stroke-width="2" stroke-linejoin="round">
        <path d="M40 -5 L51 14 L29 14 Z" fill="${c.hat}"/>
        <rect x="28" y="11.5" width="24" height="4" rx="2" fill="${c.band}"/>
        <circle cx="40" cy="-6" r="3.2" fill="${c.band}"/>
      </g>
      <ellipse cx="40" cy="30" rx="19.5" ry="18" fill="url(#pb${u})" stroke="${INK}" stroke-width="2.2"/>
      <g class="head-front">
        <ellipse cx="40" cy="33" rx="13.5" ry="12.5" fill="${c.belly}" stroke="${INK}" stroke-width="1.5"/>
        <g stroke="${INK}" stroke-width="1.8">
          <circle cx="33" cy="29" r="6"   fill="#FBFBF8"/>
          <circle cx="47" cy="29" r="6"   fill="#FBFBF8"/>
        </g>
        <circle class="optic" cx="33.6" cy="29.4" r="3.8" fill="#2B2B33"/>
        <circle class="optic" cx="46.4" cy="29.4" r="3.8" fill="#2B2B33"/>
        <circle cx="32.2" cy="28" r="1.3" fill="#fff"/>
        <circle cx="45"   cy="28" r="1.3" fill="#fff"/>
        <ellipse cx="26" cy="38" rx="3.6" ry="2.4" fill="#F09AA2" opacity=".8"/>
        <ellipse cx="54" cy="38" rx="3.6" ry="2.4" fill="#F09AA2" opacity=".8"/>
        <path d="M40 34 l5 5 h-10 z" fill="${c.beak}" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
      </g>
      <g class="head-back">
        <ellipse cx="40" cy="30" rx="19.5" ry="18" fill="${c.dark}" stroke="${INK}" stroke-width="2.2"/>
        <path d="M40 14 a19.5 18 0 0 1 17 12" stroke="${c.lite}" stroke-width="2.4" fill="none"
          opacity=".45" stroke-linecap="round"/>
      </g>
    </g>
  </svg>`;
}

function paintCritter(host, paintIdx, no, dir) {
  host.innerHTML = critterSVG(paintIdx, no, dir);
  return host;
}
function paintHost(host, idx) {
  host.innerHTML = hostSVG(idx);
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
  PAINTS, mnqSVG, paintMnq, CRITTERS, critterSVG, paintCritter, HOSTS, hostSVG, paintHost, SFX,
};
