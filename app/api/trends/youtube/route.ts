import {checkKeyword,youtubeKey} from '@/lib/youtube';
import {isAdmin} from '@/lib/admin';
export const dynamic='force-dynamic';
// search.list costs 100 quota units per call, so this diagnostic endpoint is admin-only.
export async function GET(request:Request){
 if(!isAdmin(request))return Response.json({error:'관리자만 사용할 수 있어요.'},{status:401});
 if(!youtubeKey())return Response.json({error:'YOUTUBE_API_KEY 환경변수가 설정되지 않았습니다.'},{status:503});
 const keyword=new URL(request.url).searchParams.get('keyword')?.trim();
 if(!keyword)return Response.json({error:'keyword가 필요합니다.',example:'/api/trends/youtube?keyword=검색어'},{status:400});
 try{return Response.json(await checkKeyword(keyword));}
 catch(error){console.error('[YOUTUBE_TREND_CHECK]',error);return Response.json({error:error instanceof Error?error.message:'YouTube 데이터를 불러오지 못했습니다.'},{status:502});}
}
