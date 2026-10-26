import {applyAttendance} from '@/lib/game';
import {getStore} from '@/lib/server/store';
import {loadAccount} from '@/lib/server/accounts';
import {crossSite,currentUser,fail,handle,json} from '@/lib/server/http';
export const dynamic='force-dynamic';
/** Daily attendance: 1,000 → 2,000 → … → 6,000 → 10,000 P over a 7-day streak (Korean days). */
export async function POST(request:Request){
 if(crossSite(request))return fail('허용되지 않은 요청이에요.',403);
 try{
  const user=await currentUser(request);
  if(!user)return fail('로그인이 필요해요.',401,'LOGIN_REQUIRED');
  const store=getStore(),{row}=await loadAccount(store,user);
  const r=applyAttendance(row.data);
  if(!r.duplicate&&!await store.updateAccount(user.id,r.account,row.version))return fail('다른 요청이 먼저 처리됐어요. 다시 시도해 주세요.',409);
  return json({amount:r.amount,day:r.day,duplicate:r.duplicate,account:r.account});
 }catch(e){return handle(e,'출석을 확인하지 못했어요.');}
}
