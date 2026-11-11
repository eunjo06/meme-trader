import type {Metadata} from 'next';
import Link from 'next/link';
import {getStore} from '@/lib/server/store';
import {reportTitle,type MarketReport,type ReportItem} from '@/lib/server/report';

export const dynamic='force-dynamic';
export const metadata:Metadata={title:'밈 트렌드 리포트 · 밈 거래소',description:'하루 세 번, 지금 뜨는 밈과 식는 밈을 근거와 함께 정리해요.'};

const fmt=(n:number)=>Math.round(n).toLocaleString('ko-KR');
const pct=(n:number)=>(n>0?'+':'')+n.toFixed(1)+'%';
const tone=(n:number)=>n>0?'up':n<0?'down':'flat';

function Item({m,showPct=true}:{m:ReportItem;showPct?:boolean}){
 return <li className="rp-item">
  <div className="rp-head"><span className="rp-name">{m.emoji} {m.name}</span><span className="rp-cat">{m.category}</span>
   <span className="rp-price num">{fmt(m.price)} P{showPct&&<b className={tone(m.pct)}> {pct(m.pct)}</b>}</span></div>
  {m.why&&<p className="rp-why">{m.why}</p>}
  {m.source&&<a className="rp-src" href={m.source.u} target="_blank" rel="noopener noreferrer">출처: {m.source.t}</a>}
 </li>;
}

function Report({r}:{r:MarketReport}){
 return <article className="rp" id={r.key.replace('#','-')}>
  <h2>{reportTitle(r)}</h2>
  <p className="rp-summary">{r.summary}</p>
  <div className="rp-stats"><span>상장 {r.stats.listed}개</span><span className="up">상승 {r.stats.up}</span><span className="down">하락 {r.stats.down}</span><span>평균 <b className={tone(r.stats.avgPct)}>{pct(r.stats.avgPct)}</b></span></div>
  {r.newListings.length>0&&<section><h3>🆕 신규 상장</h3><ul>{r.newListings.map(m=><Item key={m.id} m={m} showPct={false}/>)}</ul></section>}
  {r.risers.length>0&&<section><h3>📈 뜨는 밈</h3><ul>{r.risers.map(m=><Item key={m.id} m={m}/>)}</ul></section>}
  {r.fallers.length>0&&<section><h3>📉 식는 밈</h3><ul>{r.fallers.map(m=><Item key={m.id} m={m}/>)}</ul></section>}
  {r.delisted.length>0&&<section><h3>🕯️ 상장폐지</h3><p className="rp-why">{r.delisted.map(d=>`${d.emoji} ${d.name}`).join(' · ')}</p></section>}
 </article>;
}

export default async function ReportPage(){
 let reports:MarketReport[]=[];
 try{reports=await getStore().listReports(30);}catch(e){console.error('[report]',e);}
 const [latest,...older]=reports;
 return <div className="wrap rp-wrap">
  <header className="top"><div className="brand"><h1>밈 트렌드 리포트</h1><p>하루 세 번(아침·오후·저녁) 시세가 바뀔 때마다 자동으로 정리해요. 가격은 밈 거래소의 화제성 점수예요.</p></div>
   <Link className="login-btn" href="/">밈 거래소로</Link></header>
  {!latest?<p className="rp-empty">아직 리포트가 없어요. 다음 시세 업데이트 때 첫 리포트가 올라와요.</p>:<>
   <Report r={latest}/>
   {older.length>0&&<section className="rp-archive"><h3>지난 리포트</h3>{older.map(r=><details key={r.key}><summary>{reportTitle(r)}</summary><Report r={r}/></details>)}</section>}
  </>}
 </div>;
}
