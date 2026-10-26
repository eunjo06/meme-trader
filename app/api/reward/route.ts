import {z} from 'zod';
import {findMeme} from '@/lib/game';
import {getStore} from '@/lib/server/store';
import {crossSite,fail,handle,json} from '@/lib/server/http';
export const dynamic='force-dynamic';
/** Meme finder: a listed meme just opens its page. A new one can be requested; the first finder gets shares when it is listed. */
export async function POST(request:Request){
 if(crossSite(request))return fail('허용되지 않은 요청이에요.',403);
 try{
  const parsed=z.object({query:z.string().trim().min(1).max(30)}).safeParse(await request.json().catch(()=>null));
  if(!parsed.success)return fail('밈 이름을 적어 주세요.',400);
  const meme=findMeme(await getStore().listMemes(),parsed.data.query);
  return json(meme?{found:true,memeId:meme.id}:{found:false});
 }catch(e){return handle(e,'밈을 찾지 못했어요.');}
}
