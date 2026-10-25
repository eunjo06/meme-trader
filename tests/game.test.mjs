import './hooks.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
const {freshAccount,applyTrade,applyReward,valuate,findMeme,GameError,START_CASH}=await import('../lib/game.ts');
const {applyReport,parseReport}=await import('../lib/server/research.ts');
const {SEED_MEMES}=await import('../lib/server/seed.ts');
const meme=(over={})=>({id:'cat',name:'박수 치는 검은 고양이',keywords:['박수 치는 고양이'],price:7800,prev:7800,score:78,status:'listed',history:[{d:'2026-10-26',p:7800}],why:'',sources:[],misses:0,emoji:'👏',category:'짤·영상',desc:'',listedAt:'2026-10-26',...over});

test('buy then sell round-trips cash and records realized profit',()=>{
 const m=meme();
 const b=applyTrade(freshAccount(),m,'buy',10,'t1').account;
 assert.equal(b.cash,START_CASH-78000);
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
test('discovery reward: once per meme per Korean day, resets at midnight KST',()=>{
 const t=Date.parse('2026-10-26T14:59:00Z');
 const r1=applyReward(freshAccount(),meme(),t);
 assert.equal(r1.amount,78*50);
 assert.equal(applyReward(r1.account,meme(),t).duplicate,true);
 assert.equal(applyReward(r1.account,meme(),t+120000).amount,78*50);
 assert.equal(valuate(r1.account,[]).pnl,0,'rewards are not investment profit');
});
test('finding memes ignores spacing and matches keywords',()=>{
 assert.equal(findMeme(SEED_MEMES,'줴줴 이야')?.id,'jwejwe');
 assert.equal(findMeme(SEED_MEMES,'박수치는고양이')?.id,'clapcat');
 assert.equal(findMeme(SEED_MEMES,'ㅋ'),undefined);
});

const day='2026-10-27';
test('report is applied under game limits, not taken at face value',()=>{
 const memes=[meme(),meme({id:'old',name:'냐냐냥',keywords:[],score:9,price:900,prev:900,misses:6})];
 const report=parseReport(`조사 끝 <result>${JSON.stringify({
  updates:[{id:'cat',score:100,why:'더 퍼짐',evidence:true,sources:[{t:'ok',u:'https://a.example/x'},{t:'bad',u:'javascript:alert(1)'}]}],
  new:[{id:'new-one',name:'새 밈',emoji:'🆕',category:'없는분류',desc:'설명',keywords:['새밈'],score:99,why:'신규 상장.'},{id:'Bad Id',name:'x'},{id:'dup',name:'박수 치는 고양이'}],
  requests:[],note:'오늘 요약'})}</result>`);
 const {memes:out,added,log}=applyReport(memes,[],report,day);
 const cat=out.find(m=>m.id==='cat');
 assert.equal(cat.score,100,'proposal 100 is within +30% of 78 (101.4) and the 100 ceiling');
 assert.equal(cat.prev,7800);assert.equal(cat.price,cat.score*100);
 assert.deepEqual(cat.history.map(h=>h.d),['2026-10-26',day]);
 assert.deepEqual(cat.sources,[{t:'ok',u:'https://a.example/x'}],'only https sources survive');
 const old=out.find(m=>m.id==='old');
 assert.equal(old.misses,7);assert.equal(old.status,'delisted','no evidence for a week + low score → delisted');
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
