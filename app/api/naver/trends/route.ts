import {anchorKeyword,naverCredentials,tradableListings} from '@/lib/market-provider';
import {fetchAllMemeTrends,NaverApiError,trendDateRange} from '@/lib/naver-api-hub';
import {isAdmin,unauthorized} from '@/lib/admin';
import {json} from '@/lib/http';
export const dynamic='force-dynamic';
/** Raw NAVER ratios for debugging. Admin-only: every call spends Data Lab quota. */
export async function GET(request:Request){
 if(!isAdmin(request))return unauthorized();
 try{
  const credentials=naverCredentials();
  if(!credentials)throw new NaverApiError('MISSING_CREDENTIALS','서버에 NAVER_CLIENT_ID와 NAVER_CLIENT_SECRET을 등록해 주세요.',503);
  const listings=await tradableListings();
  return json(await fetchAllMemeTrends(credentials,listings.map(m=>({groupName:m.id,keywords:m.keywords})),trendDateRange(),fetch,anchorKeyword()));
 }catch(error){
  if(error instanceof NaverApiError)return json({error:error.message,code:error.code},error.status);
  return json({error:'네이버 유행도를 가져오지 못했어요.',code:'UNAVAILABLE'},503);
 }
}
