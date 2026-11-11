import './hooks.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const {MemoryStore,setStoreForTesting}=await import('../lib/server/store.ts');
const {runDaily}=await import('../lib/server/research.ts');
const routes={
 market:await import('../app/api/market/route.ts'),me:await import('../app/api/me/route.ts'),trade:await import('../app/api/trade/route.ts'),
 reward:await import('../app/api/reward/route.ts'),requests:await import('../app/api/requests/route.ts'),ranking:await import('../app/api/ranking/route.ts'),
 cron:await import('../app/api/cron/daily/route.ts'),attend:await import('../app/api/attend/route.ts'),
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
 assert.equal(me.body.account.cash,10_000);assert.equal(me.body.nickname,'앨리스');

 assert.equal((await call(routes.attend.POST,req('/api/attend',{method:'POST'}))).status,401);
 const att=await call(routes.attend.POST,req('/api/attend',{method:'POST',token:'alice'}));
 assert.deepEqual([att.body.day,att.body.amount,att.body.account.cash],[1,500,10_500]);
 const att2=await call(routes.attend.POST,req('/api/attend',{method:'POST',token:'alice'}));
 assert.deepEqual([att2.body.duplicate,att2.body.account.cash],[true,10_500]);

 const stale=await call(routes.trade.POST,req('/api/trade',{method:'POST',token:'alice',body:{id:crypto.randomUUID(),memeId:'clapcat',side:'buy',quantity:1,price:cat.price+1}}));
 assert.equal(stale.body.code,'PRICE_CHANGED');
 const buy=await call(routes.trade.POST,req('/api/trade',{method:'POST',token:'alice',body:{id:crypto.randomUUID(),memeId:'clapcat',side:'buy',quantity:10,price:cat.price}}));
 assert.equal(buy.status,400,'10,000 P buys at most one 7,800 P meme');
 const buy1=await call(routes.trade.POST,req('/api/trade',{method:'POST',token:'alice',body:{id:crypto.randomUUID(),memeId:'clapcat',side:'buy',quantity:1,price:cat.price}}));
 assert.equal(buy1.status,200);assert.equal(buy1.body.account.cash,10_500-cat.price);
 const tooMuch=await call(routes.trade.POST,req('/api/trade',{method:'POST',token:'alice',body:{id:crypto.randomUUID(),memeId:'clapcat',side:'sell',quantity:2,price:cat.price}}));
 assert.equal(tooMuch.status,400);

 const find=await call(routes.reward.POST,req('/api/reward',{method:'POST',token:'alice',body:{query:'줴줴이야'}}));
 assert.deepEqual(find.body,{found:true,memeId:'jwejwe'},'searching a listed meme gives no points');
 assert.equal((await call(routes.reward.POST,req('/api/reward',{method:'POST',token:'alice',body:{query:'없는밈'}}))).body.found,false);

 assert.equal((await call(routes.requests.POST,req('/api/requests',{method:'POST',token:'alice',body:{name:'줴줴이야'}}))).status,409,'already listed');
 assert.equal((await call(routes.requests.POST,req('/api/requests',{method:'POST',token:'alice',body:{name:'새로운 밈'}}))).status,201);
 assert.equal((await call(routes.requests.POST,req('/api/requests',{method:'POST',token:'alice',body:{name:'새로운밈'}}))).status,409,'pending duplicate');
 const list=await call(routes.requests.GET,req('/api/requests',{token:'alice'}));
 assert.equal(list.body.requests[0].mine,true);assert.equal(list.body.requests[0].userId,undefined,'ids never leave the server');

 // an account from the old 1,000,000 P economy restarts on its next visit and stays off the ranking until then
 store.tokens.set('old',{id:'u-old',email:'o@x',nickname:'옛날'});
 await store.createAccount('u-old','옛날',{cash:5_000_000,holdings:{},trades:[{id:'x',m:'clapcat',s:'buy',q:1,p:1,t:0,r:0}],rewardDay:'',claimed:[],rewardTotal:0});
 const rank0=await call(routes.ranking.GET,req('/api/ranking'));
 assert.ok(!rank0.body.ranking.some(r=>r.nickname==='옛날'),'old accounts are kept off the ranking');
 const oldMe=await call(routes.me.GET,req('/api/me',{token:'old'}));
 assert.deepEqual([oldMe.body.restarted,oldMe.body.account.cash],['econ',10_000]);
 assert.equal((await call(routes.me.GET,req('/api/me',{token:'old'}))).body.restarted,undefined,'restart happens once');

 // trading alone no longer ranks you; 랭킹 등록 does, even without trades
 store.tokens.set('bob',{id:'u-bob',email:'b@x',nickname:'밥'});
 await call(routes.me.GET,req('/api/me',{token:'bob'}));
 const rankA=await call(routes.ranking.GET,req('/api/ranking',{token:'alice'}));
 assert.equal(rankA.body.ranking.length,0,'nobody registered yet');
 assert.equal((await call(routes.ranking.POST,req('/api/ranking',{method:'POST'}))).status,401);
 const join=await call(routes.ranking.POST,req('/api/ranking',{method:'POST',token:'alice'}));
 assert.deepEqual([join.status,join.body.account.ranked,join.body.duplicate],[200,true,false]);
 assert.equal((await call(routes.ranking.POST,req('/api/ranking',{method:'POST',token:'alice'}))).body.duplicate,true);
 await call(routes.ranking.POST,req('/api/ranking',{method:'POST',token:'bob'}));
 const rank=await call(routes.ranking.GET,req('/api/ranking',{token:'alice'}));
 assert.deepEqual(Object.keys(rank.body.ranking[0]).sort(),['bot','me','nickname','pnl','rank','total']);
 assert.deepEqual(rank.body.ranking.map(r=>[r.nickname,r.total,r.me]),[['앨리스',10_500,true],['밥',10_000,false]],'holder without trades ranks by total assets');
});

test('daily job: cron secret required, research applied, user requests left for the operator, once per day',async()=>{
 const store=new MemoryStore();setStoreForTesting(store);
 await store.addRequest('두쫀쿠','u-bob');
 process.env.CRON_SECRET='s3cret';
 assert.equal((await routes.cron.GET(req('/api/cron/daily'))).status,401);
 let prompt='';
 const ask=async p=>{prompt=p;return `<result>${JSON.stringify({updates:[{id:'clapcat',score:85,why:'더 퍼짐',evidence:true}],
  new:[{id:'newthing',name:'새유행',emoji:'🍪',category:'트렌드',desc:'설명',keywords:[],score:60,why:'신규 상장.',sources:[{t:'뉴스',u:'https://news.example/1'}]}],
  requests:[],note:'요약'})}</result>`;};
 const now=Date.parse('2026-10-27T00:00:00Z');
 const out=await runDaily(store,{ask,now});
 assert.equal(out.skipped,false);
 assert.doesNotMatch(prompt,/두쫀쿠/,'requests are not sent to Claude');assert.match(prompt,/clapcat/);
 const memes=await store.listMemes();
 assert.equal(memes.length,28);
 assert.equal(memes.find(m=>m.id==='clapcat').price,8500);
 assert.equal(memes.find(m=>m.id==='bamti').score,58,'not searched this update → price held');
 assert.match(prompt,/이번 확인 대상/);
 assert.equal((await store.listRequests(5))[0].status,'pending');
 assert.equal((await store.getState()).dataDate,'2026-10-27#0','09:00 KST is the morning update');
 assert.equal((await store.getBots()).bots.length,3,'AI competitors moved after the update');
 const [rep]=await store.listReports(5);
 assert.equal(rep.key,'2026-10-27#0','a trend report is saved for every update');
 assert.equal(rep.newListings.length,1);assert.equal(rep.risers[0].id,'clapcat');assert.ok(rep.risers[0].pct>0);
 const api=await call((await import('../app/api/reports/route.ts')).GET,req('/api/reports?limit=1'));
 assert.equal(api.body.reports[0].key,'2026-10-27#0');
 assert.equal((await runDaily(store,{ask:()=>{throw Error('should not run');},now})).skipped,true);
 setStoreForTesting(undefined);
});

test('operator approves or rejects listing requests; others cannot',async()=>{
 const admin=await import('../app/api/admin/requests/route.ts');
 const {freshAccount}=await import('../lib/game.ts');
 const store=new MemoryStore();setStoreForTesting(store);
 process.env.ADMIN_EMAILS='Boss@x.test, other@x.test';
 store.tokens.set('boss',{id:'u-boss',email:'boss@x.test',nickname:'운영자'});
 store.tokens.set('bob',{id:'u-bob',email:'bob@x.test',nickname:'밥'});
 await store.createAccount('u-bob','밥',freshAccount());
 assert.equal((await call(routes.requests.POST,req('/api/requests',{method:'POST',token:'bob',body:{name:'두쫀쿠'}}))).status,201);
 assert.equal((await call(routes.requests.POST,req('/api/requests',{method:'POST',token:'bob',body:{name:'이상한거'}}))).status,201);
 assert.equal((await call(routes.me.GET,req('/api/me',{token:'boss'}))).body.admin,true);
 assert.equal((await call(routes.me.GET,req('/api/me',{token:'bob'}))).body.admin,undefined);
 assert.equal((await call(admin.GET,req('/api/admin/requests',{token:'bob'}))).status,403);
 const list=await call(admin.GET,req('/api/admin/requests',{token:'boss'}));
 assert.equal(list.body.requests.length,2);assert.equal(list.body.requests[0].by,'밥');
 const r1=list.body.requests.find(r=>r.name==='두쫀쿠'),r2=list.body.requests.find(r=>r.name==='이상한거');
 assert.equal((await call(admin.POST,req('/api/admin/requests',{method:'POST',token:'bob',body:{id:r1.id,action:'approve',meme:{}}}))).status,403);
 const ok=await call(admin.POST,req('/api/admin/requests',{method:'POST',token:'boss',body:{id:r1.id,action:'approve',meme:{emoji:'🍪',category:'트렌드',desc:'두바이 쫀득 쿠키',score:60}}}));
 assert.equal(ok.status,200);
 const meme=(await store.listMemes()).find(m=>m.name==='두쫀쿠');
 assert.equal(meme.price,6000);assert.equal(meme.status,'listed');
 assert.deepEqual((await store.getAccount('u-bob')).data.holdings[meme.id],{q:3,cost:18000});
 assert.equal((await call(admin.POST,req('/api/admin/requests',{method:'POST',token:'boss',body:{id:r1.id,action:'approve',meme:{}}}))).status,409,'only once');
 assert.equal((await call(admin.POST,req('/api/admin/requests',{method:'POST',token:'boss',body:{id:r2.id,action:'reject',note:'유행 근거 부족'}}))).status,200);
 const pub=(await call(routes.requests.GET,req('/api/requests'))).body.requests;
 assert.equal(pub.find(r=>r.name==='이상한거').status,'rejected');assert.match(pub.find(r=>r.name==='두쫀쿠').note,/3주/);
 delete process.env.ADMIN_EMAILS;setStoreForTesting(undefined);
});

test('weekly reset: Monday 00:00 KST restarts accounts, last week is frozen at Sunday prices',async()=>{
 const {freshAccount,applyTrade,applyAttendance}=await import('../lib/game.ts');
 const {loadAccount,lastWeekResult}=await import('../lib/server/accounts.ts');
 const store=new MemoryStore();setStoreForTesting(store);
 const sun=Date.parse('2026-11-01T12:00:00Z'), mon=Date.parse('2026-11-01T15:30:00Z'); // Sun 21:00 KST, Mon 00:30 KST
 const memes=await store.listMemes(), cat=memes.find(m=>m.id==='clapcat');
 // two players trade during the week of 10/26
 for(const [id,nick,q] of [['u-a','에이',1],['u-b','비',0]]){
  let acc=applyAttendance(freshAccount(sun),sun).account;
  if(q)acc=applyTrade(acc,cat,'buy',q,'t-'+id,sun).account; else acc=applyTrade(acc,memes.find(m=>m.id==='nyanya'),'buy',3,'t-'+id,sun).account;
  acc.ranked=true;
  await store.createAccount(id,nick,acc);
 }
 // A logs in after midnight: restarts with 10,000 P, streak kept, Sunday total remembered
 const {row,reason}=await loadAccount(store,{id:'u-a',email:null,nickname:'에이'},memes,mon);
 assert.equal(reason,'week');
 assert.deepEqual([row.data.cash,row.data.trades.length,row.data.week,row.data.streak,row.data.ranked],[10_000,0,'2026-11-02',1,true]);
 assert.deepEqual([row.data.lastWeek.week,row.data.lastWeek.total],['2026-10-26',10_500]);
 // Sunday prices still in place (dataDate 2026-10-26 < Monday) → result is computed and saved
 const r1=await lastWeekResult(store,mon);
 assert.deepEqual(r1.rows.map(r=>[r.nickname,r.total]),[['에이',10_500],['비',10_500]]);
 // Monday's price update must not change the frozen result
 await store.saveMemes(memes.map(m=>({...m,price:m.price*2})));
 await store.setState({dataDate:'2026-11-02',note:'',updatedAt:'',log:[]});
 const r2=await lastWeekResult(store,mon+3600e3);
 assert.deepEqual(r2.rows.map(r=>r.total),[10_500,10_500]);
 assert.equal((await store.getWeekResult('2026-10-26')).rows.length,2,'saved once');
 // the ranking route never sends user ids
 const rank=await call(routes.ranking.GET,req('/api/ranking'));
 assert.ok(rank.body.week.start&&rank.body.week.endsAt);
 assert.ok(!JSON.stringify(rank.body).includes('u-a'),'ids never leave the server');
 setStoreForTesting(undefined);
});
