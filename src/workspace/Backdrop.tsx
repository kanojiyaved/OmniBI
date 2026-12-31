import { memo } from 'react';
import type { Theme } from './themes';

function Skyline({shops}:{shops:boolean}) {
  return <>
    {[66,54,70,41,30,61,50,23,35,69,53,76,51,72,36,54,62].map((y,i)=>
      <g key={i} transform={`translate(${i*33},${y+(shops ? 15 : 0)})`}>
        <path d="M0 130V0l23 -6 13 6V130Z" fill="var(--base)"/>
        <path d="M0 130V0l23 -6V130Z" fill="url(#windows)"/>
        <path d="M0 130V0l23 -6 13 6M23 -6V130" fill="none" stroke="currentColor" opacity=".6"/>
        {i%3===1 && <path d="M11 -3V-17M14 -4V-10" stroke="currentColor"/>}
      </g>)}
    {shops && [0,1,2,3,4,5].map(i=>
      <g key={i} transform={`translate(${30+82*i},${65+i%2*12})`} stroke="currentColor" strokeWidth=".9" fill="var(--base)">
        <rect width="80" height="85" rx="2"/>
        <rect width="32" height="5" x="24" y="5" fill="currentColor" opacity=".45"/>
        <path d="M7 30h41v29H7zM55 30h17v41H55z" fill="url(#glass)"/>
        <path d="M0 14h80l5 10H-5z"/>
        {Array.from({length:9},(_,j)=><path key={j} d={`M${j*10-5} 24h10v1a5 5 0 0 1-10 0z`} fill={j%2?'var(--base)':'currentColor'}/>)}
      </g>)}
  </>;
}

function Hills({homes}:{homes:boolean}) {
  return <>
    <path d="M0 108L56 70 82 82 187 29 250 70 340 43 419 88 495 48 560 91V190H0Z" fill="currentColor" opacity=".23"/>
    <path d="M0 135L86 90 148 105 240 68 283 87 393 56 560 116V190H0Z" fill="var(--base)" opacity=".65"/>
    {Array.from({length:54},(_,i)=><use key={i} href="#pine" transform={`translate(${i*11},${Math.round(108+16*Math.sin(i/4))}) scale(${.3+(i*37%15)/20})`}/>)}
    {homes ? [0,1,2,3,4].map(i=>
      <g key={i} transform={`translate(${i*106+10},${i%2?87:106})`} fill="var(--base)" stroke="currentColor">
        <path d="M0 60V0l32 -30 32 30V60ZM64 0h42V60H64M32 -30h55l19 30H64Z"/>
        <path d="M-5 1l37 -35L69 0M76 -30v-9h6v9" fill="none" strokeWidth="2"/>
        <path d="M8 7h11v14H8zM44 7h11v14H44zM26 -10h12V1H26zM26 10h12v33H26zM72 6h26v16H72z" fill="url(#glass)"/>
      </g>) : Array.from({length:21},(_,i)=><use key={i} href="#pine" transform={`translate(${i*29},150) scale(${.75+(i*17%12)/10})`}/>)}
  </>;
}

// Decorative vector artwork. These shapes are never plotted against data axes.
export const Backdrop = memo(function Backdrop({theme}:{theme:Theme}) {
  const city=theme==='finance' || theme==='retail';
  const landscape=theme==='housing' || theme==='nature';
  return <div className="scene" aria-hidden="true">
    <svg viewBox="0 0 560 190" fill="none">
      <defs>
        <pattern id="windows" width="6" height="7" patternUnits="userSpaceOnUse">
          <rect width="3" height="4" fill="currentColor" opacity=".48"/>
        </pattern>
        <linearGradient id="glass" x1="0" x2="0" y1="0" y2="1">
          <stop stopColor="currentColor" stopOpacity=".8"/><stop offset="1" stopColor="currentColor" stopOpacity=".15"/>
        </linearGradient>
        <g id="pine" fill="var(--base)" stroke="currentColor" strokeWidth=".65">
          <path d="M0 0V-15L-16 -9 -7 -24 -12 -22 -5 -35 -9 -32 0 -58 9 -32 5 -35 12 -22 7 -24 16 -9 0 -15Z"/>
        </g>
      </defs>
      {Array.from({length:38},(_,i)=><circle key={i} cx={i*103%560} cy={i*37%85} r={i%4 ? .7 : 1.25} fill="currentColor"/>)}
      {(landscape || city) && <circle cx="310" cy="70" r="43" fill="url(#glass)"/>}
      {city ? <Skyline shops={theme==='retail'}/> : landscape ? <Hills homes={theme==='housing'}/> :
        Array.from({length:29},(_,i)=><path key={i} d={`M0 ${45+i*3} Q145 ${170-i*6} 275 81 T560 ${42+i*4}`} stroke="currentColor" strokeWidth=".9" opacity=".6"/>)}
    </svg>
  </div>;
});
