import {getMarketSnapshot} from '@/lib/market-provider';
import {json,serverError} from '@/lib/http';
export const dynamic='force-dynamic';
export async function GET(){
 try{return json(await getMarketSnapshot());}
 catch(e){return serverError(e,'시세를 가져오지 못했어요.');}
}
