import {getStore} from '@/lib/server/store';
import {json} from '@/lib/server/http';
export const dynamic='force-dynamic';
/** Latest trend reports (newest first). ?limit=1..30 */
export async function GET(request:Request){
 const n=Number(new URL(request.url).searchParams.get('limit')??10);
 const limit=Math.min(30,Math.max(1,Number.isFinite(n)?Math.floor(n):10));
 try{return json({reports:await getStore().listReports(limit)});}
 catch(e){console.error('[reports]',e);return json({error:'리포트를 불러오지 못했어요.'},500);}
}
