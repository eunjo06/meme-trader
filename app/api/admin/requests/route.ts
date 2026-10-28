import {z} from 'zod';
import {CATEGORIES} from '@/lib/game';
import {getStore} from '@/lib/server/store';
import {decideRequest,isAdmin} from '@/lib/server/admin';
import {crossSite,currentUser,fail,handle,json} from '@/lib/server/http';
export const dynamic='force-dynamic';
/** Operator only: pending listing requests with who asked. */
export async function GET(request:Request){
 try{
  const user=await currentUser(request);
  if(!isAdmin(user))return fail('운영자만 볼 수 있어요.',403);
  const store=getStore(),[rows,accounts]=await Promise.all([store.listRequests(200),store.listAccounts(1000)]);
  const nick=new Map(accounts.map(a=>[a.userId,a.nickname]));
  return json({requests:rows.filter(r=>r.status==='pending').map(r=>({id:r.id,name:r.name,createdAt:r.createdAt,by:r.userId?nick.get(r.userId)??'(알 수 없음)':'-'}))});
 }catch(e){return handle(e,'신청 목록을 불러오지 못했어요.');}
}
const body=z.discriminatedUnion('action',[
 z.object({id:z.string().min(1),action:z.literal('approve'),meme:z.object({name:z.string().trim().min(2).max(30).optional(),emoji:z.string().max(8).optional(),
  category:z.enum(CATEGORIES).optional(),desc:z.string().max(60).optional(),score:z.number().int().min(30).max(85).optional(),keywords:z.array(z.string().max(30)).max(4).optional()})}),
 z.object({id:z.string().min(1),action:z.literal('reject'),note:z.string().max(80).optional()}),
]);
export async function POST(request:Request){
 if(crossSite(request))return fail('허용되지 않은 요청이에요.',403);
 try{
  const user=await currentUser(request);
  if(!isAdmin(user))return fail('운영자만 처리할 수 있어요.',403);
  const parsed=body.safeParse(await request.json().catch(()=>null));
  if(!parsed.success)return fail('입력값을 확인해 주세요. (시작 점수 30~85, 설명 60자 이내)',400);
  const {id,...decision}=parsed.data;
  const r=await decideRequest(getStore(),id,decision);
  return r.ok?json(r):fail(r.error,r.status);
 }catch(e){return handle(e,'처리하지 못했어요.');}
}
