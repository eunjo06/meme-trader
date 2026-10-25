# 네이버 API HUB 연동

## 환경변수

이미 운영체제나 실행 환경에 등록했다면 값을 다시 입력하지 않아도 됩니다.
서버는 다음 환경변수 쌍 중 하나를 읽습니다. 코드에 실제 키를 쓰지 않습니다.

- `NAVER_CLIENT_ID`, `NAVER_CLIENT_SECRET` (기본)
- `NAVER_API_HUB_CLIENT_ID`, `NAVER_API_HUB_CLIENT_SECRET`
- `NCP_API_KEY_ID`, `NCP_API_KEY`
- `NCP_CLIENT_ID`, `NCP_CLIENT_SECRET`

**NAVER API HUB Application의 Client ID / Client Secret**이어야 합니다.
NCP 계정 Access Key / Secret Key는 별도의 인증 방식이므로 사용할 수 없습니다.
여러 쌍을 등록했다면 위 목록에서 먼저 완전하게 설정한 쌍을 읽습니다.
미완성 쌍이 먼저 발견되면 오류를 표시합니다.

새 Windows 사용자 환경변수를 등록한 뒤에는 Cursor/Codex와 터미널을 다시 열어야 합니다.
`.env.local`을 쓰는 경우 `.env.example`을 복사하고 본인 PC에서만 값을 입력하세요.
실제 키가 들어간 파일은 소스/ZIP에 넣지 않습니다.

## 동작

- 키가 없으면 기존 샘플 시세를 사용합니다.
- 키가 있으면 `/api/market`에서 네이버 실제 검색 추이를 조회합니다.
- 매수/매도 서버도 같은 시세 제공 함수를 사용합니다.
- 키 오류나 사용 한도 초과 시 샘플 시세로 위장하지 않고 오류를 반환합니다.
- 최근 30일 일간 데이터이며 한국 시간 어제까지 조회합니다.
- 프로세스별로 15분간 시세를 캐시하고 동시 요청을 합칩니다. 재시작 또는 여러 Worker 인스턴스에서는 호출이 더 발생할 수 있습니다.
- 1회 5그룹 제한에 맞춰 기준 검색어 `네이버` + 밈 4개씩 총 3회 요청합니다.
- 모든 요청에서 같은 기준 검색어와 기간을 사용합니다. 서로 다른 요청의 원본 0~100 비율을 그대로 비교하지 않습니다.
- 각 밈의 원본 비율 / 기준 검색어의 기간 평균을 계산한 뒤, 전체 밈의 30일 최고값을 100으로 환산합니다. 이 값은 **게임용 검색지수**입니다.
- 가격은 게임 지수 × 100 P, 최소 1 P입니다. 가격 단위와 환산 방식은 임시 게임 규칙입니다.
- 조회 창이 이동하면 지수 환산 기준도 이동합니다. 장기적으로 고정 기준이나 일별 시세 저장이 필요하면 별도 가격 정책을 추가해야 합니다.

## 조회수와 검색 보상

네이버 응답의 `ratio`는 상대 검색지수입니다. 실제 검색 건수/영상 조회수를 제공하지 않습니다.
`/api/naver/trends`는 이 점을 명확히 하기 위해 `absoluteViews: null`을 반환합니다.
기존의 100만 조회수 → 100 P 보상은 **샘플 조회수**를 그대로 사용하며 화면에 표시합니다.
실제 트렌드 기반 보상 정책이나 실제 영상 조회수 API는 아직 적용하지 않았습니다.

## 확인

프로젝트 개발 서버 실행 후 브라우저에서 다음 주소를 확인하세요.

```text
/api/naver/trends
/api/market
```

원본/비교용 검색지수는 `/api/naver/trends`, 실제 게임 시세는 `/api/market`에 나옵니다.
성공 시 `source`가 `naver`입니다. 키 없이 `/api/market`을 열면 `sample`입니다.

서버 없이 API 인증만 확인할 수도 있습니다. 프로젝트 폴더의 터미널에서:

```bash
node --experimental-strip-types scripts/check-naver-api.mjs
```

`.env.local`에 값을 넣었다면:

```bash
node --env-file=.env.local --experimental-strip-types scripts/check-naver-api.mjs
```

Node 22.13 이상이 필요합니다. 테스트 명령은 실제 키/API 호출 없이 실행됩니다.

```bash
node --experimental-strip-types --test tests/naver-api-hub.test.mjs
```

## 파일

- `lib/naver-api-hub.ts`: 환경변수 읽기, API 호출, 응답 검증, 여러 그룹 비교
- `lib/market-provider.ts`: 네이버 게임 시세 계산, 캐시, 샘플 모드 선택
- `app/api/naver/trends/route.ts`: 원본 검색 추이 조회 API
- `app/api/market/route.ts`: 시세 API
- `app/api/trade/route.ts`: 네이버 시세로 체결가 검증
- `app/api/discover/route.ts`: 검색 결과의 시세를 같은 데이터 공급원에 맞춤
- `vite.config.ts`: 로컬 서버에서 OS 환경변수 / .env.local을 Worker에 전달. 빌드 산출물에 키를 넣지 않음
- `scripts/check-naver-api.mjs`: 본인 환경에서 인증/응답 확인
- `.env.example`: 변수 이름만 있는 예시
- `tests/naver-api-hub.test.mjs`: API 형식, 오류 처리, 배치 비교 테스트

코드 테스트와 빌드는 확인했지만, 사용자의 실제 키로 인증 호출을 확인하지는 않았습니다.
기존 공개 사이트는 수정 배포하지 않았습니다. 받은 프로젝트를 본인 PC에서 실행하면 됩니다.

## 공식 문서

- https://api.ncloud-docs.com/docs/naver-api-hub-search-trend
- https://api.ncloud-docs.com/docs/naver-api-hub-overview
