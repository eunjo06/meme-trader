'use client';
import {useState} from 'react';
import type {MarketItem} from '@/lib/market';
const fmt=(n:number)=>Math.round(n).toLocaleString('ko-KR');
export function Sparkline({values,positive=true}:{values:number[];positive?:boolean}){
 if(values.length<2)return <span className="subtle">{values.length?'데이터 부족':'시세 데이터 없음'}</span>;
 const low=Math.min(...values),high=Math.max(...values),range=high-low||1;
 return <svg className="sparkline" viewBox="0 0 100 32" aria-hidden="true"><path d={values.map((v,i)=>`${i?'L':'M'} ${i*100/(values.length-1)} ${29-(v-low)/range*26}`).join(' ')} fill="none" stroke={positive?'#ef646a':'#5985e8'} strokeWidth="2" strokeLinecap="round"/></svg>;
}
export function PriceChart({meme,period}:{meme:MarketItem;period:number}){
 const [hover,setHover]=useState<number|null>(null);
 const chartPeriod=meme.source==='naver'?(period===25?7:period===73?14:30):period;
 const data=meme.history.slice(-chartPeriod);
 if(data.length<2)return <div className="empty-state">{data.length?'데이터 부족':'시세 데이터 없음'}</div>;
 const min=Math.min(...data.map(d=>d.price))*.97,max=Math.max(...data.map(d=>d.price))*1.03;
 const points=data.map((v,i)=>({x:16+i*714/(data.length-1),y:214-(v.price-min)/(max-min)*184,...v}));
 const line=points.map((p,i)=>`${i?'L':'M'}${p.x},${p.y}`).join(' '),current=hover===null?null:points[Math.min(hover,points.length-1)];
 return <div className="chart-wrap"><svg viewBox="0 0 810 255" role="img" aria-label={`${meme.name} ${meme.source==='naver'?'네이버':'샘플'} 검색지수 기반 가격 차트`} onMouseLeave={()=>setHover(null)} onMouseMove={e=>{const r=e.currentTarget.getBoundingClientRect();setHover(Math.max(0,Math.min(points.length-1,Math.round(((e.clientX-r.left)/r.width*810-16)/714*(points.length-1)))));}}>
 <defs><linearGradient id="chart-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#8272f0" stopOpacity=".21"/><stop offset="100%" stopColor="#8272f0" stopOpacity="0"/></linearGradient></defs>
 {[0,1,2,3,4].map(i=><g key={i}><line x1="16" x2="738" y1={30+i*46} y2={30+i*46} stroke="#edf0f5" strokeDasharray="4 5"/><text x="754" y={35+i*46} fill="#8d94a7" fontSize="12">{fmt(max-(max-min)*i/4)}</text></g>)}
 <path d={`${line} L730,220 L16,220 Z`} fill="url(#chart-fill)"/><path d={line} fill="none" stroke="#7964eb" strokeWidth="2.8" strokeLinejoin="round"/>
 <circle cx="730" cy={points.at(-1)!.y} r="4" fill="#7964eb" stroke="white" strokeWidth="2"/>
 {[0,1,2,3].map(i=>{const p=points[Math.floor(i*(points.length-1)/3)];return <text key={i} x={p.x} y="248" textAnchor={i===0?'start':i===3?'end':'middle'} fontSize="12" fill="#8d94a7">{new Date(p.time).toLocaleDateString('ko-KR',{month:'numeric',day:'numeric',timeZone:'Asia/Seoul'})}{meme.source!=='naver'&&period<=25?' '+new Date(p.time).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Asia/Seoul'}):''}</text>})}
 {current&&<g><line x1={current.x} x2={current.x} y1="20" y2="220" stroke="#9e91ec" strokeDasharray="4 4"/><circle cx={current.x} cy={current.y} r="5" fill="#6552eb"/><rect x={Math.min(650,Math.max(20,current.x-44))} y="3" width="86" height="27" rx="6" fill="#28233f"/><text x={Math.min(650,Math.max(20,current.x-44))+43} y="21" textAnchor="middle" fill="white" fontSize="13">{fmt(current.price)} P</text></g>}
 </svg></div>;
}
