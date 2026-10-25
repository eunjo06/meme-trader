import {z} from 'zod';
import {isAdmin,unauthorized} from '@/lib/admin';
import {CATEGORIES,normalizeName} from '@/lib/market';
import {addCandidate,screenAndSave,type Screening} from '@/lib/discovery';
import {getStore} from '@/lib/store';
import {invalidateMarketCache} from '@/lib/market-provider';
import {json,serverError} from '@/lib/http';
export const dynamic='force-dynamic';
export const maxDuration=60;
export async function GET(request:Request){
 if(!isAdmin(request))return unauthorized();
 try{return json({listings:await getStore().listListings()});}catch(e){return serverError(e,'목록을 불러오지 못했어요.');}
}
const Edit=z.object({name:z.string().trim().min(1).max(30),emoji:z.string().trim().min(1).max(8),category:z.enum(CATEGORIES),
 description:z.string().trim().max(60),keywords:z.array(z.string().trim().min(1).max(30)).min(1).max(5)}).partial();
const Action=z.discriminatedUnion('action',[
 z.object({action:z.literal('approve'),id:z.string(),edit:Edit.optional()}),
 z.object({action:z.enum(['reject','delist','relist','restore']),id:z.string()}),
 z.object({action:z.literal('update'),id:z.string(),edit:Edit}),
 z.object({action:z.literal('screen'),ids:z.array(z.string()).min(1).max(12)}),
 z.object({action:z.literal('add'),name:z.string().trim().min(2).max(30),keywords:z.array(z.string().trim().min(1).max(30)).max(5).optional()}),
]);
export async function POST(request:Request){
 if(!isAdmin(request))return unauthorized();
 let raw;try{raw=await request.json();}catch{return json({error:'요청 형식을 확인해 주세요.'},400);}
 const parsed=Action.safeParse(raw);
 if(!parsed.success)return json({error:'요청 내용을 확인해 주세요.',issues:parsed.error.issues.map(i=>i.message)},400);
 const a=parsed.data,store=getStore();
 try{
  if(a.action==='add'){
   const {row,created}=await addCandidate({name:a.name,keywords:a.keywords?.length?a.keywords:[a.name],category:'기타',emoji:'✨',description:'',source:'admin'});
   return json({row,created});
  }
  if(a.action==='screen'){
   const rows=(await store.listListings()).filter(r=>a.ids.includes(r.id));
   await screenAndSave(rows,false);
   return json({ok:true});
  }
  const row=(await store.listListings()).find(r=>r.id===a.id);
  if(!row)return json({error:'없는 밈이에요.'},404);
  const edit='edit' in a&&a.edit?{...a.edit,...(a.edit.name?{nameKey:normalizeName(a.edit.name)}:{})}:{};
  if(edit.nameKey&&edit.nameKey!==row.nameKey&&await store.findListingByKey(edit.nameKey))return json({error:'같은 이름의 밈이 이미 있어요.'},409);
  // Screening already measured this week's YouTube views; reuse them so the reward works from day one.
  const yt=(row.screening as Screening|null)?.youtube,checked=(row.screening as Screening|null)?.checkedAt;
  const views=yt&&!('error' in yt)?{views:yt.totalViews,viewsSource:'youtube' as const,viewsUpdatedAt:checked??new Date().toISOString()}:{};
  const patch=
   a.action==='approve'?{...edit,...views,status:'listed' as const,listedAt:new Date().toISOString()}:
   a.action==='reject'?{status:'rejected' as const}:
   a.action==='delist'?{status:'delisted' as const}:
   a.action==='relist'?{status:'listed' as const}:
   a.action==='restore'?{status:'candidate' as const}:edit;
  if(a.action==='approve'&&row.status!=='candidate')return json({error:'심사 중인 후보만 상장할 수 있어요.'},409);
  await store.updateListing(row.id,patch);
  invalidateMarketCache();
  return json({ok:true});
 }catch(e){return serverError(e,'처리하지 못했어요.');}
}
