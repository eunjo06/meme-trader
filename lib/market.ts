import type {MemeTrend} from './naver-api-hub';
export const INITIAL_CASH = 1000000;
export const REWARD_VIEWS_PER_POINT = 10000;
// Demonstration values, independent of the relative search index used for trading.
const sampleViews:Record<string,number>={lucky:1000000,chill:2000000,ping:3500000,cat:4800000,maratang:850000,skibidi:6200000,sigma:1600000,doge:2800000,npc:420000,jung:1200000};
export const memes = [
 {id:'lucky',name:'원영적 사고',symbol:'LUCKY',emoji:'🍀',category:'유행어',base:6820,description:'어떤 상황이든 럭키비키. 긍정의 힘에 투자하세요.',keywords:['원영적 사고','럭키비키'],color:'#e7f5d5'},
 {id:'chill',name:'칠 가이',symbol:'CHILL',emoji:'😎',category:'캐릭터',base:4250,description:'그냥 여유로운 사람. 세상이 급해도 나는 칠해.',keywords:['칠가이','chill guy'],color:'#e9e4ff'},
 {id:'ping',name:'티니핑',symbol:'PING',emoji:'💖',category:'캐릭터',base:9150,description:'끝없이 늘어나는 핑의 세계. 귀여움은 강하다.',keywords:['티니핑'],color:'#ffe4f0'},
 {id:'cat',name:'고양이 밈',symbol:'MEOW',emoji:'🐱',category:'동물',base:5780,description:'인터넷의 영원한 주인공, 고양이의 다양한 밈.',keywords:['고양이 밈'],color:'#fff0d8'},
 {id:'maratang',name:'마라탕후루',symbol:'MARA',emoji:'🍡',category:'챌린지',base:2180,description:'한 번 들으면 머릿속을 떠나지 않는 그 리듬.',keywords:['마라탕후루'],color:'#ffe6df'},
 {id:'skibidi',name:'스키비디',symbol:'SKBD',emoji:'🚽',category:'캐릭터',base:3620,description:'설명이 필요 없는, 아니 설명하기 어려운 세계관.',keywords:['스키비디'],color:'#e3edff'},
 {id:'sigma',name:'시그마 보이',symbol:'SIGMA',emoji:'🗿',category:'챌린지',base:1840,description:'짧은 영상과 함께 퍼지는 중독성 있는 사운드.',keywords:['시그마 보이'],color:'#e8ecef'},
 {id:'doge',name:'도지',symbol:'DOGE',emoji:'🐕',category:'동물',base:7350,description:'코인이 아닌 밈. 인터넷 클래식 시바견의 관심도.',keywords:['도지 밈','도지밈','doge meme'],color:'#fff1bf'},
 {id:'npc',name:'NPC 챌린지',symbol:'NPC',emoji:'🎮',category:'챌린지',base:1290,description:'똑같은 동작, 똑같은 대사. 반복이 만드는 유행.',keywords:['NPC 챌린지'],color:'#e2f4ef'},
 {id:'jung',name:'중요한 건 꺾이지 않는 마음',symbol:'HEART',emoji:'🔥',category:'유행어',base:4820,description:'다시 일어나게 하는 한 문장. 중꺾마.',keywords:['중꺾마'],color:'#ffeadc'},
];
// A deterministic sample market shared by all users. Never presented as real search data.
export function samplePrice(index:number, minute:number) {
 const m=memes[index];
 const wave=Math.sin(minute/180+index*1.7)*.13+Math.sin(minute/37+index*.8)*.035+Math.sin(minute/5+index*2)*.009;
 return Math.max(100,Math.round(m.base*(1+wave)));
}
export function getMarket(now=Date.now()) {
 const minute=Math.floor(now/60000);
 return memes.map((m,i)=>{
  const price=samplePrice(i,minute),previous=samplePrice(i,minute-1440);
  const history=Array.from({length:169},(_,j)=>({time:(minute-(168-j)*60)*60000,price:samplePrice(i,minute-(168-j)*60)}));
  const views=sampleViews[m.id];
  return {...m,price,previous,change:(price-previous)/previous*100,index:price/100,history,views,reward:Math.floor(views/REWARD_VIEWS_PER_POINT),source:'sample' as const,dataStatus:'ready' as const};
 });
}
export type MarketItem=Omit<ReturnType<typeof getMarket>[number],'price'|'previous'|'change'|'index'|'source'|'dataStatus'>&{
 price:number|null;previous:number|null;change:number|null;index:number|null;
 source:'sample'|'naver';dataStatus:'missing'|'limited'|'ready';
};
/** Missing observations stay missing; an observed zero retains the game's 1 P floor. */
export function buildNaverMarket(trends:MemeTrend[]):MarketItem[]{
 const peak=trends.reduce((max,t)=>t.scaledData.reduce((max,p)=>Math.max(max,p.score),max),0);
 return memes.map(m=>{
  const trend=trends.find(t=>t.title===m.id);
  if(!trend)throw new Error(`Missing validated trend: ${m.id}`);
  const history=trend.scaledData.map(p=>({time:Date.parse(p.period+'T00:00:00+09:00'),price:Math.max(1,Math.round((peak===0?0:p.score/peak)*10000))}));
  const latest=history.at(-1);
  // Sparse dates must not turn a multi-day movement into a daily change.
  const previous=latest?history.find(p=>p.time===latest.time-86400000)?.price??null:null;
  const price=latest?.price??null,views=sampleViews[m.id];
  return {...m,views,reward:Math.floor(views/REWARD_VIEWS_PER_POINT),source:'naver',
   dataStatus:!latest?'missing':history.length===1?'limited':'ready',history,price,previous,
   index:trend.anchorScore===null?null:peak===0?0:trend.anchorScore/peak*100,
   change:price===null||previous===null?null:(price-previous)/previous*100};
 });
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
  const quote=items.find(m=>m.id===memeId),meme=memes.find(m=>m.id===memeId);
  const value=hasMarketPrice(quote)?h.quantity*quote.price:null;
  return {memeId,...h,name:meme?.name??memeId,emoji:meme?.emoji??'❔',color:meme?.color,
   value,profit:value===null?null:value-h.cost};
 });
 const complete=holdings.every(h=>h.value!==null);
 const knownValue=holdings.reduce((sum,h)=>sum+(h.value??0),0);
 const value=complete?knownValue:null,total=value===null?null:account.cash+value;
 return {holdings,complete,knownValue,value,total,pnl:total===null?null:total-INITIAL_CASH-(account.searchRewards?.total??0)};
}
export const rewardDay=(now=Date.now())=>new Date(now+9*60*60*1000).toISOString().slice(0,10);
export function findMemes(query:string,now=Date.now()){
 const normalize=(text:string)=>text.toLowerCase().replace(/\s+/g,'');
 const key=normalize(query.trim());
 if(!key)return [];
 const market=getMarket(now);
 const exact=market.filter(m=>[m.name,m.symbol,...m.keywords].some(s=>normalize(s)===key));
 return exact.length?exact:market.filter(m=>[m.name,m.symbol,...m.keywords].some(s=>normalize(s).includes(key)));
}
export function applySearchReward(account:Account,memeId:string,now=Date.now()){
 const meme=getMarket(now).find(m=>m.id===memeId);
 if(!meme)throw new Error('등록되지 않은 밈이에요.');
 const day=rewardDay(now),previous=account.searchRewards;
 if(previous?.day===day&&previous.claimed.includes(memeId))return {account,amount:0,duplicate:true};
 const next=structuredClone(account);
 next.cash+=meme.reward;
 next.searchRewards={day,claimed:[...(previous?.day===day?previous.claimed:[]),memeId],total:(previous?.total??0)+meme.reward,history:[{memeId,views:meme.views,amount:meme.reward,time:now},...(previous?.history??[])].slice(0,100)};
 return {account:next,amount:meme.reward,duplicate:false};
}
export function applyTrade(account:Account,memeId:string,side:'buy'|'sell',quantity:number,price:number,id:string,now=Date.now()):Account {
 if(!Number.isSafeInteger(quantity)||quantity<1||quantity>1000000)throw new Error('수량은 1 이상의 정수로 입력해 주세요.');
 if(!Number.isSafeInteger(price)||price<=0||!memes.some(m=>m.id===memeId))throw new Error('주문 정보를 확인해 주세요.');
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
