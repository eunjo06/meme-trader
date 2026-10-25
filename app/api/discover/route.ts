import {z} from 'zod';
import {guestIdentity} from '@/lib/guest';
import {database} from '@/db/store';
import {applySearchReward,findMemes,type Account} from '@/lib/market';
import {getMarketSnapshot} from '@/lib/market-provider';
import {NaverApiError} from '@/lib/naver-api-hub';
export const dynamic='force-dynamic';
export async function POST(request:Request){
 const headers={'Cache-Control':'no-store'};
 const origin=request.headers.get('origin');
 if((origin&&origin!==new URL(request.url).origin)||request.headers.get('sec-fetch-site')==='cross-site')return Response.json({error:'거래소를 직접 열어 주세요.'},{status:403,headers});
 let raw;try{raw=await request.json();}catch{return Response.json({error:'검색어를 확인해 주세요.'},{status:400,headers});}
 const parsed=z.object({query:z.string().trim().min(1).max(100),guestToken:z.string().regex(/^[a-f0-9]{64}$/).optional()}).safeParse(raw);
 if(!parsed.success)return Response.json({error:'밈 이름을 1~100자로 입력해 주세요.'},{status:400,headers});
 const guest=await guestIdentity(request,false,parsed.data.guestToken);
 if(!guest)return Response.json({error:'자산을 먼저 불러와 주세요.'},{status:409,headers});
 try{
  const matched=findMemes(parsed.data.query);
  const candidates=matched.length?(await getMarketSnapshot()).items.filter(m=>matched.some(candidate=>candidate.id===m.id)):[];
  if(candidates.length!==1)return Response.json({items:candidates,amount:0},{headers});
  const db=database();
  const row=await db.prepare('SELECT data,version FROM accounts WHERE id=?').bind(guest.id).first<{data:string;version:number}>();
  if(!row)return Response.json({error:'자산을 먼저 불러와 주세요.'},{status:409,headers});
  const result=applySearchReward(JSON.parse(row.data) as Account,candidates[0].id);
  if(!result.duplicate){
   const saved=await db.prepare('UPDATE accounts SET data=?,version=version+1 WHERE id=? AND version=?').bind(JSON.stringify(result.account),guest.id,row.version).run();
   if(saved.meta.changes!==1)return Response.json({error:'다른 거래나 검색이 처리됐어요. 다시 검색해 주세요.'},{status:409,headers});
  }
  return Response.json({items:candidates,...result},{headers});
 }catch(e){if(e instanceof NaverApiError)return Response.json({error:e.message},{status:503,headers});console.error('Discovery failed',e);return Response.json({error:'검색 보상을 확인하지 못했어요. 다시 검색하면 중복 지급 없이 결과를 확인할 수 있어요.'},{status:503,headers});}
}
