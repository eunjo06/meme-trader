import test from 'node:test';
import assert from 'node:assert/strict';
import {readNaverCredentials,fetchNaverTrends,fetchAllMemeTrends,trendDateRange,NAVER_TREND_URL} from '../lib/naver-api-hub.ts';
import {buildNaverMarket,SEED_LISTINGS as memes,hasMarketPrice,valuePortfolio,freshAccount,applySearchReward,applyTrade,PRICE_PER_SCORE} from '../lib/market.ts';
const meme=id=>memes.find(m=>m.id===id);
const credentials={clientId:'test-id',clientSecret:'test-secret'};
const range={startDate:'2026-09-01',endDate:'2026-09-02'};
const groups=[{groupName:'chill',keywords:['칠가이','chill guy']}];
const response=(body,init)=>Response.json(body,init);
const success=()=>({...range,timeUnit:'date',results:[{title:'chill',keywords:['칠가이','chill guy'],data:[{period:'2026-09-01',ratio:20},{period:'2026-09-02',ratio:40}]}]});
test('reads supported environment pairs and rejects partial credentials',()=>{
 assert.deepEqual(readNaverCredentials({NAVER_CLIENT_ID:' test-id ',NAVER_CLIENT_SECRET:'test-secret'}),credentials);
 assert.deepEqual(readNaverCredentials({NAVER_API_HUB_CLIENT_ID:'test-id',NAVER_API_HUB_CLIENT_SECRET:'test-secret'}),credentials);
 assert.deepEqual(readNaverCredentials({NCP_API_KEY_ID:'test-id',NCP_API_KEY:'test-secret'}),credentials);
 assert.equal(readNaverCredentials({}),null);
 assert.throws(()=>readNaverCredentials({NAVER_CLIENT_ID:'test-id'}),{code:'MISSING_CREDENTIALS'});
});
test('date range ends yesterday in Korea, including midnight boundary',()=>{
 assert.deepEqual(trendDateRange(Date.parse('2026-09-30T14:59:59Z'),2),{startDate:'2026-09-28',endDate:'2026-09-29'});
 assert.deepEqual(trendDateRange(Date.parse('2026-09-30T15:00:00Z'),2),{startDate:'2026-09-29',endDate:'2026-09-30'});
});
test('sends correct API HUB endpoint, server headers and keyword synonyms',async()=>{
 let captured;
 const result=await fetchNaverTrends(credentials,groups,range,async(url,options)=>{captured={url,options};return response(success());});
 assert.equal(captured.url,NAVER_TREND_URL);
 assert.equal(captured.options.headers['X-NCP-APIGW-API-KEY-ID'],'test-id');
 assert.equal(captured.options.headers['X-NCP-APIGW-API-KEY'],'test-secret');
 assert.deepEqual(JSON.parse(captured.options.body),{...range,timeUnit:'date',keywordGroups:groups});
 assert.equal(result.results[0].data[1].ratio,40);
 assert.equal(JSON.stringify(result).includes('test-secret'),false);
});
test('invalid inputs never make upstream requests',async()=>{
 const unexpected=()=>{throw Error('should not fetch');};
 await assert.rejects(fetchNaverTrends(credentials,Array.from({length:6},(_,i)=>({groupName:String(i),keywords:['밈']})),range,unexpected),{code:'INVALID_GROUPS'});
 await assert.rejects(fetchNaverTrends(credentials,groups,{startDate:'2026-02-30',endDate:'2026-03-01'},unexpected),{code:'INVALID_DATES'});
});
test('safe auth, quota, network and malformed response errors',async()=>{
 for(const [status,code] of [[401,'AUTH_FAILED'],[403,'AUTH_FAILED'],[429,'QUOTA_EXCEEDED'],[500,'UPSTREAM_ERROR']]){
  await assert.rejects(fetchNaverTrends(credentials,groups,range,async()=>response({secret:'never forward this'}, {status})),e=>e.code===code&&!e.message.includes('never forward'));
 }
 await assert.rejects(fetchNaverTrends(credentials,groups,range,async()=>{throw Error('test-secret');}),e=>e.code==='NETWORK_ERROR'&&!e.message.includes('test-secret'));
 const bad=success();bad.results[0].data[0].ratio=NaN;
 await assert.rejects(fetchNaverTrends(credentials,groups,range,async()=>response(bad)),{code:'INVALID_RESPONSE'});
 const missing=success();missing.results=[];
 await assert.rejects(fetchNaverTrends(credentials,groups,range,async()=>response(missing)),{code:'INVALID_RESPONSE'});
});
test('10 memes use three requests with a shared reference, so batch scales agree',async()=>{
 const all=Array.from({length:10},(_,i)=>({groupName:'m'+i,keywords:['밈'+i]}));
 const batches=[];
 const result=await fetchAllMemeTrends(credentials,all,range,async(_url,options)=>{
  const body=JSON.parse(options.body);batches.push(body.keywordGroups);
  const scale=batches.length*10;
  return response({...range,timeUnit:'date',results:body.keywordGroups.map((g,i)=>({title:g.groupName,keywords:g.keywords,data:[{period:range.startDate,ratio:i===0?scale:scale/2},{period:range.endDate,ratio:i===0?scale:scale}]}))});
 });
 assert.equal(batches.length,3);
 assert.ok(batches.every(batch=>batch.length<=5&&batch[0].groupName==='__meme_reference__'));
 assert.equal(result.trends.length,10);
 assert.ok(result.trends.every(trend=>trend.anchorScore===1&&trend.scaledData[0].score===.5));
 assert.equal(result.absoluteViews,null);
 assert.equal(result.metric,'relative_search_interest');
});
test('missing reference data cannot silently become sample/live data',async()=>{
 await assert.rejects(fetchAllMemeTrends(credentials,groups,range,async(_url,options)=>{
  const body=JSON.parse(options.body);
  return response({...range,timeUnit:'date',results:body.keywordGroups.map(g=>({title:g.groupName,keywords:g.keywords,data:[]}))});
 }),{code:'NO_DATA'});
});

const allGroups=memes.map(m=>({groupName:m.id,keywords:m.keywords}));
function fixture(overrides={}){
 return async(_url,options)=>{
  const body=JSON.parse(options.body);
  return response({...range,timeUnit:'date',results:body.keywordGroups.map(g=>({title:g.groupName,keywords:g.keywords,
   data:overrides[g.groupName]??[{period:range.startDate,ratio:20},{period:range.endDate,ratio:40}]}))});
 };
}
async function mixedMarket(){
 const result=await fetchAllMemeTrends(credentials,allGroups,range,fixture({doge:[],chill:[{period:range.endDate,ratio:10}],cat:[{period:range.startDate,ratio:0},{period:range.endDate,ratio:0}]}));
 return {result,items:buildNaverMarket(memes,result.trends)};
}
test('mixed empty, single, normal and zero observations preserve the entire live market',async()=>{
 const {result,items}=await mixedMarket();
 assert.equal(items.length,10);
 assert.ok(items.every(m=>m.source==='naver'));
 const doge=items.find(m=>m.id==='doge'),chill=items.find(m=>m.id==='chill'),lucky=items.find(m=>m.id==='lucky'),cat=items.find(m=>m.id==='cat');
 assert.equal(result.trends.find(t=>t.title==='doge').anchorScore,null);
 assert.equal(doge.dataStatus,'missing');
 assert.deepEqual([doge.price,doge.index,doge.previous,doge.change],[null,null,null,null]);
 assert.deepEqual(doge.history,[]);
 assert.equal(hasMarketPrice(doge),false);
 assert.equal(chill.dataStatus,'limited');
 assert.deepEqual([chill.price,chill.previous,chill.change],[333,null,null]);
 assert.ok(Math.abs(chill.index-100/3)<1e-9,'index is the score against the anchor, x100');
 assert.equal(chill.history.length,1);
 assert.equal(hasMarketPrice(chill),true);
 // anchor averages 30, so ratios 20→40 become scores 0.667→1.333 (x1,000 P)
 assert.deepEqual([lucky.price,lucky.previous],[1333,667]);
 assert.ok(Math.abs(lucky.index-400/3)<1e-9);
 assert.ok(Math.abs(lucky.change-(1333-667)/667*100)<1e-9);
 assert.equal(cat.index,0);
 assert.equal(cat.price,1);
 assert.equal(cat.change,0);
 assert.equal(hasMarketPrice(cat),true);
 assert.deepEqual(JSON.parse(JSON.stringify(items)),items);
 for(const m of items)for(const n of [m.price,m.index,m.previous,m.change,...m.history.map(p=>p.price)])assert.ok(n===null||Number.isFinite(n));
});
test('all empty memes return missing quotes; all observed zeros remain valid 1 P quotes',async()=>{
 for(const data of [[],[{period:range.startDate,ratio:0},{period:range.endDate,ratio:0}]]){
  const result=await fetchAllMemeTrends(credentials,allGroups,range,fixture(Object.fromEntries(memes.map(m=>[m.id,data]))));
  const items=buildNaverMarket(memes,result.trends);
  assert.ok(items.every(m=>data.length?m.index===0&&m.price===1&&m.change===0:m.index===null&&m.price===null&&m.change===null));
 }
});
test('insufficient or zero reference data and malformed meme responses still fail',async()=>{
 for(const data of [[],[{period:range.endDate,ratio:20}],[{period:range.startDate,ratio:0},{period:range.endDate,ratio:0}]]){
  await assert.rejects(fetchAllMemeTrends(credentials,allGroups,range,fixture({__meme_reference__:data})),{code:'NO_DATA'});
 }
 for(const data of [[{period:range.endDate,ratio:null}],[{period:range.endDate,ratio:-1}],null]){
  const fetcher=fixture();
  await assert.rejects(fetchAllMemeTrends(credentials,allGroups,range,async(...args)=>{
   const body=await (await fetcher(...args)).json();body.results[1].data=data;return response(body);
  }),{code:'INVALID_RESPONSE'});
 }
});
test('sparse non-consecutive days cannot be reported as a daily change',async()=>{
 const {result}=await mixedMarket();
 const trend=result.trends.find(t=>t.title==='lucky');
 trend.scaledData[0].period='2026-08-30';
 const item=buildNaverMarket(memes,result.trends).find(m=>m.id==='lucky');
 assert.equal(item.price,1333);
 assert.equal(item.previous,null);
 assert.equal(item.change,null);
});
test('unpriced holdings retain quantity and basis without fabricated asset totals',async()=>{
 const {items}=await mixedMarket();
 const account={...freshAccount(),cash:950000,holdings:{doge:{quantity:2,cost:20000},lucky:{quantity:3,cost:30000}}};
 const saved=structuredClone(account),portfolio=valuePortfolio(account,items);
 assert.equal(portfolio.complete,false);
 assert.equal(portfolio.knownValue,3*1333);
 assert.deepEqual([portfolio.value,portfolio.total,portfolio.pnl],[null,null,null]);
 const doge=portfolio.holdings.find(h=>h.memeId==='doge');
 assert.deepEqual([doge.quantity,doge.cost,doge.value,doge.profit],[2,20000,null,null]);
 assert.equal(valuePortfolio(account,[]).holdings.length,2);
 assert.equal(valuePortfolio(account,items.filter(m=>m.id!=='doge')).total,null);
 assert.deepEqual(account,saved);
 const recovered=valuePortfolio(account,items.map(m=>m.id==='doge'?{...m,price:6000,dataStatus:'limited'}:m));
 assert.deepEqual([recovered.complete,recovered.value,recovered.total,recovered.pnl],[true,12000+3999,950000+15999,-34001]);
 assert.equal(valuePortfolio(freshAccount(),[]).total,1000000);
});
test('search rewards follow listing views, daily deduplication and Korea midnight reset',()=>{
 const now=Date.parse('2026-09-30T14:59:59Z');
 const first=applySearchReward(freshAccount(),meme('doge'),now);
 assert.equal(first.amount,280);
 assert.equal(first.account.cash,1000280);
 assert.equal(first.account.searchRewards.history[0].views,2800000);
 const repeat=applySearchReward(first.account,meme('doge'),now);
 assert.equal(repeat.amount,0);
 assert.equal(repeat.duplicate,true);
 const next=applySearchReward(repeat.account,meme('doge'),now+1000);
 assert.equal(next.amount,280);
 assert.equal(next.account.cash,1000560);
 assert.equal(valuePortfolio(next.account,[]).pnl,0);
 assert.equal(applySearchReward(freshAccount(),meme('lucky'),now).amount,100);
 assert.equal(applySearchReward(freshAccount(),meme('chill'),now).amount,200);
});
test('single observation quotes can trade and doge aliases explicitly describe the meme',async()=>{
 const {items}=await mixedMarket(),chill=items.find(m=>m.id==='chill');
 const bought=applyTrade(freshAccount(),'chill','buy',2,chill.price,'buy');
 const sold=applyTrade(bought,'chill','sell',2,chill.price,'sell');
 assert.equal(sold.cash,1000000);
 assert.deepEqual(memes.find(m=>m.id==='doge').keywords,['도지 밈','도지밈','doge meme']);
});

test('prices are anchored, not rescaled: a hot new listing leaves existing prices alone',async()=>{
 const base=await fetchAllMemeTrends(credentials,allGroups,range,fixture());
 const before=buildNaverMarket(memes,base.trends).find(m=>m.id==='lucky').price;
 const hot={...meme('lucky'),id:'hot',name:'급상승 밈',keywords:['급상승 밈']};
 const withHot=await fetchAllMemeTrends(credentials,[...allGroups,{groupName:'hot',keywords:hot.keywords}],range,fixture({hot:[{period:range.startDate,ratio:100},{period:range.endDate,ratio:100}]}));
 const items=buildNaverMarket([...memes,hot],withHot.trends);
 assert.equal(items.find(m=>m.id==='lucky').price,before);
 assert.equal(items.find(m=>m.id==='hot').price,Math.round(100/30*PRICE_PER_SCORE));
});
test('the reference keyword defaults to a mid-sized term and can be overridden',async()=>{
 const seen=[];
 const spy=async(url,options)=>{seen.push(JSON.parse(options.body).keywordGroups[0].keywords[0]);return fixture()(url,options);};
 await fetchAllMemeTrends(credentials,groups,range,spy);
 await fetchAllMemeTrends(credentials,groups,range,spy,'짤');
 assert.deepEqual(seen,['밈','짤']);
});
test('discovery reward is capped',()=>{
 assert.equal(applySearchReward(freshAccount(),{id:'viral',views:999_000_000}).amount,1000);
});
