import {getMarketSnapshot} from '@/lib/market-provider';
import {NaverApiError} from '@/lib/naver-api-hub';
export const dynamic='force-dynamic';
export async function GET(){
 const headers={'Cache-Control':'no-store'};
 try{return Response.json(await getMarketSnapshot(),{headers});}
 catch(e){return Response.json({error:e instanceof NaverApiError?e.message:'시세를 가져오지 못했어요.'},{status:503,headers});}
}
