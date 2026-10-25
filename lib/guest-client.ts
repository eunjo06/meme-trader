'use client';
import type {Account} from './market';
const KEY='meme-exchange:guest-key:v2';
let token:string|null=null;
let memoryOnly=false;
let inflight:Promise<{account:Account;memoryOnly:boolean}>|null=null;
export function getGuestToken(){
 if(token)return token;
 try{const stored=localStorage.getItem(KEY);if(stored&&/^[a-f0-9]{64}$/.test(stored))token=stored;}catch{memoryOnly=true;}
 return token;
}
export function loadGuestAccount():Promise<{account:Account;memoryOnly:boolean}>{
 if(inflight)return inflight;
 inflight=(async()=>{
  const current=getGuestToken();
  const r=await fetch('/api/account',{method:'POST',headers:{'Content-Type':'application/json'},cache:'no-store',body:JSON.stringify({guestToken:current})});
  const data=await r.json() as {account:Account;guestToken:string;error?:string};
  if(!r.ok)throw new Error(data.error??'자산을 불러오지 못했어요.');
  if(!/^[a-f0-9]{64}$/.test(data.guestToken))throw new Error('게스트 연결에 실패했어요. 페이지를 새로고침해 주세요.');
  token=data.guestToken;
  // Browser storage holds only the anonymous key. Balances and trades remain server-owned.
  try{localStorage.setItem(KEY,token);memoryOnly=false;}catch{memoryOnly=true;}
  return {account:data.account,memoryOnly};
 })().finally(()=>{inflight=null;});
 return inflight;
}
