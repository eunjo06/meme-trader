import {getMarket,buildNaverMarket,withListing,type Listing,type MarketItem} from './market';
import {DEFAULT_ANCHOR_KEYWORD,fetchAllMemeTrends,readNaverCredentials,trendDateRange,type MemeTrend} from './naver-api-hub';
import {getStore,type Snapshot,type ListingRow} from './store';

export function naverCredentials(){return readNaverCredentials(process.env);}
export const anchorKeyword=()=>process.env.NAVER_ANCHOR_KEYWORD?.trim()||DEFAULT_ANCHOR_KEYWORD;
const REFRESH_LOCK_MS=3*60000;
const MEMORY_TTL_MS=60000;
let cached:{value:Snapshot;expires:number}|null=null;
let inflight:Promise<Snapshot>|null=null;

/** Listed memes trade; delisted ones stay quoted so holders can still value and sell them. */
export async function tradableListings(){return (await getStore().listListings(['listed','delisted'])) as ListingRow[];}

function merge(listings:Listing[],items:MarketItem[]){
 return listings.flatMap(l=>{const item=items.find(i=>i.id===l.id);return item?[withListing(item,l)]:[];});
}
function pricePoints(items:MarketItem[]){
 return items.flatMap(i=>{const last=i.history.at(-1);if(!last||i.price===null)return [];
  return [{memeId:i.id,day:new Date(last.time+9*3600000).toISOString().slice(0,10),score:(i.index??0)/100,price:i.price}];});
}

/** Fetch NAVER data for the given listings and merge into the stored snapshot.
 * Every request carries the same anchor keyword and date range, so partial refreshes
 * (e.g. one newly listed meme) are comparable with the rest of the snapshot. */
export async function refreshNaverSnapshot(listings:Listing[],previous:Snapshot|null,onlyIds?:Set<string>){
 const credentials=naverCredentials();
 if(!credentials)throw new Error('NAVER credentials missing');
 const range=trendDateRange(),anchor=anchorKeyword();
 const reuse=previous?.source==='naver'&&previous.dataDate===range.endDate&&previous.anchorKeyword===anchor;
 const targets=reuse&&onlyIds?listings.filter(l=>onlyIds.has(l.id)):listings;
 let trends:MemeTrend[]=[];
 if(targets.length){
  const data=await fetchAllMemeTrends(credentials,targets.map(m=>({groupName:m.id,keywords:m.keywords})),range,fetch,anchor);
  trends=data.trends;
 }
 const fresh=buildNaverMarket(targets,trends);
 const kept=reuse?previous!.items.filter(i=>!fresh.some(f=>f.id===i.id)):[];
 const snapshot:Snapshot={items:[...kept,...fresh],source:'naver',updatedAt:Date.now(),dataDate:range.endDate,anchorKeyword:anchor};
 await getStore().saveSnapshot(snapshot);
 await getStore().savePrices(pricePoints(fresh)).catch(e=>console.error('price history',e));
 return snapshot;
}

async function load():Promise<Snapshot>{
 const store=getStore();
 const listings=await tradableListings();
 if(!naverCredentials())return {items:getMarket(listings),source:'sample',updatedAt:Date.now()};
 const range=trendDateRange(),stored=await store.getSnapshot();
 const current=stored?.source==='naver'&&stored.dataDate===range.endDate&&stored.anchorKeyword===anchorKeyword();
 const missing=new Set(listings.filter(l=>!stored?.items.some(i=>i.id===l.id)).map(l=>l.id));
 if(current&&missing.size===0)return {...stored!,items:merge(listings,stored!.items)};
 // Only one instance talks to NAVER at a time; the others serve the last snapshot meanwhile.
 if(await store.claimRefresh(new Date(Date.now()-REFRESH_LOCK_MS).toISOString())){
  try{
   const snapshot=await refreshNaverSnapshot(listings,stored,current?missing:undefined);
   return {...snapshot,items:merge(listings,snapshot.items)};
  }catch(e){
   await store.releaseRefresh().catch(()=>{});
   if(stored?.items.length)return {...stored,items:merge(listings,stored.items),stale:true};
   throw e;
  }
 }
 if(stored?.items.length)return {...stored,items:merge(listings,stored.items),stale:!current};
 throw new Error('시세를 준비하고 있어요. 잠시 후 다시 시도해 주세요.');
}

export async function getMarketSnapshot():Promise<Snapshot>{
 if(cached&&cached.expires>Date.now())return cached.value;
 if(inflight)return inflight;
 inflight=load().then(value=>{cached={value,expires:Date.now()+MEMORY_TTL_MS};return value;}).finally(()=>{inflight=null;});
 return inflight;
}
export function invalidateMarketCache(){cached=null;}
