import {needsRestart,valuate,weekEndsAt,weekOf} from '@/lib/game';
import {getStore} from '@/lib/server/store';
import {lastWeekResult} from '@/lib/server/accounts';
import {currentUser,handle,json} from '@/lib/server/http';
export const dynamic='force-dynamic';
/** This week's ranking (total assets; everyone started the week at the same points) and last week's final top 3. Only nicknames leave the server. */
export async function GET(request:Request){
 try{
  const store=getStore(),now=Date.now(),week=weekOf(now);
  const [accounts,memes,last]=await Promise.all([store.listAccounts(1000),store.listMemes(),lastWeekResult(store,now)]);
  const user=await currentUser(request).catch(()=>null);
  const rows=accounts.filter(a=>!needsRestart(a.data)&&(a.data.week??week)===week&&a.data.trades.length>0)
   .map(a=>({nickname:a.nickname,me:!!user&&a.userId===user.id,...valuate(a.data,memes)}))
   .sort((a,b)=>b.total-a.total).slice(0,50).map((r,i)=>({rank:i+1,nickname:r.nickname,me:r.me,total:r.total,pnl:r.pnl}));
  const lastWeek=last?{week:last.week,top:last.rows.slice(0,3).map(r=>({rank:r.rank,nickname:r.nickname,total:r.total,me:!!user&&r.userId===user.id}))}:null;
  return json({ranking:rows,week:{start:week,endsAt:new Date(weekEndsAt(now)).toISOString()},lastWeek});
 }catch(e){return handle(e,'랭킹을 불러오지 못했어요.');}
}
