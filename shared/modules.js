/* ============================================================
 * 모듈(미니게임) 레지스트리 — 메타데이터 + 코어 팩토리
 * 서버와 클라이언트가 같은 정의를 본다.
 * ============================================================ */
import { BeanCore } from './bean-core.js';
import { BombCore } from './bomb-core.js';
import { MoleCore } from './mole-core.js';
import { CubeCore } from './cube-core.js';
import { BeatCore } from './beat-core.js';

export const MODULES = {
  bean: {
    id: 'bean', code: 'M-01', name: '몰래 콩 먹기', en: 'TABLE MANNERS',
    emoji: '🫘', ready: true, duration: 45000,
    tagline: '감독관이 볼 때 멈춰라',
    rules: [
      '<b>콩 집기</b>를 연타해 포크에 콩을 모은다 (최대 5)',
      '<b>먹기</b>로 포크의 콩을 전부 섭취 — 콩 1개당 10점',
      '감독관이 검사하는 순간 <b>동작 중이면 탈락</b>',
      '<b>돌아보는 짧은 모션</b>이 유일한 예고 · 갈수록 짧아진다',
    ],
    create: opts => new BeanCore(opts),
  },
  cube: {
    id: 'cube', code: 'M-02', name: '불량 진단', en: 'DEFECT SCAN',
    emoji: '🧊', ready: true, duration: 75000,
    tagline: '최후의 1인이 남을 때까지',
    rules: [
      '3x3x3 블록이 <b>잠깐</b> 보인다 — 빠진 조각을 기억하라',
      '블록이 사라지면 <b>3층 격자</b>에 빠진 칸을 찍고 제출',
      '매 문항 <b>최하위 1명 탈락</b> — 최후의 1인이 남을 때까지',
      '제출하면 <b>내 오답이 전원에게 공개</b>된다 — 급하면 남을 돕는다',
    ],
    create: opts => new CubeCore(opts),
  },
  bomb: {
    id: 'bomb', code: 'M-03', name: '폭탄 돌리기', en: 'HOT POTATO',
    emoji: '💣', ready: true, duration: 40000,
    tagline: '내 손에서 터지면 끝',
    rules: [
      '장치를 <b>들고 있는 동안에는 점수가 멈춘다</b> — 빨리 넘겨라',
      '전달에는 <b>0.35초</b>가 걸린다 · 그 사이 터지면 <b>보낸 쪽</b>이 폭발',
      '임계 구간에서는 <b>과열</b>돼 전달이 0.8초로 느려진다',
      '생존 1초당 5점 · 전달 15점 · 최후 생존 +120점',
    ],
    create: opts => new BombCore(opts),
  },
  mole: {
    id: 'mole', code: 'M-04', name: '두더지 잡기', en: 'WHACK',
    emoji: '🔨', ready: true, duration: 40000,
    tagline: '가장 빠른 손가락',
    rules: [
      '4명이 <b>같은 패널</b>을 본다 — 먼저 친 사람이 가져간다',
      '정상 밸브 <b>+12</b> · 과압 밸브 <b>+30</b> (짧게 등장)',
      '고전압 셀은 함정 — <b>-25점 + 해머 1초 잠금</b>',
      '빈 칸 헛손질 0.4초 · 타격 후 회수 0.22초 잠금',
    ],
    create: opts => new MoleCore(opts),
  },
  beat: {
    id: 'beat', code: 'M-05', name: '과열 젓가락', en: 'OVERDRIVE',
    emoji: '🥢', ready: true, duration: 40000,
    tagline: '잘 칠수록 빨라진다',
    rules: [
      '노트가 <b>판정선</b>에 닿는 순간 친다 · 쉼표(빈 노트)는 치면 안 된다',
      '정확할수록 <b>콤보</b>가 오르고, 콤보가 점수 배수가 된다 (최대 x5)',
      '정확히 칠 때마다 <b>공용 과열</b>이 찬다 — 꽉 차면 전원 템포 상승',
      '즉 <b>잘할수록 판이 빨라진다</b> · 홈의 「박자 보정」을 먼저 해두면 유리하다',
    ],
    create: opts => new BeatCore(opts),
  },
  balloon: { id:'balloon', code:'M-06', name:'물풍선 피하기', en:'SPLASH', emoji:'🎈', ready:false, tagline:'마지막까지 젖지 않기' },
};

export const READY_MODULES = () => Object.values(MODULES).filter(m => m.ready);
