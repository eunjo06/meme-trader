/** Trend report: a snapshot of one price update (new listings, movers, delistings), saved after every run. */
import {changeOf,type Meme} from '../game';

export type ReportItem={id:string;name:string;emoji:string;category:string;price:number;pct:number;why:string;source:{t:string;u:string}|null};
export type MarketReport={
 key:string;day:string;slot:number;createdAt:string;
 summary:string;
 stats:{listed:number;up:number;down:number;avgPct:number};
 newListings:ReportItem[];risers:ReportItem[];fallers:ReportItem[];
 delisted:{id:string;name:string;emoji:string}[];
};
const SLOT_NAMES=['아침','오후','저녁'];
export const reportTitle=(r:Pick<MarketReport,'day'|'slot'>)=>`${r.day.slice(5).replace('-','/')} ${SLOT_NAMES[r.slot]??''} 밈 트렌드 리포트`;

const round=(n:number)=>Math.round(n*10)/10;
const item=(m:Meme):ReportItem=>({id:m.id,name:m.name,emoji:m.emoji,category:m.category,price:m.price,pct:round(changeOf(m)),why:m.why,
 source:m.sources?.[0]?{t:m.sources[0].t,u:m.sources[0].u}:null});

/** before = memes as they were, after = memes as saved by this run, added = memes listed by this run. */
export function buildReport({before,after,added,key,day,slot,summary,now}:{before:Meme[];after:Meme[];added:Meme[];key:string;day:string;slot:number;summary:string;now:number}):MarketReport{
 const was=new Map(before.map(m=>[m.id,m]));
 const newIds=new Set(added.map(m=>m.id));
 const listed=after.filter(m=>m.status==='listed');
 const movers=listed.filter(m=>!newIds.has(m.id)&&m.prev>0);
 const byPct=[...movers].sort((a,b)=>changeOf(b)-changeOf(a));
 const pcts=movers.map(changeOf);
 return {
  key,day,slot,createdAt:new Date(now).toISOString(),summary,
  stats:{listed:listed.length,up:pcts.filter(p=>p>0).length,down:pcts.filter(p=>p<0).length,avgPct:round(pcts.length?pcts.reduce((a,b)=>a+b,0)/pcts.length:0)},
  newListings:added.map(item),
  risers:byPct.filter(m=>changeOf(m)>0).slice(0,3).map(item),
  fallers:byPct.filter(m=>changeOf(m)<0).reverse().slice(0,3).map(item),
  delisted:after.filter(m=>m.status==='delisted'&&was.get(m.id)?.status==='listed').map(m=>({id:m.id,name:m.name,emoji:m.emoji})),
 };
}
