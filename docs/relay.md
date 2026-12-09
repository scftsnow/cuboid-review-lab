# Cloudflare 릴레이 (443 우회 연결)

학교망에서 Cloudflare Quick Tunnel(7844)이 막힐 때, 443 아웃바운드만으로 학생 초대를 중계하는 폴백입니다.

## 구조

```
학생 태블릿 ──443──▶ Cloudflare Worker + Durable Object ◀──443── 교사 PC
```

- 교사 PC가 먼저 Worker로 WebSocket을 열고, Worker가 학급별 Durable Object 방에 연결합니다.
- 학생의 HTTP 요청과 프레즌스 WebSocket은 그 연결 하나로 다중화되어 교사 PC까지 전달됩니다.
- 방마다 Durable Object 인스턴스가 분리되어 학급 간 상태가 섞이지 않습니다.

## 배포

Cloudflare 계정이 필요합니다.

```powershell
npx wrangler login
npx wrangler deploy -c relay/wrangler.toml
```

배포가 끝나면 `https://boxcraft-relay.<계정>.workers.dev` 형태의 주소가 출력됩니다.
이 주소를 앱의 `relayBase`로 설정하면 터널 시도가 모두 실패했을 때 자동으로 릴레이 폴백이 시작됩니다.

현재 배포된 주소는 `https://boxcraft-relay.cuboid-review-lab.workers.dev`이며
`src/teacherHost/teacherHostConfig.ts`의 `DEFAULT_RELAY_BASE`에 기본값으로 들어 있습니다.

## 무료 한도

- Workers/Pages Functions: 요청 100,000/일
- Durable Objects: 요청 100,000/일, 13,000 GB-s/일 (SQLite 기반만 무료)
- 수신 WebSocket 메시지는 20개를 1요청으로 계산

학생 위치 전송은 원격 연결일 때 1초 간격으로 낮춰서 사용합니다(`src/village/classroomPeers.ts`).
30명 학급 기준 시간당 약 1.1만 DO 요청입니다.

## 로컬 검증

```powershell
npm test -- tests/unit/relayForwarding.test.ts
```

Node 릴레이 서버와 교사 커넥터를 실제로 띄워 HTTP 요청과 프레즌스 소켓이 왕복하는지 확인합니다.
Worker 번들은 다음처럼 배포 없이 검사할 수 있습니다.

```powershell
npx wrangler deploy --dry-run -c relay/wrangler.toml
```
