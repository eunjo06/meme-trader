// Guest credentials travel in JSON, so trading doesn't require app cookies.
// Only the credential digest is used as the database account key.
const TOKEN=/^[a-f0-9]{64}$/;
export function readGuestToken(request:Request):string|null{
 const value=request.headers.get('cookie')?.split(';').map(v=>v.trim()).find(v=>v.startsWith('meme_guest_v1='))?.slice('meme_guest_v1='.length);
 return value&&TOKEN.test(value)?value:null;
}
export async function guestIdentity(request:Request,create=false,supplied?:unknown):Promise<{id:string;token:string}|null>{
 if(supplied!==undefined&&supplied!==null&&(typeof supplied!=='string'||!TOKEN.test(supplied)))throw new Error('INVALID_GUEST_TOKEN');
 let token=typeof supplied==='string'?supplied:readGuestToken(request);
 if(!token&&!create)return null;
 if(!token)token=Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token));
 const id='guest:'+Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
 return {id,token};
}
