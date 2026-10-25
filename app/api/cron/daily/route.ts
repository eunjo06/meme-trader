import {isCron} from '@/lib/admin';
import {runDailyJob} from '@/lib/discovery';
import {getMarketSnapshot,invalidateMarketCache} from '@/lib/market-provider';
import {json} from '@/lib/http';
export const dynamic='force-dynamic';
export const maxDuration=300;
/** Vercel Cron, once a day after NAVER publishes yesterday's numbers. */
export async function GET(request:Request){
 if(!isCron(request))return json({error:'unauthorized'},401);
 const log:string[]=[];
 try{log.push(...await runDailyJob());}catch(e){log.push(`수집 실패: ${(e as Error).message}`);}
 try{invalidateMarketCache();const s=await getMarketSnapshot();log.push(`시세 ${s.source} · ${s.dataDate??'실시간 샘플'} · ${s.items.length}개`);}
 catch(e){log.push(`시세 갱신 실패: ${(e as Error).message}`);}
 console.log('[daily]',log.join(' | '));
 return json({log});
}
