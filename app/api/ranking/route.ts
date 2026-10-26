import {needsRestart,valuate} from '@/lib/game';
import {getStore} from '@/lib/server/store';
import {currentUser,handle,json} from '@/lib/server/http';
export const dynamic='force-dynamic';
/** Ranked by total assets at today's prices. Only nicknames leave the server. */
export async function GET(request:Request){
 try{
  const store=getStore(),[accounts,memes]=await Promise.all([store.listAccounts(1000),store.listMemes()]);
  const user=await currentUser(request).catch(()=>null);
  const rows=accounts.filter(a=>!needsRestart(a.data)&&a.data.trades.length>0).map(a=>({nickname:a.nickname,me:!!user&&a.userId===user.id,...valuate(a.data,memes)}))
   .sort((a,b)=>b.total-a.total).slice(0,50).map((r,i)=>({rank:i+1,nickname:r.nickname,me:r.me,total:r.total,pnl:r.pnl}));
  return json({ranking:rows});
 }catch(e){return handle(e,'랭킹을 불러오지 못했어요.');}
}
