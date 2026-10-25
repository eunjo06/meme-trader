import {z} from 'zod';
import {guestIdentity} from '@/lib/guest';
import {applySearchReward,findMemes,normalizeName} from '@/lib/market';
import {getMarketSnapshot} from '@/lib/market-provider';
import {getStore} from '@/lib/store';
import {crossSite,json,serverError} from '@/lib/http';
export const dynamic='force-dynamic';
export async function POST(request:Request){
 if(crossSite(request))return json({error:'거래소를 직접 열어 주세요.'},403);
 let raw;try{raw=await request.json();}catch{return json({error:'검색어를 확인해 주세요.'},400);}
 const parsed=z.object({query:z.string().trim().min(1).max(100),guestToken:z.string().regex(/^[a-f0-9]{64}$/).optional()}).safeParse(raw);
 if(!parsed.success)return json({error:'밈 이름을 1~100자로 입력해 주세요.'},400);
 const guest=await guestIdentity(request,false,parsed.data.guestToken);
 if(!guest)return json({error:'자산을 먼저 불러와 주세요.'},409);
 try{
  const store=getStore();
  const candidates=findMemes(parsed.data.query,(await getMarketSnapshot()).items);
  if(!candidates.length){
   // Tell the page whether this name is already waiting for review, so it can offer a listing request.
   const pending=await store.findListingByKey(normalizeName(parsed.data.query));
   return json({items:[],amount:0,listing:pending?{status:pending.status,name:pending.name}:null});
  }
  if(candidates.length!==1)return json({items:candidates,amount:0});
  const row=await store.getAccount(guest.id);
  if(!row)return json({error:'자산을 먼저 불러와 주세요.'},409);
  const result=applySearchReward(row.data,candidates[0]);
  if(!result.duplicate&&!await store.updateAccount(guest.id,result.account,row.version))return json({error:'다른 거래나 검색이 처리됐어요. 다시 검색해 주세요.'},409);
  return json({items:candidates,...result});
 }catch(e){return serverError(e,'검색 보상을 확인하지 못했어요. 다시 검색하면 중복 지급 없이 결과를 확인할 수 있어요.');}
}
