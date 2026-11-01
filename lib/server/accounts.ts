/** Loading a player's account always applies the weekly restart first, so every route sees this week's account. */
import {freshAccount,isRanked,prevWeekOf,rollover,valuate,weekOf,type Meme} from '../game';
import type {AuthUser,Store,WeekResult} from './store';

export async function loadAccount(store:Store,user:AuthUser,memes?:Meme[],now=Date.now()){
 await store.createAccount(user.id,user.nickname,freshAccount(now));
 const list=memes??await store.listMemes();
 for(let i=0;i<3;i++){
  const row=(await store.getAccount(user.id))!;
  const r=rollover(row.data,list,now);
  if(r.account===row.data)return {row,reason:null as null|'econ'|'week'};
  if(await store.updateAccount(user.id,r.account,row.version))return {row:{...row,data:r.account,version:row.version+1},reason:r.reason};
 }
 throw new Error('계정을 새 주로 옮기지 못했어요. 다시 시도해 주세요.');
}

/**
 * Last week's final standings. Saved once, while prices are still Sunday's (before Monday's price update).
 * Players who already restarted carry their Sunday total in `lastWeek`; the rest are valued at current prices.
 */
export async function lastWeekResult(store:Store,now=Date.now()):Promise<WeekResult|null>{
 const week=prevWeekOf(now),saved=await store.getWeekResult(week);
 if(saved)return saved;
 const [accounts,memes,state]=await Promise.all([store.listAccounts(1000),store.listMemes(),store.getState()]);
 const pricesAreSundays=!state?.dataDate||state.dataDate<weekOf(now);
 const rows=accounts.flatMap(a=>{
  if(a.data.week===week&&isRanked(a.data)){const v=valuate(a.data,memes);return [{userId:a.userId,nickname:a.nickname,total:v.total,pnl:v.pnl}];}
  if(a.data.lastWeek?.week===week&&(a.data.lastWeek.ranked??a.data.lastWeek.traded))return [{userId:a.userId,nickname:a.nickname,total:a.data.lastWeek.total,pnl:a.data.lastWeek.pnl}];
  return [];
 }).sort((a,b)=>b.total-a.total).map((r,i)=>({rank:i+1,...r}));
 if(!rows.length)return null;
 const result={week,savedAt:new Date(now).toISOString(),rows};
 if(pricesAreSundays)await store.setWeekResult(result);
 return result;
}
