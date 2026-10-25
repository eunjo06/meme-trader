import {memes} from '@/lib/market';
import {naverCredentials} from '@/lib/market-provider';
import {fetchAllMemeTrends,NaverApiError} from '@/lib/naver-api-hub';
export const dynamic='force-dynamic';
let cached:Awaited<ReturnType<typeof fetchAllMemeTrends>>|null=null;
let expires=0;
let pending:Promise<Awaited<ReturnType<typeof fetchAllMemeTrends>>>|null=null;
export async function GET(){
 const headers={'Cache-Control':'no-store'};
 try{
  const credentials=naverCredentials();
  if(!credentials)throw new NaverApiError('MISSING_CREDENTIALS','서버에 NAVER_CLIENT_ID와 NAVER_CLIENT_SECRET을 등록해 주세요.',503);
  if(cached&&expires>Date.now())return Response.json(cached,{headers});
  pending??=fetchAllMemeTrends(credentials,memes.map(m=>({groupName:m.id,keywords:m.keywords}))).finally(()=>{pending=null;});
  cached=await pending;expires=Date.now()+15*60000;
  return Response.json(cached,{headers});
 }catch(error){
  if(error instanceof NaverApiError)return Response.json({error:error.message,code:error.code},{status:error.status,headers});
  return Response.json({error:'네이버 유행도를 가져오지 못했어요.',code:'UNAVAILABLE'},{status:503,headers});
 }
}
