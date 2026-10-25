-- 밈 거래소 (meme-trader) 테이블. Supabase 대시보드 → SQL Editor에 붙여넣고 Run.
-- 다른 프로젝트와 같은 Supabase를 써도 겹치지 않게 모든 테이블 이름이 meme_ 로 시작해요.
-- 서버는 service key로만 접근하고, RLS를 켜 두어 브라우저(anon key)에서는 아무것도 못 읽어요.

create table if not exists meme_accounts (
  id text primary key,
  data jsonb not null,
  version integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists meme_listings (
  id text primary key,
  name text not null,
  name_key text not null unique,
  symbol text not null unique,
  emoji text not null default '✨',
  category text not null default '기타',
  description text not null default '',
  keywords text[] not null,
  color text not null default '#e8ecef',
  status text not null default 'candidate' check (status in ('candidate','listed','rejected','delisted')),
  source text not null default 'admin',
  requested_by text,
  screening jsonb,
  views bigint not null default 0,
  views_source text not null default 'none',
  views_updated_at timestamptz,
  created_at timestamptz not null default now(),
  listed_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists meme_listings_status on meme_listings (status);
create index if not exists meme_listings_requested on meme_listings (requested_by, created_at);

create table if not exists meme_market (
  id text primary key,
  data jsonb,
  data_date text,
  refresh_started_at timestamptz,
  updated_at timestamptz not null default now()
);

create table if not exists meme_prices (
  meme_id text not null,
  day date not null,
  score double precision not null,
  price integer not null,
  primary key (meme_id, day)
);

alter table meme_accounts enable row level security;
alter table meme_listings enable row level security;
alter table meme_market enable row level security;
alter table meme_prices enable row level security;

-- 처음 상장된 밈 10개 (조회수는 유튜브 갱신 전까지 샘플 값)
insert into meme_listings (id,name,name_key,symbol,emoji,category,description,keywords,color,status,source,views,views_source,created_at,listed_at) values
  ('lucky','원영적 사고','원영적사고','LUCKY','🍀','유행어','어떤 상황이든 럭키비키. 긍정의 힘에 투자하세요.',array['원영적 사고','럭키비키'],'#e7f5d5','listed','seed',1000000,'sample',now(),now()),
  ('chill','칠 가이','칠가이','CHILL','😎','캐릭터','그냥 여유로운 사람. 세상이 급해도 나는 칠해.',array['칠가이','chill guy'],'#e9e4ff','listed','seed',2000000,'sample',now(),now()),
  ('ping','티니핑','티니핑','PING','💖','캐릭터','끝없이 늘어나는 핑의 세계. 귀여움은 강하다.',array['티니핑'],'#ffe4f0','listed','seed',3500000,'sample',now(),now()),
  ('cat','고양이 밈','고양이밈','MEOW','🐱','동물','인터넷의 영원한 주인공, 고양이의 다양한 밈.',array['고양이 밈'],'#fff0d8','listed','seed',4800000,'sample',now(),now()),
  ('maratang','마라탕후루','마라탕후루','MARA','🍡','챌린지','한 번 들으면 머릿속을 떠나지 않는 그 리듬.',array['마라탕후루'],'#ffe6df','listed','seed',850000,'sample',now(),now()),
  ('skibidi','스키비디','스키비디','SKBD','🚽','캐릭터','설명이 필요 없는, 아니 설명하기 어려운 세계관.',array['스키비디'],'#e3edff','listed','seed',6200000,'sample',now(),now()),
  ('sigma','시그마 보이','시그마보이','SIGMA','🗿','챌린지','짧은 영상과 함께 퍼지는 중독성 있는 사운드.',array['시그마 보이'],'#e8ecef','listed','seed',1600000,'sample',now(),now()),
  ('doge','도지','도지','DOGE','🐕','동물','코인이 아닌 밈. 인터넷 클래식 시바견의 관심도.',array['도지 밈','도지밈','doge meme'],'#fff1bf','listed','seed',2800000,'sample',now(),now()),
  ('npc','NPC 챌린지','npc챌린지','NPC','🎮','챌린지','똑같은 동작, 똑같은 대사. 반복이 만드는 유행.',array['NPC 챌린지'],'#e2f4ef','listed','seed',420000,'sample',now(),now()),
  ('jung','중요한 건 꺾이지 않는 마음','중요한건꺾이지않는마음','HEART','🔥','유행어','다시 일어나게 하는 한 문장. 중꺾마.',array['중꺾마'],'#ffeadc','listed','seed',1200000,'sample',now(),now())
on conflict (id) do nothing;
