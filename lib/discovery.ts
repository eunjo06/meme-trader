/** Meme collection: gather candidates, screen them with real signals, and leave the final call to an admin. */
import {CATEGORIES,colorFor,listingIdFor,normalizeName,symbolFor,type Listing} from './market';
import {getStore,type ListingRow} from './store';
import {fetchAllMemeTrends,trendDateRange} from './naver-api-hub';
import {anchorKeyword,naverCredentials} from './market-provider';
import {checkKeyword,popularTitles,youtubeKey,type KeywordCheck} from './youtube';
import {fetchGoogleTrends} from './google-trends';

export type Proposal={name:string;keywords:string[];category:string;emoji:string;description:string;source:string;evidence?:string};
export type Screening={
 checkedAt:string;recommend:'pass'|'hold'|'fail';reasons:string[];
 naver?:{level7:number;growth:number|null;latest:number|null;anchor:string;series:number[]}|{error:string};
 youtube?:Omit<KeywordCheck,'keyword'|'checkedPeriodDays'>|{error:string};
};
// Tunable in env. Levels are relative to the anchor keyword ('밈' = 1.0).
const num=(name:string,fallback:number)=>{const v=Number(process.env[name]);return Number.isFinite(v)&&v>0?v:fallback;};
export const thresholds=()=>({minLevel:num('SCREEN_MIN_LEVEL',0.02),hotLevel:num('SCREEN_HOT_LEVEL',0.1),minGrowth:num('SCREEN_MIN_GROWTH',1.3),deadLevel:num('SCREEN_DEAD_LEVEL',0.002)});

// ---- Candidate extraction -------------------------------------------------
const claudeKey=()=>process.env.ANTHROPIC_API_KEY?.trim()||null;
/** Pull meme names out of noisy titles. Without an Anthropic key the raw trend keywords are used. */
async function extractWithClaude(trendLines:string[],videoTitles:string[],known:string[]):Promise<Proposal[]>{
 const prompt=`너는 한국 인터넷 밈 거래소의 상장 담당자야. 아래 오늘의 한국 구글 급상승 검색어와 유튜브 인기 영상 제목에서 "인터넷 밈"이 될 만한 것만 골라.
밈 = 유행어, 챌린지, 캐릭터·짤, 반복해서 패러디되는 장면이나 노래. 일반 뉴스, 사건사고, 정치, 스포츠 경기 결과, 연예인 이름 그 자체, 상품·광고, 드라마·예능 제목 그 자체는 제외해.
이미 상장된 밈(중복 금지): ${known.join(', ')||'없음'}

[구글 급상승]
${trendLines.join('\n')||'(없음)'}

[유튜브 인기 영상 제목]
${videoTitles.join('\n')||'(없음)'}

밈이 하나도 없으면 []만 출력해. 있으면 최대 8개를 아래 JSON 배열로만 출력해. 설명 문장, 코드블록 금지.
[{"name":"밈 이름(짧게, 사람들이 검색하는 말)","keywords":["네이버에서 검색될 표현 1~3개"],"category":"${CATEGORIES.join('|')}","emoji":"이모지 1개","description":"40자 이내 한 줄 소개","evidence":"근거가 된 검색어나 영상 제목"}]`;
 const r=await fetch('https://api.anthropic.com/v1/messages',{method:'POST',signal:AbortSignal.timeout(45000),
  headers:{'content-type':'application/json','x-api-key':claudeKey()!,'anthropic-version':'2023-06-01'},
  body:JSON.stringify({model:process.env.ANTHROPIC_MODEL?.trim()||'claude-haiku-5-5',max_tokens:1500,messages:[{role:'user',content:prompt}]})});
 const body=await r.json() as {content?:Array<{type:string;text?:string}>;error?:{message?:string}};
 if(!r.ok)throw new Error(`Claude 요청 실패: ${body.error?.message??r.status}`);
 const text=(body.content??[]).filter(c=>c.type==='text').map(c=>c.text).join('');
 const json=text.slice(text.indexOf('['),text.lastIndexOf(']')+1);
 if(!json)return [];
 const raw=JSON.parse(json) as Array<Partial<Proposal>>;
 return raw.flatMap(p=>{
  const name=String(p.name??'').trim().slice(0,30);
  if(!name)return [];
  const keywords=[...new Set([name,...(Array.isArray(p.keywords)?p.keywords:[])].map(k=>String(k).trim().slice(0,30)).filter(Boolean))].slice(0,5);
  return [{name,keywords,category:CATEGORIES.includes(p.category as never)?p.category!:'기타',emoji:String(p.emoji??'✨').slice(0,4)||'✨',
   description:String(p.description??'').slice(0,60),source:'ai',evidence:String(p.evidence??'').slice(0,200)}];
 });
}

export async function gatherProposals(known:string[]):Promise<{proposals:Proposal[];notes:string[]}>{
 const notes:string[]=[];
 const [google,videos]=await Promise.all([
  fetchGoogleTrends().catch(e=>{notes.push(`구글 급상승: ${(e as Error).message}`);return [];}),
  youtubeKey()?popularTitles().catch(e=>{notes.push(`유튜브 인기: ${(e as Error).message}`);return [] as string[];}):Promise.resolve([] as string[]),
 ]);
 notes.push(`구글 급상승 ${google.length}개, 유튜브 인기 영상 ${videos.length}개 확인`);
 if(claudeKey()){
  try{
   const lines=google.map(g=>`${g.keyword} (${g.trafficLabel})${g.newsTitles.length?' — '+g.newsTitles.join(' / '):''}`);
   const proposals=await extractWithClaude(lines,videos,known);
   notes.push(`AI가 밈 후보 ${proposals.length}개 추림`);
   return {proposals,notes};
  }catch(e){notes.push(`AI 추출 실패, 급상승 검색어 그대로 사용: ${(e as Error).message}`);}
 }
 // No AI: raw trending keywords; screening will auto-reject the news ones.
 return {proposals:google.slice(0,10).map(g=>({name:g.keyword.slice(0,30),keywords:[g.keyword.slice(0,30)],category:'기타',emoji:'✨',description:'',source:'google',evidence:g.newsTitles.join(' / ')})),notes};
}

// ---- Listing rows ---------------------------------------------------------
export async function addCandidate(p:Proposal,requestedBy:string|null=null):Promise<{row:ListingRow;created:boolean}>{
 const store=getStore(),nameKey=normalizeName(p.name);
 if(!nameKey)throw new Error('밈 이름을 확인해 주세요.');
 const existing=await store.findListingByKey(nameKey);
 if(existing)return {row:existing,created:false};
 const all=await store.listListings();
 const row:ListingRow={
  id:listingIdFor(p.name,new Set(all.map(r=>r.id))),symbol:symbolFor(p.name,new Set(all.map(r=>r.symbol))),
  name:p.name,nameKey,emoji:p.emoji||'✨',category:p.category||'기타',description:p.description||'',
  keywords:p.keywords.length?p.keywords:[p.name],color:colorFor(nameKey),views:0,viewsSource:'none',status:'candidate',
  source:p.source,requestedBy,screening:p.evidence?{evidence:p.evidence}:null,createdAt:new Date().toISOString(),listedAt:null,viewsUpdatedAt:null,
 };
 const created=await store.insertListing(row);
 return {row:created?row:(await store.findListingByKey(nameKey))??row,created};
}

// ---- Screening ------------------------------------------------------------
const mean=(xs:number[])=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:0;
export async function screen(rows:Listing[]):Promise<Map<string,Screening>>{
 const out=new Map<string,Screening>(),t=thresholds();
 const naver=new Map<string,Screening['naver']>(),credentials=naverCredentials();
 if(credentials&&rows.length){
  try{
   const data=await fetchAllMemeTrends(credentials,rows.map(r=>({groupName:r.id,keywords:r.keywords})),trendDateRange(),fetch,anchorKeyword());
   for(const trend of data.trends){
    const series=trend.scaledData.map(p=>Math.round(p.score*10000)/10000);
    const last7=series.slice(-7),before=series.slice(0,-7);
    const level7=mean(last7),base=mean(before);
    naver.set(trend.title,{level7,growth:base>0?level7/base:null,latest:trend.anchorScore,anchor:data.referenceKeyword,series});
   }
  }catch(e){for(const r of rows)naver.set(r.id,{error:(e as Error).message});}
 }
 for(const r of rows){
  const reasons:string[]=[];
  let youtube:Screening['youtube'];
  if(youtubeKey()){
   try{const c=await checkKeyword(r.keywords[0]??r.name);youtube={videoCount:c.videoCount,totalViews:c.totalViews,totalLikes:c.totalLikes,memeWordMatches:c.memeWordMatches,likelyMeme:c.likelyMeme,videos:c.videos};}
   catch(e){youtube={error:(e as Error).message};}
  }
  const n=naver.get(r.id),nv=n&&!('error' in n)?n:null,yt=youtube&&!('error' in youtube)?youtube:null;
  if(nv)reasons.push(`네이버 최근 7일 검색 수준 ${(nv.level7*100).toFixed(1)} ('${nv.anchor}'=100)`+(nv.growth!==null?`, 이전 대비 ${nv.growth.toFixed(2)}배`:''));
  if(yt)reasons.push(`유튜브 쇼츠 7일 ${yt.videoCount}개 · 조회수 ${yt.totalViews.toLocaleString('ko-KR')} · 밈 단어 ${yt.memeWordMatches}회`);
  let recommend:Screening['recommend']='hold';
  if(!nv&&!yt)reasons.push('심사에 쓸 데이터가 없어요 (네이버·유튜브 키 확인)');
  else if((nv&&nv.level7<t.deadLevel)&&(!yt||yt.totalViews<10000)){recommend='fail';reasons.push('검색도 영상도 거의 없음');}
  else if(yt?.likelyMeme&&(!nv||nv.level7>=t.minLevel)){recommend='pass';reasons.push('유튜브에서 밈으로 소비되는 중');}
  else if(nv&&nv.level7>=t.hotLevel&&(nv.growth??0)>=t.minGrowth){recommend='pass';reasons.push('검색량이 높고 오르는 중');}
  else if(yt&&!yt.likelyMeme&&yt.memeWordMatches===0&&r.category==='기타')reasons.push('밈보다는 뉴스성 검색어로 보여요');
  out.set(r.id,{checkedAt:new Date().toISOString(),recommend,reasons,naver:n,youtube});
 }
 return out;
}

export async function screenAndSave(rows:ListingRow[],autoReject:boolean){
 const store=getStore(),results=await screen(rows);
 for(const r of rows){
  const s=results.get(r.id)!;
  const evidence=(r.screening as {evidence?:string}|null)?.evidence;
  // Auto-reject only clear misses from automatic sources; user requests always reach the admin.
  const status=autoReject&&s.recommend==='fail'&&r.source!=='user'?'rejected' as const:r.status;
  await store.updateListing(r.id,{screening:{...s,evidence},status});
 }
 return results;
}

/** Real reward basis: total views of the keyword's top Korean shorts this week. */
export async function refreshViews(rows:ListingRow[]){
 const store=getStore();let updated=0;
 for(const r of rows){
  try{const check=await checkKeyword(r.keywords[0]??r.name);
   await store.updateListing(r.id,{views:check.totalViews,viewsSource:'youtube',viewsUpdatedAt:new Date().toISOString()});updated++;}
  catch(e){console.error('views',r.id,e);break;}
 }
 return updated;
}

/** The daily job. Quota per run: NAVER ≈ 3 + listed/4 calls, YouTube ≈ 100×(screened+views) units of 10,000. */
export async function runDailyJob({discover=true,screenLimit=12,viewsLimit=10}={}){
 const store=getStore(),log:string[]=[];
 const all=await store.listListings();
 if(discover){
  const {proposals,notes}=await gatherProposals(all.filter(r=>r.status==='listed').map(r=>r.name));
  log.push(...notes);
  let added=0;for(const p of proposals){try{if((await addCandidate(p)).created)added++;}catch(e){log.push(`후보 추가 실패(${p.name}): ${(e as Error).message}`);}}
  log.push(`새 후보 ${added}개 추가`);
 }
 const pending=(await store.listListings(['candidate'])).filter(r=>!(r.screening as Screening|null)?.recommend)
  .sort((a,b)=>Number(b.source==='user')-Number(a.source==='user')).slice(0,screenLimit);
 if(pending.length){
  const results=await screenAndSave(pending,true);
  const counts={pass:0,hold:0,fail:0};for(const s of results.values())counts[s.recommend]++;
  log.push(`후보 ${pending.length}개 심사: 추천 ${counts.pass} · 보류 ${counts.hold} · 탈락 ${counts.fail}`);
 }
 if(youtubeKey()&&viewsLimit>0){
  const stale=(await store.listListings(['listed'])).sort((a,b)=>(a.viewsUpdatedAt??'').localeCompare(b.viewsUpdatedAt??'')).slice(0,viewsLimit);
  log.push(`상장 밈 ${await refreshViews(stale)}개 조회수 갱신`);
 }
 return log;
}
