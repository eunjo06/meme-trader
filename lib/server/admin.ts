/** Listing requests are approved by hand. The operator's login emails live in the ADMIN_EMAILS env var (comma separated), never in code. */
import {CATEGORIES,DISCOVERY_SHARES,findMeme,koreaDay,norm,priceFor,type Meme} from '../game';
import {giveDiscoveryGift} from './research';
import type {AuthUser,Store} from './store';

export const isAdmin=(user:AuthUser|null)=>{
 const list=(process.env.ADMIN_EMAILS??'').split(',').map(s=>s.trim().toLowerCase()).filter(Boolean);
 return !!user?.email&&list.includes(user.email.toLowerCase());
};

export type ApproveInput={name?:string;emoji?:string;category?:string;desc?:string;score?:number;keywords?:string[]};
const text=(s:unknown,max:number)=>String(s??'').replace(/\s+/g,' ').trim().slice(0,max);
const newId=()=>'u'+Date.now().toString(36)+Math.random().toString(36).slice(2,6);

export async function decideRequest(store:Store,id:string,decision:{action:'approve';meme:ApproveInput}|{action:'reject';note?:string},now=Date.now()){
 const req=(await store.listRequests(500)).find(r=>r.id===id);
 if(!req)return {ok:false as const,status:404,error:'신청을 찾지 못했어요.'};
 if(req.status!=='pending')return {ok:false as const,status:409,error:'이미 처리된 신청이에요.'};

 if(decision.action==='reject'){
  const note=text(decision.note,80)||'운영자 심사에서 반려됐어요.';
  await store.updateRequest(id,{status:'rejected',note});
  return {ok:true as const,message:`‘${req.name}’ 반려했어요.`};
 }

 const input=decision.meme,memes=await store.listMemes();
 const name=text(input.name,30)||req.name;
 const existing=findMeme(memes,name);
 if(existing&&norm(existing.name)===norm(name)){
  await store.updateRequest(id,{status:'listed',note:`이미 상장된 밈이에요: ${existing.name}`});
  return {ok:true as const,message:`${existing.name}은(는) 이미 상장돼 있어서 상장됨으로만 표시했어요.`};
 }
 const day=koreaDay(now),score=Math.min(85,Math.max(30,Math.round(Number(input.score)||50)));
 const keywords=[...new Set([name,...(input.keywords??[]).map(k=>text(k,30))].filter(Boolean))].slice(0,5);
 const meme:Meme={id:newId(),name,emoji:text(input.emoji,8)||'✨',
  category:(CATEGORIES as readonly string[]).includes(String(input.category))?String(input.category):'트렌드',
  desc:text(input.desc,60),keywords,score,price:priceFor(score),prev:priceFor(score),history:[{d:day,p:priceFor(score)}],
  why:'신규 상장. 유저 신청을 운영자가 승인했어요.',sources:[],status:'listed',listedAt:day,misses:0};
 await store.saveMemes([meme]);
 const gifted=!!req.userId&&await giveDiscoveryGift(store,req.userId,meme,[...memes,meme],`gift-${req.id}`,now);
 await store.updateRequest(id,{status:'listed',note:`상장됐어요: ${name}${gifted?` · 첫 발견 선물 ${DISCOVERY_SHARES}주 지급`:''}`});
 return {ok:true as const,message:`‘${name}’ 상장 완료${gifted?` · 신청자에게 ${DISCOVERY_SHARES}주 지급`:''}`,memeId:meme.id};
}
