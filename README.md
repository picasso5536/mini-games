# KONG//PARTY — 콩 시험동

모바일 웹 기반 미니게임 파티 게임. 4명이 미니게임 모듈 3개를 통과하고 **합산 점수로 순위**를 매긴다.
현재 **M-01 「몰래 콩 먹기」**, **M-03 「폭탄 돌리기」**, **M-04 「두더지 잡기」** 세 모듈이 가동 중이고,
**v0.5부터 실서버 멀티(권위 서버)** 로 동작한다. 서버 없이 봇과 하는 **연습 모드**도 그대로 남아 있다.

**v0.2 — UI 전면 재작성 (Steam 「머신 파티」 참고)**
스팀 *Machine Party*(벅샷 룰렛 개발자 신작)의 산업 설비 무드를 참고해
밝은 캐주얼 톤 → **다크 인더스트리얼**로 전면 교체했다. 공포·고어 연출은 제외.

- 먹색 패널 + 앰버 액센트, CRT 스캔라인/노이즈 오버레이, 나사 박힌 금속 패널, 물리 버튼
- 한글 고정폭 타이포(Nanum Gothic Coding) + 세븐세그/도트매트릭스 표시
- 캐릭터: 번호판 달린 **실험체 마네킨**(앞면 광학 센서 / 뒷면 이음선·케이블)
- 용어: 술래 → **감독관(OVERSEER)**, 플레이어 → **피험자(SUBJECT)**, 라운드 → **시험(TRIAL)**, 미니게임 → **모듈**
- 화면 흐름: 부팅 시퀀스 → 피험자 등록 → 로비(방 코드·베이 4칸·준비 LED·시퀀스 편성) → 브리핑 → 역할 배정 → 시험 → 평가 리포트

---

## 1. 실행

```bash
npm install                    # 클라이언트 빌드 도구 (Vite)
cd server && npm install && cd ..   # 서버 런타임 (ws)

npm run dev                    # ① 개발 — Vite 개발 서버(HMR) http://localhost:5173
npm run build                  # ② 빌드 — dist/index.html 단일 파일 생성
npm run server                 # ③ 멀티 서버 — dist/ 를 서빙 + WebSocket  http://localhost:8787
npm start                      #    build + server 한 번에
```

- **연습 모드(봇)** 만 볼 거면 `npm run dev` 로 띄우고 홈에서 "연습 모드 (봇)" 를 고른다.
  빌드한 `dist/index.html` 은 파일로 열어도(`file://`) 그대로 돌아간다.
- **멀티**는 `npm start` 로 띄운 뒤 **방 개설 → 방 코드(6자리) 전달 → 상대가 코드로 입장** 순서다.
  같은 와이파이면 폰에서 `http://<PC-IP>:8787` 로 접속한다.
  빈 자리는 봇이 채우고, 접속이 끊기면 봇이 이어받는다(20초 유예, 90초 안에 복귀 가능).

`dist/index.html` 은 **JS·CSS 가 전부 인라인된 단일 파일**이다. 외부 의존성은 Google Fonts 뿐이고,
폰트를 못 받아도 시스템 폰트로 폴백된다. 그대로 Capacitor 의 `webDir` 로 쓴다.

> **주의 — 메신저/앱 내장 미리보기에서는 실행되지 않을 수 있다.**
> 일부 인앱 뷰어는 iframe 샌드박스로 자바스크립트를 막는다. 그 경우 부팅 화면에서
> 멈춘 것처럼 보이며, `[ ERR ] 스크립트 실행이 차단됨` 안내가 뜬다.
> 파일을 저장한 뒤 **사파리 / 크롬에서 직접 열면** 정상 동작한다.

### 모바일 앱에서는 서버 주소를 지정해야 한다

Capacitor 로 감싸면 앱은 자기 자신이 `localhost` 라 "같은 호스트에 접속" 자동 판별이 통하지 않는다.
빌드할 때 주소를 박아 넣는다.

```bash
VITE_SERVER_URL=wss://kong.example.com npm run build
```

지정하지 않으면 지금처럼 페이지를 서빙한 호스트로 접속한다(웹 배포용 기본값).

## 2. 폴더 구조

```
├── index.html           ★ Vite 진입 HTML (화면 마크업)
├── vite.config.js       단일 파일(dist/index.html) 로 묶는 설정
├── package.json         빌드 도구 · 스크립트
├── shared/              ★ 규칙은 여기 한 벌만 존재 (서버 = 클라이언트, ESM)
│   ├── protocol.js      와이어 프로토콜 버전 + 호환 판정
│   ├── core-util.js     시드 RNG · GameCore 공통 뼈대 · MAX_REWIND
│   ├── bean-core.js     M-01 규칙 (+ 밸런스 상수 export)
│   ├── bomb-core.js     M-03 규칙
│   ├── mole-core.js     M-04 규칙
│   └── modules.js       모듈 레지스트리(메타 + 코어 팩토리)
├── server/              ★ 권위 서버 (ESM)
│   ├── server.js        정적 서빙(dist/) + WebSocket 엔트리 · 왕복 시간 측정
│   ├── room.js          방 · 라운드 오케스트레이션 · 30Hz 시뮬레이션
│   ├── protocol.md      메시지 스펙
│   └── package.json     런타임 의존성(ws) — 배포 이미지는 이것만 설치한다
├── src/                 ★ 클라이언트 (그리기 전담)
│   ├── main.js          진입점 (style.css → app.js)
│   ├── style.css        디자인 토큰 + 전체 스타일
│   ├── core.js          유틸 · 마네킨 SVG · 기계식 효과음
│   ├── net.js           SocketNet(실서버) · LocalRoom(연습 모드)
│   ├── view-bean.js     M-01 뷰 (스냅샷 → DOM) · ViewBase
│   ├── view-bomb.js     M-03 뷰
│   ├── view-mole.js     M-04 뷰
│   └── app.js           화면 흐름 · 서버 메시지 처리 · VIEWS 레지스트리
├── android/             ★ Capacitor 네이티브 프로젝트 (세로 고정 · 다크 배경)
├── capacitor.config.json
├── .env.example         앱 빌드용 VITE_SERVER_URL 견본
├── dist/                빌드 산출물 (git 에 넣지 않는다)
├── template.v1.html     v0.1 밝은 캐주얼 톤 원본 (참고 보관)
├── Dockerfile           빌드 + 실행 2단계 컨테이너
└── test-*.mjs           Playwright 테스트
```

**규칙을 고칠 때는 `shared/` 만 고치면 서버와 클라이언트에 동시에 반영된다.**
뷰가 규칙 상수를 쓸 때도 값을 베끼지 말고 코어에서 가져온다 —
예: `import { HAZ_LOCK } from '../shared/mole-core.js'`.

## 3. M-01 「몰래 콩 먹기」 규칙

| 항목 | 값 |
|---|---|
| 인원 | **4명 전원 피험자** (감독관은 NPC) |
| 라운드 시간 | 45초 |
| 콩 집기 탭 | 포크에 콩 1개 (0.15초 동작, 최대 5개) |
| 먹기 탭 | 포크의 콩을 **전부 한 번에** 섭취 (0.24초 + 콩당 0.08초 · 5개면 0.64초) |
| 콩 1개 | 10점 |
| 적발 | 그 자리에서 **탈락** (이후 득점 없음) |
| 생존 보너스 | 40점 |

**감독관은 플레이어가 아니다.** 사람끼리 술래를 정하지 않으므로 "누가 술래냐"로
유불리가 갈리지 않고, 네 명이 같은 조건에서 같은 식탁의 콩을 먹는다.

**예고는 감독관이 돌아보는 짧은 모션 하나뿐이다.** 화면에 구호 문구는 띄우지 않는다.
상단 관측창의 감독관이 등 → 옆 → 정면으로 훑고 돌아보며, 그 아래 띠가 남은 시간만큼 줄어든다.
소리(서보음)와 진동이 모션을 거든다.

**검사는 무작위이고, 시간이 지날수록 조여든다.** 등 돌린 시간은 짧아지고,
예고 모션도 짧아지고, 감시는 길어진다. 실측(`node sim-bean.mjs`, 60판 평균):

| 구간 | 등 돌린 시간 | 예고 모션 | 감시 지속 |
|---|---|---|---|
| 초반 | 1287ms | 479ms | 1234ms |
| 중반 | 1077ms | 378ms | 1410ms |
| 후반 | 848ms | **275ms** | 1612ms |

- 라운드당 검사 **16.0회**, 적발 **0.98명 / 4명**, 전원 탈락은 없다.
- 피험자 1인 평균 **246점**(섭취 21.6개).
- 후반 등 돌린 시간(848ms)이 포크 5개 먹기(640ms)와 거의 같다 —
  막판에 가득 채워 먹는 것은 한 박자만 늦어도 걸리는 도박이 된다.
- 핵심 트레이드오프는 그대로다 — 포크에 많이 모아 한 번에 먹으면 고득점이지만
  먹는 동작이 최대 1.08초라 어떤 예고보다도 길다. 조금씩 자주 먹으면 안전하지만 느리다.

**네 사람의 동작이 항상 같은 화면에 보인다.** 좌석마다 포크 게이지·점수·MOTION LED가
실시간으로 뜨고, 집기/먹기 팔 동작이 서버 판정 구간과 정확히 겹치게 그려진다.
감시 중에는 화면 테두리 경보가 켜진다.

## 3-2. M-03 「폭탄 돌리기」 규칙

| 항목 | 값 |
|---|---|
| 인원 | 4명 전원 참가 |
| 라운드 시간 | 40초 |
| 퓨즈 | 장전마다 무작위 6~14초 |
| 전달 | 다른 피험자 카드를 탭 → **0.35초 뒤** 이동 (과열 시 0.8초) |
| 수령 잠금 | 남은 퓨즈 × 0.35 (최대 0.7초, 최소 0.14초) |
| 점수 | 생존 1초당 5점(**보유 중에는 정지**) · 전달 15점 · 최후 생존 +120점 |
| 폭발 | 보유자 탈락 → 1.4초 뒤 생존자 중 무작위로 재장전 |

**v0.4 밸런스 — "끝까지 들고 있다가 임계에서 던지기" 지배 전략 제거**

초기 버전에는 명백한 필승 전략이 있었다. 보유 중에도 생존 점수가 똑같이 쌓이고,
전달은 즉시 성공하며, 받는 사람은 0.7초 고정 잠금 때문에 반격이 불가능했다.
즉 *끝까지 들고 있다가 임계에서 던지면* 점수도 챙기고 상대도 확실히 죽었다. 네 가지로 막았다.

1. **보유 중에는 생존 점수가 오르지 않는다** — 들고 있는 시간 자체가 비용이 된다
2. **전달에 0.35초가 걸린다** — 그 사이 퓨즈가 끝나면 **보낸 쪽**이 폭발한다
3. **임계(30% 미만)에서는 과열되어 전달이 0.8초로 느려진다** — 막판 던지기는 도박이 된다
4. **수령 잠금이 남은 퓨즈에 비례**한다 — 임계에서 받으면 잠금이 0.2초라 되던질 창이 열린다
5. 임계 구간에서는 퓨즈 게이지가 흔들려 정확한 초읽기를 막는다

검증 (`node sim-bomb.mjs`, 각 12판):

| 전략 | 1위 | 평균 순위 | 평균 점수 | 폭발 |
|---|---|---|---|---|
| A. 퓨즈 6%까지 들고 있다 던지기 | 0회 | 4.00 | 7점 | 12회 |
| B. 잠금 풀리는 대로 즉시 전달 | 5회 | 2.17 | 109점 | 3회 |

- 안전하게 넘길 수 있는 구간은 대략 퓨즈 15% 이상이고, 그 아래는 핸드오프 시간과의 도박이 된다.
- 봇도 같은 규칙을 따른다(보유는 손해이므로 잠금이 풀리는 대로 던진다).

## 3-3. M-04 「두더지 잡기」 규칙

| 항목 | 값 |
|---|---|
| 인원 | 4명이 **같은 3x3 패널**을 공유 (선착순) |
| 라운드 시간 | 40초 |
| 정상 밸브 ✛ | +12점 (수명 1.7~2.1초) |
| 과압 밸브 ✦ | +30점 (수명 0.75~1.0초, 등장 10%) |
| 고전압 ⚡ | **-25점 + 해머 1초 잠금** (등장 22%) |
| 헛손질 | 빈 칸 타격 시 해머 0.4초 잠금 |
| 타격 후 회수 | 0.22초 + **연속 독식 시 최대 +0.44초 (해머 과열)** |

- 먼저 친 사람이 가져가고, 누가 쳤는지 셀에 그 사람의 도색 색과 번호로 표시된다.
- 연속으로 독식하면 회수 시간이 늘어나는 따라잡기 장치가 있어 한 명이 전부 쓸어담기 어렵다.
- 봇 반응 속도는 0.3~0.96초(실력에 따라)로 사람 손가락과 비슷한 범위에 맞췄다.
- 자동 테스트(사람 반응 0.3~0.42초 가정) 기준 점수 분포: **24~290점**.

## 4. 새 미니게임 추가하는 법

규칙(코어)과 그리기(뷰)가 나뉘어 있다. **코어는 서버와 클라이언트가 같은 파일을 쓰므로
DOM·사운드·전역 상태를 건드리면 안 된다.**

### ① 규칙 코어 — `shared/mygame-core.js`

`GameCore` 를 상속해 아래를 구현한다. 모든 메서드가 시각 `t` 를 인자로 받는다 —
코어 안에서 `Date.now()` 를 부르면 지연 보정과 시드 재현이 깨진다.

```js
class MyCore extends GameCore {
  constructor(opts) { super(opts); /* opts: {players, seed, startAt, duration} */ }
  roleInfo()  { return { kind: 'mygame' }; }              // 개시 오버레이 문구 분기
  applyAction(pid, type, payload, t, atRaw) {             // 입력
    const at = this.at(t, atRaw);                         // 되감을 시각 (상한 250ms)
    ...
    this.emit('hit', { p: pid, pts: 10 });                // 이벤트는 연출·로그용
  }
  step(t)     { ... if (this.timeLeft(t) <= 0) this.finish(); }      // 30Hz
  over()      { return this.ended; }
  snapshot(t) { return { g: 'mygame', p: this.players.map(p => ({ id: p.id, score: p.score })) }; }
  results()   { return this.players.map(p => ({ playerId: p.id, score: p.score, detail: '...' })); }
}
```

봇 입력도 `step()` 안에서 **같은 `applyAction`** 을 태운다(`applyAction(id, ..., t, t)`).
사람과 봇이 다른 경로를 타는 순간 규칙이 갈라진다.

### ② 레지스트리 — `shared/modules.js`

```js
mygame: {
  id: 'mygame', code: 'M-07', name: '내 게임', en: 'MY MODULE',
  emoji: '🎯', ready: true, duration: 40000,
  tagline: '한 줄 설명',
  rules: ['규칙 1', '규칙 2'],          // 브리핑 화면에 그대로 출력 (<b> 허용)
  create: opts => new MyCore(opts),
},
```

등록만 하면 로비 카드 · 시퀀스 편성 · 라운드 진행 · 점수 합산이 자동으로 붙는다.
`ready: false` 로 두면 로비에 "설치 예정" 으로만 뜬다.

### ③ 뷰 — `src/view-mygame.js`

`ViewBase` 를 상속해 **스냅샷을 그리기만** 한다. 판정은 넣지 않는다.

```js
class MyView extends ViewBase {
  build()    { /* ctx.root 안에 DOM 구성 — mount 시 1회 */ }
  draw(t)    { /* this.snap 을 화면에 반영 — 매 프레임 */ }
  onEvent(e) { /* 이벤트 연출 · SFX · this.ctx.log(...) */ }
}
```

`ctx` 로 들어오는 것:
`root · players · byId · youId · role · serverNow() · input(it, payload) · log(msg)`.
`ViewBase` 는 `view-bean.js` 에서 import 하고, 규칙 상수는 값을 베끼지 말고
`import { HAZ_LOCK } from '../shared/mole-core.js'` 처럼 코어에서 가져온다.

### ④ 뷰 레지스트리 — `src/app.js`

```js
const VIEWS = { bean: BeanView, bomb: BombView, mole: MoleView, mygame: MyView };
```

빌드 목록 관리는 없다 — Vite 가 `src/main.js` 에서 import 를 따라가며 알아서 묶는다.

## 5. 멀티플레이 구조 (v0.6 · 서버 권위)

```
   [클라 A] ─┐                     ┌─ 30Hz step()  ← shared/*-core.js (규칙)
   [클라 B] ─┼─ WebSocket ─▶ Room ─┤  15Hz snapshot ─▶ 전원 브로드캐스트
   [클라 C] ─┘                     └─ 봇 입력도 여기서 생성
```

- **판정은 전부 서버**가 한다. 클라이언트는 스냅샷을 그리고 입력을 보낼 뿐이라,
  클라이언트를 뜯어고쳐도 점수·탈락·퓨즈를 바꿀 수 없다.
- **규칙 코드는 한 벌**(`shared/*-core.js`)이다. 서버는 `require`, 클라이언트는 인라인으로 같은 파일을 쓴다.
  연습 모드(`LocalRoom`)도 같은 코어를 브라우저에서 돌린다 — 규칙이 갈라질 여지가 없다.
- **시계**: 모든 시각은 서버 `Date.now()` 기준. 클라이언트는 `ping/pong` 왕복으로 오프셋을 추정해
  퓨즈 게이지·구호 진행처럼 부드러워야 하는 것만 자기 프레임에서 보간한다.
- **방**: 6자리 코드로 개설/입장, 정원 4명, 빈 자리는 개시 시점에 봇으로 채운다.
- **이탈**: 끊기면 즉시 `LOST` 표시 → 20초 뒤 봇이 승계 → 90초 안에 토큰으로 복귀 가능.
  클라이언트는 `closed` 이벤트와 **앱 복귀(`visibilitychange`)** 양쪽에서 복귀를 시도한다 —
  앱이 백그라운드에서 얼어붙은 채 죽으면 `closed` 가 오지 않기 때문이다.
  복귀 토큰은 앱이 완전히 종료됐다 다시 떠도 살아남도록 `localStorage` 에 둔다.
  **로비에서 끊긴 경우**는 서버가 자리를 즉시 비우므로 복귀할 자리가 없다 —
  이때는 저장해 둔 방 코드로 재입장한다(앱에서 흔한 흐름이다: 방 만들고 코드를 보내러 나갔다 오기).
- **서버 보호**: 정적 서빙은 빌드된 `dist/index.html` 하나로 제한(`server/` · `src/` · `shared/` 소스 비공개),
  WS 메시지 4KB · 초당 60개 상한, 한 연결은 방 하나만(중복 개설로 빈 방이 쌓이지 않게), 동시 방 상한 200.
- 메시지 스펙은 `server/protocol.md` 참조.

### 서버 실행 옵션

```bash
PORT=8787 npm start            # 포트 지정
KP_SPEED=0.35 npm start        # 시험 길이 35% (테스트용)
KP_LAGCOMP=0 npm start         # 지연 보정 끄기 (비교용)
KP_ORIGIN=https://a.com npm start   # 접속 허용 Origin (쉼표 구분 · 미지정이면 검사 안 함)
KP_MAX_ROOMS=200 npm start     # 동시 방 상한 (기본 200)
curl localhost:8787/health     # {"ok":true,"rooms":n,"up":초}
```

### 배포

```bash
# Docker
docker build -t kongparty . && docker run -p 8787:8787 kongparty

# 그냥 서버에 올릴 때 (systemd / pm2)
cd server && npm install --omit=dev && PORT=8787 node server.js
```

리버스 프록시(nginx 등)를 둘 경우 **WebSocket 업그레이드 헤더 전달**만 잊지 않으면 된다.

```nginx
location / {
  proxy_pass http://127.0.0.1:8787;
  proxy_http_version 1.1;
  proxy_set_header Upgrade $http_upgrade;
  proxy_set_header Connection "upgrade";
}
```

### 지연 보정 (v0.6)

입력을 **도착 시각이 아니라 "탭한 순간"으로 되감아** 판정한다.

```
클라: input { it, payload, ct: 탭 순간의 서버 추정 시각, sq: 일련번호 }
서버: at = clamp(ct, now-250ms, now)  →  core.applyAction(..., now, at)
```

- 되감기 상한 **250ms**. 그 이상은 잘리므로 "과거 조작"으로 악용할 수 없다.
- 되감기 폭은 거기서 다시 **서버가 직접 잰 왕복 시간**에 묶인다 — `clamp(rtt×0.8 + 60ms, 120ms, 250ms)`.
  서버가 2초마다 `probe` 를 보내고 클라이언트가 즉시 `probeAck` 로 답한다(최근 3표본의 최소값).
  이게 없으면 늘 `ct = now-250` 을 보내는 조작 클라이언트가 M-04 선점에서 250ms 를 공짜로 얻는다.
  하한 120ms 는 모바일 회선의 지터 몫으로 남겨둔 값이다 — 자세한 한계는 `server/protocol.md` 의 치팅 절 참조.
- `sq` 로 중복·역순 입력을 버린다. 새 연결은 `sq` 를 1 부터 다시 매기므로 `rejoin` 시 서버가 초기화한다.
- **M-04(선착순)**: 내 `at` 이 더 이르면 이미 처리된 남의 타격을 되돌리고 가져온다(`steal`).
  정말 늦었을 때는 헛손질(0.4초 잠금)이 아니라 `late`(0.2초)로 처리해, 핑 높은 쪽만
  계속 벌칙을 먹는 구조를 없앴다.
- **M-01**: 동작 구간 `[at, at+소요시간]` 이 지나간 스캔 구간과 겹치면 소급 적발, 겹치지 않으면 무사.
  감독관의 스캔도 되감아 적용한다.
- **M-03**: `at` 시점 기준으로 보유·잠금을 검사하고 핸드오프 종료도 그 시각 기준.
- 클라이언트는 왕복을 기다리지 않도록 **내 동작만 낙관적으로 먼저 표시**한다
  (M-01 동작 표시, M-04 타격한 칸 "전송 중" 표시 + 예측 잠금). 판정에는 영향이 없고,
  서버 스냅샷이 오면 그대로 덮어쓴다.

검증 (`node test-lagcomp-unit.mjs`, 150ms 지연, 158회 경합):

| | 먼저 친 사람이 이긴 비율 | 스캔 전에 끝낸 동작 |
|---|---|---|
| 보정 OFF | 58% | **억울하게 적발됨** |
| 보정 ON | **100%** | 무사 |

브라우저 2대 실측 (`node test-lag.mjs`, 한쪽에 편도 150~200ms 지연, 두더지 3판):
고핑 쪽 타격 점유율 **2% → 31%**. 완전한 동률까지는 아니지만(스냅샷 왕복이 남는다)
"핑 높으면 아예 못 먹는" 상태는 사라졌다.

`KP_LAGCOMP=0` 으로 띄우면 보정을 끄고 비교할 수 있다.

### 남은 숙제

1. 매칭 큐(모르는 사람과 자동 매칭) — 지금은 방 코드 초대만 있다.
2. 방 목록·관전 모드, 계정/전적 저장.
3. 스냅샷 보간(현재 15Hz 그대로 그림) — 더 부드럽게 하려면 두 스냅샷 사이를 보간한다.

## 6. 안드로이드 / iOS 출시 경로

**Capacitor 껍데기는 이미 들어가 있다.** `android/` 가 그 네이티브 프로젝트다.

```bash
cp .env.example .env.production.local      # 서버 주소를 채운다 (앱은 반드시 필요)
npm run app:android                        # 빌드 + 동기화 + 안드로이드 스튜디오 열기
# 또는
npm run app:sync                           # 빌드 + 동기화만
```

| 설정 | 값 | 이유 |
|---|---|---|
| `webDir` | `dist` | 빌드 결과가 단일 HTML 이라 그대로 들어간다 |
| `base` (vite) | `'./'` | `capacitor://` · `file://` 로딩 보장 |
| `backgroundColor` | `#0B0C0D` | 실행 순간 흰 화면이 번쩍이지 않게 |
| `screenOrientation` | `portrait` | 레이아웃이 세로(390x844) 기준이다 |

**앱에서 반드시 알아야 할 두 가지**

1. **서버 주소를 박아야 한다.** 앱은 자기 자신이 `localhost` 라 웹에서 쓰는 자동 판별이 통하지 않는다.
   `.env.production.local` 의 `VITE_SERVER_URL` 이 빌드 시점에 인라인된다.
2. **`wss://` 여야 한다.** Android WebView 는 기본 스킴이 `https` 라 `ws://` 는 혼합 콘텐츠로 차단된다.
   LAN 에서 `ws://` 로 시험하려면 `capacitor.config.json` 에 `"android": { "androidScheme": "http" }` 를
   임시로 넣는다 — 배포본에는 넣지 말 것.

**iOS 는 macOS 에서 추가해야 한다** (Xcode·CocoaPods 필요). 윈도우에서는 `cap add ios` 가 되지 않는다.

```bash
npm i @capacitor/ios && npx cap add ios && npx cap open ios
```

- 코드를 고치면 `npm run app:sync` 로 앱에 반영한다.
- 아직 안 한 것: 앱 아이콘·스플래시(현재 Capacitor 기본값), 화면 꺼짐 방지,
  햅틱(`@capacitor/haptics` 로 `navigator.vibrate` 교체), 푸시·초대 딥링크.
  상태바/노치는 `env(safe-area-inset-*)` 로 이미 대응돼 있고,
  사운드도 첫 터치 이후 재생이라(`SFX.init()`) 앱 정책에 맞는다.
- **번들 ID 는 `com.khcorrr.kongParty` 이다.** 스토어 출시 뒤에는 사실상 바꿀 수 없다.
  바꾸려면 `capacitor.config.json` 의 `appId` 를 고치고 `android/` 를 지운 뒤
  `npx cap add android` 로 다시 만든다(세로 고정 설정은 다시 넣어야 한다).
- **프로토콜 버전 협상은 들어가 있다**(`shared/protocol.js`). 앱은 구버전 클라이언트가
  최신 서버에 붙는 상황을 피할 수 없으므로(심사·배포 지연, 업데이트를 미루는 사용자),
  접속 시점에 버전을 맞춰보고 어긋나면 "버전 불일치" 화면을 띄운다.
  **와이어 형식을 바꿀 때 `PROTOCOL_VERSION` 을 올리는 것을 잊지 말 것** — 자세한 규칙은
  `server/protocol.md` 참조. 배포는 **서버 먼저, 앱 나중** 순서다.

## 7. 밸런스 상수 (`shared/*-core.js` 상단)

```
STAB_MS 150 · EAT_MS 240+80n · PT_BEAN 10 · PT_SURVIVE 40
감독관(NPC) 난이도 — 라운드 시작 → 끝으로 보간한다
  AWAY 900~1900 → 450~1000    (등 돌린 시간)
  TELL 520 → 220              (검사 직전 예고 모션 = 유일한 경고)
  SCAN 900~1400 → 1300~2100   (감시 지속)
  ※ 동작 시간을 줄이면 노출이 줄어 게임이 쉬워진다. EAT_MS 를 낮췄을 때
     적발이 2.00 → 0.23회로 무너져, 감독관 쪽을 함께 조여 균형을 되찾았다.
  ※ STAB_MS 하한은 스냅샷 주기(15Hz)가 정한다 — 두 스냅샷에 걸쳐야(≈133ms)
     남의 화면에 "동작 중" 으로 잡힌다. 더 줄이면 아무도 못 보는 동작이 생긴다.
봇: skill 0.42~0.92 (타이밍 감), greed 2~5 (몇 개 모아서 먹는지)
```

봇 4명으로 45초 라운드를 60판 돌린 기준(`node sim-bean.mjs`):
라운드당 적발 **2.00명/4명**, 피험자 1인 **257점**(섭취 23.7개), 전원 탈락 3%.
난이도 곡선과 자세한 수치는 3절 참조.

## 8. 테스트

```bash
node test-lagcomp-unit.mjs   # 지연 보정 단위 검증 — 브라우저·의존성 없이 코어만 (제일 빠르다)
node test-mash.mjs           # M-01 연타 간격 — STAB_MS 보다 벌어지면 회귀다
node sim-bean.mjs            # M-01 밸런스 — 봇 4명 60판 평균 (적발·점수·섭취)

# 반응형 레이아웃 — 기기 7종을 순회하며 좌표로 검증한다 (서버를 먼저 띄운다)
PORT=8787 node test-layout.mjs

npm i -D playwright && npx playwright install chromium
npm run build                # 브라우저 테스트는 dist/index.html 을 연다

node test-multi.mjs          # ★ 실서버 멀티: 브라우저 2대가 한 방에서 3판 완주 + 이탈 처리
node test-offline.mjs        # 연습 모드로 3개 모듈 완주
node sim-bomb.mjs            # 폭탄 지배전략 검증 (막판 던지기 vs 즉시 전달)
LAG=200 node test-lag.mjs    # 지연 보정 A/B (브라우저 2대, 한쪽만 지연)
```

`test-lagcomp-unit.mjs` 는 `shared/` 코어를 직접 import 하므로 `npm install` 없이 바로 돈다.

## 9. 알려진 한계 / 다음 할 일

- [ ] 미니게임 3종 추가 (로비에 자리만 잡혀 있음: 접시 탑 쌓기 / 리듬 젓가락 / 물풍선 피하기)
- [ ] 방 코드 · 친구 초대 UI
- [ ] 마네킨 커스터마이즈(부품/도색 패턴) 및 이모트
- [ ] 사운드 리소스 교체 (현재는 WebAudio 합성음)
- [ ] 접근성: 색약 대비, 큰 글씨 옵션
