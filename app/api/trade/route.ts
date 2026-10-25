import {z} from 'zod';
import {guestIdentity} from '@/lib/guest';
import {applyTrade,hasMarketPrice} from '@/lib/market';
import {getMarketSnapshot} from '@/lib/market-provider';
import {getStore} from '@/lib/store';
import {crossSite,json,serverError} from '@/lib/http';
export const dynamic='force-dynamic';
const Order=z.object({guestToken:z.string().regex(/^[a-f0-9]{64}$/).optional(),id:z.string().uuid(),memeId:z.string().min(1).max(64),side:z.enum(['buy','sell']),quantity:z.number().int().positive().max(1000000),price:z.number().int().positive()});
export async function POST(request:Request){
 if(crossSite(request))return json({error:'허용되지 않은 요청입니다.'},403);
 let raw;try{raw=await request.json();}catch{return json({error:'주문 형식을 확인해 주세요.'},400);}
 const parsed=Order.safeParse(raw);
 if(!parsed.success)return json({error:'올바른 수량과 주문 정보를 입력해 주세요.'},400);
 const input=parsed.data;
 const guest=await guestIdentity(request,false,input.guestToken);
 if(!guest)return Response.json({error:'게스트 연결이 필요해요. 페이지를 새로고침해 주세요.',code:'GUEST_SESSION_MISSING'},{status:409});
 try{
  const store=getStore(),row=await store.getAccount(guest.id);
  if(!row)return json({error:'자산을 먼저 불러와 주세요.'},409);
  const account=row.data;
  if(account.trades.some(t=>t.id===input.id))return json({account,duplicate:true});
  const meme=(await getMarketSnapshot()).items.find(m=>m.id===input.memeId);
  if(!meme)return json({error:'상장되지 않은 밈입니다.'},400);
  if(meme.status==='delisted'&&input.side==='buy')return json({error:'상장폐지된 밈이라 매도만 할 수 있어요.',code:'DELISTED'},409);
  if(!hasMarketPrice(meme))return json({error:'시세 데이터 없음: 현재 이 밈은 매수·매도할 수 없어요.',code:'NO_MARKET_DATA'},409);
  if(input.price!==meme.price)return json({error:'가격이 변경됐어요. 새 가격을 확인하고 다시 주문해 주세요.'},409);
  let next;try{next=applyTrade(account,meme.id,input.side,input.quantity,meme.price,input.id);}catch(e){return json({error:(e as Error).message},400);}
  if(!await store.updateAccount(guest.id,next,row.version))return json({error:'다른 주문이 처리됐어요. 자산을 새로 불러온 후 다시 시도해 주세요.'},409);
  return json({account:next});
 }catch(e){return serverError(e,'주문 결과를 확인하지 못했어요. 거래 내역을 확인한 뒤 다시 시도해 주세요.');}
}
