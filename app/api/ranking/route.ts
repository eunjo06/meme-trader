import {isRanked,needsRestart,valuate,weekEndsAt,weekOf} from '@/lib/game';
import {getStore} from '@/lib/server/store';
import {lastWeekResult,loadAccount} from '@/lib/server/accounts';
import {crossSite,currentUser,fail,handle,json} from '@/lib/server/http';
export const dynamic='force-dynamic';
/** This week's ranking by total assets among registered players (everyone started the week at the same points), and last week's final top 3. Only nicknames leave the server. */
export async function GET(request:Request){
 try{
  const store=getStore(),now=Date.now(),week=weekOf(now);
  const [accounts,memes,last]=await Promise.all([store.listAccounts(1000),store.listMemes(),lastWeekResult(store,now)]);
  const user=await currentUser(request).catch(()=>null);
  const rows=accounts.filter(a=>!needsRestart(a.data)&&(a.data.week??week)===week&&isRanked(a.data))
   .map(a=>({nickname:a.nickname,me:!!user&&a.userId===user.id,...valuate(a.data,memes)}))
   .sort((a,b)=>b.total-a.total).slice(0,50).map((r,i)=>({rank:i+1,nickname:r.nickname,me:r.me,total:r.total,pnl:r.pnl}));
  const lastWeek=last?{week:last.week,top:last.rows.slice(0,3).map(r=>({rank:r.rank,nickname:r.nickname,total:r.total,me:!!user&&r.userId===user.id}))}:null;
  return json({ranking:rows,week:{start:week,endsAt:new Date(weekEndsAt(now)).toISOString()},lastWeek});
 }catch(e){return handle(e,'랭킹을 불러오지 못했어요.');}
}
/** 랭킹 등록: puts the player on the ranking from now on (kept across weeks). */
export async function POST(request:Request){
 if(crossSite(request))return fail('허용되지 않은 요청이에요.',403);
 try{
  const user=await currentUser(request);
  if(!user)return fail('로그인이 필요해요.',401,'LOGIN_REQUIRED');
  const store=getStore(),{row}=await loadAccount(store,user);
  if(row.data.ranked===true)return json({account:row.data,duplicate:true});
  const account={...row.data,ranked:true};
  if(!await store.updateAccount(user.id,account,row.version))return fail('다른 요청이 먼저 처리됐어요. 다시 시도해 주세요.',409);
  return json({account,duplicate:false});
 }catch(e){return handle(e,'랭킹에 등록하지 못했어요.');}
}
