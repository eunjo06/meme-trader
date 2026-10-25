import {getStore} from '@/lib/server/store';
import {handle,json} from '@/lib/server/http';
export const dynamic='force-dynamic';
/** Public: everyone sees the same prices. Cached briefly at the edge; prices change once a day. */
export async function GET(){
 try{
  const store=getStore(),[memes,state]=await Promise.all([store.listMemes(),store.getState()]);
  return json({memes,state:state?{dataDate:state.dataDate,note:state.note,updatedAt:state.updatedAt}:null},200,{'Cache-Control':'public, s-maxage=60, stale-while-revalidate=300'});
 }catch(e){return handle(e,'시세를 불러오지 못했어요.');}
}
