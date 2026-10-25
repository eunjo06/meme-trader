import {isAdmin,unauthorized} from '@/lib/admin';
import {runDailyJob} from '@/lib/discovery';
import {json,serverError} from '@/lib/http';
export const dynamic='force-dynamic';
export const maxDuration=300;
/** Manual run of the daily collection job from the admin page. */
export async function POST(request:Request){
 if(!isAdmin(request))return unauthorized();
 try{return json({log:await runDailyJob()});}catch(e){return serverError(e,'수집 작업이 실패했어요.');}
}
