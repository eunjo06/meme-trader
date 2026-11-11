/** Server-only persistence and auth. Supabase in production; memory for local dev and tests. */
import {createClient,type SupabaseClient} from '@supabase/supabase-js';
import {norm,type Account,type ListingRequest,type Meme} from '../game';
import {SEED_MEMES} from './seed';
import type {BotState} from './bots';
import type {MarketReport} from './report';

export type MarketState={dataDate:string;note:string;updatedAt:string;log:string[]};
export type AccountRow={userId:string;nickname:string;data:Account;version:number};
export type RequestRow=ListingRequest&{userId:string|null;nameKey:string};
export type AuthUser={id:string;email:string|null;nickname:string};
/** Frozen final standings of a finished week (Sunday closing prices). */
export type WeekResult={week:string;savedAt:string;rows:{rank:number;userId:string;nickname:string;total:number;pnl:number;bot?:boolean}[]};

export interface Store{
 listMemes():Promise<Meme[]>;
 saveMemes(memes:Meme[]):Promise<void>;
 getState():Promise<MarketState|null>;
 setState(state:MarketState):Promise<void>;
 getAccount(userId:string):Promise<AccountRow|null>;
 createAccount(userId:string,nickname:string,data:Account):Promise<void>;
 updateAccount(userId:string,data:Account,version:number):Promise<boolean>;
 setNickname(userId:string,nickname:string):Promise<void>;
 listAccounts(limit:number):Promise<AccountRow[]>;
 listRequests(limit:number):Promise<RequestRow[]>;
 addRequest(name:string,userId:string):Promise<void>;
 countRequestsSince(userId:string,sinceIso:string):Promise<number>;
 updateRequest(id:string,patch:{status:RequestRow['status'];note:string}):Promise<void>;
 verifyToken(token:string):Promise<AuthUser|null>;
 getWeekResult(week:string):Promise<WeekResult|null>;
 setWeekResult(r:WeekResult):Promise<void>;
 getBots():Promise<BotState|null>;
 setBots(s:BotState):Promise<void>;
 /** Small operational notes (e.g. the last failed update) kept next to the market state. */
 getMeta<T>(id:string):Promise<T|null>;
 setMeta(id:string,value:unknown):Promise<void>;
 /** Trend reports, one per price update, newest first. */
 saveReport(r:MarketReport):Promise<void>;
 listReports(limit:number):Promise<MarketReport[]>;
}
export class StoreUnavailableError extends Error{
 constructor(){super('서버 저장소(Supabase)가 아직 연결되지 않았어요.');this.name='StoreUnavailableError';}
}
const nicknameOf=(email:string|null|undefined,meta:Record<string,unknown>|undefined)=>{
 const v=meta?.nickname??meta?.name??meta?.full_name??meta?.user_name;
 return (typeof v==='string'&&v.trim()?v.trim():(email?.split('@')[0]??'투자자')).slice(0,20);
};

// ---- Supabase ----
type DbMeme={id:string;name:string;name_key:string;emoji:string;category:string;description:string;keywords:string[];score:number;price:number;prev:number;
 history:Meme['history'];why:string;sources:Meme['sources'];status:Meme['status'];listed_at:string;misses:number};
const memeFromDb=(r:DbMeme):Meme=>({id:r.id,name:r.name,emoji:r.emoji,category:r.category,desc:r.description,keywords:r.keywords??[],score:Number(r.score),price:Number(r.price),
 prev:Number(r.prev),history:r.history??[],why:r.why??'',sources:r.sources??[],status:r.status,listedAt:r.listed_at,misses:r.misses??0});
const memeToDb=(m:Meme)=>({id:m.id,name:m.name,name_key:norm(m.name),emoji:m.emoji,category:m.category,description:m.desc,keywords:m.keywords,score:m.score,price:m.price,
 prev:m.prev,history:m.history,why:m.why,sources:m.sources,status:m.status,listed_at:m.listedAt,misses:m.misses,updated_at:new Date().toISOString()});
const must=(error:{message:string}|null,what:string)=>{if(error)throw new Error(`${what}: ${error.message}`);};

class SupabaseStore implements Store{
 private db:SupabaseClient;
 constructor(db:SupabaseClient){this.db=db;}
 async listMemes(){const {data,error}=await this.db.from('meme_memes').select('*');must(error,'memes');return (data as DbMeme[]).map(memeFromDb);}
 async saveMemes(memes:Meme[]){if(!memes.length)return;const {error}=await this.db.from('meme_memes').upsert(memes.map(memeToDb),{onConflict:'id'});must(error,'save memes');}
 async getState(){const {data,error}=await this.db.from('meme_state').select('*').eq('id','current').maybeSingle();must(error,'state');
  return data?{dataDate:data.data_date??'',note:data.note??'',updatedAt:data.updated_at,log:data.log??[]}:null;}
 async setState(s:MarketState){const {error}=await this.db.from('meme_state').upsert({id:'current',data_date:s.dataDate,note:s.note,updated_at:s.updatedAt,log:s.log});must(error,'set state');}
 async getAccount(userId:string){const {data,error}=await this.db.from('meme_accounts').select('user_id,nickname,data,version').eq('user_id',userId).maybeSingle();must(error,'account');
  return data?{userId:data.user_id,nickname:data.nickname,data:data.data as Account,version:data.version}:null;}
 async createAccount(userId:string,nickname:string,data:Account){const {error}=await this.db.from('meme_accounts').upsert({user_id:userId,nickname,data,version:0},{onConflict:'user_id',ignoreDuplicates:true});must(error,'create account');}
 async updateAccount(userId:string,data:Account,version:number){
  const {data:rows,error}=await this.db.from('meme_accounts').update({data,version:version+1,updated_at:new Date().toISOString()}).eq('user_id',userId).eq('version',version).select('user_id');
  must(error,'update account');return rows?.length===1;}
 async setNickname(userId:string,nickname:string){const {error}=await this.db.from('meme_accounts').update({nickname}).eq('user_id',userId);must(error,'nickname');}
 async listAccounts(limit:number){const {data,error}=await this.db.from('meme_accounts').select('user_id,nickname,data,version').order('updated_at',{ascending:false}).limit(limit);must(error,'accounts');
  return (data??[]).map(d=>({userId:d.user_id,nickname:d.nickname,data:d.data as Account,version:d.version}));}
 async listRequests(limit:number){const {data,error}=await this.db.from('meme_requests').select('*').order('created_at',{ascending:false}).limit(limit);must(error,'requests');
  return (data??[]).map(r=>({id:r.id,name:r.name,nameKey:r.name_key,status:r.status,note:r.note??'',createdAt:r.created_at,userId:r.user_id}));}
 async addRequest(name:string,userId:string){const {error}=await this.db.from('meme_requests').insert({name,name_key:norm(name),user_id:userId,status:'pending',note:''});must(error,'add request');}
 async countRequestsSince(userId:string,sinceIso:string){const {count,error}=await this.db.from('meme_requests').select('id',{count:'exact',head:true}).eq('user_id',userId).gte('created_at',sinceIso);must(error,'count');return count??0;}
 async updateRequest(id:string,patch:{status:RequestRow['status'];note:string}){const {error}=await this.db.from('meme_requests').update(patch).eq('id',id);must(error,'update request');}
 // Week results live in meme_state as row 'week:YYYY-MM-DD' (rows in the log column) — no schema change needed.
 async getWeekResult(week:string){const {data,error}=await this.db.from('meme_state').select('log,updated_at').eq('id',`week:${week}`).maybeSingle();must(error,'week result');
  return data?{week,savedAt:data.updated_at,rows:(data.log??[]) as WeekResult['rows']}:null;}
 async setWeekResult(r:WeekResult){const {error}=await this.db.from('meme_state').upsert({id:`week:${r.week}`,data_date:r.week,note:'weekly result',log:r.rows,updated_at:r.savedAt},{onConflict:'id',ignoreDuplicates:true});must(error,'set week result');}
 // AI competitors live in meme_state row 'bots' (state in the log column).
 async getBots(){const {data,error}=await this.db.from('meme_state').select('log').eq('id','bots').maybeSingle();must(error,'bots');
  const v=data?.log as BotState|null|undefined;return v&&Array.isArray(v.bots)?v:null;}
 async getMeta<T>(id:string){const {data,error}=await this.db.from('meme_state').select('log').eq('id',`meta:${id}`).maybeSingle();must(error,'meta');return (data?.log as T)??null;}
 async setMeta(id:string,value:unknown){const {error}=await this.db.from('meme_state').upsert({id:`meta:${id}`,data_date:'',note:'meta',log:value,updated_at:new Date().toISOString()});must(error,'set meta');}
 // Trend reports live in meme_state rows 'report:<slot key>' (report in the log column).
 async saveReport(r:MarketReport){const {error}=await this.db.from('meme_state').upsert({id:`report:${r.key}`,data_date:r.key,note:'trend report',log:r,updated_at:r.createdAt});must(error,'save report');}
 async listReports(limit:number){const {data,error}=await this.db.from('meme_state').select('log').like('id','report:%').order('updated_at',{ascending:false}).limit(limit);must(error,'reports');
  return (data??[]).map(d=>d.log as MarketReport).filter(r=>r&&typeof r.key==='string');}
 async setBots(b:BotState){const {error}=await this.db.from('meme_state').upsert({id:'bots',data_date:'',note:'ai competitors',log:b,updated_at:new Date().toISOString()});must(error,'set bots');}
 async verifyToken(token:string){
  const {data,error}=await this.db.auth.getUser(token);
  if(error||!data.user)return null;
  return {id:data.user.id,email:data.user.email??null,nickname:nicknameOf(data.user.email,data.user.user_metadata)};
 }
}

// ---- Memory ----
export class MemoryStore implements Store{
 memes=new Map<string,Meme>(SEED_MEMES.map(m=>[m.id,structuredClone(m)]));
 state:MarketState|null={dataDate:SEED_MEMES[0]?.listedAt??'',note:'첫 상장',updatedAt:new Date().toISOString(),log:[]};
 accounts=new Map<string,AccountRow>();requests:RequestRow[]=[];
 tokens=new Map<string,AuthUser>([['dev-token',{id:'dev-user',email:'dev@example.com',nickname:'개발자'}]]);
 async listMemes(){return [...this.memes.values()].map(m=>structuredClone(m));}
 async saveMemes(memes:Meme[]){for(const m of memes)this.memes.set(m.id,structuredClone(m));}
 async getState(){return this.state?structuredClone(this.state):null;}
 async setState(s:MarketState){this.state=structuredClone(s);}
 async getAccount(userId:string){const a=this.accounts.get(userId);return a?structuredClone(a):null;}
 async createAccount(userId:string,nickname:string,data:Account){if(!this.accounts.has(userId))this.accounts.set(userId,{userId,nickname,data:structuredClone(data),version:0});}
 async updateAccount(userId:string,data:Account,version:number){const a=this.accounts.get(userId);if(!a||a.version!==version)return false;this.accounts.set(userId,{...a,data:structuredClone(data),version:version+1});return true;}
 async setNickname(userId:string,nickname:string){const a=this.accounts.get(userId);if(a)a.nickname=nickname;}
 async listAccounts(limit:number){return [...this.accounts.values()].slice(0,limit).map(a=>structuredClone(a));}
 async listRequests(limit:number){return [...this.requests].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,limit).map(r=>structuredClone(r));}
 async addRequest(name:string,userId:string){this.requests.push({id:crypto.randomUUID(),name,nameKey:norm(name),status:'pending',note:'',createdAt:new Date().toISOString(),userId});}
 async countRequestsSince(userId:string,sinceIso:string){return this.requests.filter(r=>r.userId===userId&&r.createdAt>=sinceIso).length;}
 async updateRequest(id:string,patch:{status:RequestRow['status'];note:string}){const r=this.requests.find(x=>x.id===id);if(r)Object.assign(r,patch);}
 async verifyToken(token:string){return this.tokens.get(token)??null;}
 weeks=new Map<string,WeekResult>();
 async getWeekResult(week:string){const r=this.weeks.get(week);return r?structuredClone(r):null;}
 async setWeekResult(r:WeekResult){if(!this.weeks.has(r.week))this.weeks.set(r.week,structuredClone(r));}
 bots:BotState|null=null;
 async getBots(){return this.bots?structuredClone(this.bots):null;}
 async setBots(b:BotState){this.bots=structuredClone(b);}
 meta=new Map<string,unknown>();
 async getMeta<T>(id:string){return (this.meta.has(id)?structuredClone(this.meta.get(id)):null) as T|null;}
 async setMeta(id:string,value:unknown){this.meta.set(id,structuredClone(value));}
 reports=new Map<string,MarketReport>();
 async saveReport(r:MarketReport){this.reports.set(r.key,structuredClone(r));}
 async listReports(limit:number){return [...this.reports.values()].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).slice(0,limit).map(r=>structuredClone(r));}
}

type Holder={__memeStore?:Store};
export function getStore():Store{
 const h=globalThis as Holder;
 if(h.__memeStore)return h.__memeStore;
 const url=process.env.SUPABASE_URL?.trim()||process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
 const key=(process.env.SUPABASE_SERVICE_KEY??process.env.SUPABASE_SERVICE_ROLE_KEY)?.trim();
 if(url&&key){h.__memeStore=new SupabaseStore(createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}}));return h.__memeStore;}
 if(process.env.NODE_ENV==='production')throw new StoreUnavailableError();
 h.__memeStore=new MemoryStore();
 return h.__memeStore;
}
export function setStoreForTesting(store:Store|undefined){(globalThis as Holder).__memeStore=store;}
