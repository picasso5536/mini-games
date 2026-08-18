/* ============================================================
 * 모듈(미니게임) 레지스트리 — 메타데이터 + 코어 팩토리
 * 서버와 클라이언트가 같은 정의를 본다.
 * ============================================================ */
import { BeanCore } from './bean-core.js';
import { BombCore } from './bomb-core.js';
import { MoleCore } from './mole-core.js';
import { CubeCore } from './cube-core.js';
import { ForgeCore } from './forge-core.js';

export const MODULES = {
  bean: {
    /* id 는 'bean' 그대로다 — 서버·프로토콜·저장된 시퀀스가 이 문자열을 쓴다.
       바뀐 것은 표기(콩 → 열매)와 그림뿐이다. */
    id: 'bean', code: 'M-01', name: '몰래 열매 먹기', en: 'TABLE MANNERS',
    emoji: '🍒', ready: true, duration: 45000,
    tagline: '진행자가 볼 때 멈춰라',
    rules: [
      '<b>열매 집기</b>를 연타해 포크에 열매를 모은다 (최대 5)',
      '<b>먹기</b>로 포크의 열매를 전부 섭취 — 열매 1개당 10점',
      '진행자가 돌아보는 순간 <b>동작 중이면 탈락</b>',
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
  forge: {
    id: 'forge', code: 'M-05', name: '대장간 망치질', en: 'FORGE',
    emoji: '🔨', ready: true, duration: 45000,
    tagline: '장인을 따라 쳐라',
    rules: [
      '화로가 한 마디를 <b>쳐 보인다</b> — 잘 듣고 외운다',
      '<b>복창</b> 구간에 같은 박자로 따라 친다 (쉴 박은 쉰다)',
      '정확히 칠수록 화로가 달아오른다 — 꽉 차면 <b>담금질</b>이 열린다',
      '담금질을 놓치면 쇠가 깨진다 · 성공하든 실패하든 템포는 오른다',
    ],
    create: opts => new ForgeCore(opts),
  },
  balloon: { id:'balloon', code:'M-06', name:'물풍선 피하기', en:'SPLASH', emoji:'🎈', ready:false, tagline:'마지막까지 젖지 않기' },
};

export const READY_MODULES = () => Object.values(MODULES).filter(m => m.ready);
