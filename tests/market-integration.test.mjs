import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {freshAccount} from '../lib/market.ts';

// Run the real provider/routes with only Worker bindings and upstream I/O replaced.
const env={NAVER_CLIENT_ID:'fixture-id',NAVER_CLIENT_SECRET:'fixture-secret'};
globalThis.__marketTestEnv=env;
const root=new URL('../',import.meta.url);
registerHooks({
 resolve(specifier,context,next){
  if(specifier==='cloudflare:workers')return {url:'data:text/javascript,export const env=globalThis.__marketTestEnv',shortCircuit:true};
  if(specifier.startsWith('@/'))return next(new URL(specifier.slice(2)+'.ts',root).href,context);
  if(specifier.startsWith('./')&&context.parentURL?.startsWith(root.href)&&!specifier.split('/').at(-1).includes('.'))return next(specifier+'.ts',context);
  return next(specifier,context);
 },
 load(url,context,next){
  if(url.endsWith('.tsx'))return {format:'module',shortCircuit:true,source:ts.transpileModule(readFileSync(new URL(url),'utf8'),{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText};
  return next(url,context);
 }
});
const {getMarketSnapshot}=await import('../lib/market-provider.ts');
const {POST:trade}=await import('../app/api/trade/route.ts');
const {GET:market}=await import('../app/api/market/route.ts');
const {POST:discover}=await import('../app/api/discover/route.ts');
const {PriceChart,Sparkline}=await import('../components/market-charts.tsx');

test('mixed snapshot reaches the market API, safely renders charts, and enforces server orders',async t=>{
 let calls=0,writes=0;
 let account={...freshAccount(),cash:980000,holdings:{doge:{quantity:2,cost:20000}}};
 env.DB={prepare:()=>({bind:(...args)=>({
  first:async()=>({data:JSON.stringify(account),version:1}),
  run:async()=>{writes++;account=JSON.parse(args[0]);return {meta:{changes:1}};}
 })})};
 t.mock.method(globalThis,'fetch',async(_url,options)=>{
  calls++;
  const body=JSON.parse(options.body);
  const yesterday=new Date(Date.parse(body.endDate)-86400000).toISOString().slice(0,10);
  return Response.json({startDate:body.startDate,endDate:body.endDate,timeUnit:'date',results:body.keywordGroups.map(g=>({
   title:g.groupName,keywords:g.keywords,
   data:g.groupName==='doge'?[]:g.groupName==='chill'?[{period:body.endDate,ratio:10}]:[
    {period:yesterday,ratio:g.groupName==='cat'?0:20},{period:body.endDate,ratio:g.groupName==='cat'?0:40}]
  }))});
 });
 const response=await market();
 assert.equal(response.status,200);
 const snapshot=await response.json();
 assert.equal(snapshot.items.length,10);
 assert.equal(snapshot.source,'naver');
 assert.equal(calls,3);
 assert.deepEqual(await getMarketSnapshot(),snapshot);
 assert.equal(calls,3,'partial snapshots still use the cache');
 for(const item of snapshot.items){
  for(const period of [25,73,169]){
   const chart=renderToStaticMarkup(React.createElement(PriceChart,{meme:item,period}));
   const spark=renderToStaticMarkup(React.createElement(Sparkline,{values:item.history.map(p=>p.price)}));
   for(const markup of [chart,spark]){
    assert.doesNotMatch(markup,/NaN|Infinity|undefined/);
    if(item.id==='doge')assert.match(markup,/시세 데이터 없음/);
    else if(item.id==='chill')assert.match(markup,/데이터 부족/);
    else assert.match(markup,/<svg/);
   }
  }
 }
 const send=(memeId,side,price)=>trade(new Request('https://example.test/api/trade',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({guestToken:'a'.repeat(64),id:crypto.randomUUID(),memeId,side,price,quantity:1})}));
 for(const side of ['buy','sell']){
  const result=await send('doge',side,7350);
  assert.equal(result.status,409);
  assert.equal((await result.json()).code,'NO_MARKET_DATA');
 }
 assert.equal(writes,0);
 assert.deepEqual(account.holdings.doge,{quantity:2,cost:20000});
 assert.equal((await send('chill','buy',2500)).status,200);
 assert.equal((await send('chill','sell',2500)).status,200);
 assert.equal((await send('cat','buy',1)).status,200);
 assert.equal((await send('lucky','buy',10000)).status,200);
 const beforeReward=account.cash;
 const reward=await discover(new Request('https://example.test/api/discover',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({guestToken:'a'.repeat(64),query:'도지 밈'})}));
 assert.equal(reward.status,200);
 const rewarded=await reward.json();
 assert.equal(rewarded.items[0].price,null);
 assert.equal(rewarded.amount,280);
 assert.equal(account.cash,beforeReward+280);
 assert.deepEqual(account.holdings.doge,{quantity:2,cost:20000});
});

test('provider auth failure remains an error rather than a sample snapshot',async t=>{
 env.NAVER_CLIENT_ID='invalid-fixture-id';
 t.mock.method(globalThis,'fetch',async()=>new Response('',{status:401}));
 await assert.rejects(getMarketSnapshot(),{code:'AUTH_FAILED'});
 const response=await market();
 assert.equal(response.status,503);
 assert.equal((await response.json()).items,undefined);
});
