import {timingSafeEqual,createHash} from 'node:crypto';
const digest=(v:string)=>createHash('sha256').update(v).digest();
/** Admin calls carry the ADMIN_TOKEN in a header (never a URL, so it stays out of logs). */
export function isAdmin(request:Request){
 const expected=process.env.ADMIN_TOKEN?.trim(),given=request.headers.get('x-admin-token')?.trim();
 if(!expected||expected.length<8||!given)return false;
 return timingSafeEqual(digest(expected),digest(given));
}
/** Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. */
export function isCron(request:Request){
 const secret=process.env.CRON_SECRET?.trim(),auth=request.headers.get('authorization');
 if(!secret||!auth)return false;
 return timingSafeEqual(digest(`Bearer ${secret}`),digest(auth));
}
export const unauthorized=()=>Response.json({error:'관리자 토큰을 확인해 주세요.'},{status:401,headers:{'Cache-Control':'no-store'}});
