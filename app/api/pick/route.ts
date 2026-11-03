import {z} from 'zod';
import {applyPick,pickClosesAt,prevWeekOf,weekOf,weeklyGains,weeklyWinners} from '@/lib/game';
import {getStore} from '@/lib/server/store';
import {loadAccount} from '@/lib/server/accounts';
import {currentBots} from '@/lib/server/bots';
import {crossSite,currentUser,fail,handle,json} from '@/lib/server/http';
export const dynamic='force-dynamic';
/** 주간 픽: guess which meme rises most this week (Mon→Sun). Public board; my pick when logged in. */
export async function GET(request:Request){
 try{
  const store=getStore(),now=Date.now(),week=weekOf(now),last=prevWeekOf(now);
  const [accounts,memes]=await Promise.all([store.listAccounts(1000),store.listMemes()]);
  const bots=await currentBots(store,memes,now);
  const user=await currentUser(request).catch(()=>null);
  const counts:Record<string,number>={};
  for(const a of accounts)if(a.data.pick?.week===week)counts[a.data.pick.memeId]=(counts[a.data.pick.memeId]??0)+1;
  const mine=user?accounts.find(a=>a.userId===user.id)?.data:undefined;
  return json({
   week,closesAt:new Date(pickClosesAt(now)).toISOString(),open:now<pickClosesAt(now),
   gains:weeklyGains(memes.filter(m=>m.status==='listed'),week).slice(0,10),
   counts,
   bots:bots.map(b=>({name:b.name,emoji:b.emoji,memeId:b.account.pick?.week===week?b.account.pick.memeId:null})),
   mine:mine?.pick?.week===week?mine.pick.memeId:null,
   myResult:mine?.pickResult?.week===last?mine.pickResult:null,
   lastWeek:{week:last,winners:weeklyWinners(memes,last)},
  });
 }catch(e){return handle(e,'주간 픽을 불러오지 못했어요.');}
}
export async function POST(request:Request){
 if(crossSite(request))return fail('허용되지 않은 요청이에요.',403);
 try{
  const user=await currentUser(request);
  if(!user)return fail('로그인이 필요해요.',401,'LOGIN_REQUIRED');
  const parsed=z.object({memeId:z.string().min(1).max(40)}).safeParse(await request.json().catch(()=>null));
  if(!parsed.success)return fail('고를 밈을 알려 주세요.',400);
  const store=getStore(),memes=await store.listMemes(),meme=memes.find(m=>m.id===parsed.data.memeId);
  if(!meme)return fail('없는 밈이에요.',404);
  const {row}=await loadAccount(store,user,memes);
  const account=applyPick(row.data,meme);
  if(!await store.updateAccount(user.id,account,row.version))return fail('다른 요청이 먼저 처리됐어요. 다시 시도해 주세요.',409);
  return json({account,memeId:meme.id});
 }catch(e){return handle(e,'픽을 저장하지 못했어요.');}
}
