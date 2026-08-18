# KONG//PARTY 멀티 프로토콜 (v0.6)

WebSocket · JSON 한 줄 메시지. 모든 시각은 **서버 시계 기준 ms(`Date.now()`)** 이고,
클라이언트는 `ping/pong` 으로 오프셋을 추정해 자기 시계로 변환한다.

```
서버 시각 ≈ 클라이언트 시각 + offset,   offset = s + rtt/2 - c
```

## 프로토콜 버전 협상

`shared/protocol.js` 에 **와이어 형식 전용 정수** `PROTOCOL_VERSION` 이 있다. 앱 버전(`0.6.0`)과 별개다 —
밸런스·문구·화면을 아무리 고쳐도 메시지 형식이 그대로면 올리지 않는다.

```
클라 → create/join/rejoin { v: PROTOCOL_VERSION, ... }
서버   checkVersion(v)
         v < MIN_CLIENT        → err{code:'client_old'}   접속 거부
         v > PROTOCOL_VERSION  → err{code:'server_old'}   접속 거부
         그 사이               → 입장 허용
```

- `v` 가 아예 없으면 **0** 으로 본다(버전 개념이 없던 시절의 클라이언트).
- 현재 값: `PROTOCOL_VERSION = 2`, `MIN_CLIENT = 2` (M-02 추가로 스냅샷·입력 형식이 늘어 올렸다).
- 배포된 서버 값은 `GET /health` 의 `protocol` · `minClient` 로 확인한다.

**올려야 하는 때** — 메시지 종류(`t`) 추가·삭제·의미 변경, `snap`/`ev` 의 필드 변경, `input` 페이로드 변경.

**배포 순서는 서버가 먼저다.** 서버를 올려도 구버전 클라이언트가 `MIN_CLIENT` 이상이면 계속 붙는다.
반대로 앱을 먼저 배포하면 그 사용자들이 `server_old` 로 막힌다.
구버전을 더는 받아줄 수 없을 때만 `MIN_CLIENT` 를 올리는데, 이는 **그 이전 앱 사용자를 끊는다**는 뜻이라
스토어 업데이트가 충분히 퍼진 뒤에 한다.

## 클라이언트 → 서버

| t | 필드 | 설명 |
|---|---|---|
| `create` | `v`, `name`, `colorIdx` | 방 개설 후 입장 |
| `join` | `v`, `code`, `name`, `colorIdx` | 방 코드로 입장 |
| `rejoin` | `v`, `code`, `token` | 끊긴 세션 복귀 (90초 이내) |
| `ready` | `v` (bool) | 준비 상태 토글 |
| `seq` | `picks` (모듈 id 3개) | 시퀀스 편성 — **호스트만** |
| `start` | — | 시험 개시 — **호스트만** |
| `input` | `it`, `payload`, `ct`, `sq` | 게임 입력. `ct`=탭한 순간의 서버 추정 시각, `sq`=입력 일련번호 |
| `next` | — | 결과 화면 넘기기 — **호스트만** |
| `ping` | `c` (클라 시각), `r` (클라가 잰 RTT) | 시계 동기화 · 핑 공유 |
| `probeAck` | `s` (서버가 보낸 값 그대로) | 서버 `probe` 응답 — **지체 없이** 되돌려준다 |
| `leave` | — | 퇴장 |

### 모듈별 입력

| 모듈 | it | payload | 서버 검증 |
|---|---|---|---|
| M-01 | `stab` / `eat` | — | 동작 중·탈락·감독관 여부, 포크 수 |
| M-01 | `turn` | — | 감독관 본인 + 최소 대기 0.9초 |
| M-03 | `pass` | `{to}` | 보유자 본인, 잠금 해제, 전달 중 아님 |
| M-04 | `whack` | `{cell}` | 해머 잠금, 셀 범위 |
| M-02 | `submit` | `{cells:[0..26]}` | 입력 단계인지, 이미 제출했는지, 셀 범위·중복 |

**판정은 전부 서버에서 한다.** 클라이언트 입력은 "의사 표시"일 뿐이고,
점수·탈락·표적 소멸은 서버 코어(`shared/*-core.js`)만 결정한다.

### 지연 보정 (lag compensation)

입력은 도착 시각이 아니라 **`ct`(탭한 순간)로 되감아** 판정한다.

```
at = clamp(ct, now - rewind(p), now)   // rewind(p) = clamp(rttS x 0.8 + 60ms, 120ms, 250ms)
core.applyAction(playerId, it, payload, now, at)
```

- `sq` 로 중복·역순 입력을 버린다. 새 연결은 `sq` 를 1 부터 다시 매기므로, 서버는 `rejoin` 시 이 값을 초기화한다.
- 되감기 폭(`MAX_REWIND=250`)을 넘는 값은 잘려서 그만큼은 손해를 본다 — 무한 되감기 악용 방지.
- 폭은 다시 **서버가 직접 잰 왕복 시간 `rttS`** 로 좁혀진다 — `probe`/`probeAck` 2초 주기,
  최근 3표본의 최소값. 측정 전에는 상한을 그대로 쓴다.
- 하한 **120ms** 는 지터 몫이다. 평소 40ms 인 모바일 회선도 한 패킷이 200ms 씩 튀는데,
  2초마다 재는 `rttS` 로는 그 순간을 못 잡는다.
- 모듈별 되감기 규칙:

| 모듈 | 되감기 처리 |
|---|---|
| M-01 | 동작 구간을 `[at, at+소요시간]` 으로 잡고, **지나간 스캔 구간과 겹치면 소급 적발**. 겹치지 않고 이미 끝났으면 즉시 완료 처리 |
| M-01 | 감독관의 `turn` 도 되감아, 감시 구간이 `at+0.38초` 부터 열린 것으로 계산 |
| M-03 | `at` 시점에 보유자였고 잠금이 풀려 있었는지로 판정. 핸드오프 종료도 `at+소요시간` |
| M-04 | `at` 에 표적이 살아 있었으면 성공. **이미 남이 가져갔더라도 내 `at` 이 더 이르면 선점을 되돌린다(`steal`)**. 반대로 내가 정말 늦었으면 헛손질이 아니라 `late`(가벼운 벌칙) |

`KP_LAGCOMP=0` 으로 서버를 띄우면 보정을 끄고 도착 시각 기준으로 판정한다(비교용).

## 서버 → 클라이언트

| t | 필드 | 설명 |
|---|---|---|
| `joined` | `you`, `token`, `code`, `v` | 입장 성공. `token` 은 재접속용, `v` 는 서버 프로토콜 버전 |
| `room` | `code`, `host`, `state`, `picks`, `totals`, `players[]` | 로비 상태 전체 |
| `roundStart` | `roundIdx`, `module`, `briefUntil`, `startAt`, `role`, `players[]` | 브리핑 시작. `startAt` 에 실제 개시 |
| `snap` | `s`(스냅샷), `now`, `left` | 15Hz 상태 스냅샷 |
| `ev` | `e[]`, `now` | 이벤트(연출·로그용). 아래 참조 |
| `roundEnd` | `results[]`, `totals`, `history`, `final`, `nextAt` | 라운드 종료 |
| `matchEnd` | `totals`, `history` | 3판 종료 → 로비 복귀 |
| `err` | `m`, `code?`, `server?`, `client?` | 오류 메시지. 버전 거부면 `code` 가 `client_old` / `server_old` |
| `pong` | `c`, `s` | 시계 동기화 응답 |
| `probe` | `s` (서버 시각) | 서버가 왕복 시간을 재는 신호 (2초 주기) |

### 이벤트 종류

```
공통     over, takeover(p)
M-01     stab(p) intake(p) eat(p,n,pts) turn scan catch(p,by,pts)
M-03     arm(p) handoff(from,to,hot) pass(from,to,pts) boom(p,mid)
M-04     spawn(cell,type) hit(p,cell,type,pts) miss(p,cell) shock(p,cell,pts)
         late(p,cell,by)  — 남이 먼저 가져간 표적을 침(가벼운 벌칙)
         steal(p,from,cell) / revert(p,cell) — 되감기 선점과 그 취소
```

## 진행 상태

```
lobby ──start──▶ brief(5s) ──▶ countdown(3.5s) ──▶ play ──▶ roundEnd(7s)
                                                       ├─ 다음 라운드
                                                       └─ matchEnd ─▶ lobby
```

## 이탈 · 복귀

- 접속이 끊기면 즉시 `connected:false` 로 방송된다(다른 사람 화면에 `LOST`).
- **20초** 유예 후 봇이 그 자리를 이어받는다 (`takeover` 이벤트).
- **90초** 안에 `rejoin` 하면 사람으로 되돌아온다. 진행 중이면 `roundStart{resume:true}` 로 현재 라운드에 합류한다.
- 방에 접속된 사람이 하나도 없으면 90초 뒤 방이 닫힌다.
- 호스트가 이탈하면 **시험 중이라도** 접속해 있는 다른 사람에게 즉시 권한이 넘어간다. 아무도 남지 않았다면 다음에 들어오거나 복귀하는 사람이 호스트가 된다.

## 치팅에 대해

클라이언트는 스냅샷을 그리기만 하므로, 클라이언트를 조작해도
- 남의 입력을 대신 보낼 수 없고(연결에 묶인 `playerId` 로만 적용),
- 점수·탈락·퓨즈·표적을 바꿀 수 없다.
**M-02 는 정답을 아예 내려보내지 않는다.** 노출 단계에는 3차원 원본을, 채점 단계에는 정답을 싣지만
입력 단계의 스냅샷에는 어느 쪽도 없다. 클라이언트를 열어봐도 그 사이에는 읽을 것이 없다.
표시한 칸은 제출 시점에 한 번에 올라가고 채점은 서버가 한다.

남은 벡터는 두 가지다.

1. **입력 자동화(매크로)** — 서버 쪽 최소 간격 검증(해머 잠금·수령 잠금·동작 시간)이 이미 상한을 잡고 있다.
   순위전을 붙일 때는 입력 간격 통계로 추가 판정하면 된다.
2. **되감기 폭 부풀리기** — `probeAck` 를 처음부터 계속 늦추면 `rttS` 가 커져 상한 250ms 까지는
   되살릴 수 있다. 즉 이 조치가 막는 것은 "조작하지 않은 클라이언트도 250ms 를 공짜로 얻던" 구조이고,
   악용하려면 **실제로 자기 핑을 계속 높게 유지**해야 한다(그 핑은 다른 사람 화면에 그대로 표시된다).
   완전히 막으려면 입력 간격·`ct` 분포를 함께 보는 통계 판정이 필요하다.

## 서버 보호

- 정적 서빙은 빌드된 `dist/index.html` 하나(`/`, `/index.html`)와 `/health` 뿐이다 — 소스는 공개되지 않는다.
- WS 메시지 **4KB** 상한(`maxPayload`), 연결당 **초당 60개** 상한(초과분은 파싱 전에 폐기).
- 한 연결은 방 하나에만 들어간다 — `create`/`join`/`rejoin` 중복 요청은 거부한다.
- 동시 방 상한 기본 **200개**(`KP_MAX_ROOMS`), `KP_ORIGIN` 을 주면 Origin 검사도 켜진다.
- 방 코드와 복귀 토큰은 `crypto` 난수다 — `Math.random()` 은 관측된 출력으로 다음 값을 역산할 수 있다.
