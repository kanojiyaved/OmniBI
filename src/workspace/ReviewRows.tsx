import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import type { Dataset } from '../types';
import type { Review } from '../core/model/validation';
import { count, valueText } from './analytics';

export function ReviewRows({ds, review}:{ds:Dataset;review:Review}) {
  const [reason,setReason]=useState('');
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(0);
  const [error,setError]=useState('');
  const raw=ds.rawRows??ds.data;
  const fields=ds.sourceColumns??ds.columns;
  const {findings,transaction}=review;
  const reasons=useMemo(()=>{
    const counts=new Map<string,number>();
    for (const finding of findings) for(const key of finding.reasons) counts.set(key,(counts.get(key)??0)+1);
    return [...counts].sort((a,b)=>b[1]-a[1]);
  },[findings]);
  const matches=useMemo(()=>{
    const search=query.trim().toLowerCase();
    const filtered=findings.filter(f=>(!reason || f.reasons.includes(reason)) &&
      (!search || String(transaction?raw[f.index][transaction]:f.index+1).toLowerCase().includes(search)));
    if (transaction) filtered.sort((a,b)=>String(raw[a.index][transaction]).localeCompare(String(raw[b.index][transaction])));
    return filtered;
  },[findings,query,reason,raw,transaction]);
  const columns=transaction?[transaction,...fields.filter(c=>c!==transaction)]:fields;
  const limit=6, start=page*limit;
  async function exportReview(){
    try {
      const {downloadBlob,exportToCSV,sanitizeFilename}=await import('../core/export/exportEngine');
      const meta=['Source record','Dashboard inclusion','Review reasons'].map(name=>{
        while (fields.includes(name)) name='_'+name;
        return name;
      });
      const rows=matches.map(f=>({...raw[f.index],[meta[0]]:f.index+1,
        [meta[1]]:f.included?'Included':'Excluded',[meta[2]]:f.reasons.join(' | ')}));
      downloadBlob(exportToCSV(rows,[...meta,...columns]),sanitizeFilename(ds.name+'-review','csv'));
    } catch { setError('The review download failed. Try selecting a single issue.'); }
  }
  return <details className="review-rows">
    <summary>Review {count(findings.length)} flagged records</summary>
    <p className="muted">Original values before cleanup. Records can have several issues. The CSV includes all source fields for the current selection.</p>
    <div className="review-actions">
      <select aria-label="Review reason" value={reason} onChange={e=>{setPage(0);setReason(e.target.value);}}>
        <option value="">All issues</option>
        {reasons.map(([name,n])=><option key={name} value={name}>{name} ({count(n)})</option>)}
      </select>
      <input aria-label="Find flagged records" placeholder={transaction?'Transaction ID':'Source record'} value={query} onChange={e=>{setPage(0);setQuery(e.target.value);}}/>
      <button className="btn" disabled={!matches.length} onClick={exportReview}><Download/> Review CSV</button>
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="table-wrap preview"><table><thead><tr><th>Record</th><th>In KPIs</th>
      {transaction && <th>{transaction}</th>}<th>Review reasons</th>
      {columns.filter(c=>c!==transaction).map(c=><th key={c}>{c}</th>)}
    </tr></thead><tbody>{matches.slice(start,start+limit).map(f=><tr key={f.index}>
      <td>{f.index+1}</td><td>{f.included?'Yes':'No'}</td>
      {transaction && <td>{valueText(raw[f.index][transaction])}</td>}
      <td className="review-reasons">{f.reasons.join(' · ')}{f.eligible && <small>Only version passing the other checks</small>}</td>
      {columns.filter(c=>c!==transaction).map(c=><td key={c}>{valueText(raw[f.index][c])}</td>)}
    </tr>)}</tbody></table></div>
    <div className="review-pages"><small>{matches.length ? `${count(start+1)}–${count(Math.min(start+limit,matches.length))} of ${count(matches.length)}`:'No matching records'}</small>
      <button disabled={!page} onClick={()=>setPage(page-1)}>Previous</button>
      <button disabled={start+limit>=matches.length} onClick={()=>setPage(page+1)}>Next</button>
    </div>
  </details>;
}
