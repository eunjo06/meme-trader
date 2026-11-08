import {getStore} from '@/lib/server/store';
import {checkDatalab} from '@/lib/server/datalab';
import {json} from '@/lib/server/http';
export const dynamic='force-dynamic';

type Cached={at:number;naver:string};
const holder=globalThis as {__naverCheck?:Cached};

/** Public status page: are the keys working, when did prices last update, did the last update fail?
 *  Shows no secrets. The Naver check is cached for 10 minutes so this can't burn the daily quota. */
export async function GET(){
 const now=Date.now();
 if(!holder.__naverCheck||now-holder.__naverCheck.at>600_000)holder.__naverCheck={at:now,naver:await checkDatalab(now)};
 let lastUpdate=null,lastError=null;
 try{const store=getStore();const s=await store.getState();lastUpdate=s?{slot:s.dataDate,at:s.updatedAt,log:s.log}:null;lastError=await store.getMeta('daily_error');}
 catch(e){lastError={message:(e as Error).message};}
 return json({ai:!!process.env.ANTHROPIC_API_KEY,naver:holder.__naverCheck.naver,naverCheckedAt:new Date(holder.__naverCheck.at).toISOString(),lastUpdate,lastError});
}
