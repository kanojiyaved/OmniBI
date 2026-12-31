import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, Database, FileSpreadsheet, FileText, Printer, Trash2, X } from 'lucide-react';
import { Dataset, GlobalFilterState, StorageMetadata } from '../types';
import { useAppStore } from '../store/useAppStore';
import { listStoredDatasets, loadDatasetFromStorage } from '../core/storage/indexedDbStorage';
import { filterDatasetsForUser } from '../core/security/authManager';
import { count, display, Model, dashboardKPIs } from './analytics';
import { Row } from '../core/model/prepare';
import { errorText } from './DataTools';

export function Dialog({title,close,children,wide=false}:{title:string;close:()=>void;children:React.ReactNode;wide?:boolean}) {
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal?.();
    if(!el.open) el.setAttribute('open','');
    const old=document.body.style.overflow;
    document.body.style.overflow='hidden';
    return ()=>{el.close?.();document.body.style.overflow=old;};
  },[]);
  return <dialog aria-label={title} className={'window'+(wide?' wide':'')} ref={dialog} onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===dialog.current)close();}}>
    <div><header><h2>{title}</h2><button aria-label="Close" className="icon-button" onClick={close}><X/></button></header>
    <div className="window-body">{children}</div></div>
  </dialog>;
}

export function Filters({ds,model,datesOnly,done}:{ds:Dataset;model:Model;datesOnly:boolean;done:(filters:GlobalFilterState)=>void}) {
  const store=useAppStore();
  const [draft,setDraft]=useState(store.filters);
  const [field,setField]=useState(model.category ?? ds.columns[0]);
  const [query,setQuery]=useState('');
  const choices=useMemo(()=>[...new Set(ds.data.map(r=>String(r[field]??'')))].sort(),[ds,field]);
  const selected=draft.categoricalFilters[field]??[];
  const {start,end}=draft.dateRange;
  const first=model.days[0],last=model.days[model.days.length-1];
  const invalid=!!(start && end && start>end);
  return <div className="flow">
    {!!model.date && <div><div className="section-label">{model.date}</div>
      <div className="pair">{(['start','end'] as const).map(key=><label key={key} className="field">{key==='start'?'From':'To'}
        <input type="date" min={first} max={last} value={draft.dateRange[key]??''} onChange={e=>setDraft({...draft,dateRange:{...draft.dateRange,[key]:e.target.value||null}})}/></label>)}</div>
      <div className="pills">{[0,1,3,6,12].map(n=><button key={n} onClick={()=>{
        const d=new Date(last+'T00:00:00Z'); d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+1-n);
        const from=d.toISOString().slice(0,10);
        setDraft({...draft,dateRange:{start:n?(from<first?first:from):null,end:n?last:null}});
      }}>{n===0?'All dates':n===1?'Latest month':`Last ${n} months`}</button>)}</div>
      {invalid && <p role="alert" className="warning">Choose an end date on or after the start.</p>}
    </div>}
    {!datesOnly && <>
      <div className="pair"><label className="field">Column<select value={field} onChange={e=>{setQuery('');setField(e.target.value);}}>{ds.columns.map(c=><option key={c}>{c}</option>)}</select></label>
        <label className="field">Find values<input placeholder="Search" value={query} onChange={e=>setQuery(e.target.value)}/></label></div>
      <div className="value-list">{choices.filter(v=>v.toLowerCase().includes(query.toLowerCase())).slice(0,200).map(v=>
        <label key={v}><input type="checkbox" checked={selected.includes(v)} onChange={()=>{
          const cats={...draft.categoricalFilters};
          const next=selected.includes(v)?selected.filter(item=>item!==v):[...selected,v];
          if(next.length) cats[field]=next;else delete cats[field];
          setDraft({...draft,categoricalFilters:cats});
        }}/>{v||'Blank'}</label>)}</div>
      <small>{selected.length ? `${selected.length} selected` : 'All values'} · {count(choices.length)} unique{choices.length>200?' · Search to narrow the first 200 matches':''}</small>
    </>}
    <div className="actions"><button className="btn" onClick={()=>done(datesOnly?{...draft,dateRange:{start:null,end:null}}:useAppStore.getInitialState().filters)}>Clear {datesOnly?'dates':'all'}</button>
      <button className="btn primary" disabled={invalid} onClick={()=>done(draft)}><Check/>Apply filters</button></div>
  </div>;
}

export function DatasetList({ds,sample,done,importData}:{ds:Dataset;sample:Dataset;done:()=>void;importData:()=>void}) {
  const store=useAppStore();
  const [saved,setSaved]=useState<StorageMetadata[]>([]);
  const [error,setError]=useState('');
  const [confirm,ask]=useState('');
  useEffect(()=>{listStoredDatasets().then(setSaved).catch(()=>setError('Saved datasets are unavailable.'));},[]);
  const entries=new Map<string,{name:string;rowCount:number}>();
  for(const item of saved) entries.set(item.datasetId,{name:item.datasetName,rowCount:item.rowCount});
  if (!entries.has(sample.id)) entries.set(sample.id,sample);
  for(const item of store.datasets) entries.set(item.id,item);
  async function select(id:string) {
    if (id===ds.id) {done();return;}
    if(store.datasets.some(d=>d.id===id)) store.setActiveDatasetId(id);
    else {
      const loaded=await loadDatasetFromStorage(id);
      if(loaded && filterDatasetsForUser([loaded],store.currentUser).length) {
        store.setDatasets([...store.datasets,loaded]);store.setActiveDatasetId(id);
      } else if(id===sample.id) store.addDataset(sample);
      else { setError('This dataset could not be opened.');return; }
    }
    done();
  }
  return <div className="flow">
    <div className="list">{[...entries].map(([id,item])=><div key={id} className="file-row">
      <button className="open-file" onClick={()=>select(id)}><Database/><span className="truncate">{item.name}</span><small>{count(item.rowCount)} rows</small>{ds.id===id && <Check/>}</button>
      {id!==sample.id && (confirm===id?<button className="danger" onClick={()=>{
        store.deleteDataset(id);setSaved(saved.filter(m=>m.datasetId!==id));ask('');
      }}>Remove from browser?</button>:<button className="icon-button" aria-label={'Remove '+item.name} onClick={()=>ask(id)}><Trash2/></button>)}
    </div>)}</div>
    {error && <p className="warning">{error}</p>}
    <button className="btn primary" onClick={importData}>Import another dataset <ArrowRight/></button>
  </div>;
}

export function ExportPanel({ds,rows,model,close}:{ds:Dataset;rows:Row[];model:Model;close:()=>void}) {
  const [error,setError]=useState('');
  const [working,setWorking]=useState(false);
  async function download(kind:'csv'|'xlsx'){
    setWorking(true);
    try{
      const {downloadBlob,exportToCSV,exportToExcel,sanitizeFilename}=await import('../core/export/exportEngine');
      const blob=kind==='csv'? exportToCSV(rows,ds.columns):exportToExcel(rows,dashboardKPIs(model,rows),ds,{excelSheets:{includeData:true,includeKPIs:true,includeProfiling:false}});
      downloadBlob(blob,sanitizeFilename(ds.name,kind));close();
    }catch(err){setError(errorText(err));setWorking(false);}
  }
  return <div className="flow">
    <p className="muted">Export {count(rows.length)} rows from {ds.name}, including dashboard filters and calculated columns.</p>
    <div className="list">
      <button disabled={working || !rows.length} onClick={()=>download('xlsx')}><FileSpreadsheet/> Excel workbook with KPI summary <ArrowRight/></button>
      <button disabled={working || !rows.length} onClick={()=>download('csv')}><FileText/> CSV data <ArrowRight/></button>
      <button onClick={()=>{close();requestAnimationFrame(()=>window.print());}}><Printer/> Print or save page as PDF <ArrowRight/></button>
    </div>{error && <p className="warning">{error}</p>}
  </div>;
}

export function Details({model,rows,choose}:{model:Model;rows:Row[];choose:(i:number)=>void}) {
  return <div className="flow"><p className="muted">KPIs use all {count(rows.length)} visible records. Arrows compare the latest month in view with its previous calendar month.</p>
    <div className="list">{model.indicators.map((m,i)=><div key={i} className="audit"><span><strong>{m.name}</strong><small>{m.detail}</small></span><b>{display(m,m.calc(rows))}</b></div>)}</div>
    <div className="section-label">Change the chart metric</div><div className="pills">{model.measures.map((m,i)=><button key={i} onClick={()=>choose(i)}>{m.name}</button>)}</div>
  </div>;
}
