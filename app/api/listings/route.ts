import {z} from 'zod';
import {guestIdentity} from '@/lib/guest';
import {addCandidate} from '@/lib/discovery';
import {getStore} from '@/lib/store';
import {crossSite,json,serverError} from '@/lib/http';
export const dynamic='force-dynamic';
const DAILY_LIMIT=3;
/** A player asks for a meme to be listed. It joins the review queue; the daily job screens it first. */
export async function POST(request:Request){
 if(crossSite(request))return json({error:'거래소를 직접 열어 주세요.'},403);
 let raw;try{raw=await request.json();}catch{return json({error:'신청 내용을 확인해 주세요.'},400);}
 const parsed=z.object({name:z.string().trim().min(2).max(30),guestToken:z.string().regex(/^[a-f0-9]{64}$/).optional()}).safeParse(raw);
 if(!parsed.success)return json({error:'밈 이름을 2~30자로 입력해 주세요.'},400);
 const guest=await guestIdentity(request,false,parsed.data.guestToken);
 if(!guest)return json({error:'자산을 먼저 불러와 주세요.'},409);
 try{
  const since=new Date(Date.now()-86400000).toISOString();
  if(await getStore().countRequestsSince(guest.id,since)>=DAILY_LIMIT)return json({error:`상장 신청은 하루 ${DAILY_LIMIT}번까지 할 수 있어요.`},429);
  const name=parsed.data.name;
  const {row,created}=await addCandidate({name,keywords:[name],category:'기타',emoji:'✨',description:'',source:'user'},guest.id);
  const message=created?`'${row.name}' 상장 신청을 받았어요. 심사 후 상장돼요.`
   :row.status==='listed'?`'${row.name}'은(는) 이미 상장돼 있어요.`
   :row.status==='candidate'?`'${row.name}'은(는) 이미 심사 중이에요.`
   :`'${row.name}'은(는) 지금은 상장 대상이 아니에요.`;
  return json({created,status:row.status,message},created?201:200);
 }catch(e){return serverError(e,'상장 신청을 처리하지 못했어요.');}
}
