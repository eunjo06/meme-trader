# 밈 거래소

요즘 뜨는 한국 밈의 화제성을 가격으로 사고파는 모의 투자 게임이에요. Next.js + Supabase(로그인·DB) + Vercel.

## 어떻게 돌아가나

- **시세**: 매일 오전 8시 48분(Vercel Cron → `/api/cron/daily`)에 Claude가 웹 검색으로 최근 1~2주 밈 소식을 조사해요.
  - 밈마다 화제성 점수(1~100)를 보고하면, 서버가 게임 규칙을 적용해요: 점수 × 100 = 가격, 하루 변동 ±30%, 근거 없으면 자연 하락.
  - 새로 뜨는 밈은 하루 최대 5개 상장, 점수 10 미만으로 7일 넘게 언급이 없으면 상장폐지(매도만 가능).
  - 출처는 https 링크만, 밈마다 "오늘의 재료"로 화면에 표시.
- **로그인**: Supabase Auth 이메일 가입(선택적으로 구글·카카오). 가입하면 1,000,000 P.
- **거래**: 서버가 현재가로만 체결해요. 화면 가격이 낡았으면 거절하고 새 가격을 보여줘요.
- **발견 보상**: 상장된 밈 이름을 검색하면 하루 한 번 화제성 × 50 P.
- **상장 신청**: 하루 3번. 다음 날 조사 때 Claude가 확인해서 상장하거나 반려.
- **랭킹**: 오늘 가격 기준 총 자산. 닉네임만 공개돼요.

## 처음 설정

1. **Supabase 테이블**: SQL Editor에 `supabase/schema.sql` 전체를 붙여넣고 Run. 첫 상장 밈 27개도 같이 들어가요.
2. **Supabase 로그인 설정**: Authentication → URL Configuration의 Site URL을 배포 주소로.
   - 메일 인증을 쓰면 Supabase 기본 메일은 시간당 발송량이 아주 적어요. 처음에는 Authentication → Providers → Email의 "Confirm email"을 끄거나, SMTP를 연결하세요.
3. **Vercel 환경변수**: `.env.example`의 값들. `CRON_SECRET`은 이미 등록돼 있어요.

## 개발

```bash
npm install
npm run dev    # Supabase 없이도 메모리 저장소로 실행 (토큰 dev-token으로 로그인한 것처럼 API 테스트 가능)
npm test       # 게임 규칙, API, 일일 조사 적용 테스트 (외부 호출 없음)
```
