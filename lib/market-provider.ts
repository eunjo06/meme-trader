import {env} from 'cloudflare:workers';
import {getMarket,buildNaverMarket,memes,type MarketItem} from './market';
import {fetchAllMemeTrends,readNaverCredentials,trendDateRange} from './naver-api-hub';
type Snapshot={items:MarketItem[];source:'sample'|'naver';updatedAt:number;dataDate?:string};
let cached:{key:string;value:Snapshot;expires:number}|null=null;
let inflight:{key:string;promise:Promise<Snapshot>}|null=null;
export function naverCredentials(){
 // Worker bindings first, Node/system environment second. Values stay on the server.
 const values={...(typeof process!=='undefined'?process.env:{}),...env};
 return readNaverCredentials(values);
}
export async function getMarketSnapshot():Promise<Snapshot>{
 const credentials=naverCredentials();
 if(!credentials)return {items:getMarket(),source:'sample',updatedAt:Date.now()};
 const range=trendDateRange(),key=`${range.startDate}:${range.endDate}:${credentials.clientId}`;
 if(cached?.key===key&&cached.expires>Date.now())return cached.value;
 if(inflight?.key===key)return inflight.promise;
 const promise=(async()=>{
  const data=await fetchAllMemeTrends(credentials,memes.map(m=>({groupName:m.id,keywords:m.keywords})),range);
  // A common 0~100 game index; NAVER's raw ratios are available at /api/naver/trends.
  const items=buildNaverMarket(data.trends);
  const value:Snapshot={items,source:'naver',updatedAt:Date.now(),dataDate:range.endDate};
  cached={key,value,expires:Date.now()+15*60000};return value;
 })();
 inflight={key,promise};
 try{return await promise;}finally{if(inflight?.promise===promise)inflight=null;}
}
