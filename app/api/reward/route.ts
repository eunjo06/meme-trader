import {z} from 'zod';
import {applyReward,findMeme} from '@/lib/game';
import {getStore} from '@/lib/server/store';
import {crossSite,currentUser,fail,handle,json} from '@/lib/server/http';
export const dynamic='force-dynamic';
/** Discovery reward: name a listed meme, once per meme per Korean day. */
export async function POST(request:Request){
 if(crossSite(request))return fail('허용되지 않은 요청이에요.',403);
 try{
  const parsed=z.object({query:z.string().trim().min(1).max(30)}).safeParse(await request.json().catch(()=>null));
  if(!parsed.success)return fail('밈 이름을 적어 주세요.',400);
  const store=getStore(),meme=findMeme(await store.listMemes(),parsed.data.query);
  if(!meme)return json({found:false});
  const user=await currentUser(request);
  if(!user)return json({found:true,memeId:meme.id,amount:0,login:true});
  const row=await store.getAccount(user.id);
  if(!row)return fail('자산을 먼저 불러와 주세요.',409);
  const r=applyReward(row.data,meme);
  if(!r.duplicate&&!await store.updateAccount(user.id,r.account,row.version))return fail('다른 요청이 먼저 처리됐어요. 다시 시도해 주세요.',409);
  return json({found:true,memeId:meme.id,amount:r.amount,duplicate:r.duplicate,account:r.account});
 }catch(e){return handle(e,'보상을 확인하지 못했어요.');}
}
