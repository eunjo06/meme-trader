'use client';
import {createClient,type SupabaseClient} from '@supabase/supabase-js';
let client:SupabaseClient|null|undefined;
/** Browser auth client (anon key). Data access goes through our API routes, never straight to tables. */
export function browserSupabase(){
 if(client!==undefined)return client;
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
 client=url&&key?createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}}):null;
 return client;
}
export const oauthProviders=():Array<'google'|'kakao'>=>(process.env.NEXT_PUBLIC_AUTH_PROVIDERS??'').split(',').map(s=>s.trim()).filter((p):p is 'google'|'kakao'=>p==='google'||p==='kakao');
