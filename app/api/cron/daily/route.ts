import {getStore} from '@/lib/server/store';
import {runDaily} from '@/lib/server/research';
import {isCron,json} from '@/lib/server/http';
export const dynamic='force-dynamic';
export const maxDuration=300;
/** Vercel Cron, every morning: Claude researches the web, the server updates prices and listings. */
export async function GET(request:Request){
 if(!isCron(request))return json({error:'unauthorized'},401);
 if(!process.env.ANTHROPIC_API_KEY)return json({error:'ANTHROPIC_API_KEY가 없어요.'},503);
 const force=new URL(request.url).searchParams.get('force')==='1';
 try{const r=await runDaily(getStore(),{force});console.log('[daily]',r.log.join(' | '));return json(r);}
 catch(e){
  console.error('[daily] failed',e);
  // Free-plan logs vanish within an hour, so keep the last failure where /api/health can show it.
  await getStore().setMeta('daily_error',{at:new Date().toISOString(),message:(e as Error).message.slice(0,500)}).catch(()=>{});
  return json({error:(e as Error).message},500);
 }
}
