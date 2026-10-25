'use client';
import {useCallback,useEffect,useState} from 'react';
import Link from 'next/link';
import {Check,X,RefreshCw,Play,Plus,ExternalLink,ArrowLeft} from 'lucide-react';
import type {ListingRow} from '@/lib/store';
import type {Screening} from '@/lib/discovery';

const CATEGORIES=['유행어','캐릭터','동물','챌린지','짤','기타'];
const TOKEN_KEY='meme-exchange:admin-token';
type Tab='candidate'|'listed'|'closed';
type Draft={name:string;emoji:string;category:string;description:string;keywords:string};
const fmt=(n:number)=>n.toLocaleString('ko-KR');
const SOURCE:Record<string,string>={user:'유저 신청',ai:'AI 수집',google:'구글 급상승',admin:'직접 추가',seed:'초기 상장'};
const RECOMMEND={pass:['추천','#16865c','#ddf3e9'],hold:['보류','#b07a0c','#fbf0d6'],fail:['탈락','#c93434','#fbe1e1']} as const;

function Spark({values}:{values:number[]}){
 if(values.length<2)return null;
 const max=Math.max(...values,1e-9),w=160,h=36;
 const pts=values.map((v,i)=>`${(i/(values.length-1))*w},${h-(v/max)*h}`).join(' ');
 return <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-label="네이버 30일 검색 추이" style={{display:'block'}}><polyline points={pts} fill="none" stroke="#6c55e8" strokeWidth="2"/></svg>;
}

export default function Admin(){
 const [token,setToken]=useState(''),[input,setInput]=useState(''),[rows,setRows]=useState<ListingRow[]|null>(null);
 const [tab,setTab]=useState<Tab>('candidate'),[busy,setBusy]=useState(''),[error,setError]=useState(''),[log,setLog]=useState<string[]>([]);
 const [drafts,setDrafts]=useState<Record<string,Draft>>({}),[newName,setNewName]=useState('');

 const api=useCallback(async(path:string,body?:unknown)=>{
  const r=await fetch(path,{method:body?'POST':'GET',cache:'no-store',headers:{'x-admin-token':token,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  const data=await r.json();
  if(r.status===401){try{sessionStorage.removeItem(TOKEN_KEY);}catch{}setToken('');throw Error('관리자 토큰이 맞지 않아요.');}
  if(!r.ok)throw Error(data.error??'요청이 실패했어요.');
  return data;
 },[token]);
 const load=useCallback(async()=>{
  if(!token)return;
  try{const data=await api('/api/admin/listings') as {listings:ListingRow[]};setRows(data.listings);setError('');}catch(e){setError((e as Error).message);}
 },[api,token]);
 // sessionStorage only exists in the browser, so the saved token is read after mount.
 // eslint-disable-next-line react-hooks/set-state-in-effect
 useEffect(()=>{try{const t=sessionStorage.getItem(TOKEN_KEY);if(t)setToken(t);}catch{}},[]);
 // eslint-disable-next-line react-hooks/set-state-in-effect
 useEffect(()=>{load();},[load]);

 async function act(label:string,body:unknown){
  setBusy(label);setError('');
  try{await api('/api/admin/listings',body);await load();}catch(e){setError((e as Error).message);}finally{setBusy('');}
 }
 async function runJob(){
  setBusy('run');setError('');setLog(['수집하는 중… (1~2분 걸릴 수 있어요)']);
  try{const data=await api('/api/admin/run',{}) as {log:string[]};setLog(data.log);await load();}catch(e){setError((e as Error).message);setLog([]);}finally{setBusy('');}
 }
 const draftFor=(r:ListingRow):Draft=>drafts[r.id]??{name:r.name,emoji:r.emoji,category:r.category,description:r.description,keywords:r.keywords.join(', ')};
 const setDraft=(r:ListingRow,patch:Partial<Draft>)=>setDrafts(d=>({...d,[r.id]:{...draftFor(r),...patch}}));
 const editOf=(r:ListingRow)=>{const d=draftFor(r);return {name:d.name.trim(),emoji:d.emoji.trim()||'✨',category:d.category,description:d.description.trim(),keywords:d.keywords.split(',').map(k=>k.trim()).filter(Boolean).slice(0,5)};};

 if(!token)return <main style={{maxWidth:420,margin:'80px auto',padding:16}}>
  <h1>밈 거래소 관리자</h1><p style={{color:'#898c9e',margin:'8px 0 20px'}}>Vercel에 등록한 ADMIN_TOKEN을 입력하세요. 이 탭을 닫으면 잊어버려요.</p>
  <form onSubmit={e=>{e.preventDefault();const t=input.trim();if(!t)return;try{sessionStorage.setItem(TOKEN_KEY,t);}catch{}setToken(t);}} style={{display:'flex',gap:8}}>
   <input type="password" value={input} onChange={e=>setInput(e.target.value)} aria-label="관리자 토큰" placeholder="ADMIN_TOKEN" style={{flex:1,padding:'12px 14px',border:'1px solid #ececf2',borderRadius:8}}/>
   <button className="primary-button" type="submit">들어가기</button>
  </form>{error&&<p className="field-error">{error}</p>}
 </main>;

 const list=(rows??[]).filter(r=>tab==='candidate'?r.status==='candidate':tab==='listed'?r.status==='listed':r.status==='rejected'||r.status==='delisted')
  .sort((a,b)=>tab==='candidate'?['pass','hold','fail',undefined].indexOf((a.screening as Screening|null)?.recommend)-['pass','hold','fail',undefined].indexOf((b.screening as Screening|null)?.recommend):a.name.localeCompare(b.name,'ko'));
 const count=(t:Tab)=>(rows??[]).filter(r=>t==='candidate'?r.status==='candidate':t==='listed'?r.status==='listed':r.status==='rejected'||r.status==='delisted').length;

 return <main style={{maxWidth:980,margin:'0 auto',padding:'28px 16px 60px'}}>
  <Link href="/" style={{display:'inline-flex',gap:6,alignItems:'center',color:'#898c9e',fontSize:13}}><ArrowLeft size={14}/> 거래소로</Link>
  <div className="page-heading" style={{marginTop:12,flexWrap:'wrap',gap:12}}>
   <div><p className="eyebrow">ADMIN</p><h1>밈 상장 관리</h1><p>매일 오전 10시쯤 자동으로 후보를 모으고 심사해요. 최종 상장은 여기서 결정해요.</p></div>
   <div style={{display:'flex',gap:8}}>
    <button className="outline-button" onClick={load} disabled={!!busy}><RefreshCw size={14}/> 새로고침</button>
    <button className="primary-button" onClick={runJob} disabled={!!busy} style={{display:'flex',gap:6,alignItems:'center'}}><Play size={14}/> {busy==='run'?'수집 중…':'지금 수집·심사'}</button>
   </div>
  </div>
  {log.length>0&&<div className="data-banner" style={{display:'block',lineHeight:1.8}}>{log.map((l,i)=><div key={i}>{l}</div>)}</div>}
  {error&&<div className="error-banner" role="alert">{error}</div>}

  <form onSubmit={e=>{e.preventDefault();if(newName.trim().length>=2)act('add',{action:'add',name:newName.trim()}).then(()=>setNewName(''));}} className="panel" style={{display:'flex',gap:8,padding:14,marginBottom:18}}>
   <input value={newName} onChange={e=>setNewName(e.target.value)} maxLength={30} placeholder="후보 직접 추가 (예: 요즘 뜨는 유행어)" aria-label="후보 이름" style={{flex:1,border:0,outline:0,fontSize:14}}/>
   <button className="outline-button" type="submit" disabled={!!busy||newName.trim().length<2}><Plus size={14}/> 후보로 추가</button>
  </form>

  <div className="filter-tabs" style={{marginBottom:14}}>
   {([['candidate','심사 대기'],['listed','상장'],['closed','탈락·폐지']] as const).map(([t,label])=><button key={t} className={tab===t?'selected':''} onClick={()=>setTab(t)}>{label} {count(t)}</button>)}
  </div>

  {!rows?<div className="empty-state">불러오는 중…</div>:!list.length?<div className="empty-state panel">{tab==='candidate'?'심사 대기 중인 후보가 없어요. "지금 수집·심사"를 눌러 보세요.':'비어 있어요.'}</div>:
  <div style={{display:'grid',gap:12}}>{list.map(r=>{
   const s=r.screening as (Screening&{evidence?:string})|null,rec=s?.recommend?RECOMMEND[s.recommend]:null,d=draftFor(r);
   const nv=s?.naver&&!('error' in s.naver)?s.naver:null,yt=s?.youtube&&!('error' in s.youtube)?s.youtube:null;
   return <article key={r.id} className="panel" style={{padding:18}}>
    <div style={{display:'flex',gap:12,alignItems:'flex-start',flexWrap:'wrap'}}>
     <span className="coin-icon large" style={{background:r.color}}>{r.emoji}</span>
     <div style={{flex:1,minWidth:220}}>
      <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
       <h2 style={{fontSize:18}}>{r.name}</h2><span className="tag">{r.symbol}</span><span className="tag">{SOURCE[r.source]??r.source}</span>
       {rec&&<span style={{fontSize:12,fontWeight:700,color:rec[1],background:rec[2],padding:'3px 8px',borderRadius:5}}>{rec[0]}</span>}
       {r.status==='delisted'&&<span className="tag">상장폐지</span>}{r.status==='rejected'&&<span className="tag">탈락</span>}
      </div>
      <p style={{color:'#898c9e',fontSize:13,marginTop:4}}>검색 키워드: {r.keywords.join(', ')}{r.status==='listed'&&<> · 조회수 {fmt(r.views)} ({r.viewsSource==='youtube'?'유튜브':'샘플'})</>}</p>
      {s?.evidence&&<p style={{fontSize:13,color:'#6e5c88',marginTop:4}}>근거: {s.evidence}</p>}
      {s?.reasons?.length?<ul style={{fontSize:13,color:'#4b4560',margin:'8px 0 0',paddingLeft:18,lineHeight:1.8}}>{s.reasons.map((x,i)=><li key={i}>{x}</li>)}</ul>:tab==='candidate'&&<p style={{fontSize:13,color:'#a3a1b3',marginTop:6}}>아직 심사 전이에요.</p>}
      {s&&'naver' in s&&s.naver&&'error' in s.naver&&<p className="field-error">네이버: {s.naver.error}</p>}
      {s&&'youtube' in s&&s.youtube&&'error' in s.youtube&&<p className="field-error">유튜브: {s.youtube.error}</p>}
     </div>
     {nv&&<div style={{textAlign:'right',fontSize:12,color:'#898c9e'}}><Spark values={nv.series}/>네이버 30일</div>}
    </div>
    {yt&&yt.videos.length>0&&<details style={{marginTop:10,fontSize:13}}><summary style={{cursor:'pointer',color:'#6c55e8'}}>유튜브 쇼츠 상위 {yt.videos.length}개</summary>
     <ul style={{paddingLeft:18,lineHeight:1.9,marginTop:6}}>{yt.videos.map(v=><li key={v.id}><a href={v.url} target="_blank" rel="noreferrer" style={{textDecoration:'underline'}}>{v.title}</a> · {fmt(v.views)}회 <ExternalLink size={11}/></li>)}</ul></details>}
    {(tab==='candidate'||tab==='listed')&&<details style={{marginTop:10}} open={tab==='candidate'&&s?.recommend==='pass'}>
     <summary style={{cursor:'pointer',fontSize:13,color:'#6c55e8'}}>{tab==='candidate'?'상장 정보 다듬기':'정보 수정'}</summary>
     <div style={{display:'grid',gridTemplateColumns:'70px 1fr 140px',gap:8,marginTop:10}}>
      <input aria-label="이모지" value={d.emoji} onChange={e=>setDraft(r,{emoji:e.target.value})} style={field}/>
      <input aria-label="이름" value={d.name} maxLength={30} onChange={e=>setDraft(r,{name:e.target.value})} style={field}/>
      <select aria-label="카테고리" value={d.category} onChange={e=>setDraft(r,{category:e.target.value})} style={field}>{CATEGORIES.map(c=><option key={c}>{c}</option>)}</select>
      <input aria-label="한 줄 소개" value={d.description} maxLength={60} placeholder="한 줄 소개 (60자)" onChange={e=>setDraft(r,{description:e.target.value})} style={{...field,gridColumn:'1 / -1'}}/>
      <input aria-label="검색 키워드" value={d.keywords} placeholder="네이버 검색 키워드, 쉼표로 구분 (최대 5개)" onChange={e=>setDraft(r,{keywords:e.target.value})} style={{...field,gridColumn:'1 / -1'}}/>
     </div>
     {tab==='listed'&&<button className="outline-button" style={{marginTop:8}} disabled={!!busy} onClick={()=>act(r.id,{action:'update',id:r.id,edit:editOf(r)})}>저장</button>}
    </details>}
    <div style={{display:'flex',gap:8,marginTop:14,flexWrap:'wrap'}}>
     {tab==='candidate'&&<>
      <button className="trade-button" style={{width:'auto',padding:'9px 16px',display:'flex',gap:6,alignItems:'center'}} disabled={!!busy} onClick={()=>act(r.id,{action:'approve',id:r.id,edit:editOf(r)})}><Check size={15}/> 상장 승인</button>
      <button className="outline-button" disabled={!!busy} onClick={()=>act(r.id,{action:'screen',ids:[r.id]})}><RefreshCw size={14}/> {busy===r.id?'심사 중…':'다시 심사'}</button>
      <button className="outline-button" disabled={!!busy} onClick={()=>act(r.id,{action:'reject',id:r.id})}><X size={14}/> 탈락</button>
     </>}
     {tab==='listed'&&<button className="outline-button" disabled={!!busy} onClick={()=>{if(confirm(`${r.name}을(를) 상장폐지할까요? 보유자는 매도만 할 수 있어요.`))act(r.id,{action:'delist',id:r.id});}}>상장폐지</button>}
     {tab==='closed'&&(r.status==='delisted'
      ?<button className="outline-button" disabled={!!busy} onClick={()=>act(r.id,{action:'relist',id:r.id})}>재상장</button>
      :<button className="outline-button" disabled={!!busy} onClick={()=>act(r.id,{action:'restore',id:r.id})}>후보로 되돌리기</button>)}
    </div>
   </article>;})}</div>}
 </main>;
}
const field={padding:'9px 11px',border:'1px solid #ececf2',borderRadius:7,fontSize:14,minWidth:0} as const;
