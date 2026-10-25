import {z} from 'zod';
import {findMeme,norm} from '@/lib/game';
import {getStore} from '@/lib/server/store';
import {crossSite,currentUser,fail,handle,json} from '@/lib/server/http';
export const dynamic='force-dynamic';
const DAILY_LIMIT=3;
export async function GET(request:Request){
 try{
  const user=await currentUser(request).catch(()=>null);
  const rows=await getStore().listRequests(40);
  return json({requests:rows.map(r=>({id:r.id,name:r.name,status:r.status,note:r.note,createdAt:r.createdAt,mine:!!user&&r.userId===user.id}))});
 }catch(e){return handle(e,'신청 목록을 불러오지 못했어요.');}
}
export async function POST(request:Request){
 if(crossSite(request))return fail('허용되지 않은 요청이에요.',403);
 try{
  const user=await currentUser(request);
  if(!user)return fail('로그인하면 상장 신청을 할 수 있어요.',401,'LOGIN_REQUIRED');
  const parsed=z.object({name:z.string().trim().min(2).max(30)}).safeParse(await request.json().catch(()=>null));
  if(!parsed.success)return fail('밈 이름을 2~30자로 적어 주세요.',400);
  const store=getStore(),name=parsed.data.name;
  const listed=findMeme(await store.listMemes(),name);
  if(listed&&norm(listed.name)===norm(name))return fail(`${listed.name}은(는) 이미 상장돼 있어요.`,409);
  if((await store.listRequests(100)).some(r=>r.status==='pending'&&r.nameKey===norm(name)))return fail('이미 심사 대기 중인 밈이에요.',409);
  if(await store.countRequestsSince(user.id,new Date(Date.now()-864e5).toISOString())>=DAILY_LIMIT)return fail(`상장 신청은 하루 ${DAILY_LIMIT}번까지 할 수 있어요.`,429);
  await store.addRequest(name,user.id);
  return json({ok:true,message:`‘${name}’ 신청 완료. 내일 아침 시세 갱신 때 확인해요.`},201);
 }catch(e){return handle(e,'신청하지 못했어요.');}
}
