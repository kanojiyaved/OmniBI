import { useId, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowRight, ArrowUpRight, Minus, BadgeDollarSign, ChartNoAxesCombined, ChevronDown, CircleHelp, Layers, ShoppingBag, Wallet, Table2, Percent, Hash, Sigma, Gauge } from 'lucide-react';
import { Area, Bar, Line, ComposedChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { breakdown, change, compact, count, display, histogram, label, Measure, Model, monthLabel, ordered } from './analytics';
import { ChartPicker, Charts } from './ChartPicker';
import { Row } from '../core/model/prepare';

const colors = Array.from({length:6},(_,i)=>`var(--series${i+1})`);
function metricIcon(m:Measure) {
  if (m.percent) return Percent;
  if (m.name==='Orders') return ShoppingBag;
  if (m.name==='Profit') return ChartNoAxesCombined;
  if (m.name==='Avg. order value') return Wallet;
  if (m.symbol) return m.symbol==='$' ? BadgeDollarSign : Wallet;
  if (m.aggregation==='count') return Table2;
  if (m.aggregation==='unique_count') return Hash;
  return m.aggregation==='avg' ? Gauge : Sigma;
}

export function Choice({value,options,title,onChange}: {value:string;options:string[];title:string;onChange:(v:string)=>void}) {
  return <label className="choice"><span>{label(value)}</span><ChevronDown/>
    <select aria-label={title} value={value} onChange={e=>onChange(e.target.value)}>
      {options.map(o => <option key={o} value={o}>{label(o)}</option>)}
    </select></label>;
}

function Spark({ values, color }: {values:number[]; color:string}) {
  const id = useId().replace(/:/g,'');
  const points = values.filter(Number.isFinite).slice(-18);
  if (points.length < 3) return null;
  const min = Math.min(...points), span = Math.max(...points)-min;
  const step = 104/(points.length-1);
  const heights = points.map(v => span ? 36 - ((v-min)/span)*32 : 20);
  const path = heights.map((y,i) => {
    if (!i) return `M0 ${y}`;
    const mid = (i-.5)*step;
    return `C${mid} ${heights[i-1]} ${mid} ${y} ${i*step} ${y}`;
  }).join(' ');
  return <svg className="spark" aria-hidden="true" viewBox="0 0 104 46" preserveAspectRatio="none">
    <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={color} stopOpacity=".23"/><stop offset="100%" stopColor={color} stopOpacity="0"/></linearGradient></defs>
    <path d={path+' L104 46 L0 46Z'} fill={`url(#${id})`}/>
    <path className="spark-stroke" pathLength="1" d={path} stroke={color} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" fill="none" vectorEffect="non-scaling-stroke"/>
    <circle cx="104" cy={heights.at(-1)} r="3.2" fill={color}/>
  </svg>;
}

function Metrics({rows,model,onDetails}:{rows:Row[];model:Model;onDetails:()=>void}) {
  const months = useMemo(()=>ordered(rows,model.date,'Monthly'),[rows,model]);
  return <div className="metrics" style={{'--cards':model.cards.length} as React.CSSProperties}>
    {model.cards.map((m,i)=>{
      const Icon = metricIcon(m), color = colors[[0,1,3,2][i]];
      const delta = change(months,m);
      const n = m.calc(rows);
      const text = display(m,n,Math.abs(n)>=10000000);
      return <button className="surface metric" key={m.name+i} style={{'--accent':color} as React.CSSProperties} onClick={onDetails} title={m.detail}>
        {i===0 && <svg className="contours" viewBox="0 0 320 160" preserveAspectRatio="none" aria-hidden="true">
          {Array.from({length:21},(_,j)=><path key={j} d={`M${110+j*6} 180 C${270+j*3} 87 ${180+j*3} ${-25+j*7} 350 ${-30+j*6}`}/>)}
        </svg>}
        <span className="metric-top"><span className="tile"><Icon/></span>
          <span className="truncate">{m.name === 'Revenue' || m.name === 'Profit' || m.name === 'Orders' ? 'Total ' + m.name.toLowerCase() : m.name}</span>
        </span>
        <span key={n} className={text.length>10?"metric-number long-number":"metric-number"} title={display(m,n)}>{text}</span>
        <Spark color={i===0?'var(--highlight,#8dffda)':color} values={months.map(([,r])=>m.calc(r))}/>
        <span className="caption">{delta !== null ? <>
          <b className={delta===0?'flat':delta<0?'loss':'gain'}>{delta===0?<Minus/>:delta<0?<ArrowDownRight/>:<ArrowUpRight/>}{Math.abs(delta)}%</b>
          <span title={monthLabel(months[months.length-1][0])+' vs '+ monthLabel(months[months.length-2][0])}>vs <span className="full-month">prior month</span><span className="short-month">{monthLabel(months[months.length-2][0],true)}</span></span>
        </> : <span className="truncate">{m.detail}</span>}</span>
      </button>;
    })}
  </div>;
}

type ChartSettings = {charts:Charts;updateCharts:(next:Charts)=>void};

function Trend({rows, model, measure, setFocus, charts, updateCharts}:ChartSettings & {
  rows:Row[]; model:Model; measure:Measure; setFocus:(i:number)=>void;
}) {
  const [interval,setInterval] = useState(model.days.length && model.days[0].slice(0,7)===model.days[model.days.length-1].slice(0,7)?'Daily':'Monthly');
  const [hideSecond,setHideSecond] = useState(false);
  const time = useMemo(()=>ordered(rows,model.date,interval),[rows,model.date,interval]);
  const byDate = time.length > 0;
  const dimension = model.groups.length>1 ? model.region : model.category;
  const options: NonNullable<Charts['trend']>[] = time.length>1 || (!byDate && !dimension && rows.length>1)
    ? ['Area','Line','Columns'] : ['Columns'];
  if (measure.column && model.numbers.includes(measure.column)) options.push('Histogram');
  const kind = charts.trend && options.includes(charts.trend) ? charts.trend : byDate ? options[0] : 'Columns';
  const buckets = kind==='Histogram';
  const second = !buckets && byDate && model.gain && measure.column !== model.gain.column &&
    measure.symbol === model.gain.symbol && !measure.percent ? model.gain : undefined;
  const data = useMemo(()=>{
    if (buckets) {
      const bound = (n:number) => measure.symbol + n.toLocaleString('en-US',{maximumSignificantDigits:10}) + (measure.percent?'%':'');
      return histogram(rows,measure.column!).map(({low,high,inclusive,value})=>({
        name:low===high ? bound(low) : `${bound(low)} – ${inclusive?'':'<'}${bound(high)}`, value,
      }));
    }
    if (byDate) {
      const short = time[0][0].slice(0,4) === time[time.length-1][0].slice(0,4);
      return time.map(([k,r]) => ({
        name:interval === 'Monthly' ? monthLabel(k,short) : k, value:measure.calc(r), second:second?.calc(r),
      }));
    }
    if (dimension) return breakdown(rows,dimension,measure).slice(0,10).map(v=>({name:v.name || 'Blank',value:v.amount}));
    return rows.slice(0,60).map((r,i)=>({name:String(i+1),value:measure.calc([r])}));
  },[buckets,measure,byDate,time,rows,interval,second,dimension]);
  const series = (name:string,key:string,i:number) => {
    const props = {name, dataKey:key, isAnimationActive:false};
    const stroke = {stroke:colors[i], strokeWidth:i ? 2.35 : 2.7, activeDot:{r:5,strokeWidth:2}};
    switch(kind) {
      case 'Area': return <Area {...props} {...stroke} type="monotone" fill={`url(#wash${i})`}/>;
      case 'Line': return <Line {...props} {...stroke} type="monotone" dot={data.length<=24 && {r:3,fill:'white',strokeWidth:2}}/>;
      default: return <Bar {...props} fill={colors[i]} radius={[4,4,0,0]} maxBarSize={buckets ? undefined : 54}/>;
    }
  };
  const bars = buckets || kind==='Columns';
  const heading = buckets ? 'distribution' : byDate ? 'trend' : dimension ? 'by '+label(dimension) : 'by row';
  return <section className="surface chart-panel trend-panel">
    <div className="panel-heading">
      <h2>{measure.name} {heading}</h2>
      <div className="chart-actions">
        {byDate && !buckets && <Choice title="Time grouping" value={interval} options={['Daily','Monthly','Quarterly']} onChange={setInterval}/>}
        <ChartPicker title="Main chart" options={options} value={kind} onChange={trend=>updateCharts({trend})}/>
      </div>
    </div>
    <div className="legend-line"><span><i style={{background:colors[0]}}/><Choice title="Trend metric" options={model.measures.map(m=>m.name)} value={measure.name} onChange={name=>setFocus(model.measures.findIndex(m=>m.name===name))}/></span>
      {second && <button aria-pressed={!hideSecond} onClick={()=>setHideSecond(!hideSecond)}><i style={{background:colors[1]}}/>{second.name}</button>}
      {buckets ? <span>Rows per range</span> : !byDate && !dimension && rows.length>60 && <span>First 60 rows</span>}
    </div>
    <div className="viz" key={`${kind}-${interval}-${measure.name}`}>
      {!data.length ? <p className="muted">No numeric values in this selection.</p> :
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{left:0,right:17,top:10,bottom:0}} barCategoryGap={buckets ? 1 : '16%'}>
          <defs>{colors.slice(0,2).map((c,i)=><linearGradient id={'wash'+i} key={c} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={c} stopOpacity={i ? .17 : .30}/><stop offset="100%" stopColor={c} stopOpacity=".012"/>
          </linearGradient>)}</defs>
          <CartesianGrid vertical={false} stroke="var(--grid,#dfe8ee)" strokeDasharray="4 4"/>
          <XAxis dataKey="name" tickLine={false} axisLine={false} minTickGap={14} dy={9}
            tickFormatter={v=>buckets ? String(v).split(' – ')[0] : byDate ? String(v) : String(v).slice(0,14)}/>
          <YAxis width={56} tickLine={false} axisLine={false} allowDecimals={!buckets}
            tickFormatter={n=>buckets ? compact(n) : display(measure,n,true)} tickCount={5}/>
          <Tooltip formatter={v=>buckets ? count(+v) : display(measure,+v)}
            cursor={bars ? {fill:'var(--wash)'} : {stroke:'#7b938d',strokeDasharray:'4 4'}} isAnimationActive={false}/>
          {series(buckets?'Rows':measure.name,'value',0)}
          {second && !hideSecond && series(second.name,'second',1)}
        </ComposedChart>
      </ResponsiveContainer>}
    </div>
  </section>;
}

type SliceProps = {rows:Row[]; model:Model; measure:Measure; onFilter:(col:string,value:string)=>void};

type Segment = {name:string;amount:number;other:boolean};

// Split near half the weight along the longer side. Each leaf has area proportional to its share.
function Treemap({parts,measure,onSelect}:{parts:Segment[]; measure:Measure; onSelect:(value:string)=>void}) {
  const tiles = parts.filter(s=>s.amount>0).sort((a,b)=>b.amount-a.amount);
  const total = tiles.reduce((n,t)=>n+t.amount,0);
  function draw(items:Segment[], width:number, height:number):React.ReactNode {
    if (items.length===1) {
      const item=items[0], name=item.name || 'Blank', value=display(measure,item.amount);
      const share=(item.amount/total*100).toFixed(1)+'%';
      const text=`${name} · ${value} · ${share}`;
      return <button disabled={item.other} title={text} aria-label={text} onClick={()=>onSelect(item.name)}
        style={{'--accent':colors[parts.indexOf(item)]} as React.CSSProperties}>
        <span className="truncate">{name}</span><b>{share}</b><small>{display(measure,item.amount,true)}</small>
      </button>;
    }
    const sum=items.reduce((n,t)=>n+t.amount,0);
    let a=items[0].amount, cut=1;
    while (cut<items.length-1 && a+items[cut].amount/2<sum/2) a+=items[cut++].amount;
    const row=width>=height;
    return <div style={{flexDirection:row?'row':'column'}}>
      {[items.slice(0,cut),items.slice(cut)].map((group,i)=>{
        const k=i===0?a/sum:1-a/sum;
        return <div key={i} style={{flex:k}}>{draw(group,row?width*k:width,row?height:height*k)}</div>;
      })}
    </div>;
  }
  return <div className="treemap">{draw(tiles,1.6,1)}</div>;
}

function Distribution({rows,model,measure,onFilter,charts,updateCharts}:SliceProps & ChartSettings) {
  const [dimension,setDimension] = useState(model.category);
  const [hover,setHover] = useState<number|null>(null);
  const parts = useMemo(()=>breakdown(rows,dimension,measure),[rows,dimension,measure]);
  const total = parts.reduce((n,v)=>n+v.amount,0);
  const additive = measure.aggregation!=='avg' && total>0 && parts.every(v=>v.amount>=0) && Math.abs(total-measure.calc(rows)) < .01;
  const options: NonNullable<Charts['distribution']>[] = additive ? ['Donut','Treemap','Bars'] : ['Bars','Dots'];
  const kind = charts.distribution && options.includes(charts.distribution) ? charts.distribution : options[0];
  const segments = parts.slice(0,5).map(({name,amount})=>({name,amount,other:false}));
  if (parts.length>5) segments.push({name:'Other',amount:parts.slice(5).reduce((n,v)=>n+v.amount,0),other:true});
  const active = hover === null ? undefined : segments[hover];
  let offset = 0;
  return <section className="surface chart-panel">
    <div className="panel-heading"><h2>{measure.name} by</h2><Choice value={dimension} options={model.groups} title="Distribution field" onChange={setDimension}/>
      <ChartPicker title="Distribution chart" value={kind} options={options}
        onChange={distribution=>{setHover(null);updateCharts({distribution});}}/>
    </div>
    {kind==='Treemap' ? <Treemap parts={segments} measure={measure} onSelect={v=>onFilter(dimension,v)}/> :
    kind==='Donut' ? <div className="distribution" key={dimension+measure.name}>
      <div className="share-ring">
        <svg viewBox="0 0 120 120" aria-label={measure.name+' distribution'}>
          {segments.map(({amount,name,other},i)=>{
            const share = amount / total * 100;
            const start = offset;
            offset += share;
            return share>0 && <circle key={i} fill="none" cx="60" cy="60" r="49" strokeWidth={hover===i ? 17 : 14} stroke={colors[i]} pathLength="100"
              strokeDasharray={`${Math.max(share-.48,share*.75)} 100`} strokeDashoffset={-start} transform="rotate(-90 60 60)"
              style={{cursor:other?'default':'pointer'}} onMouseEnter={()=>setHover(i)} onMouseLeave={()=>setHover(null)} onClick={()=>{setHover(null);if(!other) onFilter(dimension,name);}}>
              <title>{name} · {display(measure,amount)}</title></circle>;
          })}
        </svg>
        <div><span>{active ? active.name || 'Blank' : 'Total'}</span><strong>{display(measure,active?.amount??total,true)}</strong></div>
      </div>
      <div className="segment-list">{segments.map(({name,amount,other},i)=>
        <button key={i} disabled={other} onFocus={()=>setHover(i)} onBlur={()=>setHover(null)} title={`${name || 'Blank'} · ${display(measure,amount)}`} onMouseEnter={()=>setHover(i)} onMouseLeave={()=>setHover(null)} onClick={()=>{setHover(null);onFilter(dimension,name);}}>
          <i style={{background:colors[i]}}/><span className="truncate">{name || 'Blank'}</span><b>{(amount/total*100).toFixed(1)}%</b>
        </button>)}</div>
    </div> : <Ranking kind={kind} {...{rows,measure,dimension,onFilter}}/>}
  </section>;
}

function Ranking({rows,measure,dimension,onFilter,kind='Bars'}:Omit<SliceProps,'model'> & {dimension:string;kind?:Charts['ranking']}) {
  const values = breakdown(rows,dimension,measure).slice(0,6);
  const min = Math.min(0,...values.map(v=>v.amount)), max = Math.max(0,...values.map(v=>v.amount));
  const range = max-min || 1;
  const zero = -min / range * 100;
  return <div className={kind==='Dots'?'bars dots':'bars'} key={kind+dimension+measure.name}>{values.map((item,i)=>{
    const width=Math.abs(item.amount)/range*100;
    const negative=item.amount<0;
    return <button key={item.name} onClick={()=>onFilter(dimension,item.name)} title={item.name+' · '+display(measure,item.amount)}>
      <span className="truncate">{item.name || 'Blank'}</span>
      <span className="track"><span className={negative?'negative':''} style={{
        marginLeft:`${negative ? zero-width : zero}%`,width:`${width}%`,color:negative?'#db6d68':colors[0],opacity:1-i*.08,
      }}/></span>
      <b>{display(measure,item.amount,true)}</b>
    </button>;
  })}</div>;
}

export function Dashboard({rows,model,onFilter,onDetails,explore,focus,setFocus,charts,updateCharts}:Omit<SliceProps,'measure'> & ChartSettings & {
  onDetails:()=>void;explore:()=>void;focus:number;setFocus:(v:number)=>void;
}) {
  const [region,setRegion] = useState(model.date ? model.region : model.product);
  const [product,setProduct] = useState(model.product);
  const measure = model.measures[focus] ?? model.measures[0];
  const showGain = model.gain && measure.column !== model.gain.column;
  const showDistribution = model.groups.length > 1 || (model.date && model.category);
  const showRanking = model.groups.length > (model.date ? 1 : 2);
  return <>
    <Metrics {...{rows,model,onDetails}}/>
    {!!model.additional.length && <div className="surface extra-metrics">
      {model.additional.map(m=><button key={m.name} title={m.detail} onClick={onDetails}>
        <span>{m.name}</span><b>{display(m,m.calc(rows))}</b>
      </button>)}
    </div>}
    <div className={'charts'+(!showDistribution?' solo':'')}>
      <Trend {...{rows,model,measure,setFocus,charts,updateCharts}}/>
      {showDistribution && <Distribution {...{rows,model,measure,onFilter,charts,updateCharts}}/>}
    </div>
    {model.groups.length>0 && <div className={showRanking?"charts lower":"charts solo"}>
      {showRanking && <section className="surface chart-panel"><div className="panel-heading"><h2>{measure.name} by</h2>
        <Choice title="Ranking field" options={model.groups} value={region} onChange={setRegion}/>
        <ChartPicker title="Ranking chart" options={['Bars','Dots'] as const} value={charts.ranking??'Bars'} onChange={ranking=>updateCharts({ranking})}/>
        </div>
        <Ranking kind={charts.ranking} {...{rows,measure,onFilter,dimension:region}}/>
      </section>}
      <section className="surface chart-panel leaders"><div className="panel-heading">
        <h2>Top performers</h2><Choice title="Table field" options={model.groups} value={product} onChange={setProduct}/>
      </div><div className="table-wrap"><table><thead><tr><th>#</th><th>{label(product)}</th>{measure.name!=='Rows' && <th>Rows</th>}<th>{measure.name}</th>{showGain && <th>{model.gain!.name}</th>}</tr></thead>
        <tbody>{breakdown(rows,product,measure).slice(0,5).map((v,i)=><tr key={v.name}>
          <td>{i+1}</td><td><button onClick={()=>onFilter(product,v.name)}>{v.name || 'Blank'}</button></td>
          {measure.name!=='Rows' && <td>{count(v.rows)}</td>}<td>{display(measure,v.amount)}</td>{showGain && <td>{display(model.gain!,model.gain!.calc(v.records))}</td>}
        </tr>)}</tbody></table></div></section>
    </div>}
    <div className="report-bottom">
      <span><Layers/>Chart metric <Choice title="Chart metric" options={model.measures.map(m=>m.name)} value={measure.name} onChange={name=>setFocus(model.measures.findIndex(m=>m.name===name))}/></span>
      <button onClick={onDetails}><CircleHelp/> KPI details</button>
      <button onClick={explore}><Table2/> Explore {compact(rows.length)} rows <ArrowRight/></button>
    </div>
  </>;
}
