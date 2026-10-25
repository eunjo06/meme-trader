/** Server-only persistence. Supabase in production; an in-memory store for local dev and tests. */
import {createClient,type SupabaseClient} from '@supabase/supabase-js';
import {SEED_LISTINGS,normalizeName,type Account,type Listing,type ListingStatus,type MarketItem} from './market';

export type ListingRow=Listing&{
 nameKey:string;source:string;requestedBy:string|null;screening:unknown;
 createdAt:string;listedAt:string|null;viewsUpdatedAt:string|null;
};
export type Snapshot={items:MarketItem[];source:'sample'|'naver';updatedAt:number;dataDate?:string;anchorKeyword?:string;stale?:boolean};
export type PricePoint={memeId:string;day:string;score:number;price:number};
export interface Store{
 listListings(statuses?:ListingStatus[]):Promise<ListingRow[]>;
 findListingByKey(nameKey:string):Promise<ListingRow|null>;
 insertListing(row:ListingRow):Promise<boolean>;
 updateListing(id:string,patch:Partial<ListingRow>):Promise<void>;
 countRequestsSince(requestedBy:string,sinceIso:string):Promise<number>;
 getAccount(id:string):Promise<{data:Account;version:number}|null>;
 createAccount(id:string,data:Account):Promise<void>;
 updateAccount(id:string,data:Account,version:number):Promise<boolean>;
 getSnapshot():Promise<Snapshot|null>;
 claimRefresh(staleBeforeIso:string):Promise<boolean>;
 saveSnapshot(snapshot:Snapshot):Promise<void>;
 releaseRefresh():Promise<void>;
 savePrices(points:PricePoint[]):Promise<void>;
}
export class StoreUnavailableError extends Error{constructor(){super('저장소(Supabase)가 설정되지 않았어요. SUPABASE_URL과 SUPABASE_SERVICE_KEY를 등록해 주세요.');this.name='StoreUnavailableError';}}

const seedRow=(m:Listing):ListingRow=>({...m,nameKey:normalizeName(m.name),source:'seed',requestedBy:null,screening:null,createdAt:'2026-10-01T00:00:00.000Z',listedAt:'2026-10-01T00:00:00.000Z',viewsUpdatedAt:null});

// ---- Supabase -------------------------------------------------------------
type DbListing={id:string;name:string;name_key:string;symbol:string;emoji:string;category:string;description:string;keywords:string[];color:string;
 status:ListingStatus;source:string;requested_by:string|null;screening:unknown;views:number;views_source:Listing['viewsSource'];
 views_updated_at:string|null;created_at:string;listed_at:string|null};
const fromDb=(r:DbListing):ListingRow=>({id:r.id,name:r.name,nameKey:r.name_key,symbol:r.symbol,emoji:r.emoji,category:r.category,description:r.description,
 keywords:r.keywords??[],color:r.color,status:r.status,source:r.source,requestedBy:r.requested_by,screening:r.screening,views:Number(r.views)||0,
 viewsSource:r.views_source??'none',viewsUpdatedAt:r.views_updated_at,createdAt:r.created_at,listedAt:r.listed_at});
const toDb=(r:Partial<ListingRow>)=>{
 const map:Record<string,string>={nameKey:'name_key',requestedBy:'requested_by',viewsSource:'views_source',viewsUpdatedAt:'views_updated_at',createdAt:'created_at',listedAt:'listed_at'};
 return Object.fromEntries(Object.entries(r).filter(([,v])=>v!==undefined).map(([k,v])=>[map[k]??k,v]));
};
function fail(error:{message:string}|null,context:string){if(error)throw new Error(`${context}: ${error.message}`);}

class SupabaseStore implements Store{
 private db:SupabaseClient;
 constructor(db:SupabaseClient){this.db=db;}
 async listListings(statuses?:ListingStatus[]){
  let q=this.db.from('meme_listings').select('*').order('created_at',{ascending:true});
  if(statuses)q=q.in('status',statuses);
  const {data,error}=await q;fail(error,'listings');return (data as DbListing[]).map(fromDb);
 }
 async findListingByKey(nameKey:string){
  const {data,error}=await this.db.from('meme_listings').select('*').eq('name_key',nameKey).maybeSingle();
  fail(error,'listing');return data?fromDb(data as DbListing):null;
 }
 async insertListing(row:ListingRow){
  const {error}=await this.db.from('meme_listings').insert(toDb(row));
  if(error?.code==='23505')return false;fail(error,'insert listing');return true;
 }
 async updateListing(id:string,patch:Partial<ListingRow>){
  const {error}=await this.db.from('meme_listings').update({...toDb(patch),updated_at:new Date().toISOString()}).eq('id',id);fail(error,'update listing');
 }
 async countRequestsSince(requestedBy:string,sinceIso:string){
  const {count,error}=await this.db.from('meme_listings').select('id',{count:'exact',head:true}).eq('requested_by',requestedBy).gte('created_at',sinceIso);
  fail(error,'count');return count??0;
 }
 async getAccount(id:string){
  const {data,error}=await this.db.from('meme_accounts').select('data,version').eq('id',id).maybeSingle();
  fail(error,'account');return data?{data:data.data as Account,version:data.version as number}:null;
 }
 async createAccount(id:string,data:Account){
  const {error}=await this.db.from('meme_accounts').upsert({id,data,version:0},{onConflict:'id',ignoreDuplicates:true});fail(error,'create account');
 }
 async updateAccount(id:string,data:Account,version:number){
  const {data:rows,error}=await this.db.from('meme_accounts').update({data,version:version+1,updated_at:new Date().toISOString()}).eq('id',id).eq('version',version).select('id');
  fail(error,'update account');return rows?.length===1;
 }
 async getSnapshot(){
  const {data,error}=await this.db.from('meme_market').select('data').eq('id','current').maybeSingle();
  fail(error,'snapshot');return (data?.data as Snapshot)??null;
 }
 async claimRefresh(staleBeforeIso:string){
  await this.db.from('meme_market').upsert({id:'current',data:null},{onConflict:'id',ignoreDuplicates:true});
  const now=new Date().toISOString();
  const {data,error}=await this.db.from('meme_market').update({refresh_started_at:now})
   .eq('id','current').or(`refresh_started_at.is.null,refresh_started_at.lt.${staleBeforeIso}`).select('id');
  fail(error,'claim refresh');return data?.length===1;
 }
 async saveSnapshot(snapshot:Snapshot){
  const {error}=await this.db.from('meme_market').upsert({id:'current',data:snapshot,data_date:snapshot.dataDate??null,updated_at:new Date().toISOString(),refresh_started_at:null});
  fail(error,'save snapshot');
 }
 async releaseRefresh(){await this.db.from('meme_market').update({refresh_started_at:null}).eq('id','current');}
 async savePrices(points:PricePoint[]){
  if(!points.length)return;
  const {error}=await this.db.from('meme_prices').upsert(points.map(p=>({meme_id:p.memeId,day:p.day,score:p.score,price:p.price})),{onConflict:'meme_id,day'});
  fail(error,'save prices');
 }
}

// ---- Memory (local dev without Supabase, and tests) -----------------------
export class MemoryStore implements Store{
 listings=new Map<string,ListingRow>(SEED_LISTINGS.map(m=>[m.id,seedRow(m)]));
 accounts=new Map<string,{data:Account;version:number}>();
 snapshot:Snapshot|null=null;refreshStartedAt:string|null=null;prices:PricePoint[]=[];
 async listListings(statuses?:ListingStatus[]){return [...this.listings.values()].filter(r=>!statuses||statuses.includes(r.status)).map(r=>structuredClone(r));}
 async findListingByKey(nameKey:string){const r=[...this.listings.values()].find(r=>r.nameKey===nameKey);return r?structuredClone(r):null;}
 async insertListing(row:ListingRow){
  if(this.listings.has(row.id)||[...this.listings.values()].some(r=>r.nameKey===row.nameKey||r.symbol===row.symbol))return false;
  this.listings.set(row.id,structuredClone(row));return true;
 }
 async updateListing(id:string,patch:Partial<ListingRow>){const r=this.listings.get(id);if(r)this.listings.set(id,{...r,...structuredClone(patch)});}
 async countRequestsSince(requestedBy:string,sinceIso:string){return [...this.listings.values()].filter(r=>r.requestedBy===requestedBy&&r.createdAt>=sinceIso).length;}
 async getAccount(id:string){const a=this.accounts.get(id);return a?structuredClone(a):null;}
 async createAccount(id:string,data:Account){if(!this.accounts.has(id))this.accounts.set(id,{data:structuredClone(data),version:0});}
 async updateAccount(id:string,data:Account,version:number){
  const a=this.accounts.get(id);if(!a||a.version!==version)return false;
  this.accounts.set(id,{data:structuredClone(data),version:version+1});return true;
 }
 async getSnapshot(){return this.snapshot?structuredClone(this.snapshot):null;}
 async claimRefresh(staleBeforeIso:string){
  if(this.refreshStartedAt&&this.refreshStartedAt>=staleBeforeIso)return false;
  this.refreshStartedAt=new Date().toISOString();return true;
 }
 async saveSnapshot(snapshot:Snapshot){this.snapshot=structuredClone(snapshot);this.refreshStartedAt=null;}
 async releaseRefresh(){this.refreshStartedAt=null;}
 async savePrices(points:PricePoint[]){
  for(const p of points){this.prices=this.prices.filter(q=>!(q.memeId===p.memeId&&q.day===p.day));this.prices.push(p);}
 }
}

type Holder={__memeStore?:Store};
export function getStore():Store{
 const holder=globalThis as Holder;
 if(holder.__memeStore)return holder.__memeStore;
 const url=process.env.SUPABASE_URL?.trim(),key=(process.env.SUPABASE_SERVICE_KEY??process.env.SUPABASE_SERVICE_ROLE_KEY)?.trim();
 if(url&&key){holder.__memeStore=new SupabaseStore(createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}}));return holder.__memeStore;}
 // Never silently fall back to memory in production: balances would vanish on every cold start.
 if(process.env.NODE_ENV==='production')throw new StoreUnavailableError();
 holder.__memeStore=new MemoryStore();
 return holder.__memeStore;
}
/** Tests swap the store; production code never calls this. */
export function setStoreForTesting(store:Store|undefined){(globalThis as Holder).__memeStore=store;}
