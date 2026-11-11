'use client';
import {useCallback,useEffect,useMemo,useState} from 'react';
import type {Session} from '@supabase/supabase-js';
import {ATTEND_REWARDS,ATTEND_WEEK_TOTAL,CATEGORIES,DISCOVERY_SHARES,PICK_BONUS,START_CASH,weekOf,attendance,changeOf,isRanked,valuate,type Account,type ListingRequest,type Meme} from '@/lib/game';
import {browserSupabase,oauthProviders} from '@/lib/supabase-browser';

type View='market'|'pick'|'assets'|'history'|'rank'|'listing'|'admin';
type Pending={id:string;name:string;createdAt:string;by:string};
type State={dataDate:string;note:string;updatedAt:string}|null;
type RankRow={rank:number;nickname:string;me:boolean;bot?:boolean;total:number;pnl:number};
type BotInfo={name:string;emoji:string;style:string};
type PickBoard={week:string;closesAt:string;open:boolean;gains:{id:string;start:number;end:number;pct:number}[];counts:Record<string,number>;bots:{name:string;emoji:string;memeId:string|null}[];mine:string|null;myResult:{week:string;memeId:string;winners:string[];hit:boolean;bonus:number}|null;lastWeek:{week:string;winners:string[]}};
type WeekInfo={start:string;endsAt:string};
type LastWeek={week:string;top:{rank:number;nickname:string;total:number;me:boolean;bot?:boolean;prize?:boolean}[]}|null;
const SLOT_LABEL=['아침','오후','저녁'];
/** '2026-11-04#1' → '11/04 오후' */
const slotLabel=(k:string)=>{const [d,s]=k.split('#');return `${d.slice(5).replace('-','/')}${s!==undefined?' '+(SLOT_LABEL[Number(s)]??''):''}`;};
const mmdd=(d:string)=>d.slice(5).replace('-','/');
const addDays=(d:string,n:number)=>new Date(Date.parse(d+'T00:00:00Z')+n*864e5).toISOString().slice(0,10);
function left(endsAt:string,now:number){const ms=Math.max(0,Date.parse(endsAt)-now),d=Math.floor(ms/864e5),h=Math.floor(ms%864e5/36e5),m=Math.floor(ms%36e5/6e4);return d>0?`${d}일 ${h}시간`:h>0?`${h}시간 ${m}분`:`${m}분`;}
const fmt=(n:number)=>Math.round(n).toLocaleString('ko-KR');
const signed=(n:number)=>(n>0?'+':'')+n.toFixed(2)+'%';
const tone=(n:number)=>n>0?'up':n<0?'down':'flat';
const arrow=(n:number)=>n>0?'▲':n<0?'▼':'–';
const norm=(s:string)=>String(s||'').toLowerCase().replace(/[\s'"‘’“”·.,!?~\-_()]/g,'');

function Spark({hist}:{hist:Meme['history']}){
 const ps=hist.map(x=>x.p),w=72,h=28;
 if(ps.length<2)return <svg className="spark" viewBox={`0 0 ${w} ${h}`} aria-hidden="true"><line x1="0" y1={h/2} x2={w} y2={h/2} stroke="var(--line)" strokeWidth="1.5"/></svg>;
 const min=Math.min(...ps),max=Math.max(...ps),r=max-min||1;
 const pts=ps.map((p,i)=>`${(i/(ps.length-1)*w).toFixed(1)},${(h-2-(p-min)/r*(h-4)).toFixed(1)}`).join(' ');
 return <svg className="spark" viewBox={`0 0 ${w} ${h}`} aria-hidden="true"><polyline points={pts} fill="none" stroke={ps.at(-1)!>=ps[0]?'var(--up)':'var(--down)'} strokeWidth="1.6" strokeLinejoin="round"/></svg>;
}
function Chart({m}:{m:Meme}){
 const hist=m.history,W=560,H=200,L=8,R=58,T=12,B=26;
 if(hist.length<2)return <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="차트 데이터 부족"><rect x="0" y="0" width={W} height={H} fill="var(--soft)" rx="8"/><text x={W/2} y={H/2} textAnchor="middle">상장 {hist.length}일차 · 내일부터 차트가 그려져요</text></svg>;
 const ps=hist.map(x=>x.p),min=Math.min(...ps),max=Math.max(...ps),pad=(max-min)*.12||max*.05||1,lo=Math.max(0,min-pad),hi=max+pad;
 const x=(i:number)=>L+i/(hist.length-1)*(W-L-R),y=(p:number)=>T+(1-(p-lo)/(hi-lo))*(H-T-B);
 const line=hist.map((d,i)=>`${x(i).toFixed(1)},${y(d.p).toFixed(1)}`).join(' '),last=hist.length-1;
 const c=ps[last]>=ps[0]?'var(--up)':'var(--down)';
 const labels=[...new Set([0,Math.floor(last/2),last])];
 return <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${m.name} 일별 가격`}>
  {[hi-pad,(hi+lo)/2,lo+pad].map((v,i)=><g key={i}><line x1={L} x2={W-R} y1={y(v)} y2={y(v)} stroke="var(--line)" strokeDasharray="3 4"/><text x={W-R+6} y={y(v)+4}>{fmt(v)}</text></g>)}
  <polygon points={`${x(0)},${H-B} ${line} ${x(last)},${H-B}`} fill={c} opacity=".09"/>
  <polyline points={line} fill="none" stroke={c} strokeWidth="2.2" strokeLinejoin="round"/>
  <circle cx={x(last)} cy={y(ps[last])} r="4" fill={c}/>
  {labels.map(i=><text key={i} x={x(i)} y={H-6} textAnchor={i===0?'start':i===last?'end':'middle'}>{hist[i].d.slice(5).replace('-','.')}</text>)}
 </svg>;
}

export default function Exchange(){
 const sb=useMemo(()=>browserSupabase(),[]);
 const [session,setSession]=useState<Session|null>(null);
 const [memes,setMemes]=useState<Meme[]>([]),[state,setState]=useState<State>(null),[loaded,setLoaded]=useState(false),[marketError,setMarketError]=useState('');
 const [account,setAccount]=useState<Account|null>(null),[nickname,setNickname]=useState('');
 const [view,setView]=useState<View>('market'),[selected,setSelected]=useState<string|null>(null),[side,setSide]=useState<'buy'|'sell'>('buy');
 const [filter,setFilter]=useState(''),[sort,setSort]=useState('hot'),[qty,setQty]=useState('1');
 const [orderMsg,setOrderMsg]=useState<{t:string;ok?:boolean}|null>(null),[busy,setBusy]=useState(false);
 const [discQ,setDiscQ]=useState(''),[discMsg,setDiscMsg]=useState<{t:string;ok?:boolean;offer?:boolean}|null>(null);
 const [reqName,setReqName]=useState(''),[reqMsg,setReqMsg]=useState<{t:string;ok?:boolean}|null>(null),[requests,setRequests]=useState<ListingRequest[]>([]);
 const [admin,setAdmin]=useState(false);
 const [ranking,setRanking]=useState<RankRow[]|null>(null),[loginOpen,setLoginOpen]=useState(false);
 const [attMsg,setAttMsg]=useState<{t:string;ok?:boolean}|null>(null),[restarted,setRestarted]=useState<''|'econ'|'week'>('');
 const [bots,setBots]=useState<BotInfo[]>([]),[board,setBoard]=useState<PickBoard|null>(null),[pickMsg,setPickMsg]=useState<{t:string;ok?:boolean}|null>(null);
 const [week,setWeek]=useState<WeekInfo|null>(null),[lastWeek,setLastWeek]=useState<LastWeek>(null),[now,setNow]=useState(()=>Date.now());

 const api=useCallback(async(path:string,init:RequestInit={})=>{
  const token=session?.access_token;
  const r=await fetch(path,{...init,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{}),...init.headers},cache:'no-store'});
  const data=await r.json().catch(()=>({}));
  return {ok:r.ok,status:r.status,data};
 },[session]);

 // Market (public) + periodic refresh.
 const loadMarket=useCallback(async()=>{
  try{const r=await fetch('/api/market');const d=await r.json();if(!r.ok)throw Error(d.error??'시세를 불러오지 못했어요.');
   setMemes(d.memes);setState(d.state);setMarketError('');}
  catch(e){setMarketError((e as Error).message);}finally{setLoaded(true);}
 },[]);
 useEffect(()=>{
  // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch + polling
  loadMarket();const t=setInterval(loadMarket,120000);return()=>clearInterval(t);},[loadMarket]);

 // Auth session.
 useEffect(()=>{
  if(!sb)return;
  sb.auth.getSession().then(({data})=>setSession(data.session));
  const {data}=sb.auth.onAuthStateChange((_e,s)=>{setSession(s);if(s)setLoginOpen(false);});
  return()=>data.subscription.unsubscribe();
 },[sb]);
 useEffect(()=>{
  // eslint-disable-next-line react-hooks/set-state-in-effect -- account follows the session
  if(!session){setAccount(null);setNickname('');setAdmin(false);return;}
  api('/api/me').then(r=>{if(r.ok){setAccount(r.data.account);setNickname(r.data.nickname);setAdmin(!!r.data.admin);setRestarted(r.data.restarted??'');}});
 },[session,api]);

 const loadRequests=useCallback(async()=>{const r=await api('/api/requests');if(r.ok)setRequests(r.data.requests);},[api]);
 const loadRanking=useCallback(async()=>{const r=await api('/api/ranking');if(r.ok){setRanking(r.data.ranking);setWeek(r.data.week);setLastWeek(r.data.lastWeek);setBots(r.data.bots??[]);}},[api]);
 const loadBoard=useCallback(async()=>{const r=await api('/api/pick');if(r.ok)setBoard(r.data);},[api]);
 useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),30000);return()=>clearInterval(t);},[]);
 useEffect(()=>{
  // eslint-disable-next-line react-hooks/set-state-in-effect -- tab data loads when the tab opens
  if(view==='listing')loadRequests();if(view==='rank')loadRanking();if(view==='pick')loadBoard();},[view,loadRequests,loadRanking,loadBoard]);

 const live=memes.filter(m=>m.status==='listed');
 const current=memes.find(m=>m.id===selected)??[...live].sort((a,b)=>b.score-a.score)[0];
 const p=account?valuate(account,memes):null;
 const rows=useMemo(()=>{
  const q=norm(filter);
  const list=memes.filter(m=>!q||norm(m.name).includes(q)||m.keywords.some(k=>norm(k).includes(q)));
  return list.sort((a,b)=>sort==='up'?changeOf(b)-changeOf(a):sort==='down'?changeOf(a)-changeOf(b):sort==='new'?b.listedAt.localeCompare(a.listedAt):Number(a.status==='delisted')-Number(b.status==='delisted')||b.score-a.score);
 },[memes,filter,sort]);
 const tape=[...live].sort((a,b)=>b.score-a.score).slice(0,16);
 const holding=current&&account?account.holdings[current.id]:undefined;
 const effSide=current?.status==='delisted'?'sell':side;
 const maxQty=current&&account?(effSide==='buy'?Math.floor(account.cash/current.price):holding?.q??0):0;
 const q=Math.floor(Number(qty)||0);

 function choose(id:string){setSelected(id);setOrderMsg(null);setQty('1');if(window.innerWidth<860)setTimeout(()=>document.getElementById('detail')?.scrollIntoView({behavior:'smooth',block:'start'}),0);}
 async function order(){
  if(!current||busy)return;
  if(!session){setLoginOpen(true);return;}
  setBusy(true);setOrderMsg(null);
  const r=await api('/api/trade',{method:'POST',body:JSON.stringify({id:crypto.randomUUID(),memeId:current.id,side:effSide,quantity:q,price:current.price})});
  setBusy(false);
  if(!r.ok){setOrderMsg({t:r.data.error??'주문하지 못했어요.'});if(r.data.code==='PRICE_CHANGED')loadMarket();return;}
  setAccount(r.data.account);
  setOrderMsg({ok:true,t:`${current.name} ${fmt(q)}개 ${effSide==='buy'?'매수':'매도'} 완료${effSide==='sell'?` · 실현 손익 ${r.data.realized>0?'+':''}${fmt(r.data.realized)} P`:''}`});
 }
 async function discover(e:React.FormEvent){
  e.preventDefault();
  if(!discQ.trim()){setDiscMsg({t:'밈 이름을 적어 주세요.'});return;}
  const r=await api('/api/reward',{method:'POST',body:JSON.stringify({query:discQ})});
  if(!r.ok){setDiscMsg({t:r.data.error??'확인하지 못했어요.'});return;}
  if(!r.data.found){setDiscMsg({t:`처음 보는 밈이에요! 상장 신청하고 상장되면 ${DISCOVERY_SHARES}주를 선물로 드려요.`,offer:true});return;}
  const m=memes.find(x=>x.id===r.data.memeId);if(m)choose(m.id);
  setDiscMsg({t:`${m?.emoji??''} ${m?.name??''}은(는) 이미 상장돼 있어요. 아직 없는 밈을 먼저 찾으면 ${DISCOVERY_SHARES}주 선물!`});
 }
 async function joinRanking(){
  if(busy)return;
  if(!session){setLoginOpen(true);return;}
  setBusy(true);
  const r=await api('/api/ranking',{method:'POST'});
  setBusy(false);
  if(r.ok){setAccount(r.data.account);loadRanking();}
 }
 async function pickMeme(id:string){
  if(!session){setLoginOpen(true);return;}
  if(busy)return;
  setBusy(true);setPickMsg(null);
  const r=await api('/api/pick',{method:'POST',body:JSON.stringify({memeId:id})});
  setBusy(false);
  if(!r.ok){setPickMsg({t:r.data.error??'픽을 저장하지 못했어요.'});return;}
  setAccount(r.data.account);const m=memes.find(x=>x.id===id);
  setPickMsg({ok:true,t:`${m?.emoji??''} ${m?.name??''}(으)로 픽했어요! 수요일 밤 12시 전까지는 바꿀 수 있어요.`});loadBoard();
 }
 async function attend(){
  if(!session){setLoginOpen(true);return;}
  if(busy)return;
  setBusy(true);setAttMsg(null);
  const r=await api('/api/attend',{method:'POST'});
  setBusy(false);
  if(!r.ok){setAttMsg({t:r.data.error??'출석하지 못했어요.'});return;}
  setAccount(r.data.account);
  setAttMsg(r.data.duplicate?{t:'오늘은 이미 출석했어요. 내일 또 와요!'}:{ok:true,t:`${r.data.day}일차 출석 완료! +${fmt(r.data.amount)} P${r.data.day===7?' · 7일 연속 달성 🎉':''}`});
 }
 async function requestListing(e:React.FormEvent){
  e.preventDefault();
  if(!session){setLoginOpen(true);return;}
  const r=await api('/api/requests',{method:'POST',body:JSON.stringify({name:reqName})});
  setReqMsg({t:r.ok?r.data.message:r.data.error??'신청하지 못했어요.',ok:r.ok});
  if(r.ok){setReqName('');loadRequests();}
 }
 async function renameMe(){
  const next=window.prompt?.('랭킹에 보일 닉네임 (2~12자)',nickname);
  if(!next)return;
  const r=await api('/api/me',{method:'PATCH',body:JSON.stringify({nickname:next})});
  if(r.ok)setNickname(r.data.nickname);
 }

 const tapeItems=tape.map(m=>{const c=changeOf(m);return <span className="tape-item" key={m.id}>{m.emoji} <b>{m.name}</b> <span className="num">{fmt(m.price)}</span> <span className={`num ${tone(c)}`}>{arrow(c)} {Math.abs(c).toFixed(1)}%</span></span>;});
 const tabs:[View,string][]=[['market','시장'],['pick','🎯 주간 픽'],['assets','내 자산'],['history','거래 내역'],['rank','랭킹'],['listing','상장 신청'],...(admin&&session?[['admin','관리']] as [View,string][]:[])];
 const needLogin=(what:string)=><div className="empty login-hint" style={{justifyItems:'center'}}><span>로그인하면 {what}을(를) 볼 수 있어요.</span><button className="btn" onClick={()=>setLoginOpen(true)}>로그인</button></div>;

 return <>
  <div className="tape" aria-hidden="true"><div className="tape-track">{tape.length?<>{tapeItems}{tapeItems}</>:<span className="tape-item">밈 거래소 · 시세 불러오는 중</span>}</div></div>
  <div className="wrap">
   <header className="top">
    <div className="brand"><h1>밈 거래소</h1><p>요즘 뜨는 밈의 화제성이 곧 가격. 매주 월요일 {fmt(START_CASH)} P로 새 출발, 일요일 마감 1위는 바나나우유 🍌🥛 · <a href="/report">📊 밈 트렌드 리포트</a></p></div>
    {session?<div style={{display:'grid',gap:8,justifyItems:'end'}}>
     <div className="me"><b>{nickname||'투자자'}</b><button className="linkish" onClick={renameMe}>닉네임 바꾸기</button><button className="linkish" onClick={()=>sb?.auth.signOut()}>로그아웃</button></div>
     <div className="wallet" aria-live="polite">
      <div><span>보유 포인트</span><strong className="num">{account?fmt(account.cash):'—'}</strong></div>
      <div><span>총 자산</span><strong className="num">{p?fmt(p.total):'—'}</strong></div>
      <div><span>수익률</span><strong className={`num ${p?tone(p.pnl):''}`}>{p?signed(p.pnl/START_CASH*100):'—'}</strong></div>
     </div></div>
    :<button className="login-btn" onClick={()=>setLoginOpen(true)}>로그인 · 가입하고 {fmt(START_CASH)} P 받기</button>}
   </header>

   <nav className="tabs" role="tablist" aria-label="화면">
    {tabs.map(([v,label])=><button key={v} role="tab" aria-selected={view===v} onClick={()=>setView(v)}>{label}</button>)}
   </nav>
   {marketError&&<div className="notice">{marketError}</div>}
   {restarted==='econ'&&<div className="notice info">포인트 제도가 바뀌어서 {fmt(START_CASH)} P로 새로 시작해요. 이제 매일 출석하면 포인트를 받아요!</div>}
   {restarted==='week'&&<div className="notice info">새 주가 시작돼서 모두 {fmt(START_CASH)} P로 새 출발해요.{account?.lastWeek?` 지난주 최종 총 자산은 ${fmt(account.lastWeek.total)} P였어요.`:''} 출석 연속 기록은 그대로예요.{account?.pickResult?.week===account?.lastWeek?.week&&account?.pickResult?(account.pickResult.hit?` 🎯 주간 픽 적중! +${fmt(account.pickResult.bonus)} P를 받았어요.`:' 지난주 주간 픽은 아쉽게 빗나갔어요.'):''}</div>}

   {view==='market'&&<section>
    {(()=>{const a=account?attendance(account):{claimedToday:false,day:1,amount:ATTEND_REWARDS[0]};return <div className="panel attend">
     <div className="attend-head"><p><b>출석 보상</b> · 매일 출석하면 날마다 늘어나서 7일 동안 총 {fmt(ATTEND_WEEK_TOTAL)} P! 하루라도 빠지면 1일차부터 다시 시작해요.</p>
      <button className="btn" onClick={attend} disabled={busy||a.claimedToday}>{!session?'로그인하고 출석하기':a.claimedToday?'오늘 출석 완료':`${a.day}일차 출석 +${fmt(a.amount)} P`}</button></div>
     <ol className="stamps" aria-label="7일 출석 현황">{ATTEND_REWARDS.map((amt,i)=>{const d=i+1,done=!!account&&(a.claimedToday?d<=a.day:d<a.day),today=!a.claimedToday&&d===a.day;
      return <li key={d} className={`stamp${done?' done':''}${today?' today':''}${d===7?' big':''}`}><span>{d}일차</span><b className="num">{d===7?'🎁 ':''}{fmt(amt)}</b><i aria-hidden="true">{done?'✓':''}</i></li>;})}</ol>
     {attMsg&&<div className={`msg ${attMsg.ok?'ok':''}`} role="status">{attMsg.t}</div>}
    </div>;})()}
    <div className="panel attend"><div className="attend-head"><p><b>🎯 주간 픽</b> · 이번 주 가장 많이 오를 밈을 맞히면 다음 주에 +{fmt(PICK_BONUS)} P! AI 경쟁자 3명도 같이 맞혀요.</p>
     <button className="btn ghost" onClick={()=>setView('pick')}>{account?.pick?.week===weekOf(now)&&account?.pick?(()=>{const m=memes.find(x=>x.id===account.pick!.memeId);return `내 픽: ${m?.emoji??''} ${m?.name??''}`;})():'픽하러 가기'}</button></div></div>
    <div className="panel discover">
     <p><b>첫 발견 보상</b> · 거래소에 아직 없는 밈을 처음 찾아 상장 신청하면, 상장될 때 그 밈 {DISCOVERY_SHARES}주를 선물로 드려요.</p>
     <form className="line" onSubmit={discover}><input value={discQ} onChange={e=>setDiscQ(e.target.value)} maxLength={30} placeholder="요즘 뜨는 밈 이름" aria-label="찾을 밈 이름"/><button className="btn" type="submit">찾기</button></form>
     {discMsg&&<div className={`msg ${discMsg.ok?'ok':''}`} role="status" style={{flexBasis:'100%'}}>{discMsg.t}{discMsg.offer&&<button className="btn ghost" style={{padding:'4px 10px',marginLeft:6}} onClick={()=>{setReqName(discQ);setView('listing');}}>상장 신청하기</button>}</div>}
    </div>
    <div className="market">
     <div className="panel">
      <div className="list-head">
       <input value={filter} onChange={e=>setFilter(e.target.value)} placeholder="밈 검색" aria-label="밈 목록 검색"/>
       <select value={sort} onChange={e=>setSort(e.target.value)} aria-label="정렬"><option value="hot">화제성 순</option><option value="up">상승률 순</option><option value="down">하락률 순</option><option value="new">새로 상장</option></select>
      </div>
      <div className="rows">
       {!loaded?<div className="empty">시세를 불러오는 중이에요…</div>:!memes.length?<div className="empty">아직 상장된 밈이 없어요.</div>:!rows.length?<div className="empty">‘{filter}’에 맞는 밈이 없어요. 상장 신청 탭에서 신청할 수 있어요.</div>:
       rows.map(m=>{const c=changeOf(m);return <button key={m.id} className="row" aria-current={current?.id===m.id} onClick={()=>choose(m.id)}>
        <span className="emo">{m.emoji}</span>
        <span className="name"><strong>{m.name}</strong><small>{m.category}{m.status==='delisted'?' · 상장폐지':''}</small></span>
        <span className="px"><strong className="num">{fmt(m.price)}</strong><small className={`num ${tone(c)}`}>{signed(c)}</small></span>
        <Spark hist={m.history}/></button>;})}
      </div>
     </div>
     <div className="panel detail" id="detail">
      {!current?<div className="empty">왼쪽에서 밈을 고르면 차트와 주문창이 나와요.</div>:(()=>{const c=changeOf(current),delisted=current.status==='delisted';return <>
       <div className="d-head"><span className="emo">{current.emoji}</span><div><h2>{current.name}</h2>
        <div className="chips"><span className="chip">{current.category}</span>{current.score>=70&&<span className="chip hot">급등 화제</span>}{delisted&&<span className="chip off">상장폐지 · 매도만 가능</span>}<span className="chip">화제성 {Math.round(current.score)}점</span></div></div></div>
       <div className="quote"><span className="big num">{fmt(current.price)} P</span><span className={`chg num ${tone(c)}`}>{arrow(c)} {fmt(Math.abs(current.price-current.prev))} ({signed(c)})</span><span className="flat" style={{fontSize:13}}>직전 시세 대비</span></div>
       <p className="desc">{current.desc}</p>
       <Chart m={current}/>
       <div className="why"><h3>최근 재료</h3><p>{current.why||'아직 분석 메모가 없어요.'}</p>
        {current.sources.length>0&&<ul>{current.sources.filter(s=>s.u.startsWith('https://')).slice(0,3).map(s=><li key={s.u}><a href={s.u} target="_blank" rel="noopener noreferrer">{s.t||s.u}</a></li>)}</ul>}</div>
       <div className="order">
        <div className="side" role="group" aria-label="주문 구분">
         <button className="buy" aria-pressed={effSide==='buy'} disabled={delisted} onClick={()=>{setSide('buy');setOrderMsg(null);}}>매수</button>
         <button className="sell" aria-pressed={effSide==='sell'} onClick={()=>{setSide('sell');setOrderMsg(null);}}>매도</button>
        </div>
        <div className="order-line"><span>{effSide==='buy'?'주문 가능':'보유 수량'}</span><b className="num">{!account?'로그인 필요':effSide==='buy'?`${fmt(account.cash)} P`:`${fmt(holding?.q??0)}개`}</b></div>
        <div className="qty"><input type="number" min={1} step={1} inputMode="numeric" value={qty} onChange={e=>setQty(e.target.value)} aria-label="수량"/>
         {[25,50,100].map(pct=><button key={pct} type="button" disabled={!account} onClick={()=>setQty(String(Math.max(1,Math.floor(maxQty*pct/100))))}>{pct===100?'최대':`${pct}%`}</button>)}</div>
        <div className="order-line"><span>예상 금액</span><b className="num">{fmt(q*current.price)} P</b></div>
        <button className={`go ${effSide}`} disabled={busy||q<1} onClick={order}>{!session?'로그인하고 거래하기':busy?'처리 중…':effSide==='buy'?'매수하기':'매도하기'}</button>
        <div className={`msg ${orderMsg?(orderMsg.ok?'ok':'err'):''}`} role="status">{orderMsg?.t??(holding?`보유 ${fmt(holding.q)}개 · 평균 ${fmt(holding.cost/holding.q)} P`:'')}</div>
       </div></>;})()}
     </div>
    </div>
   </section>}

   {view==='pick'&&<section>
    <div className="panel week-banner">
     <div><b>🎯 이번 주 1등 밈 맞히기</b><span>{board?`${mmdd(board.week)}(월) ~ ${mmdd(addDays(board.week,6))}(일)`:'월요일 ~ 일요일'}</span></div>
     <div className="countdown">{board?(board.open?<>픽 마감까지 <b className="num">{left(board.closesAt,now)}</b></>:'픽 마감 · 일요일 결과 발표'):'—'}</div>
     <div className="prize">월요일 시작가 → 일요일 마지막 가격, <b>가장 많이 오른 밈</b>을 맞히면 다음 주에 <b>+{fmt(PICK_BONUS)} P</b></div>
     <p>한 주에 하나만 고를 수 있고, 수요일 밤 12시까지는 바꿀 수 있어요. 산 밈이 아니어도 돼요. 공동 1위면 모두 정답이에요.</p>
    </div>
    {board?.myResult&&<div className={`notice ${board.myResult.hit?'info':''}`}>지난주 내 픽 {(()=>{const m=memes.find(x=>x.id===board.myResult!.memeId);return `${m?.emoji??''} ${m?.name??board.myResult!.memeId}`;})()} → {board.myResult.hit?`🎯 적중! +${fmt(board.myResult.bonus)} P 받았어요.`:'아쉽게 빗나갔어요.'}</div>}
    {board&&board.lastWeek.winners.length>0&&<div className="panel last-week"><b>지난주 1등 밈</b><ol>{board.lastWeek.winners.map(id=>{const m=memes.find(x=>x.id===id);return <li key={id}><span>🏆</span>{m?.emoji} {m?.name??id}</li>;})}</ol></div>}
    <div className="market">
     <div className="panel">
      <div className="list-head"><b style={{padding:'4px 2px'}}>{board?.open?'밈을 골라 주세요':'이번 주 픽은 마감됐어요'}</b></div>
      {pickMsg&&<div className={`msg ${pickMsg.ok?'ok':'err'}`} role="status" style={{padding:'0 14px'}}>{pickMsg.t}</div>}
      <div className="rows">{!board?<div className="empty">불러오는 중이에요…</div>:[...live].sort((a,b)=>b.score-a.score).map(m=>{
       const g=board.gains.find(x=>x.id===m.id),mine=board.mine===m.id,n=board.counts[m.id]??0,bp=board.bots.filter(b=>b.memeId===m.id);
       return <button key={m.id} className="row" aria-current={mine} disabled={busy||!board.open} onClick={()=>pickMeme(m.id)}>
        <span className="emo">{m.emoji}</span>
        <span className="name"><strong>{m.name}{mine&&' ✅'}</strong><small>{n?`${n}명 픽`:'아직 픽 없음'}{bp.length?` · ${bp.map(b=>b.emoji).join('')} AI 픽`:''}</small></span>
        <span className="px"><strong className="num">{fmt(m.price)}</strong><small className={`num ${tone(g?.pct??0)}`}>이번 주 {signed(g?.pct??0)}</small></span>
        <Spark hist={m.history.slice(-8)}/></button>;})}</div>
     </div>
     <div className="panel detail">
      <h2 style={{fontSize:17,margin:'0 0 10px'}}>📈 이번 주 상승률 TOP 5 (실시간)</h2>
      {!board?<div className="empty">불러오는 중이에요…</div>:!board.gains.length?<div className="empty">아직 이번 주 시세가 없어요.</div>:
      <ol style={{margin:0,paddingLeft:20,display:'grid',gap:8}}>{board.gains.slice(0,5).map(g=>{const m=memes.find(x=>x.id===g.id);return <li key={g.id}>{m?.emoji} <b>{m?.name??g.id}</b> <span className={`num ${tone(g.pct)}`}>{signed(g.pct)}</span> <small style={{color:'var(--muted)'}}>{fmt(g.start)} → {fmt(g.end)}</small></li>;})}</ol>}
      <h2 style={{fontSize:17,margin:'20px 0 10px'}}>🤖 AI 경쟁자들의 픽</h2>
      {!board?.bots.length?<div className="empty">첫 시세 업데이트 뒤에 AI가 픽해요.</div>:
      <ul style={{margin:0,paddingLeft:0,listStyle:'none',display:'grid',gap:8}}>{board.bots.map(b=>{const m=memes.find(x=>x.id===b.memeId);return <li key={b.name}>{b.emoji} <b>{b.name}</b> → {m?`${m.emoji} ${m.name}`:'고민 중…'}</li>;})}</ul>}
      <p style={{color:'var(--muted)',fontSize:13,marginTop:16}}>시세는 하루 3번 바뀌어요. 지금 1등이 일요일까지 1등이라는 보장은 없어요!</p>
     </div>
    </div>
   </section>}

   {view==='assets'&&<section>{!session?needLogin('내 자산'):<>
    <div className="cards">
     <div className="panel stat"><span>보유 포인트</span><strong className="num">{account?fmt(account.cash)+' P':'—'}</strong></div>
     <div className="panel stat"><span>밈 평가액</span><strong className="num">{p?fmt(p.value)+' P':'—'}</strong></div>
     <div className="panel stat"><span>투자 손익</span><strong className={`num ${p?tone(p.pnl):''}`}>{p?(p.pnl>0?'+':'')+fmt(p.pnl)+' P':'—'}</strong></div>
     <div className="panel stat"><span>받은 보상 (출석·발견)</span><strong className="num">{account?fmt(account.rewardTotal)+' P':'—'}</strong></div>
     <div className="panel stat"><span>연속 출석</span><strong className="num">{account?(()=>{const a=attendance(account),alive=a.claimedToday||a.day>1;return `${alive?account.streak??0:0}일째`;})():'—'}</strong></div>
    </div>
    <div className="panel table-wrap"><table><thead><tr><th>밈</th><th>수량</th><th>평균 단가</th><th>현재가</th><th>평가액</th><th>손익</th></tr></thead><tbody>
     {account&&Object.keys(account.holdings).length?Object.entries(account.holdings).map(([id,h])=>{const m=memes.find(x=>x.id===id),v=m?h.q*m.price:0,pr=v-h.cost;
      return <tr key={id}><td>{m?.emoji??'❔'} {m?.name??id}</td><td className="num">{fmt(h.q)}</td><td className="num">{fmt(h.cost/h.q)}</td><td className="num">{m?fmt(m.price):'—'}</td><td className="num">{fmt(v)}</td><td className={`num ${tone(pr)}`}>{pr>0?'+':''}{fmt(pr)} ({signed(h.cost?pr/h.cost*100:0)})</td></tr>;})
     :<tr><td colSpan={6} className="empty">아직 가진 밈이 없어요. 시장 탭에서 첫 매수를 해 보세요.</td></tr>}
    </tbody></table></div></>}
   </section>}

   {view==='history'&&<section>{!session?needLogin('거래 내역'):<div className="panel table-wrap"><table><thead><tr><th>날짜</th><th>밈</th><th>구분</th><th>수량</th><th>가격</th><th>금액</th><th>실현 손익</th></tr></thead><tbody>
    {account?.trades.length?account.trades.map(t=>{const m=memes.find(x=>x.id===t.m);return <tr key={t.id}>
     <td className="num">{new Date(t.t).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'})}</td><td>{m?.emoji} {m?.name??t.m}</td>
     <td className={t.s==='sell'?'down':t.s==='gift'?'flat':'up'}>{t.s==='buy'?'매수':t.s==='sell'?'매도':'🎁 첫 발견 선물'}</td><td className="num">{fmt(t.q)}</td><td className="num">{fmt(t.p)}</td><td className="num">{fmt(t.q*t.p)}</td>
     <td className={`num ${tone(t.r)}`}>{t.s==='sell'?(t.r>0?'+':'')+fmt(t.r):'—'}</td></tr>;})
    :<tr><td colSpan={7} className="empty">거래 내역이 없어요.</td></tr>}
   </tbody></table></div>}</section>}

   {view==='rank'&&<section>
    <div className="panel week-banner">
     <div><b>이번 주 랭킹</b><span>{week?`${mmdd(week.start)}(월) ~ ${mmdd(addDays(week.start,6))}(일)`:'월요일 ~ 일요일'}</span></div>
     <div className="prize">일요일 마감 사람 1위에게 <b>바나나우유 🍌🥛</b> · AI 경쟁자를 이겨 보세요!</div>
     <div className="countdown">{week?<>마감까지 <b className="num">{left(week.endsAt,now)}</b></>:'—'}</div>
     <p>매주 월요일 0시에 모두 {fmt(START_CASH)} P로 새로 시작해요. 같은 출발선이라 총 자산 순위가 곧 이번 주 성적이에요. 거래 없이 들고만 있어도 괜찮아요.</p>
    </div>
    {!(account&&isRanked(account))&&<div className="panel attend"><div className="attend-head"><p><b>랭킹 등록</b> · 등록해야 순위에 올라가요. 한 번 등록하면 다음 주에도 계속 참가해요.</p>
     <button className="btn" onClick={joinRanking} disabled={busy}>{session?'랭킹 등록하기':'로그인하고 랭킹 등록'}</button></div></div>}
    {bots.length>0&&<div className="panel last-week"><b>🤖 AI 경쟁자</b><ol>{bots.map(b=><li key={b.name}><span>{b.emoji}</span><b style={{marginLeft:0}}>{b.name}</b><span style={{color:'var(--muted)'}}>{b.style}</span></li>)}</ol>
     <p style={{margin:'8px 0 0',color:'var(--muted)',fontSize:13}}>사람과 똑같이 매주 {fmt(START_CASH)} P로 시작하고, 출석 보상도 받고, 시세가 바뀔 때마다(하루 3번) 거래해요. 바나나우유는 사람만 받아요.</p></div>}
    {lastWeek&&lastWeek.top.length>0&&<div className="panel last-week"><b>지난주 결과 ({mmdd(lastWeek.week)}~{mmdd(addDays(lastWeek.week,6))})</b>
     <ol>{lastWeek.top.map(r=><li key={r.rank}><span>{['🥇','🥈','🥉'][r.rank-1]??`${r.rank}위`}</span>{r.nickname}{r.bot&&<> <span className="chip">AI</span></>}{r.me&&<> <span className="chip">나</span></>}<b className="num">{fmt(r.total)} P</b>{(r.prize??r.rank===1)&&<span className="chip hot">🍌 바나나우유</span>}</li>)}</ol></div>}
    <div className="panel table-wrap"><table><thead><tr><th>순위</th><th>투자자</th><th>총 자산</th><th>수익률</th></tr></thead><tbody>
    {!ranking?<tr><td colSpan={4} className="empty">불러오는 중…</td></tr>:!ranking.length?<tr><td colSpan={4} className="empty">이번 주 순위가 아직 없어요. 랭킹 등록을 누르면 올라가요.</td></tr>:
    ranking.map(r=><tr key={r.rank}><td className="num">{r.rank}</td><td>{r.nickname}{r.bot&&<> <span className="chip">AI</span></>}{r.me&&<> <span className="chip">나</span></>}</td><td className="num">{fmt(r.total)} P</td><td className={`num ${tone(r.pnl)}`}>{signed(r.pnl/START_CASH*100)}</td></tr>)}
   </tbody></table></div></section>}

   {view==='listing'&&<section>
    <div className="listing">
     <div className="panel form"><h2>새 밈 상장 신청</h2>
      <p>여기 없는 밈을 알고 있다면 이름을 적어 주세요. 운영자가 실제로 유행 중인지 확인하고 상장해요. 처음 신청한 사람에게는 그 밈 {DISCOVERY_SHARES}주를 선물로 드려요.</p>
      <form className="line" onSubmit={requestListing}><input value={reqName} onChange={e=>setReqName(e.target.value)} maxLength={30} placeholder="밈 이름 (2~30자)" aria-label="상장 신청할 밈 이름"/><button className="btn" type="submit">신청</button></form>
      {reqMsg&&<div className={`msg ${reqMsg.ok?'ok':'err'}`} role="status">{reqMsg.t}</div>}
     </div>
     <div className="panel howto"><h2>시세는 이렇게 정해져요</h2><ol>
      <li>하루 3번(오전 9시·오후 3시·밤 9시쯤) Claude가 기사, 밈 정리 사이트, 숏폼 소식을 검색해요.</li>
      <li>밈마다 화제성 점수(1~100)를 매기고, 점수 × 100이 가격이에요. 한 번에 ±15%까지만 움직여요.</li>
      <li>새로 뜨는 밈은 Claude가 찾아 상장하고, 유저가 신청한 밈은 운영자가 확인해서 상장하거나 반려해요.</li>
      <li>한동안 아무도 안 쓰는 밈은 상장폐지돼요. 보유 중이면 매도만 할 수 있어요.</li></ol>
      <p>포인트는 게임용이고 현금 가치가 없어요.</p></div>
    </div>
    <div className="panel table-wrap" style={{marginTop:18}}><table><thead><tr><th>신청된 밈</th><th>신청일</th><th>상태</th><th>메모</th></tr></thead><tbody>
     {requests.length?requests.map(r=><tr key={r.id}><td>{r.name}{r.mine&&<> <span className="chip">내 신청</span></>}</td><td className="num">{new Date(r.createdAt).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'})}</td>
      <td><span className={`status ${r.status}`}>{r.status==='listed'?'상장됨':r.status==='rejected'?'반려':'심사 대기'}</span></td><td style={{whiteSpace:'normal',textAlign:'left',color:'var(--muted)'}}>{r.note}</td></tr>)
     :<tr><td colSpan={4} className="empty">아직 신청된 밈이 없어요.</td></tr>}
    </tbody></table></div>
   </section>}

   {view==='admin'&&admin&&session&&<AdminPanel api={api} onListed={loadMarket}/>}

   <footer><span>{state?.dataDate?`시세 업데이트 ${slotLabel(state.dataDate)} · 하루 3번 · ${live.length}개 상장${state.note?` · ${state.note}`:''}`:'시세 기준일 —'}</span><span>오르면 빨강, 내리면 파랑 · 가격 단위 P(포인트)</span></footer>
  </div>
  {loginOpen&&<LoginModal onClose={()=>setLoginOpen(false)}/>}
 </>;
}

function LoginModal({onClose}:{onClose:()=>void}){
 const sb=browserSupabase(),providers=oauthProviders();
 const [mode,setMode]=useState<'login'|'signup'>('login'),[email,setEmail]=useState(''),[pw,setPw]=useState(''),[nick,setNick]=useState('');
 const [msg,setMsg]=useState<{t:string;ok?:boolean}|null>(null),[busy,setBusy]=useState(false);
 useEffect(()=>{const h=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();};addEventListener('keydown',h);return()=>removeEventListener('keydown',h);},[onClose]);
 async function submit(e:React.FormEvent){
  e.preventDefault();if(!sb)return;
  setBusy(true);setMsg(null);
  if(mode==='login'){
   const {error}=await sb.auth.signInWithPassword({email,password:pw});
   setBusy(false);
   if(error)setMsg({t:error.message.includes('Invalid login')?'이메일이나 비밀번호가 맞지 않아요.':error.message.includes('not confirmed')?'메일함에서 인증 링크를 먼저 눌러 주세요.':error.message});
   return;
  }
  if(nick.trim().length<2){setBusy(false);setMsg({t:'닉네임은 2~12자로 정해 주세요.'});return;}
  if(pw.length<8){setBusy(false);setMsg({t:'비밀번호는 8자 이상으로 정해 주세요.'});return;}
  const {data,error}=await sb.auth.signUp({email,password:pw,options:{data:{nickname:nick.trim().slice(0,12)},emailRedirectTo:location.origin}});
  setBusy(false);
  if(error){setMsg({t:error.message.includes('already registered')?'이미 가입된 이메일이에요. 로그인해 주세요.':error.message});return;}
  if(!data.session)setMsg({ok:true,t:'가입 완료. 메일함의 인증 링크를 누르면 바로 시작할 수 있어요.'});
 }
 return <div className="modal-back" onClick={onClose}>
  <div className="modal" role="dialog" aria-modal="true" aria-labelledby="login-title" onClick={e=>e.stopPropagation()}>
   <div className="row2"><h2 id="login-title">{mode==='login'?'로그인':'회원가입'}</h2><button className="linkish" onClick={onClose}>닫기</button></div>
   {!sb?<p className="msg err">로그인 기능이 아직 설정되지 않았어요. (Supabase 공개 키 필요)</p>:<>
    {providers.length>0&&<><div className="oauth">{providers.map(p=><button key={p} type="button" onClick={()=>sb.auth.signInWithOAuth({provider:p,options:{redirectTo:location.origin}})}>{p==='kakao'?'카카오로 계속하기':'Google로 계속하기'}</button>)}</div><div className="divider">또는 이메일로</div></>}
    <form onSubmit={submit} style={{display:'grid',gap:10}}>
     {mode==='signup'&&<label>닉네임 (랭킹에 보여요)<input id="nick" value={nick} onChange={e=>setNick(e.target.value)} maxLength={12} autoComplete="nickname"/></label>}
     <label>이메일<input id="email" type="email" required value={email} onChange={e=>setEmail(e.target.value)} autoComplete="email"/></label>
     <label>비밀번호{mode==='signup'&&' (8자 이상)'}<input id="pw" type="password" required value={pw} onChange={e=>setPw(e.target.value)} autoComplete={mode==='login'?'current-password':'new-password'}/></label>
     <button className="btn" type="submit" disabled={busy}>{busy?'잠시만요…':mode==='login'?'로그인':`가입하고 ${fmt(START_CASH)} P 받기`}</button>
    </form>
    {msg&&<div className={`msg ${msg.ok?'ok':'err'}`} role="status">{msg.t}</div>}
    <button className="linkish" onClick={()=>{setMode(mode==='login'?'signup':'login');setMsg(null);}}>{mode==='login'?'처음이에요 · 회원가입':'이미 가입했어요 · 로그인'}</button>
   </>}
  </div>
 </div>;
}

type Api=(path:string,init?:RequestInit)=>Promise<{ok:boolean;status:number;data:any}>; // eslint-disable-line @typescript-eslint/no-explicit-any
function AdminPanel({api,onListed}:{api:Api;onListed:()=>void}){
 const [rows,setRows]=useState<Pending[]|null>(null),[msg,setMsg]=useState<{t:string;ok?:boolean}|null>(null);
 const load=useCallback(async()=>{const r=await api('/api/admin/requests');if(r.ok)setRows(r.data.requests);else setMsg({t:r.data.error??'불러오지 못했어요.'});},[api]);
 // eslint-disable-next-line react-hooks/set-state-in-effect -- load when the tab opens
 useEffect(()=>{load();},[load]);
 async function decide(id:string,body:object){
  const r=await api('/api/admin/requests',{method:'POST',body:JSON.stringify({id,...body})});
  setMsg({t:r.ok?r.data.message:r.data.error??'처리하지 못했어요.',ok:r.ok});
  if(r.ok){load();onListed();}
 }
 return <section>
  <div className="panel form"><h2>상장 신청 심사</h2><p>승인하면 바로 시장에 상장되고, 신청자에게 첫 발견 선물 {DISCOVERY_SHARES}주가 지급돼요. 시작 점수 × 100이 상장가예요(30~85).</p>
   {msg&&<div className={`msg ${msg.ok?'ok':'err'}`} role="status">{msg.t}</div>}</div>
  {rows===null?<div className="empty">불러오는 중이에요…</div>:!rows.length?<div className="empty">심사 대기 중인 신청이 없어요.</div>:
   rows.map(r=><AdminRow key={r.id} r={r} decide={decide}/>)}
 </section>;
}
function AdminRow({r,decide}:{r:Pending;decide:(id:string,body:object)=>void}){
 const [name,setName]=useState(r.name),[emoji,setEmoji]=useState('✨'),[category,setCategory]=useState<string>('유행어'),[desc,setDesc]=useState(''),[score,setScore]=useState('50'),[note,setNote]=useState('');
 const [busy,setBusy]=useState(false);
 const go=async(body:object)=>{setBusy(true);await decide(r.id,body);setBusy(false);};
 const fld={background:'var(--soft)',border:'1px solid var(--line)',borderRadius:7,padding:8,minWidth:0};
 return <div className="panel form" style={{marginTop:12}}>
  <h2 style={{fontSize:16}}>{r.name} <span className="chip">{r.by} · {new Date(r.createdAt).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',month:'numeric',day:'numeric',hour:'numeric',minute:'2-digit'})}</span></h2>
  <div style={{display:'grid',gridTemplateColumns:'64px 1fr 120px 80px',gap:8}}>
   <input style={fld} value={emoji} onChange={e=>setEmoji(e.target.value)} maxLength={8} aria-label="이모지"/>
   <input style={fld} value={name} onChange={e=>setName(e.target.value)} maxLength={30} aria-label="상장 이름"/>
   <select style={fld} value={category} onChange={e=>setCategory(e.target.value)} aria-label="분류">{CATEGORIES.map(c=><option key={c}>{c}</option>)}</select>
   <input style={fld} value={score} onChange={e=>setScore(e.target.value)} inputMode="numeric" aria-label="시작 점수"/>
  </div>
  <input style={fld} value={desc} onChange={e=>setDesc(e.target.value)} maxLength={60} placeholder="한 줄 설명 (60자 이내)" aria-label="설명"/>
  <div className="line" style={{display:'flex',gap:8,flexWrap:'wrap'}}>
   <button className="btn" disabled={busy} onClick={()=>go({action:'approve',meme:{name,emoji,category,desc,score:Math.round(Number(score)||50)}})}>승인 · 상장</button>
   <input style={{...fld,flex:1}} value={note} onChange={e=>setNote(e.target.value)} maxLength={80} placeholder="반려 사유 (비우면 기본 문구)" aria-label="반려 사유"/>
   <button className="btn ghost" disabled={busy} onClick={()=>go({action:'reject',note})}>반려</button>
  </div>
 </div>;
}
