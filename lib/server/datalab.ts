/** Naver DataLab search trends: real Korean search interest, used to move prices once a day.
 *  Keys come from NAVER_CLIENT_ID / NAVER_CLIENT_SECRET (developers.naver.com app with 데이터랩(검색어트렌드)). */
import {koreaDay,type Meme} from '../game';
import type {Report} from './research';

const GROUPS_PER_CALL=5,RECENT_DAYS=3,WINDOW_DAYS=10;

export type Trend={recent:number;prev:number};
type Fetch=typeof fetch;

export const datalabEnabled=()=>!!(process.env.NAVER_CLIENT_ID?.trim()&&process.env.NAVER_CLIENT_SECRET?.trim());

type DatalabResult={results?:Array<{title:string;data:Array<{period:string;ratio:number}>}>};
/** Naver has two doors for the same data: the old Developers Center (keys issued before 2026-07-31, valid until 2027-06-30)
 *  and NAVER API HUB on NAVER Cloud (newer keys). Same body and response, different host and header names.
 *  We try the last door that worked first and fall back to the other on an auth error. */
const DOORS=[
 {name:'개발자센터',url:'https://openapi.naver.com/v1/datalab/search',id:'X-Naver-Client-Id',secret:'X-Naver-Client-Secret'},
 {name:'API HUB',url:'https://naverapihub.apigw.ntruss.com/search-trend/v1/search',id:'X-NCP-APIGW-API-KEY-ID',secret:'X-NCP-APIGW-API-KEY'},
] as const;
const doorHolder=globalThis as {__datalabDoor?:number};

/** One DataLab call. Retries once on rate limits / server errors, which Naver returns now and then. */
export async function callDatalab(body:unknown,fetchImpl:Fetch=fetch):Promise<DatalabResult>{
 const first=doorHolder.__datalabDoor??0,errors:string[]=[];
 for(const i of [first,1-first]){
  const door=DOORS[i];
  for(let attempt=0;;attempt++){
   const res=await fetchImpl(door.url,{method:'POST',headers:{[door.id]:process.env.NAVER_CLIENT_ID!.trim(),[door.secret]:process.env.NAVER_CLIENT_SECRET!.trim(),'Content-Type':'application/json'},body:JSON.stringify(body)});
   if(res.ok){doorHolder.__datalabDoor=i;return await res.json() as DatalabResult;}
   if(attempt===0&&(res.status===429||res.status>=500)){await new Promise(r=>setTimeout(r,1500));continue;}
   const msg=`${door.name} ${res.status}: ${(await res.text()).slice(0,160)}`;
   if(res.status===401||res.status===403){errors.push(msg);break;}
   throw new Error(`데이터랩 ${msg}`);
  }
 }
 throw new Error(`데이터랩 인증 실패 — ${errors.join(' / ')}`);
}

/** Tiny live check for the health page: is the key valid and does it have DataLab access? */
export async function checkDatalab(now=Date.now(),fetchImpl:Fetch=fetch){
 if(!datalabEnabled())return '키 없음 (NAVER_CLIENT_ID / NAVER_CLIENT_SECRET)';
 try{
  const j=await callDatalab({startDate:koreaDay(now-3*86400e3),endDate:koreaDay(now-86400e3),timeUnit:'date',keywordGroups:[{groupName:'밈',keywords:['밈']}]},fetchImpl);
  return j.results?.length?`정상 (${DOORS[doorHolder.__datalabDoor??0].name})`:'응답은 왔지만 데이터가 비어 있어요';
 }catch(e){return (e as Error).message;}
}

const mean=(xs:number[])=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:0;

/** Daily search ratios for each listed meme over the last WINDOW_DAYS full days (today is partial, so it ends yesterday).
 *  DataLab scales every call to its own max, so we only compare a meme with itself: last 3 days vs the days before. */
export async function fetchTrends(memes:Meme[],now=Date.now(),fetchImpl:Fetch=fetch){
 const listed=memes.filter(m=>m.status==='listed').sort((a,b)=>b.score-a.score);
 const end=koreaDay(now-86400e3),start=koreaDay(now-WINDOW_DAYS*86400e3);
 const out=new Map<string,Trend>();
 for(let i=0;i<listed.length;i+=GROUPS_PER_CALL){
  // Neighbours by score share a call, so one huge meme doesn't flatten the small ones to 0.
  const batch=listed.slice(i,i+GROUPS_PER_CALL);
  const j=await callDatalab({startDate:start,endDate:end,timeUnit:'date',
   keywordGroups:batch.map(m=>({groupName:m.id,keywords:[...new Set([m.name,...m.keywords])].slice(0,5)}))},fetchImpl);
  for(const r of j.results??[]){
   const byDay=new Map(r.data.map(p=>[p.period,p.ratio]));
   const days:number[]=[];
   for(let d=WINDOW_DAYS;d>=1;d--)days.push(byDay.get(koreaDay(now-d*86400e3))??0);
   out.set(r.title,{recent:mean(days.slice(-RECENT_DAYS)),prev:mean(days.slice(0,-RECENT_DAYS))});
  }
 }
 return out;
}

/** Turn trends into score proposals. Search volume beats the AI's guess for every meme DataLab covered;
 *  applyReport still caps each move, so a spike can't jump the price in one go. */
export function mergeTrends(report:Report,memes:Meme[],trends:Map<string,Trend>):{report:Report;checked:string[]}{
 const updates=report.updates.filter(u=>!trends.has(u.id));
 const checked:string[]=[];
 for(const m of memes){
  const t=trends.get(m.id);
  if(!t||m.status!=='listed')continue;
  checked.push(m.id);
  const ai=report.updates.find(u=>u.id===m.id);
  if(t.recent<=0&&t.prev<=0){updates.push({id:m.id,score:Math.max(1,m.score-5),evidence:false,why:'네이버 검색량이 거의 잡히지 않아 화제성이 식었어요.',sources:ai?.sources});continue;}
  const ratio=t.prev>0?t.recent/t.prev:2;
  const pct=Math.round((ratio-1)*100);
  updates.push({id:m.id,score:Math.round(m.score*ratio),evidence:true,sources:ai?.sources,
   why:Math.abs(pct)<5?'네이버 검색량이 지난주와 비슷하게 유지되고 있어요.':`최근 3일 네이버 검색량이 그 전보다 ${Math.abs(pct)}% ${pct>0?'늘었어요':'줄었어요'}.`});
 }
 return {report:{...report,updates},checked};
}
