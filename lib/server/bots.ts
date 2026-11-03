/**
 * AI 경쟁자 3명. Each plays the same game as a person: 10,000 P every Monday, the same attendance reward,
 * trades at the same prices, and makes a weekly pick. They move after every market update (cron only).
 * Stored in meme_state row 'bots' — no schema change. They never take the banana-milk prize; that goes to the top person.
 */
import {applyAttendance,applyTrade,changeOf,freshAccount,rollover,valuate,weekOf,weeklyGains,type Account,type Meme} from '../game';
import type {Store} from './store';

export type BotId='cheetah'|'raccoon'|'panda';
export type Bot={id:BotId;name:string;emoji:string;style:string;account:Account};
export type BotState={bots:Bot[]};

export const BOT_PROFILES:Omit<Bot,'account'>[]=[
 {id:'cheetah',name:'급등러 치타',emoji:'🐆',style:'방금 제일 많이 오른 밈을 따라 사고, 떨어지면 바로 팔아요.'},
 {id:'raccoon',name:'줍줍 너구리',emoji:'🦝',style:'떨어진 밈을 싸게 줍고, 10% 오르면 팔아요.'},
 {id:'panda',name:'존버 판다',emoji:'🐼',style:'월요일에 화제성 1~3위를 사서 일요일까지 안 팔아요.'},
];
export const botUserId=(id:string)=>`bot:${id}`;
export const botNickname=(b:Pick<Bot,'emoji'|'name'>)=>`${b.emoji} ${b.name}`;

export function freshBots(now=Date.now()):BotState{
 return {bots:BOT_PROFILES.map(p=>({...p,account:{...freshAccount(now),ranked:true}}))};
}

const live=(memes:Meme[])=>memes.filter(m=>m.status==='listed'&&m.price>0);
/** Spend up to `budget` across `targets`, one share at a time round-robin, so cheap and pricey memes both get bought. */
function buyMany(a:Account,targets:Meme[],budget:number,tid:(side:string,m:string)=>string,now:number){
 let left=Math.min(budget,a.cash);const q=new Map<string,number>();
 const order=[...targets].sort((x,y)=>x.price-y.price);
 for(let moved=true;moved;){moved=false;for(const m of order)if(m.price<=left){q.set(m.id,(q.get(m.id)??0)+1);left-=m.price;moved=true;}}
 for(const m of targets){const n=q.get(m.id);if(n)a=applyTrade(a,m,'buy',n,tid('buy',m.id),now).account;}
 return a;
}
function sellAll(a:Account,m:Meme,id:string,now:number){
 const h=a.holdings[m.id];
 return h?.q?applyTrade(a,m,'sell',h.q,id,now).account:a;
}

/** One bot's move after a market update. Pure: returns the next account. */
export function botMove(bot:Pick<Bot,'id'>,account:Account,memes:Meme[],key:string,now=Date.now()):Account{
 let a=account;
 const tid=(side:string,m:string)=>`bot-${key}-${side}-${m}`;
 // Everyone dumps delisted memes.
 for(const id of Object.keys(a.holdings)){const m=memes.find(x=>x.id===id);if(m&&m.status!=='listed')a=sellAll(a,m,tid('sell',m.id),now);}
 const list=live(memes);
 if(!list.length)return a;
 if(bot.id==='cheetah'){
  for(const id of Object.keys(a.holdings)){const m=list.find(x=>x.id===id);if(m&&changeOf(m)<=0)a=sellAll(a,m,tid('sell',m.id),now);}
  const top=[...list].filter(m=>changeOf(m)>0).sort((x,y)=>changeOf(y)-changeOf(x)).slice(0,2);
  a=buyMany(a,top,a.cash,tid,now);
 }else if(bot.id==='raccoon'){
  for(const [id,h] of Object.entries(a.holdings)){const m=list.find(x=>x.id===id);if(m&&h.q&&m.price*h.q>=h.cost*1.1)a=sellAll(a,m,tid('sell',m.id),now);}
  const dips=[...list].filter(m=>changeOf(m)<0).sort((x,y)=>changeOf(x)-changeOf(y)).slice(0,2);
  a=buyMany(a,dips,a.cash*.5,tid,now);
 }else{
  const top=[...list].sort((x,y)=>y.score-x.score).slice(0,3);
  if(!Object.keys(a.holdings).length)a=buyMany(a,top,a.cash,tid,now);
  else{
   // Spare cash (attendance) goes into the biggest holding.
   const best=Object.entries(a.holdings).map(([id,h])=>({m:list.find(x=>x.id===id),q:h.q})).filter(x=>x.m).sort((x,y)=>y.q*y.m!.price-x.q*x.m!.price)[0];
   if(best?.m)a=buyMany(a,[best.m],a.cash,tid,now);
  }
 }
 return a;
}

/** The bot's weekly pick, made at its first move of the week. */
export function botPick(bot:Pick<Bot,'id'>,memes:Meme[],now=Date.now()):string|null{
 const list=live(memes);
 if(!list.length)return null;
 const week=weekOf(now),gain=new Map(weeklyGains(list,week).map(g=>[g.id,g.pct]));
 const by=(f:(m:Meme)=>number)=>[...list].sort((x,y)=>f(y)-f(x))[0].id;
 if(bot.id==='cheetah')return by(m=>gain.get(m.id)??changeOf(m));
 if(bot.id==='raccoon')return by(m=>-(gain.get(m.id)??changeOf(m)));
 return by(m=>m.score);
}

/** Runs after each market update: weekly restart, attendance, pick, trades. */
export function stepBots(state:BotState|null,memes:Meme[],key:string,now=Date.now()):BotState{
 const base=state??freshBots(now),week=weekOf(now);
 const known=new Map(base.bots.map(b=>[b.id,b]));
 const bots=BOT_PROFILES.map(p=>{
  const prev=known.get(p.id);
  let a=prev?rollover(prev.account,memes,now).account:{...freshAccount(now),ranked:true};
  a={...a,ranked:true};
  a=applyAttendance(a,now).account;
  if(a.pick?.week!==week){const pick=botPick(p,memes,now);if(pick)a={...a,pick:{week,memeId:pick,at:now}};}
  a=botMove(p,a,memes,key,now);
  return {...p,account:a};
 });
 return {bots};
}

/** Bots as they stand right now (for display): restarted in memory if the week already turned. */
export async function currentBots(store:Store,memes:Meme[],now=Date.now()){
 const s=await store.getBots();
 if(!s)return [];
 return s.bots.map(b=>{const account=rollover(b.account,memes,now).account;return {...b,account,...valuate(account,memes)};});
}
