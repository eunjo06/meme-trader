import {z} from 'zod';
import {applyTrade,valuate} from '@/lib/game';
import {getStore} from '@/lib/server/store';
import {crossSite,currentUser,fail,handle,json} from '@/lib/server/http';
export const dynamic='force-dynamic';
const Order=z.object({id:z.string().uuid(),memeId:z.string().min(1).max(40),side:z.enum(['buy','sell']),quantity:z.number().int().positive().max(1_000_000),price:z.number().int().positive()});
/** Orders fill at the server's current price; a stale price on screen is rejected, never silently refilled. */
export async function POST(request:Request){
 if(crossSite(request))return fail('허용되지 않은 요청이에요.',403);
 try{
  const user=await currentUser(request);
  if(!user)return fail('로그인하면 거래할 수 있어요.',401,'LOGIN_REQUIRED');
  const parsed=Order.safeParse(await request.json().catch(()=>null));
  if(!parsed.success)return fail('주문 내용을 확인해 주세요.',400);
  const o=parsed.data,store=getStore();
  const [row,memes]=await Promise.all([store.getAccount(user.id),store.listMemes()]);
  if(!row)return fail('자산을 먼저 불러와 주세요.',409);
  const meme=memes.find(m=>m.id===o.memeId);
  if(!meme)return fail('없는 밈이에요.',404);
  if(meme.price!==o.price)return fail(`시세가 ${meme.price.toLocaleString('ko-KR')} P로 바뀌었어요. 확인 후 다시 주문해 주세요.`,409,'PRICE_CHANGED');
  const {account,realized}=applyTrade(row.data,meme,o.side,o.quantity,o.id);
  if(account!==row.data&&!await store.updateAccount(user.id,account,row.version))return fail('다른 주문이 먼저 처리됐어요. 다시 시도해 주세요.',409,'CONFLICT');
  return json({account,realized,...valuate(account,memes)});
 }catch(e){return handle(e,'주문을 처리하지 못했어요.');}
}
