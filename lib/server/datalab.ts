/** Naver DataLab search trends: real Korean search interest, used to move prices once a day.
 *  Keys come from NAVER_CLIENT_ID / NAVER_CLIENT_SECRET (developers.naver.com app with 데이터랩(검색어트렌드)). */
import {koreaDay,type Meme} from '../game';
import type {Report} from './research';

const URL='https://openapi.naver.com/v1/datalab/search';
const GROUPS_PER_CALL=5,RECENT_DAYS=3,WINDOW_DAYS=10;

export type Trend={recent:number;prev:number};
type Fetch=typeof fetch;

export const datalabEnabled=()=>!!(process.env.NAVER_CLIENT_ID?.trim()&&process.env.NAVER_CLIENT_SECRET?.trim());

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
  const res=await fetchImpl(URL,{method:'POST',headers:{'X-Naver-Client-Id':process.env.NAVER_CLIENT_ID!.trim(),'X-Naver-Client-Secret':process.env.NAVER_CLIENT_SECRET!.trim(),'Content-Type':'application/json'},
   body:JSON.stringify({startDate:start,endDate:end,timeUnit:'date',
    keywordGroups:batch.map(m=>({groupName:m.id,keywords:[...new Set([m.name,...m.keywords])].slice(0,5)}))})});
  if(!res.ok)throw new Error(`데이터랩 ${res.status}: ${(await res.text()).slice(0,200)}`);
  const j=await res.json() as {results?:Array<{title:string;data:Array<{period:string;ratio:number}>}>};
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
