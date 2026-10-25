/** Google Trends "trending now" RSS for Korea. No key needed; mostly news, so it only feeds candidates. */
import {XMLParser} from 'fast-xml-parser';
const RSS_URL='https://trends.google.com/trending/rss?geo=KR';
export function parseTraffic(value:string):number{
 const raw=value.replace(/[,+\s]/g,'').replace(/검색|회/g,'').toUpperCase();
 if(raw.includes('억'))return Number.parseFloat(raw.replace('억',''))*100_000_000;
 if(raw.includes('만'))return Number.parseFloat(raw.replace('만',''))*10_000;
 if(raw.includes('천'))return Number.parseFloat(raw.replace('천',''))*1_000;
 const match=raw.match(/^([\d.]+)([KMB])?$/);
 if(!match)return 0;
 const n=Number(match[1]),unit=match[2];
 return unit==='K'?n*1e3:unit==='M'?n*1e6:unit==='B'?n*1e9:n;
}
export type GoogleTrend={rank:number;keyword:string;traffic:number;trafficLabel:string;publishedAt:string|null;newsTitles:string[]};
export function parseTrendsRss(xml:string):GoogleTrend[]{
 const parsed=new XMLParser({ignoreAttributes:false,trimValues:true}).parse(xml);
 const raw=parsed?.rss?.channel?.item??[];
 const items:Record<string,unknown>[]=Array.isArray(raw)?raw:[raw];
 return items.map((item,i)=>{
  const news=item['ht:news_item'];const newsList=(Array.isArray(news)?news:news?[news]:[]) as Record<string,unknown>[];
  const trafficLabel=String(item['ht:approx_traffic']??'0');
  return {rank:i+1,keyword:String(item.title??'').trim(),traffic:parseTraffic(trafficLabel),trafficLabel,
   publishedAt:item.pubDate?new Date(String(item.pubDate)).toISOString():null,
   newsTitles:newsList.map(n=>String(n['ht:news_item_title']??'')).filter(Boolean).slice(0,2)};
 }).filter(t=>t.keyword);
}
export async function fetchGoogleTrends():Promise<GoogleTrend[]>{
 const r=await fetch(RSS_URL,{headers:{'User-Agent':'Mozilla/5.0 (compatible; MemeExchange/1.0)','Accept-Language':'ko-KR,ko;q=0.9'},signal:AbortSignal.timeout(10000),cache:'no-store'});
 if(!r.ok)throw new Error(`Google RSS 오류: ${r.status}`);
 return parseTrendsRss(await r.text());
}
