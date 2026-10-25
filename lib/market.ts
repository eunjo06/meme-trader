import type {MemeTrend} from './naver-api-hub';
export const INITIAL_CASH = 1000000;
export const REWARD_VIEWS_PER_POINT = 10000;
/** Discovery reward cap, so one viral video can't print unlimited points. */
export const MAX_DISCOVERY_REWARD = 1000;
/** Game rule: a meme searched as much as the anchor keyword ('밈') trades at 1,000 P.
 * Prices are NOT rescaled to the hottest meme, so listing a new meme never moves the others. */
export const PRICE_PER_SCORE = 1000;

export type ListingStatus='candidate'|'listed'|'rejected'|'delisted';
export type Listing={
 id:string;name:string;symbol:string;emoji:string;category:string;description:string;
 keywords:string[];color:string;views:number;viewsSource:'sample'|'youtube'|'none';status:ListingStatus;
};
export const CATEGORIES=['유행어','캐릭터','동물','챌린지','짤','기타'] as const;

// Launch lineup. The view counts are placeholders until the daily job replaces them with YouTube data.
export const SEED_LISTINGS:Listing[]=[
 {id:'lucky',name:'원영적 사고',symbol:'LUCKY',emoji:'🍀',category:'유행어',description:'어떤 상황이든 럭키비키. 긍정의 힘에 투자하세요.',keywords:['원영적 사고','럭키비키'],color:'#e7f5d5',views:1000000},
 {id:'chill',name:'칠 가이',symbol:'CHILL',emoji:'😎',category:'캐릭터',description:'그냥 여유로운 사람. 세상이 급해도 나는 칠해.',keywords:['칠가이','chill guy'],color:'#e9e4ff',views:2000000},
 {id:'ping',name:'티니핑',symbol:'PING',emoji:'💖',category:'캐릭터',description:'끝없이 늘어나는 핑의 세계. 귀여움은 강하다.',keywords:['티니핑'],color:'#ffe4f0',views:3500000},
 {id:'cat',name:'고양이 밈',symbol:'MEOW',emoji:'🐱',category:'동물',description:'인터넷의 영원한 주인공, 고양이의 다양한 밈.',keywords:['고양이 밈'],color:'#fff0d8',views:4800000},
 {id:'maratang',name:'마라탕후루',symbol:'MARA',emoji:'🍡',category:'챌린지',description:'한 번 들으면 머릿속을 떠나지 않는 그 리듬.',keywords:['마라탕후루'],color:'#ffe6df',views:850000},
 {id:'skibidi',name:'스키비디',symbol:'SKBD',emoji:'🚽',category:'캐릭터',description:'설명이 필요 없는, 아니 설명하기 어려운 세계관.',keywords:['스키비디'],color:'#e3edff',views:6200000},
 {id:'sigma',name:'시그마 보이',symbol:'SIGMA',emoji:'🗿',category:'챌린지',description:'짧은 영상과 함께 퍼지는 중독성 있는 사운드.',keywords:['시그마 보이'],color:'#e8ecef',views:1600000},
 {id:'doge',name:'도지',symbol:'DOGE',emoji:'🐕',category:'동물',description:'코인이 아닌 밈. 인터넷 클래식 시바견의 관심도.',keywords:['도지 밈','도지밈','doge meme'],color:'#fff1bf',views:2800000},
 {id:'npc',name:'NPC 챌린지',symbol:'NPC',emoji:'🎮',category:'챌린지',description:'똑같은 동작, 똑같은 대사. 반복이 만드는 유행.',keywords:['NPC 챌린지'],color:'#e2f4ef',views:420000},
 {id:'jung',name:'중요한 건 꺾이지 않는 마음',symbol:'HEART',emoji:'🔥',category:'유행어',description:'다시 일어나게 하는 한 문장. 중꺾마.',keywords:['중꺾마'],color:'#ffeadc',views:1200000},
].map(m=>({...m,viewsSource:'sample' as const,status:'listed' as const}));

export const normalizeName=(text:string)=>text.normalize('NFC').toLowerCase().replace(/[\s·・_\-~!?.,'"#()[\]]+/g,'');
const PALETTE=['#e7f5d5','#e9e4ff','#ffe4f0','#fff0d8','#ffe6df','#e3edff','#e8ecef','#fff1bf','#e2f4ef','#ffeadc'];
function hash(text:string){let h=2166136261;for(const c of text){h^=c.codePointAt(0)!;h=Math.imul(h,16777619);}return h>>>0;}
export const colorFor=(key:string)=>PALETTE[hash(key)%PALETTE.length];
/** URL-safe ids for Korean names: stable for the same name, never colliding with existing ids. */
export function listingIdFor(name:string,taken:Set<string>){
 const ascii=name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,24);
 const base=ascii||'m'+hash(normalizeName(name)).toString(36);
 let id=base,n=2;while(taken.has(id))id=`${base}-${n++}`;
 return id;
}
export function symbolFor(name:string,taken:Set<string>){
 const ascii=name.toUpperCase().replace(/[^A-Z0-9]/g,'').slice(0,5);
 const base=ascii.length>=2?ascii:'M'+hash(normalizeName(name)).toString(36).toUpperCase().slice(0,4);
 let symbol=base,n=2;while(taken.has(symbol))symbol=`${base.slice(0,4)}${n++}`;
 return symbol;
}

const rewardFor=(views:number)=>Math.min(MAX_DISCOVERY_REWARD,Math.floor(Math.max(0,views)/REWARD_VIEWS_PER_POINT));
const baseFor=(m:Listing)=>1000+hash(m.id)%8000;
// A deterministic sample market shared by all users. Never presented as real search data.
export function samplePrice(m:Listing,index:number,minute:number) {
 const wave=Math.sin(minute/180+index*1.7)*.13+Math.sin(minute/37+index*.8)*.035+Math.sin(minute/5+index*2)*.009;
 return Math.max(100,Math.round(baseFor(m)*(1+wave)));
}
export type MarketItem=Listing&{
 price:number|null;previous:number|null;change:number|null;index:number|null;
 history:Array<{time:number;price:number}>;reward:number;
 source:'sample'|'naver';dataStatus:'missing'|'limited'|'ready';
};
export function getMarket(listings:Listing[],now=Date.now()):MarketItem[] {
 const minute=Math.floor(now/60000);
 return listings.map((m,i)=>{
  const price=samplePrice(m,i,minute),previous=samplePrice(m,i,minute-1440);
  const history=Array.from({length:169},(_,j)=>({time:(minute-(168-j)*60)*60000,price:samplePrice(m,i,minute-(168-j)*60)}));
  return {...m,price,previous,change:(price-previous)/previous*100,index:price/100,history,reward:rewardFor(m.views),source:'sample' as const,dataStatus:'ready' as const};
 });
}
export const priceForScore=(score:number)=>Math.max(1,Math.round(score*PRICE_PER_SCORE));
/** Missing observations stay missing; an observed zero keeps the game's 1 P floor. */
export function buildNaverMarket(listings:Listing[],trends:MemeTrend[]):MarketItem[]{
 return listings.map(m=>{
  const trend=trends.find(t=>t.title===m.id);
  if(!trend)throw new Error(`Missing validated trend: ${m.id}`);
  const history=trend.scaledData.map(p=>({time:Date.parse(p.period+'T00:00:00+09:00'),price:priceForScore(p.score)}));
  const latest=history.at(-1);
  // Sparse dates must not turn a multi-day movement into a daily change.
  const previous=latest?history.find(p=>p.time===latest.time-86400000)?.price??null:null;
  const price=latest?.price??null;
  return {...m,reward:rewardFor(m.views),source:'naver' as const,
   dataStatus:!latest?'missing' as const:history.length===1?'limited' as const:'ready' as const,history,price,previous,
   index:trend.anchorScore===null?null:trend.anchorScore*100,
   change:price===null||previous===null?null:(price-previous)/previous*100};
 });
}
/** Listing details (name, emoji, views…) can change after a snapshot was taken; prices can't. */
export function withListing(item:MarketItem,listing:Listing):MarketItem{
 return {...item,...listing,reward:rewardFor(listing.views)};
}
export function hasMarketPrice(item:MarketItem|undefined):item is MarketItem&{price:number}{
 return !!item&&item.dataStatus!=='missing'&&item.price!==null&&Number.isSafeInteger(item.price)&&item.price>0;
}
export type Holding={quantity:number;cost:number};
export type Trade={id:string;memeId:string;side:'buy'|'sell';quantity:number;price:number;time:number;realized:number};
export type SearchReward={memeId:string;views:number;amount:number;time:number};
export type Account={cash:number;holdings:Record<string,Holding>;trades:Trade[];realized:number;searchRewards?:{day:string;claimed:string[];total:number;history:SearchReward[]}};
export const freshAccount=():Account=>({cash:INITIAL_CASH,holdings:{},trades:[],realized:0});
export function valuePortfolio(account:Account,items:MarketItem[]){
 const holdings=Object.entries(account.holdings).map(([memeId,h])=>{
  const quote=items.find(m=>m.id===memeId);
  const value=hasMarketPrice(quote)?h.quantity*quote.price:null;
  return {memeId,...h,name:quote?.name??memeId,emoji:quote?.emoji??'❔',color:quote?.color,
   value,profit:value===null?null:value-h.cost};
 });
 const complete=holdings.every(h=>h.value!==null);
 const knownValue=holdings.reduce((sum,h)=>sum+(h.value??0),0);
 const value=complete?knownValue:null,total=value===null?null:account.cash+value;
 return {holdings,complete,knownValue,value,total,pnl:total===null?null:total-INITIAL_CASH-(account.searchRewards?.total??0)};
}
export const rewardDay=(now=Date.now())=>new Date(now+9*60*60*1000).toISOString().slice(0,10);
export function findMemes<T extends Listing>(query:string,listings:T[]):T[]{
 const key=normalizeName(query.trim());
 if(!key)return [];
 const pool=listings.filter(m=>m.status==='listed');
 const names=(m:Listing)=>[m.name,m.symbol,...m.keywords].map(normalizeName);
 const exact=pool.filter(m=>names(m).some(s=>s===key));
 return exact.length?exact:pool.filter(m=>names(m).some(s=>s.includes(key)));
}
export function applySearchReward(account:Account,meme:{id:string;views:number},now=Date.now()){
 const amount=rewardFor(meme.views);
 const day=rewardDay(now),previous=account.searchRewards;
 if(previous?.day===day&&previous.claimed.includes(meme.id))return {account,amount:0,duplicate:true};
 const next=structuredClone(account);
 next.cash+=amount;
 next.searchRewards={day,claimed:[...(previous?.day===day?previous.claimed:[]),meme.id],total:(previous?.total??0)+amount,history:[{memeId:meme.id,views:meme.views,amount,time:now},...(previous?.history??[])].slice(0,100)};
 return {account:next,amount,duplicate:false};
}
export function applyTrade(account:Account,memeId:string,side:'buy'|'sell',quantity:number,price:number,id:string,now=Date.now()):Account {
 if(!Number.isSafeInteger(quantity)||quantity<1||quantity>1000000)throw new Error('수량은 1 이상의 정수로 입력해 주세요.');
 if(!Number.isSafeInteger(price)||price<=0||!memeId)throw new Error('주문 정보를 확인해 주세요.');
 if(side!=='buy'&&side!=='sell')throw new Error('주문 유형이 올바르지 않습니다.');
 if(account.trades.some(t=>t.id===id))return account;
 const next=structuredClone(account),h=next.holdings[memeId]??{quantity:0,cost:0};
 const total=quantity*price;let realized=0;
 if(side==='buy'){
  if(total>next.cash)throw new Error('주문 가능 포인트가 부족합니다.');
  next.cash-=total;next.holdings[memeId]={quantity:h.quantity+quantity,cost:h.cost+total};
 }else{
  if(quantity>h.quantity)throw new Error('보유 수량보다 많이 매도할 수 없습니다.');
  const basis=quantity===h.quantity?h.cost:Math.round(h.cost*quantity/h.quantity);
  realized=total-basis;next.cash+=total;next.realized+=realized;
  if(quantity===h.quantity)delete next.holdings[memeId];else next.holdings[memeId]={quantity:h.quantity-quantity,cost:h.cost-basis};
 }
 next.trades=[{id,memeId,side,quantity,price,time:now,realized},...next.trades].slice(0,500);
 return next;
}
