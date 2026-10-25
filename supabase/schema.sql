-- 밈 거래소 테이블. Supabase 대시보드 → SQL Editor에 전체를 붙여넣고 Run.
-- 다른 프로젝트와 같은 Supabase를 써도 겹치지 않게 테이블 이름이 meme_ 로 시작해요.
-- 테이블은 서버(service key)만 읽고 써요. RLS를 켜고 정책을 두지 않아서 브라우저(anon key)로는 접근할 수 없어요.

create table if not exists meme_memes (
  id text primary key,
  name text not null,
  name_key text not null unique,
  emoji text not null default '✨',
  category text not null default '트렌드',
  description text not null default '',
  keywords text[] not null default '{}',
  score integer not null check (score between 1 and 100),
  price integer not null,
  prev integer not null,
  history jsonb not null default '[]',
  why text not null default '',
  sources jsonb not null default '[]',
  status text not null default 'listed' check (status in ('listed','delisted')),
  listed_at text not null,
  misses integer not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists meme_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null,
  data jsonb not null,
  version integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists meme_requests (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_key text not null,
  user_id uuid references auth.users(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','listed','rejected')),
  note text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists meme_requests_user on meme_requests (user_id, created_at);

create table if not exists meme_state (
  id text primary key,
  data_date text,
  note text,
  log jsonb,
  updated_at timestamptz not null default now()
);

alter table meme_memes enable row level security;
alter table meme_accounts enable row level security;
alter table meme_requests enable row level security;
alter table meme_state enable row level security;

-- 서버(service_role)만 테이블을 쓰도록 권한을 명시해요. 새 Supabase 프로젝트는 기본 권한을 주지 않아요.
grant usage on schema public to service_role;
grant select, insert, update, delete on meme_memes, meme_accounts, meme_requests, meme_state to service_role;

-- 첫 상장 27개 (2026-10-26 웹 조사)
insert into meme_memes (id,name,name_key,emoji,category,description,keywords,score,price,prev,history,why,sources,status,listed_at,misses) values
  ('clapcat','박수 치는 검은 고양이','박수치는검은고양이','👏','짤·영상','AI 검은 고양이가 천천히 박수 치며 얄미운 상황을 비꼬는 리액션 짤.',array['박수 치는 검은 고양이','박수 치는 고양이','박수치는 검은 고양이']::text[],78,7800,7800,'[{"d": "2026-10-26", "p": 7800}]'::jsonb,'상장 첫날. 9월 말부터 리액션 짤로 퍼지며 10월에도 댓글창 단골.','[{"t": "인스타공백 밈 사전 (2026)", "u": "https://www.instablank.com/meme?sort=view&year=2026"}]'::jsonb,'listed','2026-10-26',0),
  ('gamjastar','몽땅거침없이순풍감자별','몽땅거침없이순풍감자별','🥔','AI','2000년대 시트콤 감성을 AI로 재현한 숏드라마. 옛 시트콤 추억 소환.',array['몽땅거침없이순풍감자별','순풍감자별','AI 시트콤']::text[],74,7400,7400,'[{"d": "2026-10-26", "p": 7400}]'::jsonb,'상장 첫날. 10월 새로 뜬 AI 숏드라마 계정. 시트콤 세대의 향수를 건드리며 확산 중.','[{"t": "인스타공백 밈 사전 (2026)", "u": "https://www.instablank.com/meme?sort=view&year=2026"}]'::jsonb,'listed','2026-10-26',0),
  ('gananhage','가난하게 컸어?','가난하게컸어','💸','유행어','2022년 드라마 대사가 짤과 숏폼으로 역주행. 배우 본인 언급으로 2차 확산.',array['가난하게 컸어?','가난하게 컸어']::text[],70,7000,7000,'[{"d": "2026-10-26", "p": 7000}]'::jsonb,'상장 첫날. 10월 짤·숏폼으로 다시 유행. 배우가 직접 언급하면서 화제성 상승.','[{"t": "인스타공백 밈 사전 (2026)", "u": "https://www.instablank.com/meme?sort=view&year=2026"}]'::jsonb,'listed','2026-10-26',0),
  ('jwejwe','줴줴이야','줴줴이야','😵','유행어','스트리머의 GG 감탄사에서 나온 말. 일이 꼬였을 때 쓴다.',array['줴줴이야','줴줴']::text[],66,6600,6600,'[{"d": "2026-10-26", "p": 6600}]'::jsonb,'상장 첫날. 9~10월 채팅·댓글에서 빠르게 쓰이는 중.','[{"t": "인스타공백 밈 사전 (2026)", "u": "https://www.instablank.com/meme?sort=view&year=2026"}, {"t": "HSAD 월간 2026밈", "u": "https://blog.hsad.co.kr/category/%ED%8A%B8%EB%A0%8C%EB%93%9C/%EC%9D%B4%EB%8B%AC%EC%9D%98%20%ED%8A%B8%EB%A0%8C%EB%93%9C%20%EB%B0%88%EC%A7%91"}]'::jsonb,'listed','2026-10-26',0),
  ('jangwy','장원영 OO','장원영oo','✨','유행어','밤티의 반대말. 완성도 높고 예쁜 것 앞에 장원영을 붙여 칭찬.',array['장원영 OO','장원영 밈','밤티 반대말']::text[],66,6600,6600,'[{"d": "2026-10-26", "p": 6600}]'::jsonb,'상장 첫날. 9월 등장, HSAD 10월 밈집에도 ''밤티의 반대말''로 소개.','[{"t": "인스타공백 밈 사전 (2026)", "u": "https://www.instablank.com/meme?sort=view&year=2026"}, {"t": "HSAD 월간 2026밈", "u": "https://blog.hsad.co.kr/category/%ED%8A%B8%EB%A0%8C%EB%93%9C/%EC%9D%B4%EB%8B%AC%EC%9D%98%20%ED%8A%B8%EB%A0%8C%EB%93%9C%20%EB%B0%88%EC%A7%91"}]'::jsonb,'listed','2026-10-26',0),
  ('chiikawa','치이카와 대개봉 후기','치이카와대개봉후기','🐹','캐릭터','귀여운 극장판인 줄 알았다가 서늘한 전개에 당황하는 반전 후기 놀이.',array['치이카와 대개봉 후기','먼작귀 극장판','치이카와 대개봉']::text[],68,6800,6800,'[{"d": "2026-10-26", "p": 6800}]'::jsonb,'상장 첫날. 10월 극장판 개봉과 함께 반전 후기 밈이 확산.','[{"t": "인스타공백 밈 사전 (2026)", "u": "https://www.instablank.com/meme?sort=view&year=2026"}, {"t": "HSAD 월간 2026밈", "u": "https://blog.hsad.co.kr/category/%ED%8A%B8%EB%A0%8C%EB%93%9C/%EC%9D%B4%EB%8B%AC%EC%9D%98%20%ED%8A%B8%EB%A0%8C%EB%93%9C%20%EB%B0%88%EC%A7%91"}]'::jsonb,'listed','2026-10-26',0),
  ('turtle','다비치 거북이 챌린지','다비치거북이챌린지','🐢','챌린지','이불을 거북이 등껍질처럼 뒤집어쓰고 기어가는 숏폼 놀이.',array['다비치 거북이 챌린지','거북이 챌린지']::text[],64,6400,6400,'[{"d": "2026-10-26", "p": 6400}]'::jsonb,'상장 첫날. 10월 숏폼 챌린지로 확산 중.','[{"t": "인스타공백 밈 사전 (2026)", "u": "https://www.instablank.com/meme?sort=view&year=2026"}]'::jsonb,'listed','2026-10-26',0),
  ('iceage','빙하기 밈','빙하기밈','🧊','유행어','가을이 짧으니 지금 당장 나가자고 호들갑 떠는 밈.',array['빙하기 밈','빙하기 온다','가을 빙하기']::text[],63,6300,6300,'[{"d": "2026-10-26", "p": 6300}]'::jsonb,'상장 첫날. 짧은 가을과 함께 9월 말부터 매년 돌아오는 계절 밈. 추워질수록 상승 여력.','[{"t": "인스타공백 밈 사전 (2026)", "u": "https://www.instablank.com/meme?sort=view&year=2026"}]'::jsonb,'listed','2026-10-26',0),
  ('kimmin','김민 따라하기','김민따라하기','🏚️','패러디','배우 김민이 예능에서 보여준 구옥 생활을 흉내 내는 패러디.',array['김민 따라하기','김민 밈']::text[],62,6200,6200,'[{"d": "2026-10-26", "p": 6200}]'::jsonb,'상장 첫날. 10월 예능 방송 직후 SNS 패러디가 번지는 중.','[{"t": "인스타공백 밈 사전 (2026)", "u": "https://www.instablank.com/meme?sort=view&year=2026"}]'::jsonb,'listed','2026-10-26',0),
  ('remembernov','Remember November 2026','remembernovember2026','🐻‍❄️','AI','AI 북극곰이 노래하는 영상. 뜻 없는 예언 같은 어감이 포인트.',array['Remember November 2026','리멤버 노벰버','remember november']::text[],61,6100,6100,'[{"d": "2026-10-26", "p": 6100}]'::jsonb,'상장 첫날. 9월 등장. 11월이 다가오며 다시 언급될 가능성.','[{"t": "인스타공백 밈 사전 (2026)", "u": "https://www.instablank.com/meme?sort=view&year=2026"}]'::jsonb,'listed','2026-10-26',0),
  ('swings','스윙스 팬은 아님','스윙스팬은아님','❌','화법','칭찬을 늘어놓고 "팬은 아님"을 붙여 오히려 호감을 드러내는 화법.',array['스윙스 팬은 아님','팬은 아님','스윙스 밈']::text[],60,6000,6000,'[{"d": "2026-10-26", "p": 6000}]'::jsonb,'상장 첫날. 9월 유행, HSAD 10월 밈집 대표 밈.','[{"t": "HSAD 월간 2026밈", "u": "https://blog.hsad.co.kr/category/%ED%8A%B8%EB%A0%8C%EB%93%9C/%EC%9D%B4%EB%8B%AC%EC%9D%98%20%ED%8A%B8%EB%A0%8C%EB%93%9C%20%EB%B0%88%EC%A7%91"}, {"t": "인스타공백 밈 사전 (2026)", "u": "https://www.instablank.com/meme?sort=view&year=2026"}]'::jsonb,'listed','2026-10-26',0),
  ('bamti','밤티','밤티','🌰','유행어','별로다, 촌스럽다는 뜻의 장난스러운 디스. 라인플레이 닉네임에서 유래.',array['밤티','밤티 뜻']::text[],58,5800,5800,'[{"d": "2026-10-26", "p": 5800}]'::jsonb,'상장 첫날. 2026년 내내 쓰이는 스테디셀러. 반대말 ''장원영''까지 파생.','[{"t": "여행픽: 밤티·야르·아자스가 뭐야?", "u": "https://www.thetrippick.com/news/articleView.html?idxno=3296"}, {"t": "위픽 2026 트렌디한 밈 아카이브", "u": "https://letter.wepick.kr/post/23942"}]'::jsonb,'listed','2026-10-26',0),
  ('forever','영원할 건가 보다','영원할건가보다','♾️','유행어','끝이 안 보이는 고단한 상황을 역설적으로 표현하는 릴스 밈.',array['영원할 건가 보다','영원할건가보다']::text[],58,5800,5800,'[{"d": "2026-10-26", "p": 5800}]'::jsonb,'상장 첫날. 10월 릴스 밈.','[{"t": "인스타공백 밈 사전 (2026)", "u": "https://www.instablank.com/meme?sort=view&year=2026"}]'::jsonb,'listed','2026-10-26',0),
  ('hoecnic','회크닉','회크닉','🍣','트렌드','수산시장에서 회를 포장해 한강공원에서 먹는 가을 소풍.',array['회크닉','회 피크닉']::text[],57,5700,5700,'[{"d": "2026-10-26", "p": 5700}]'::jsonb,'상장 첫날. 9~10월 가을 나들이 시즌 밈.','[{"t": "인스타공백 밈 사전 (2026)", "u": "https://www.instablank.com/meme?sort=view&year=2026"}]'::jsonb,'listed','2026-10-26',0),
  ('divorce','이혼앤비혼','이혼앤비혼','🎧','유행어','신곡 가사가 다른 말로 들리는 몬더그린에서 시작된 밈.',array['이혼앤비혼','이혼앤비혼 가사']::text[],55,5500,5500,'[{"d": "2026-10-26", "p": 5500}]'::jsonb,'상장 첫날. 10월 신곡 발매 직후 등장.','[{"t": "인스타공백 밈 사전 (2026)", "u": "https://www.instablank.com/meme?sort=view&year=2026"}]'::jsonb,'listed','2026-10-26',0),
  ('bukang','부캉이','부캉이','🦈','캐릭터','부산 북항에 나타난 상어의 애칭. 웹게임·굿즈·기업 마케팅까지.',array['부캉이','부산 상어','북항 상어']::text[],52,5200,5200,'[{"d": "2026-10-26", "p": 5200}]'::jsonb,'상장 첫날. 9월 중순~추석 연휴 정점, 이후 완만한 하락.','[{"t": "인스타공백 밈 사전 (2026)", "u": "https://www.instablank.com/meme?sort=view&year=2026"}]'::jsonb,'listed','2026-10-26',0),
  ('grmonday','그르 먼데이','그르먼데이','📅','짤·영상','영화 장면 문구를 망한 월요일 사진에 붙이는 월요병 인증 밈.',array['그르 먼데이','그르먼데이']::text[],48,4800,4800,'[{"d": "2026-10-26", "p": 4800}]'::jsonb,'상장 첫날. 9~10월 매주 월요일마다 반짝.','[{"t": "인스타공백 밈 사전 (2026)", "u": "https://www.instablank.com/meme?sort=view&year=2026"}]'::jsonb,'listed','2026-10-26',0),
  ('saxophone','색소폰이 커지고 있다','색소폰이커지고있다','🎷','짤·영상','90년대 영화의 불길한 색소폰을 평범한 일상에 깔아 긴장감을 만드는 밈.',array['색소폰이 커지고 있다','색소폰 밈']::text[],47,4700,4700,'[{"d": "2026-10-26", "p": 4700}]'::jsonb,'상장 첫날. 9월 등장.','[{"t": "인스타공백 밈 사전 (2026)", "u": "https://www.instablank.com/meme?sort=view&year=2026"}]'::jsonb,'listed','2026-10-26',0),
  ('pogi','하겠습니다 안 하겠습니다','하겠습니다안하겠습니다','📩','유행어','면접 포기와 진행을 번복하는 갈팡질팡 문자 밈. 9월 포기 밈으로 이어짐.',array['하겠습니다 안 하겠습니다','9월 포기하겠습니다','하겠습니다 안하겠습니다']::text[],45,4500,4500,'[{"d": "2026-10-26", "p": 4500}]'::jsonb,'상장 첫날. 8~9월 정점, 10월 들어 식는 중.','[{"t": "위픽 2026 트렌디한 밈 아카이브", "u": "https://letter.wepick.kr/post/23942"}, {"t": "인스타공백 밈 사전 (2026)", "u": "https://www.instablank.com/meme?sort=view&year=2026"}]'::jsonb,'listed','2026-10-26',0),
  ('kindachic','Kinda Chic To','kindachicto','🌿','화법','돈과 무관한 소소한 성취를 "Kinda chic to…"로 나열하는 캡션.',array['Kinda Chic To','킨다 시크 투']::text[],42,4200,4200,'[{"d": "2026-10-26", "p": 4200}]'::jsonb,'상장 첫날. 4월 말부터 9월까지 길게 유행.','[{"t": "인스타공백 밈 사전 (2026)", "u": "https://www.instablank.com/meme?sort=view&year=2026"}]'::jsonb,'listed','2026-10-26',0),
  ('janghj','장항준적 사고','장항준적사고','🎬','유행어','남의 시선보다 내 행복이 먼저인 초긍정 마인드. 원영적 사고의 후예.',array['장항준적 사고','장항준적사고']::text[],40,4000,4000,'[{"d": "2026-10-26", "p": 4000}]'::jsonb,'상장 첫날. 2~3월 정점 이후 스테디.','[{"t": "2026 상반기 유행 밈 총정리", "u": "https://oflouis.dev/trends/trending-memes-2026-h1/"}, {"t": "위픽 2026 트렌디한 밈 아카이브", "u": "https://letter.wepick.kr/post/23942"}]'::jsonb,'listed','2026-10-26',0),
  ('nanri','난리자베스','난리자베스','👑','유행어','난리 났다를 우아하게 변형한 호들갑 표현.',array['난리자베스','진짜 난리난 난리자베스']::text[],38,3800,3800,'[{"d": "2026-10-26", "p": 3800}]'::jsonb,'상장 첫날. 1월 확산, 상반기 내내 사용.','[{"t": "2026 상반기 유행 밈 총정리", "u": "https://oflouis.dev/trends/trending-memes-2026-h1/"}, {"t": "위픽 2026 트렌디한 밈 아카이브", "u": "https://letter.wepick.kr/post/23942"}]'::jsonb,'listed','2026-10-26',0),
  ('jota','좋다 쑥부르스','좋다쑥부르스','🤙','유행어','새끼손가락과 엄지를 펴고 "좋다"를 외치는 손동작. 김해준 부캐에서 유래.',array['좋다 쑥부르스','좋다 밈','쑥부르스']::text[],36,3600,3600,'[{"d": "2026-10-26", "p": 3600}]'::jsonb,'상장 첫날. 2026년 초 시작해 꾸준히 쓰이는 중.','[{"t": "2026 상반기 유행 밈 총정리", "u": "https://oflouis.dev/trends/trending-memes-2026-h1/"}, {"t": "여행픽: 밤티·야르·아자스가 뭐야?", "u": "https://www.thetrippick.com/news/articleView.html?idxno=3296"}]'::jsonb,'listed','2026-10-26',0),
  ('yar','야르','야르','🙌','유행어','앗싸, 오예처럼 기쁨을 드러내는 감탄사.',array['야르','야르 뜻']::text[],35,3500,3500,'[{"d": "2026-10-26", "p": 3500}]'::jsonb,'상장 첫날. 2025년 재유행 후 2026년에도 사용.','[{"t": "여행픽: 밤티·야르·아자스가 뭐야?", "u": "https://www.thetrippick.com/news/articleView.html?idxno=3296"}]'::jsonb,'listed','2026-10-26',0),
  ('geoje','거제 야호','거제야호','⛰️','유행어','맥락 없이 당당하게 외치는 인사 밈.',array['거제 야호','거제야호']::text[],34,3400,3400,'[{"d": "2026-10-26", "p": 3400}]'::jsonb,'상장 첫날. 5월 유행.','[{"t": "위픽 2026 트렌디한 밈 아카이브", "u": "https://letter.wepick.kr/post/23942"}]'::jsonb,'listed','2026-10-26',0),
  ('yunjeong','윤정아 왜요쌤 챌린지','윤정아왜요쌤챌린지','🙋','챌린지','하지 말라던 걸 한 상황을 콜앤리스폰스로 놀리는 챌린지.',array['윤정아 왜요쌤 챌린지','윤정아 챌린지','왜요쌤']::text[],32,3200,3200,'[{"d": "2026-10-26", "p": 3200}]'::jsonb,'상장 첫날. 1월 시작, 상반기 대표 챌린지. 지금은 하락세.','[{"t": "2026 상반기 유행 밈 총정리", "u": "https://oflouis.dev/trends/trending-memes-2026-h1/"}, {"t": "위픽 2026 트렌디한 밈 아카이브", "u": "https://letter.wepick.kr/post/23942"}]'::jsonb,'listed','2026-10-26',0),
  ('nyanya','냐냐냥','냐냐냥','🐾','유행어','정보를 살짝 가리고 댓글을 유도하는 포맷.',array['냐냐냥','냐냐냥 밈']::text[],30,3000,3000,'[{"d": "2026-10-26", "p": 3000}]'::jsonb,'상장 첫날. 3월 재유행 후 브랜드 계정에서 가끔 쓰임.','[{"t": "2026 상반기 유행 밈 총정리", "u": "https://oflouis.dev/trends/trending-memes-2026-h1/"}, {"t": "위픽 2026 트렌디한 밈 아카이브", "u": "https://letter.wepick.kr/post/23942"}]'::jsonb,'listed','2026-10-26',0)
on conflict (id) do nothing;

insert into meme_state (id,data_date,note,log) values ('current','2026-10-26','첫 상장: 2026년 밈 정리 사이트와 월간 밈집 기준 27개','[]') on conflict (id) do nothing;
