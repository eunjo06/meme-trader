import './hooks.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const {freshAccount,applyTrade,applyDiscoveryGift,applyAttendance,attendance,needsRestart,valuate,findMeme,GameError,START_CASH,ATTEND_REWARDS,ATTEND_WEEK_TOTAL,weekOf,weekEndsAt,prevWeekOf,rollover,isRanked}=await import('../lib/game.ts');
const {applyReport,parseReport}=await import('../lib/server/research.ts');
const {SEED_MEMES}=await import('../lib/server/seed.ts');
const meme=(over={})=>({id:'cat',name:'박수 치는 검은 고양이',keywords:['박수 치는 고양이'],price:7800,prev:7800,score:78,status:'listed',history:[{d:'2026-10-26',p:7800}],why:'',sources:[],misses:0,emoji:'👏',category:'짤·영상',desc:'',listedAt:'2026-10-26',...over});

test('buy then sell round-trips cash and records realized profit',()=>{
 const m=meme();
 const rich={...freshAccount(),cash:1_000_000};
 const b=applyTrade(rich,m,'buy',10,'t1').account;
 assert.equal(b.cash,1_000_000-78000);
 const s=applyTrade(b,{...m,price:9000},'sell',4,'t2');
 assert.equal(s.realized,4*9000-31200);
 assert.deepEqual(s.account.holdings.cat,{q:6,cost:78000-31200});
 assert.equal(applyTrade(s.account,m,'sell',4,'t2').account,s.account,'same order id is not applied twice');
});
test('rule violations are player-facing errors',()=>{
 assert.throws(()=>applyTrade(freshAccount(),meme({price:2_000_000}),'buy',1,'x'),GameError);
 assert.throws(()=>applyTrade(freshAccount(),meme(),'sell',1,'x'),/보유 수량/);
 assert.throws(()=>applyTrade(freshAccount(),meme({status:'delisted'}),'buy',1,'x'),/상장폐지/);
});
test('first finder gets 3 shares at the listing price, once, as a reward not profit',()=>{
 const g=applyDiscoveryGift(freshAccount(),meme({id:'new',price:6000}),'gift-r1');
 assert.deepEqual(g.account.holdings.new,{q:3,cost:18000});
 assert.equal(g.account.cash,START_CASH);
 assert.equal(valuate(g.account,[{id:'new',price:6000}]).pnl,0);
 assert.equal(valuate(g.account,[{id:'new',price:7000}]).pnl,3000,'price moves after listing are profit');
 assert.equal(applyDiscoveryGift(g.account,meme({id:'new',price:6000}),'gift-r1').duplicate,true);
 assert.equal(g.account.trades[0].s,'gift');
});test('finding memes ignores spacing and matches keywords',()=>{
 assert.equal(findMeme(SEED_MEMES,'줴줴 이야')?.id,'jwejwe');
 assert.equal(findMeme(SEED_MEMES,'박수치는고양이')?.id,'clapcat');
 assert.equal(findMeme(SEED_MEMES,'ㅋ'),undefined);
});

const day='2026-10-27';
test('report is applied under game limits, not taken at face value',()=>{
 const memes=[meme(),meme({id:'old',name:'냐냐냥',keywords:[],score:9,price:900,prev:900,misses:2}),meme({id:'quiet',name:'조용한 밈',keywords:[],score:50,price:5000,prev:5000})];
 const report=parseReport(`조사 끝 <result>${JSON.stringify({
  updates:[{id:'old',score:6,why:'언급 없음',evidence:false},{id:'cat',score:100,why:'더 퍼짐',evidence:true,sources:[{t:'ok',u:'https://a.example/x'},{t:'bad',u:'javascript:alert(1)'}]}],
  new:[{id:'new-one',name:'새 밈',emoji:'🆕',category:'없는분류',desc:'설명',keywords:['새밈'],score:99,why:'신규 상장.'},{id:'Bad Id',name:'x'},{id:'dup',name:'박수 치는 고양이'}],
  requests:[],note:'오늘 요약'})}</result>`);
 const {memes:out,added,log}=applyReport(memes,[],report,day,false,new Set(['old','quiet']));
 const cat=out.find(m=>m.id==='cat');
 assert.equal(cat.score,90,'proposal 100 is capped at +15% of 78 per update (89.7 → 90)');
 assert.equal(cat.prev,7800);assert.equal(cat.price,cat.score*100);
 assert.deepEqual(cat.history.map(h=>h.d),['2026-10-26',day]);
 assert.deepEqual(cat.sources,[{t:'ok',u:'https://a.example/x'}],'only https sources survive');
 const old=out.find(m=>m.id==='old');
 assert.equal(old.misses,3);assert.equal(old.status,'delisted','searched 3 times with nothing found + low score → delisted');
 const quiet=out.find(m=>m.id==='quiet');
 assert.equal(quiet.score,50,'a meme Claude did not report on keeps its price');assert.equal(quiet.misses,0);
 assert.deepEqual(added.map(m=>[m.id,m.score,m.category]),[['new-one',85,'트렌드']],'bad ids and duplicate names are dropped; score clamped');
 assert.ok(log.some(l=>l.includes('상장폐지')));
});
test('listing requests: listed only when a real meme backs it',()=>{
 const pending=[{id:'r1',name:'새 밈',status:'pending'},{id:'r2',name:'가짜',status:'pending'},{id:'r3',name:'박수 치는 고양이',status:'pending'}];
 const report={updates:[],note:'',new:[{id:'fresh',name:'새 밈',emoji:'🆕',category:'유행어',desc:'',keywords:[],score:50,why:'신규 상장.'}],
  requests:[{id:'r1',status:'listed',memeId:'fresh',note:''},{id:'r2',status:'listed',memeId:'nope',note:''},{id:'r3',status:'listed',note:''}]};
 const {requestUpdates}=applyReport([meme()],pending,report,day);
 assert.deepEqual(requestUpdates.map(u=>u.status),['listed','rejected','listed']);
 assert.match(requestUpdates[2].note,/이미 상장/);
});

test('start with 10,000 P; old-economy accounts restart once',()=>{
 assert.equal(START_CASH,10_000);
 assert.equal(freshAccount().cash,10_000);
 assert.equal(needsRestart(freshAccount()),false);
 assert.equal(needsRestart({cash:1_000_000,holdings:{},trades:[],rewardDay:'',claimed:[],rewardTotal:0}),true);
});
test('attendance: rises daily to 10,000 P over 7 days, resets on a missed day, cycles after 7',()=>{
 assert.deepEqual([...ATTEND_REWARDS],[500,1000,1000,1500,1500,2000,2500]);
 assert.equal(ATTEND_WEEK_TOTAL,10_000);
 const D=86400e3, t0=Date.parse('2026-10-26T03:00:00Z'); // 12:00 KST
 let acc=freshAccount(), got=[];
 for(let i=0;i<7;i++){const r=applyAttendance(acc,t0+i*D);got.push([r.day,r.amount]);acc=r.account;}
 assert.deepEqual(got,[[1,500],[2,1000],[3,1000],[4,1500],[5,1500],[6,2000],[7,2500]]);
 assert.equal(acc.cash,10_000+10_000);
 assert.equal(valuate(acc,[]).pnl,0,'attendance is a reward, not investment profit');
 const dup=applyAttendance(acc,t0+6*D+3600e3);
 assert.equal(dup.duplicate,true);assert.equal(dup.account.cash,acc.cash);
 assert.equal(applyAttendance(acc,t0+7*D).day,1,'after day 7 the cycle starts again');
 const a3=applyAttendance(applyAttendance(applyAttendance(freshAccount(),t0).account,t0+D).account,t0+2*D).account;
 assert.deepEqual([attendance(a3,t0+4*D).day,applyAttendance(a3,t0+4*D).amount],[1,500],'missing a day restarts at day 1');
 // day boundary is midnight KST: 23:59 and 00:01 KST are consecutive days
 const late=Date.parse('2026-10-26T14:59:00Z'), early=Date.parse('2026-10-26T15:01:00Z');
 const r1=applyAttendance(freshAccount(),late);
 assert.equal(applyAttendance(r1.account,early).day,2);
});

test('competition week runs Monday 00:00 to Sunday 23:59 KST',()=>{
 assert.equal(weekOf(Date.parse('2026-10-25T14:59:00Z')),'2026-10-19','Sun 23:59 KST');
 assert.equal(weekOf(Date.parse('2026-10-25T15:00:00Z')),'2026-10-26','Mon 00:00 KST');
 assert.equal(weekOf(Date.parse('2026-11-01T14:00:00Z')),'2026-10-26');
 assert.equal(new Date(weekEndsAt(Date.parse('2026-10-28T03:00:00Z'))).toISOString(),'2026-11-01T15:00:00.000Z');
 assert.equal(prevWeekOf(Date.parse('2026-10-26T01:00:00Z')),'2026-10-19');
});
test('rollover: same week untouched, new week restarts, missing stamp joins this week',()=>{
 const t=Date.parse('2026-10-28T03:00:00Z');
 const a=freshAccount(t);
 assert.equal(rollover(a,[],t).account,a);
 const next=rollover({...a,cash:50_000,streak:4,attendDay:'2026-10-28'},[],t+7*864e5);
 assert.equal(next.reason,'week');
 assert.deepEqual([next.account.cash,next.account.streak,next.account.lastWeek.total,next.account.lastWeek.traded],[10_000,4,50_000,false]);
 assert.equal(isRanked(a),false,'new accounts start unregistered');
 assert.equal(isRanked({trades:[{}]}),true,'older accounts that traded stay ranked');
 assert.equal(rollover({...a,ranked:true},[],t+7*864e5).account.ranked,true,'registration carries over');
 const {week,...noStamp}=a;
 assert.deepEqual([rollover(noStamp,[],t).reason,rollover(noStamp,[],t).account.week,rollover(noStamp,[],t).account.cash],[null,week,10_000]);
});

test('three market updates a day; each update compares with the one before',async()=>{
 const {slotOf,slotKey}=await import('../lib/game.ts');
 assert.equal(slotOf(Date.parse('2026-11-03T23:48:00Z')),0,'08:48 KST morning');
 assert.equal(slotOf(Date.parse('2026-11-04T05:48:00Z')),1,'14:48 KST afternoon');
 assert.equal(slotOf(Date.parse('2026-11-04T11:48:00Z')),2,'20:48 KST evening');
 assert.equal(slotKey(Date.parse('2026-11-04T11:48:00Z')),'2026-11-04#2');
 assert.ok('2026-11-01#2'<'2026-11-02','Sunday evening key sorts before Monday (weekly freeze still works)');
 const m=meme({price:6000,prev:5000,score:60});
 const r=(over)=>applyReport([m],[],{updates:[{id:'cat',score:66,why:'',evidence:true}],new:[],requests:[],note:''},'2026-10-27',over).memes[0];
 assert.deepEqual([r(false).prev,r(false).price],[6000,6600],'new update: previous price becomes the reference');
 assert.equal(r(true).prev,5000,'re-running the same update keeps the reference');
});

test('weekly pick: biggest riser Mon→Sun wins, bonus lands in the next week',async()=>{
 const {applyPick,weeklyGains,weeklyWinners,PICK_BONUS}=await import('../lib/game.ts');
 const mon=Date.parse('2026-10-26T01:00:00Z'),thu=Date.parse('2026-10-29T16:00:00Z'),nextMon=Date.parse('2026-11-02T01:00:00Z');
 const a=meme({id:'a',history:[{d:'2026-10-25',p:5000},{d:'2026-10-28',p:6000},{d:'2026-11-01',p:7500}],price:7500});
 const b=meme({id:'b',history:[{d:'2026-10-25',p:5000},{d:'2026-11-01',p:5500},{d:'2026-11-02',p:9000}],price:9000});
 const late=meme({id:'late',history:[{d:'2026-10-30',p:4000},{d:'2026-11-01',p:4400}],price:4400});
 const g=Object.fromEntries(weeklyGains([a,b,late],'2026-10-26').map(x=>[x.id,Math.round(x.pct)]));
 assert.deepEqual(g,{a:50,b:10,late:10},"Monday's price after the week is ignored; mid-week listings start at their first price");
 assert.deepEqual(weeklyWinners([a,b],'2026-10-26'),['a']);
 const acc=applyPick(freshAccount(mon),a,mon);
 assert.deepEqual([acc.pick.week,acc.pick.memeId],['2026-10-26','a']);
 assert.throws(()=>applyPick(acc,b,thu),GameError,'closed after Wednesday');
 assert.throws(()=>applyPick(acc,meme({status:'delisted'}),mon),GameError);
 const next=rollover(acc,[a,b],nextMon).account;
 assert.deepEqual([next.pickResult.hit,next.cash,next.rewardTotal],[true,START_CASH+PICK_BONUS,PICK_BONUS]);
 const miss=rollover(applyPick(freshAccount(mon),b,mon),[a,b],nextMon).account;
 assert.deepEqual([miss.pickResult.hit,miss.cash],[false,START_CASH]);
});

test('AI competitors: play by the same rules, restart weekly, pick and trade',async()=>{
 const {stepBots,botMove}=await import('../lib/server/bots.ts');
 const mon=Date.parse('2026-10-26T00:00:00Z');
 const memes=[meme({id:'up',price:6000,prev:5000,score:60}),meme({id:'down',price:4000,prev:5000,score:40}),meme({id:'top',price:9000,prev:9000,score:90})];
 const s=stepBots(null,memes,'2026-10-26#0',mon);
 assert.deepEqual(s.bots.map(b=>b.id),['cheetah','raccoon','panda']);
 const [c,r,p]=s.bots.map(b=>b.account);
 assert.ok(c.holdings.up&&!c.holdings.down,'cheetah chases the riser');
 assert.ok(r.holdings.down&&!r.holdings.up,'raccoon buys the dip');
 assert.ok(Object.keys(p.holdings).length>=2&&Object.keys(p.holdings).every(id=>['top','up','down'].includes(id)),'panda spreads cash over the top 3 by score');
 assert.ok(s.bots.every(b=>b.account.ranked&&b.account.streak===1&&b.account.pick?.week==='2026-10-26'),'ranked, attended, picked');
 for(const a of [c,r,p])assert.ok(a.cash>=0);
 // cheetah sells when its meme falls
 const fell=memes.map(m=>m.id==='up'?{...m,prev:6000,price:5000}:m);
 assert.ok(!botMove({id:'cheetah'},c,fell,'k2',mon).holdings.up);
 // next Monday: everyone back to 10,000 P + attendance
 const later=stepBots(s,memes.map(m=>({...m,prev:m.price})),'2026-11-02#0',mon+7*864e5);
 assert.ok(later.bots.every(b=>b.account.week==='2026-11-02'&&b.account.lastWeek?.week==='2026-10-26'));
});

test('naver datalab: search volume moves the price, per meme against its own past',async()=>{
 const {fetchTrends,mergeTrends}=await import('../lib/server/datalab.ts');
 process.env.NAVER_CLIENT_ID='id';process.env.NAVER_CLIENT_SECRET='secret';
 const now=Date.parse('2026-11-09T00:00:00Z');
 const days=[...Array(10)].map((_,i)=>new Date(now+9*3600e3-(10-i)*86400e3).toISOString().slice(0,10));
 const series={cat:[10,10,10,10,10,10,10,20,20,20],quiet:[0,0,0,0,0,0,0,0,0,0]};
 const calls=[];
 const fakeFetch=async(url,init)=>{const b=JSON.parse(init.body);calls.push(b);
  assert.equal(init.headers['X-Naver-Client-Id'],'id');assert.equal(b.endDate,days[9],'ends yesterday (today is partial)');
  return {ok:true,json:async()=>({results:b.keywordGroups.map(g=>({title:g.groupName,data:days.map((d,i)=>({period:d,ratio:series[g.groupName][i]}))}))})};};
 const memes=[meme(),meme({id:'quiet',name:'조용한 밈',keywords:[],score:50,price:5000,prev:5000})];
 const trends=await fetchTrends(memes,now,fakeFetch);
 assert.equal(calls.length,1);assert.deepEqual(trends.get('cat'),{recent:20,prev:10});
 const {report,checked}=mergeTrends({updates:[{id:'cat',score:10,why:'AI 추측',evidence:false}],new:[],requests:[],note:''},memes,trends);
 assert.deepEqual(checked.sort(),['cat','quiet']);
 const out=applyReport(memes,[],report,'2026-11-09',false,new Set(checked)).memes;
 assert.equal(out.find(m=>m.id==='cat').score,90,'search doubled → up, capped at +15% per update');
 assert.match(out.find(m=>m.id==='cat').why,/100% 늘었어요/);
 assert.equal(out.find(m=>m.id==='quiet').score,45,'no searches at all → counts as a miss');
 delete process.env.NAVER_CLIENT_ID;delete process.env.NAVER_CLIENT_SECRET;
});

test('naver datalab: falls back to API HUB when the old door rejects the key',async()=>{
 const {callDatalab}=await import('../lib/server/datalab.ts');
 process.env.NAVER_CLIENT_ID='id';process.env.NAVER_CLIENT_SECRET='secret';delete globalThis.__datalabDoor;
 const urls=[];
 const fakeFetch=async(url,init)=>{urls.push(url);
  if(url.includes('openapi.naver.com'))return {ok:false,status:401,text:async()=>'auth failed'};
  assert.equal(init.headers['X-NCP-APIGW-API-KEY-ID'],'id');
  return {ok:true,json:async()=>({results:[{title:'a',data:[]}]})};};
 assert.equal((await callDatalab({},fakeFetch)).results.length,1);
 await callDatalab({},fakeFetch);
 assert.equal(urls.length,3,'second call goes straight to the door that worked');
 delete process.env.NAVER_CLIENT_ID;delete process.env.NAVER_CLIENT_SECRET;delete globalThis.__datalabDoor;
});
