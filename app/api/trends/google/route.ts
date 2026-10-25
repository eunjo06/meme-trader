import {fetchGoogleTrends} from '@/lib/google-trends';
export const dynamic='force-dynamic';
export async function GET(){
 try{const trends=await fetchGoogleTrends();return Response.json({updatedAt:new Date().toISOString(),count:trends.length,trends});}
 catch(error){console.error('[GOOGLE_TRENDS_RSS]',error);return Response.json({error:'구글 급상승 검색어를 불러오지 못했습니다.'},{status:502});}
}
