import {timingSafeEqual,createHash} from 'node:crypto';
import {GameError} from '../game';
import {getStore,StoreUnavailableError,type AuthUser} from './store';
export const json=(body:unknown,status=200,headers:Record<string,string>={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store',...headers}});
export const fail=(message:string,status:number,code?:string)=>json({error:message,code},status);
/** Logged-in player from `Authorization: Bearer <supabase access token>`. */
export async function currentUser(request:Request):Promise<AuthUser|null>{
 const m=request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i);
 if(!m)return null;
 return getStore().verifyToken(m[1].trim());
}
export function crossSite(request:Request){
 const origin=request.headers.get('origin');
 return (!!origin&&origin!==new URL(request.url).origin)||request.headers.get('sec-fetch-site')==='cross-site';
}
export function handle(e:unknown,fallback:string){
 if(e instanceof GameError)return fail(e.message,400);
 if(e instanceof StoreUnavailableError)return fail(e.message,503,'STORE_UNAVAILABLE');
 console.error(fallback,e);
 return fail(fallback,503);
}
const digest=(v:string)=>createHash('sha256').update(v).digest();
export function isCron(request:Request){
 const secret=process.env.CRON_SECRET?.trim(),auth=request.headers.get('authorization');
 return !!secret&&!!auth&&timingSafeEqual(digest(`Bearer ${secret}`),digest(auth));
}
