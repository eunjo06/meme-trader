import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';

// Run the real routes against an in-memory store; only upstream HTTP is faked.
const root=new URL('../',import.meta.url);
registerHooks({
 resolve(specifier,context,next){
  if(specifier.startsWith('@/'))return next(new URL(specifier.slice(2)+(/\.[a-z]+$/.test(specifier)?'':'.ts'),root).href,context);
  if(specifier.startsWith('./')&&context.parentURL?.startsWith(root.href)&&!context.parentURL.includes('/node_modules/')&&!specifier.split('/').at(-1).includes('.'))return next(specifier+'.ts',context);
  return next(specifier,context);
 },
 load(url,context,next){
  if(url.endsWith('.tsx'))return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};
  return next(url,context);
 }
});
const {MemoryStore,setStoreForTesting}=await import('../lib/store.ts');
const {freshAccount}=await import('../lib/market.ts');
const {getMarketSnapshot,invalidateMarketCache}=await import('../lib/market-provider.ts');
const {trendDateRange}=await import('../lib/naver-api-hub.ts');
const {POST:trade}=await import('../app/api/trade/route.ts');
const {GET:market}=await import('../app/api/market/route.ts');
const {POST:discover}=await import('../app/api/discover/route.ts');
const {POST:requestListing}=await import('../app/api/listings/route.ts');
const {GET:adminList,POST:admin}=await import('../app/api/admin/listings/route.ts');
const {GET:cron}=await import('../app/api/cron/daily/route.ts');
const {PriceChart,Sparkline}=await import('../components/market-charts.tsx');

const TOKEN='a'.repeat(64);
const {guestIdentity}=await import('../lib/guest.ts');
const GUEST=(await guestIdentity(new Request('https://example.test'),false,TOKEN)).id;
const post=(handler,path,body,headers={})=>handler(new Request(`https://example.test${path}`,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)}));
const adminHeaders={'x-admin-token':'admin-secret-123'};

/** One fake internet: NAVER Data Lab, YouTube, Google Trends RSS and Claude. */
function fakeInternet({naver,counter}){
 return async(url,options={})=>{
  const u=String(url);
  if(u.includes('naverapihub')){
   counter.naver++;
   const body=JSON.parse(options.body);
   const yesterday=new Date(Date.parse(body.endDate)-86400000).toISOString().slice(0,10);
   return Response.json({startDate:body.startDate,endDate:body.endDate,timeUnit:'date',results:body.keywordGroups.map(g=>({title:g.groupName,keywords:g.keywords,
    data:naver(g.groupName,yesterday,body.endDate)}))});
  }
  if(u.includes('trends.google.com'))return new Response(`<?xml version="1.0"?><rss xmlns:ht="x"><channel>
   <item><title>국회 본회의</title><ht:approx_traffic>50000+</ht:approx_traffic></item>
   <item><title>두쫀쿠</title><ht:approx_traffic>20000+</ht:approx_traffic></item></channel></rss>`);
  if(u.includes('youtube/v3/videos')&&u.includes('chart=mostPopular')){counter.youtube++;return Response.json({items:[{id:'p1',snippet:{title:'두쫀쿠 챌린지 ㅋㅋ',channelTitle:'c',publishedAt:''}}]});}
  if(u.includes('youtube/v3/search')){counter.youtube+=100;const q=new URL(u).searchParams.get('q');
   return Response.json({items:q.includes('국회')?[]:[{id:{videoId:'v1'}},{id:{videoId:'v2'}},{id:{videoId:'v3'}}]});}
  if(u.includes('youtube/v3/videos')){counter.youtube++;
   return Response.json({items:['v1','v2','v3'].map(id=>({id,snippet:{title:`두쫀쿠 밈 챌린지 ${id}`,channelTitle:'c',publishedAt:''},statistics:{viewCount:'300000'}}))});}
  if(u.includes('api.anthropic.com')){counter.claude++;
   return Response.json({content:[{type:'text',text:'[{"name":"두쫀쿠","keywords":["두쫀쿠","두바이 쫀득 쿠키"],"category":"챌린지","emoji":"🍪","description":"쫀득한 그 쿠키","evidence":"두쫀쿠 챌린지 ㅋㅋ"}]'}]});}
  throw new Error('unexpected fetch '+u);
 };
}

test('collect → screen → approve → listed meme trades, without moving existing prices',async t=>{
 const store=new MemoryStore();setStoreForTesting(store);invalidateMarketCache();
 Object.assign(process.env,{NAVER_CLIENT_ID:'id',NAVER_CLIENT_SECRET:'secret',YOUTUBE_API_KEY:'yt',ANTHROPIC_API_KEY:'claude',ADMIN_TOKEN:'admin-secret-123',CRON_SECRET:'cron-secret'});
 const counter={naver:0,youtube:0,claude:0};
 const naver=(id,yesterday,end)=>id==='doge'?[]:id==='chill'?[{period:end,ratio:10}]:id==='__meme_reference__'?[{period:yesterday,ratio:20},{period:end,ratio:40}]
  :[{period:yesterday,ratio:id==='cat'?0:20},{period:end,ratio:id==='cat'?0:40}];
 t.mock.method(globalThis,'fetch',fakeInternet({naver,counter}));

 // 1. Market loads from NAVER once, then serves the stored snapshot.
 const first=await (await market()).json();
 assert.equal(first.source,'naver');
 assert.equal(first.items.length,10);
 assert.equal(counter.naver,3,'10 memes = 3 batches of reference + 4');
 invalidateMarketCache();
 const again=await (await market()).json();
 assert.equal(counter.naver,3,'same-day snapshot comes from the store, not NAVER');
 assert.equal(again.items.find(m=>m.id==='lucky').price,1333);
 for(const item of again.items)for(const period of [25,169]){
  const markup=renderToStaticMarkup(React.createElement(PriceChart,{meme:item,period}))+renderToStaticMarkup(React.createElement(Sparkline,{values:item.history.map(p=>p.price)}));
  assert.doesNotMatch(markup,/NaN|Infinity|undefined/);
 }

 // 2. A player can't find a meme, so asks for it to be listed.
 await store.createAccount(GUEST,freshAccount());
 const miss=await (await post(discover,'/api/discover',{guestToken:TOKEN,query:'두쫀쿠'})).json();
 assert.deepEqual(miss.items,[]);
 const req=await post(requestListing,'/api/listings',{guestToken:TOKEN,name:'두쫀쿠'});
 assert.equal(req.status,201);
 assert.equal((await (await post(requestListing,'/api/listings',{guestToken:TOKEN,name:'두 쫀 쿠'})).json()).status,'candidate','spacing variants dedupe');
 assert.equal((await (await post(discover,'/api/discover',{guestToken:TOKEN,query:'두쫀쿠'})).json()).listing.status,'candidate');

 // 3. The daily job (Vercel Cron) gathers, screens, and refreshes views. Cron needs its secret.
 assert.equal((await cron(new Request('https://example.test/api/cron/daily'))).status,401);
 const job=await (await cron(new Request('https://example.test/api/cron/daily',{headers:{authorization:'Bearer cron-secret'}}))).json();
 assert.ok(job.log.some(l=>l.includes('AI가 밈 후보 1개')),job.log.join('\n'));
 assert.equal(counter.claude,1);
 const candidates=(await store.listListings(['candidate']));
 assert.equal(candidates.length,1,'the AI proposal matched the user request instead of duplicating it');
 const candidate=candidates[0];
 assert.equal(candidate.source,'user');
 assert.equal(candidate.screening.recommend,'pass',JSON.stringify(candidate.screening));
 assert.ok(candidate.screening.youtube.likelyMeme);
 const doge=(await store.listListings()).find(r=>r.id==='doge');
 assert.equal(doge.viewsSource,'youtube');
 assert.equal(doge.views,900000);

 // 4. Admin review: wrong token is rejected; approval lists the meme with edits.
 assert.equal((await adminList(new Request('https://example.test/api/admin/listings',{headers:{'x-admin-token':'nope-nope'}}))).status,401);
 const listed=await post(admin,'/api/admin/listings',{action:'approve',id:candidate.id,edit:{emoji:'🍪',category:'챌린지',description:'쫀득한 그 쿠키',keywords:['두쫀쿠','두바이 쫀득 쿠키']}},adminHeaders);
 assert.equal(listed.status,200,await listed.clone().text());
 const before=counter.naver;
 const snapshot=await getMarketSnapshot();
 assert.equal(counter.naver,before+1,'only the new listing is fetched (1 batch)');
 const fresh=snapshot.items.find(m=>m.id===candidate.id);
 assert.equal(fresh.emoji,'🍪');
 assert.equal(fresh.price,1333);
 assert.equal(snapshot.items.find(m=>m.id==='lucky').price,1333,'existing prices unchanged');

 // 5. The new meme can be discovered and traded.
 const found=await (await post(discover,'/api/discover',{guestToken:TOKEN,query:'두쫀쿠'})).json();
 assert.equal(found.items[0].id,candidate.id);
 assert.equal(found.amount,90);
 const order=(memeId,side,price)=>post(trade,'/api/trade',{guestToken:TOKEN,id:crypto.randomUUID(),memeId,side,price,quantity:1});
 assert.equal((await order(candidate.id,'buy',1333)).status,200);
 assert.equal((await order('doge','buy',1)).status,409,'missing quotes still block trading');

 // 6. Delisting keeps the quote for holders but blocks new buys.
 assert.equal((await post(admin,'/api/admin/listings',{action:'delist',id:candidate.id},adminHeaders)).status,200);
 assert.equal((await (await order(candidate.id,'buy',1333)).json()).code,'DELISTED');
 assert.equal((await order(candidate.id,'sell',1333)).status,200);
 const account=(await store.getAccount(GUEST)).data;
 assert.equal(account.holdings[candidate.id],undefined);
});

test('without AI, raw news keywords are auto-rejected while user requests always reach the admin',async t=>{
 const store=new MemoryStore();setStoreForTesting(store);invalidateMarketCache();
 delete process.env.ANTHROPIC_API_KEY;
 const counter={naver:0,youtube:0,claude:0};
 t.mock.method(globalThis,'fetch',fakeInternet({counter,naver:(id,y,end)=>id==='__meme_reference__'?[{period:y,ratio:20},{period:end,ratio:40}]:id.startsWith('m')?[{period:y,ratio:0},{period:end,ratio:0}]:[{period:y,ratio:20},{period:end,ratio:40}]}));
 const {runDailyJob}=await import('../lib/discovery.ts');
 const log=await runDailyJob({viewsLimit:0});
 assert.equal(counter.claude,0);
 const rows=await store.listListings();
 const news=rows.find(r=>r.name==='국회 본회의');
 assert.equal(news.status,'rejected',JSON.stringify(news.screening));
 assert.ok(log.some(l=>l.includes('심사')));
});

test('NAVER auth failure with no stored snapshot is an error, not a fake market',async t=>{
 setStoreForTesting(new MemoryStore());invalidateMarketCache();
 process.env.NAVER_CLIENT_ID='invalid';
 t.mock.method(globalThis,'fetch',async()=>new Response('',{status:401}));
 await assert.rejects(getMarketSnapshot(),{code:'AUTH_FAILED'});
 invalidateMarketCache();
 const response=await market();
 assert.equal(response.status,503);
 assert.equal((await response.json()).items,undefined);
});

test('a NAVER outage after a good day keeps serving the last snapshot, marked stale',async t=>{
 const store=new MemoryStore();setStoreForTesting(store);invalidateMarketCache();
 process.env.NAVER_CLIENT_ID='id';
 const yesterdayRange=trendDateRange(Date.now()-86400000);
 await store.saveSnapshot({items:(await (async()=>{const {getMarket}=await import('../lib/market.ts');return getMarket(await store.listListings(['listed'])).map(i=>({...i,source:'naver'}));})()),
  source:'naver',updatedAt:Date.now()-86400000,dataDate:yesterdayRange.endDate,anchorKeyword:'밈'});
 t.mock.method(globalThis,'fetch',async()=>new Response('',{status:500}));
 const snapshot=await getMarketSnapshot();
 assert.equal(snapshot.stale,true);
 assert.equal(snapshot.items.length,10);
 setStoreForTesting(undefined);
});
