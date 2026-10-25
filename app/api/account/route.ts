import {freshAccount} from '@/lib/market';
import {guestIdentity} from '@/lib/guest';
import {getStore} from '@/lib/store';
import {crossSite,json,serverError} from '@/lib/http';
export const dynamic='force-dynamic';
async function account(request:Request,supplied?:unknown){
 if(crossSite(request))return json({error:'거래소를 직접 열어 주세요.'},403);
 let guest;try{guest=(await guestIdentity(request,true,supplied))!;}catch{return json({error:'게스트 연결 정보가 올바르지 않아요.'},400);}
 try{
  const store=getStore();
  await store.createAccount(guest.id,freshAccount());
  const row=await store.getAccount(guest.id);
  return json({account:row!.data,version:row!.version,mode:'guest',guestToken:guest.token});
 }catch(e){return serverError(e,'자산을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.');}
}
export async function POST(request:Request){
 let body;try{body=await request.json() as {guestToken?:unknown};}catch{return json({error:'자산 요청 형식이 올바르지 않아요.'},400);}
 if(!body||typeof body!=='object'||Array.isArray(body))return json({error:'자산 요청 형식이 올바르지 않아요.'},400);
 return account(request,body.guestToken);
}
export async function GET(request:Request){return account(request);}
