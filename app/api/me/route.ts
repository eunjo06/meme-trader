import {z} from 'zod';
import {freshAccount,needsRestart} from '@/lib/game';
import {getStore} from '@/lib/server/store';
import {crossSite,currentUser,fail,handle,json} from '@/lib/server/http';
export const dynamic='force-dynamic';
/** The logged-in player's account. Created with START_CASH on first visit; accounts from an older economy restart once. */
export async function GET(request:Request){
 try{
  const user=await currentUser(request);
  if(!user)return fail('로그인이 필요해요.',401,'LOGIN_REQUIRED');
  const store=getStore();
  await store.createAccount(user.id,user.nickname,freshAccount());
  const row=(await store.getAccount(user.id))!;
  if(needsRestart(row.data)){
   const fresh=freshAccount();
   if(await store.updateAccount(user.id,fresh,row.version))return json({account:fresh,nickname:row.nickname,restarted:true});
   const again=(await store.getAccount(user.id))!;
   return json({account:again.data,nickname:again.nickname});
  }
  return json({account:row.data,nickname:row.nickname});
 }catch(e){return handle(e,'내 자산을 불러오지 못했어요.');}
}
export async function PATCH(request:Request){
 if(crossSite(request))return fail('허용되지 않은 요청이에요.',403);
 try{
  const user=await currentUser(request);
  if(!user)return fail('로그인이 필요해요.',401,'LOGIN_REQUIRED');
  const parsed=z.object({nickname:z.string().trim().min(2).max(12)}).safeParse(await request.json().catch(()=>null));
  if(!parsed.success)return fail('닉네임은 2~12자로 정해 주세요.',400);
  await getStore().setNickname(user.id,parsed.data.nickname);
  return json({nickname:parsed.data.nickname});
 }catch(e){return handle(e,'닉네임을 바꾸지 못했어요.');}
}
