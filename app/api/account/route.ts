import {database} from '@/db/store';
import {freshAccount} from '@/lib/market';
import {guestIdentity} from '@/lib/guest';
export const dynamic='force-dynamic';
async function account(request:Request,supplied?:unknown){
 const origin=request.headers.get('origin');
 if((origin&&origin!==new URL(request.url).origin)||request.headers.get('sec-fetch-site')==='cross-site')return Response.json({error:'거래소를 직접 열어 주세요.'},{status:403});
 let guest;try{guest=(await guestIdentity(request,true,supplied))!;}catch{return Response.json({error:'게스트 연결 정보가 올바르지 않아요.'},{status:400});}
 try{
  const db=database();await db.prepare('INSERT OR IGNORE INTO accounts (id,data,version) VALUES (?,?,0)').bind(guest.id,JSON.stringify(freshAccount())).run();
  const row=await db.prepare('SELECT data,version FROM accounts WHERE id=?').bind(guest.id).first<{data:string;version:number}>();
  return Response.json({account:JSON.parse(row!.data),version:row!.version,mode:'guest',guestToken:guest.token},{headers:{'Cache-Control':'no-store'}});
 }catch(e){console.error('Account load failed',e);return Response.json({error:'자산을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'},{status:503,headers:{'Cache-Control':'no-store'}});}
}
export async function POST(request:Request){
 let body;try{body=await request.json() as {guestToken?:unknown};}catch{return Response.json({error:'자산 요청 형식이 올바르지 않아요.'},{status:400});}
 if(!body||typeof body!=='object'||Array.isArray(body))return Response.json({error:'자산 요청 형식이 올바르지 않아요.'},{status:400});
 return account(request,body.guestToken);
}
// Compatibility for already-open pages; refresh loads the cookieless client.
export async function GET(request:Request){return account(request);}
