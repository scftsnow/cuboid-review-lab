# 직육면체 블록 공방 코딩 규칙

## 1. 적용 범위와 목적

이 문서는 제품 저장소 루트의 코드 기여 규칙이다. 저장소가 소유한 JS/TS/CSS/HTML 소스, 테스트, 스크립트와 설정 코드에 적용한다. 외부 패키지, 빌드 산출물과 캐시는 파일 상한과 정적 검사 대상에서 제외한다.

이 문서는 규칙과 명령 이름만 문서화한다. 의존성 버전, 실제 배포 URL, 자격 증명과 학생 데이터는 여기에 두지 않는다.

## 2. RTU 코드 기여 규칙

- 한 파일은 하나의 책임을 갖는다. 파일별 작업자는 배정된 파일만 변경하고 직접 계약 상대의 공개 API를 사용한다.
- 공유 I/O는 이름, 필드, 버전, 생산자와 소비자를 한 곳에 고정한다. 현재 공개 계약은 cuboid-application-public/2이다. 빈 배열은 해당 필드에 장소, 면, 선택, 이슈, 결과 또는 전시물이 없다는 뜻이며 계산이나 저장 실패, 오류를 뜻하지 않는다. null은 계약이 명시한 경우에만 그 의미를 갖는다.
- 정본 writer만 상태를 쓴다. 진행 상태의 정본 writer는 src/progress/store.ts이고 src/progress/storage.ts는 앱 키의 localStorage 접근, 스키마 확인과 실패 반환을 맡는다. 전개도 접기는 src/geometry/netFold.ts의 foldNetLayout을 사용한다. 다른 파일은 정본 결과를 복사해 별도 상태를 만들지 않는다.
- 생산자는 소비자가 실제로 읽는 출력과 확인 결과를 확인한 뒤 완료한다. 선언된 계약만 맞추고 소비 출력이 없는 결과는 완료로 보고하지 않는다.
- 작업자는 소유 파일에 대해 관련 검사를 통과시킨 뒤 작은 로컬 커밋을 만든다. 다른 소유자의 변경, push, force-push, 브랜치 삭제와 원격 배포는 이 파일의 권한 밖이다. 통합은 상위 책임자가 한다.

## 3. 의존 방향

- src/geometry는 src/lesson, src/scene, src/workshop, src/map, src/progress, src/app을 import하지 않는다. 특히 src/geometry→src/workshop은 금지한다. 순수 기하 모델은 렌더러, UI와 저장소를 참조하지 않는다.
- src/workshop은 공방 이동, 작업대, 캐릭터와 실내 화면을 담당하는 하위 UI 계층이다. src/app은 src/workshop을 조정해 소비할 수 있으나 src/workshop→src/app은 금지하며 src/workshop은 app 계층을 거꾸로 import하지 않는다. src/workshop/workshop.css는 공방 화면 스타일을 담당한다.
- 하위 영역은 src/app을 거꾸로 import하지 않는다. src/app은 화면 전환과 진행 읽기를 조정하는 최상위 계층이다.
- 순환 import는 금지한다. 3D 렌더러는 검증된 보기 모델과 입력을 연결하고 저장하거나 정답을 판정하지 않는다.
- npm run check의 check:deps가 geometry→(lesson|scene|workshop|map|progress|app), (geometry|lesson|scene|workshop|map|progress)→app의 두 위반 방향과 순환 import를 검사한다.

## 4. 파일 상한

저장소가 소유한 JS/TS/CSS/HTML 소스, 테스트, 스크립트와 설정 코드는 주석과 빈 줄을 포함해 한 파일당 250줄을 넘지 않는다. node_modules, 빌드 산출물과 캐시는 제외한다.

check:lines는 추적 여부와 무관하게 실제 파일 경로를 검사한다. 250줄 파일은 통과하고 251줄 파일은 실제 경로와 함께 실패한다.

## 5. 초기 명령과 check 구성

- npm ci는 승인된 lockfile에서 의존성을 설치한다.
- npm run check는 check:lines, typecheck(tsc --noEmit), lint(ESLint), format:check(Prettier), check:deps(dependency-cruiser)를 순서대로 실행한다.
- npm run test는 단위 테스트를 실행한다.
- npm run test:e2e는 터치 브라우저 시나리오를 실행한다.
- npm run build는 정적 배포 산출물을 만든다.

배포 담당자는 main에 반영하기 전에 npm run check, npm run test, 변경 범위의 npm run test:e2e와 npm run build를 로컬에서 실행한다. .github/workflows/pages.yml은 정적 빌드, 공개 산출물 확인과 Pages 게시를 수행한다.

## 6. 진단 규칙

- 3D 초기화 실패는 WEBGL_INIT_FAILED와 화면 ID를 남기고 다시 열기 안내로 이어진다.
- 저장 실패는 접근, 스키마, 쓰기 단계와 스키마 버전을 구별해 남긴다. 실패 시 현재 탭의 복습을 유지한다.
- 오답은 학습 피드백으로 처리한다. 원문, 학생 식별값과 저장 본문은 로그에 쓰지 않는다.
- 배포 워크플로는 정적 빌드, 배포 단계와 실제 HTTPS URL을 남긴다. 제품 검사 결과는 배포 담당자가 로컬 실행 기록에 남긴다.

## 7. 확인 기록

검사와 빌드마다 실제 실행 명령, 전체 출력과 종료 코드를 기록한다. 배포 단계는 실제 HTTPS URL을 함께 기록한다. 자동 검증 결과와 학교 태블릿 실기 결과는 별도로 기록한다.

## 8. 박스크래프트 RTU 작업문서

- 박스크래프트의 새 파일별 작업문서에서 핵심 I/O와 fixture로 소유 파일을 작성할 수 있으면 `metadata.depends_on`은 `[]`로 둔다. 구현, 테스트 코드, fixture 작성은 소유 파일이 서로 다르면 함께 배정한다.
- 실제 산출물이 없으면 소유 파일을 작성할 수 없는 경우에만 선행 의존성을 둔다. `package-lock.json`을 생성할 때의 실제 `package.json`이 그 예다. 같은 파일의 동시 쓰기는 기존 자원 충돌 규칙을 적용한다.
- 파일 작업에서는 가능한 소유 범위 검증을 실행한다. 실제 구현을 연결한 시험은 필요한 자식 결과를 받은 통합 작업에서 실행한다. 불일치가 발견되면 원인을 고칠 파일만 기존 재작업 경로에 올린다.
