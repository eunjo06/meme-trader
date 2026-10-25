import './hooks.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const {MemoryStore,setStoreForTesting}=await import('../lib/server/store.ts');
const {runDaily}=await import('../lib/server/research.ts');
const routes={
 market:await import('../app/api/market/route.ts'),me:await import('../app/api/me/route.ts'),trade:await import('../app/api/trade/route.ts'),
 reward:await import('../app/api/reward/route.ts'),requests:await import('../app/api/requests/route.ts'),ranking:await import('../app/api/ranking/route.ts'),
 cron:await import('../app/api/cron/daily/route.ts'),
};
const req=(path,{method='GET',body,token}={})=>new Request('https://x.test'+path,{method,headers:{'content-type':'application/json',...(token?{authorization:'Bearer '+token}:{})},body:body&&JSON.stringify(body)});
const call=async(fn,r)=>{const res=await fn(r);return {status:res.status,body:await res.json()};};

test('guest browses; login trades, earns, requests and ranks',async()=>{
 const store=new MemoryStore();setStoreForTesting(store);
 store.tokens.set('alice',{id:'u-alice',email:'a@x',nickname:'앨리스'});
 const m=await call(routes.market.GET,req('/api/market'));
 assert.equal(m.status,200);assert.equal(m.body.memes.length,27);
 const cat=m.body.memes.find(x=>x.id==='clapcat');

 assert.equal((await call(routes.me.GET,req('/api/me'))).status,401);
 assert.equal((await call(routes.trade.POST,req('/api/trade',{method:'POST',body:{id:crypto.randomUUID(),memeId:'clapcat',side:'buy',quantity:1,price:cat.price}}))).status,401);
 assert.equal((await call(routes.me.GET,req('/api/me',{token:'forged'}))).status,401);

 const me=await call(routes.me.GET,req('/api/me',{token:'alice'}));
 assert.equal(me.body.account.cash,1_000_000);assert.equal(me.body.nickname,'앨리스');

 const stale=await call(routes.trade.POST,req('/api/trade',{method:'POST',token:'alice',body:{id:crypto.randomUUID(),memeId:'clapcat',side:'buy',quantity:1,price:cat.price+1}}));
 assert.equal(stale.body.code,'PRICE_CHANGED');
 const buy=await call(routes.trade.POST,req('/api/trade',{method:'POST',token:'alice',body:{id:crypto.randomUUID(),memeId:'clapcat',side:'buy',quantity:10,price:cat.price}}));
 assert.equal(buy.status,200);assert.equal(buy.body.account.cash,1_000_000-10*cat.price);
 const tooMuch=await call(routes.trade.POST,req('/api/trade',{method:'POST',token:'alice',body:{id:crypto.randomUUID(),memeId:'clapcat',side:'sell',quantity:11,price:cat.price}}));
 assert.equal(tooMuch.status,400);

 const guestFind=await call(routes.reward.POST,req('/api/reward',{method:'POST',body:{query:'줴줴이야'}}));
 assert.deepEqual([guestFind.body.found,guestFind.body.login],[true,true]);
 const reward=await call(routes.reward.POST,req('/api/reward',{method:'POST',token:'alice',body:{query:'줴줴이야'}}));
 assert.equal(reward.body.amount,66*50);
 assert.equal((await call(routes.reward.POST,req('/api/reward',{method:'POST',token:'alice',body:{query:'없는밈'}}))).body.found,false);

 assert.equal((await call(routes.requests.POST,req('/api/requests',{method:'POST',token:'alice',body:{name:'줴줴이야'}}))).status,409,'already listed');
 assert.equal((await call(routes.requests.POST,req('/api/requests',{method:'POST',token:'alice',body:{name:'새로운 밈'}}))).status,201);
 assert.equal((await call(routes.requests.POST,req('/api/requests',{method:'POST',token:'alice',body:{name:'새로운밈'}}))).status,409,'pending duplicate');
 const list=await call(routes.requests.GET,req('/api/requests',{token:'alice'}));
 assert.equal(list.body.requests[0].mine,true);assert.equal(list.body.requests[0].userId,undefined,'ids never leave the server');

 const rank=await call(routes.ranking.GET,req('/api/ranking',{token:'alice'}));
 assert.deepEqual(Object.keys(rank.body.ranking[0]).sort(),['me','nickname','pnl','rank','total']);
 assert.equal(rank.body.ranking[0].me,true);
});

test('daily job: cron secret required, research applied, requests resolved, once per day',async()=>{
 const store=new MemoryStore();setStoreForTesting(store);
 await store.addRequest('두쫀쿠','u-bob');
 const [r]=await store.listRequests(1);
 process.env.CRON_SECRET='s3cret';
 assert.equal((await routes.cron.GET(req('/api/cron/daily'))).status,401);
 let prompt='';
 const ask=async p=>{prompt=p;return `<result>${JSON.stringify({updates:[{id:'clapcat',score:85,why:'더 퍼짐',evidence:true}],
  new:[{id:'dujjonku',name:'두쫀쿠',emoji:'🍪',category:'트렌드',desc:'두바이 쫀득 쿠키',keywords:['두바이 쫀득 쿠키'],score:60,why:'신규 상장. 품절 대란',sources:[{t:'뉴스',u:'https://news.example/1'}]}],
  requests:[{id:r.id,status:'listed',memeId:'dujjonku',note:''}],note:'두쫀쿠 신규 상장'})}</result>`;};
 const now=Date.parse('2026-10-27T00:00:00Z');
 const out=await runDaily(store,{ask,now});
 assert.equal(out.skipped,false);
 assert.match(prompt,/두쫀쿠/);assert.match(prompt,/clapcat/);
 const memes=await store.listMemes();
 assert.equal(memes.length,28);
 assert.equal(memes.find(m=>m.id==='clapcat').price,8500);
 assert.equal(memes.find(m=>m.id==='bamti').score,53,'no report → small natural decline');
 assert.equal((await store.listRequests(5))[0].status,'listed');
 assert.equal((await store.getState()).dataDate,'2026-10-27');
 assert.equal((await runDaily(store,{ask:()=>{throw Error('should not run');},now})).skipped,true);
 setStoreForTesting(undefined);
});
