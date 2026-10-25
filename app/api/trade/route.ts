import {guestIdentity} from '@/lib/guest';
import {z} from 'zod';
import {database} from '@/db/store';
import {applyTrade,hasMarketPrice,type Account} from '@/lib/market';
import {getMarketSnapshot} from '@/lib/market-provider';
import {NaverApiError} from '@/lib/naver-api-hub';
export const dynamic='force-dynamic';
export async function POST(request:Request){
 const origin=request.headers.get('origin');
 if((origin&&origin!==new URL(request.url).origin)||request.headers.get('sec-fetch-site')==='cross-site')return Response.json({error:'허용되지 않은 요청입니다.'},{status:403});
 let raw;try{raw=await request.json();}catch{return Response.json({error:'주문 형식을 확인해 주세요.'},{status:400});}
 const parsed=z.object({guestToken:z.string().regex(/^[a-f0-9]{64}$/).optional(),id:z.string().uuid(),memeId:z.string(),side:z.enum(['buy','sell']),quantity:z.number().int().positive().max(1000000),price:z.number().int().positive()}).safeParse(raw);
 if(!parsed.success)return Response.json({error:'올바른 수량과 주문 정보를 입력해 주세요.'},{status:400});
 const input=parsed.data;
 const guest=await guestIdentity(request,false,input.guestToken);
 if(!guest)return Response.json({error:'게스트 연결이 필요해요. 페이지를 새로고침해 주세요.',code:'GUEST_SESSION_MISSING'},{status:409});
 const user=guest.id;
 try{
  const db=database(),row=await db.prepare('SELECT data,version FROM accounts WHERE id=?').bind(user).first<{data:string;version:number}>();
  if(!row)return Response.json({error:'자산을 먼저 불러와 주세요.'},{status:409});
  const account:Account=JSON.parse(row.data);
  if(account.trades.some(t=>t.id===input.id))return Response.json({account,duplicate:true});
  const meme=(await getMarketSnapshot()).items.find(m=>m.id===input.memeId);
  if(!meme)return Response.json({error:'상장되지 않은 밈입니다.'},{status:400});
  if(!hasMarketPrice(meme))return Response.json({error:'시세 데이터 없음: 현재 이 밈은 매수·매도할 수 없어요.',code:'NO_MARKET_DATA'},{status:409});
  if(input.price!==meme.price)return Response.json({error:'가격이 변경됐어요. 새 가격을 확인하고 다시 주문해 주세요.'},{status:409});
  let next;try{next=applyTrade(account,meme.id,input.side,input.quantity,meme.price,input.id);}catch(e){return Response.json({error:(e as Error).message},{status:400});}
  const result=await db.prepare('UPDATE accounts SET data=?,version=version+1 WHERE id=? AND version=?').bind(JSON.stringify(next),user,row.version).run();
  if(result.meta.changes!==1)return Response.json({error:'다른 주문이 처리됐어요. 자산을 새로 불러온 후 다시 시도해 주세요.'},{status:409});
  return Response.json({account:next});
 }catch(e){if(e instanceof NaverApiError)return Response.json({error:e.message},{status:503});console.error('Trade failed',e);return Response.json({error:'주문 결과를 확인하지 못했어요. 거래 내역을 확인한 뒤 다시 시도해 주세요.'},{status:503});}
}
