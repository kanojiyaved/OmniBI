import { useMemo, useRef, useState } from 'react';
import { ArrowDownUp, ArrowRight, Calendar, Check, ChevronLeft, ChevronRight, Columns3, FileSpreadsheet, FileUp, Hash, Plus, RotateCcw, Search, Sparkles, Type, Undo2, WandSparkles } from 'lucide-react';
import type { Dataset } from '../types';
import { ReviewRows } from './ReviewRows';
import { applyPrepared, clean, CleaningPlan, defaults, original, prepare, Row } from '../core/model/prepare';
import { compileFormula, fromPrompt, functions } from '../core/model/formula';
import { parseUploadedFile } from '../core/parser/universalParser';
import { createDataset, createSampleDataset } from '../core/parser/createDataset';
import { SAMPLE_DATASETS } from '../data/sampleDatasets';
import { numericValue } from '../core/metrics/metricEngine';
import { count, valueText, Model } from './analytics';

export const errorText = (err: unknown) => err instanceof Error ? err.message : 'Unable to process the data.';
type Save = (dataset: Dataset) => void;

function Preview({columns,rows}: {columns:string[];rows:Row[]}) {
  return <div className="table-wrap preview"><table><thead><tr>{columns.map(c=><th key={c}>{c}</th>)}</tr></thead><tbody>
    {rows.slice(0,5).map((r,i)=><tr key={i}>{columns.map(c=><td key={c} title={String(r[c]??'')}>{valueText(r[c])}</td>)}</tr>)}
  </tbody></table></div>;
}

export function Preparation({ds,save,importing=false,back}:{ds:Dataset;save:Save;importing?:boolean;back?:()=>void}) {
  const [plan,setPlan] = useState<CleaningPlan>({...defaults,...ds.cleaningPlan});
  const [error,setError] = useState('');
  const preview=useMemo(()=>clean(ds,plan),[ds,plan]);
  const {data,fields,counts,review}=preview;
  const eligible=review.findings.filter(f=>f.eligible).length;
  const total = ds.rawRows?.length ?? ds.rowCount;
  const options = [
    ['trim','Trim extra spaces',counts.trimmed,'cells'],
    ['empty','Remove empty rows',counts.empty,'rows'],
    ['duplicates','Remove duplicate rows',counts.duplicates,'repeats'],
  ] as const;
  function apply(next:CleaningPlan) {
    try { save(next===plan ? applyPrepared(ds,plan,preview) : prepare(ds,next)); } catch(err){ setError(errorText(err)); }
  }
  return <div className="flow">
    <div className="summary-band">
      <span><b>{count(total)}</b>Source rows</span><ArrowRight/>
      <span><b>{count(data.length)}</b>Prepared rows</span>
      <span><b>{count(total-data.length)}</b>Excluded</span>
      <span><b>{fields.length}</b>Source columns</span>
    </div>
    <div className="clean-options">
      {options.map(([key,title,num,unit])=><label key={key}><input type="checkbox" checked={plan[key]} onChange={()=>setPlan({...plan,[key]:!plan[key]})}/>
        {title}<small>{count(num)} {num===1?unit.slice(0,-1):unit}</small></label>)}
      <label><input type="checkbox" checked={plan.markers??true} onChange={()=>setPlan({...plan,markers:!(plan.markers??true)})}/>
        Treat NA, None, Unknown and "-" as missing<small>{count(counts.placeholders)} text markers total</small></label>
      <label className="missing"><span>Missing values <small>{count(counts.missing)} in {count(counts.incomplete)} {counts.incomplete===1?"row":"rows"}</small></span>
        <select aria-label="Missing values" value={plan.missing} onChange={e=>setPlan({...plan,missing:e.target.value as CleaningPlan['missing']})}>
          <option value="remove">Remove incomplete rows</option>
          <option value="fill">Fill with median or “Unknown”</option>
          <option value="keep">Keep missing values</option>
        </select></label>
      <label><input type="checkbox" checked={plan.normalize??true} onChange={()=>setPlan({...plan,normalize:!(plan.normalize??true)})}/>
        Standardize dates, flags, labels and units<small>{count(review.normalized)} cells</small></label>
      {(plan.normalize || plan.hold) && fields.some(c=>/date/i.test(c)) && <label className="missing">Date order
        <select aria-label="Date order" value={plan.dateOrder??'auto'} onChange={e=>setPlan({...plan,dateOrder:e.target.value as CleaningPlan['dateOrder']})}>
          <option value="auto">Auto · DD/MM/YYYY and MM-DD-YYYY</option>
          <option value="dmy">Day first</option><option value="mdy">Month first</option>
        </select></label>}
    </div>
    {review.findings.length>0 && <div className="review-box">
      <div className="review-heading"><strong>{count(counts.held)} held for review</strong>
        {!!review.conflicts && <span>{count(review.conflicts)} conflicting IDs</span>}</div>
      <p>{review.retail?'Checks cover extreme values, dates, labels, geography, valid ranges and sales arithmetic. ':'Check flagged values before sharing totals. '}
        {review.conflicts>0 && 'All versions of a conflict are held by default.'}</p>
      <label><input type="checkbox" checked={!!plan.hold} onChange={()=>setPlan({...plan,hold:!plan.hold,reconcile:false})}/>Exclude flagged records from KPIs and exports</label>
      {plan.hold && eligible>0 && <label><input type="checkbox" checked={!!plan.reconcile} onChange={()=>setPlan({...plan,reconcile:!plan.reconcile})}/>
        Accept the only complete version that passes other checks for {count(eligible)} IDs</label>}
      {!plan.hold && <strong>Including flagged records can distort totals.</strong>}
      <ReviewRows key={JSON.stringify(plan)} ds={ds} review={review}/>
    </div>}
    {!importing && <button className="reset-cleaning" onClick={()=>setPlan(defaults)}>Use recommended settings</button>}
    <div><div className="section-label">Source preview after cleanup</div>
      {data.length ? <Preview rows={data} columns={fields}/> : <p role="alert" className="warning">No rows would remain. Review the cleanup settings above.</p>}
    </div>
    <p className="muted">Blank cells, NULL, N/A and NaN count as missing. Data prep keeps your original rows. Calculations run after cleanup.</p>
    {error && <p role="alert" className="warning">{error}</p>}
    <div className="actions">
      {back ? <button className="btn" onClick={back}><ChevronLeft/> Back</button> :
        <button className="btn" onClick={()=>{setPlan(original); apply(original);}}><RotateCcw/> Restore source rows</button>}
      <button className="btn primary" disabled={!data.length} onClick={()=>apply(plan)}>{importing?'Create dashboard':'Apply changes'}<ArrowRight/></button>
    </div>
  </div>;
}

export function Importer({save}:{save:Save}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [file,setFile] = useState<File>();
  const [dataset,setDataset] = useState<Dataset>();
  const [error,setError] = useState('');
  const [drag,setDrag] = useState(false);
  const [sheets,setSheets] = useState<string[]>([]);
  const [sheet,setSheet] = useState('');
  const [loading,setLoading] = useState(false);
  const [warnings,setWarnings] = useState<string[]>([]);
  const request = useRef(0);
  async function load(f:File, selected?:string) {
    const current = ++request.current;
    setFile(f); setLoading(true); setDataset(undefined); setError(''); setWarnings([]);
    if (!selected) { setSheet(''); setSheets([]); }
    try {
      const parsed = await parseUploadedFile(f,selected);
      if (request.current !== current) return;
      setSheets(parsed.sheetNames); setSheet(parsed.activeSheet ?? '');
      setWarnings(parsed.parseResult.errors);
      setDataset(createDataset(parsed));
    } catch(err) { if (current===request.current) setError(errorText(err)); }
    finally { if (current===request.current) setLoading(false); }
  }
  return <div className="flow">
    {file && <div className="file-row"><FileSpreadsheet/><b className="truncate">{file.name}</b>
      {sheets.length>1 && <select disabled={loading} aria-label="Worksheet" value={sheet} onChange={e=>load(file,e.target.value)}>
        {sheets.map(name=><option key={name}>{name}</option>)}</select>}</div>}
    {error && <p role="alert" className="warning">{error}</p>}
    {warnings.length>0 && <p className="warning">{warnings.length} parsing warnings. Review the preview before importing. {warnings[0]}</p>}
    {loading ? <p role="status">Reading the file and profiling columns…</p> : dataset ?
      <Preparation key={dataset.id} ds={dataset} save={save} importing back={()=>{setDataset(undefined);setFile(undefined);setWarnings([]);}}/> :
      <>
        <input hidden ref={fileInput} type="file" accept=".csv,.tsv,.xlsx,.xls" onChange={e=>{const f=e.target.files?.[0]; if(f) load(f); e.target.value='';}}/>
        <button className={'drop-zone'+(drag?' dragging':'')} onDragOver={e=>{e.preventDefault();setDrag(true);}} onDragLeave={()=>setDrag(false)}
          onDrop={e=>{e.preventDefault();setDrag(false);if(e.dataTransfer.files[0])load(e.dataTransfer.files[0]);}}
          onClick={()=>fileInput.current?.click()}>
          <FileUp/><b>Drop a spreadsheet here</b><span>Excel, CSV or TSV · Up to 50 MB per file</span><strong className="btn primary">Browse files</strong>
        </button>
        <p className="muted">Your file is processed in this browser. Review cleanup and choose a worksheet before creating the dashboard.</p>
        <details className="samples"><summary>Try a sample dataset</summary><div>
          {SAMPLE_DATASETS.map(s=><button key={s.id} onClick={()=>{setWarnings([]);setError('');setFile(undefined);setDataset({...createSampleDataset(s),sample:true});}}>{s.name}<ArrowRight/></button>)}
        </div></details>
      </>}
  </div>;
}

export function Explorer({ds,rows,model,add,undo}: {ds:Dataset;rows:Row[];model:Model;add:()=>void;undo:()=>void}) {
  const [search,setSearch] = useState('');
  const [page,setPage] = useState(0);
  const [order,setOrder] = useState({column:'',direction:1});
  const [size,setSize] = useState(20);
  const selected = useMemo(()=>{
    const text = search.trim().toLowerCase();
    const filtered = text ? rows.filter(r=>ds.columns.some(c=>String(r[c]??'').toLowerCase().includes(text))) : rows;
    const {column:c,direction:d}=order;
    if(!c) return filtered;
    const numeric = model.numbers.includes(c);
    return [...filtered].sort((a,b)=> d * (numeric ?
      (numericValue(a[c])||0)-(numericValue(b[c])||0) :
      String(a[c]??'').localeCompare(String(b[c]??''),undefined,{numeric:true})));
  },[ds,rows,order,model,search]);
  const pages = Math.max(1,Math.ceil(selected.length/size));
  const current = Math.min(page,pages-1);
  const latest = ds.formulas?.[ds.formulas.length-1];
  const fields = [...ds.columns].sort((a,b)=>Number(b===latest?.name)-Number(a===latest?.name));
  return <section className="surface explorer">
    <div className="table-tools">
      <label className="search-box"><Search/><input placeholder="Search all columns" value={search} onChange={e=>{setPage(0);setSearch(e.target.value);}}/></label>
      <span className="muted">{count(selected.length)} rows · {ds.columnCount} columns</span>
      <button className="btn primary" onClick={add}><Plus/>New column</button>
    </div>
    {latest && <div className="formula-bar"><span>ƒx</span><code>{latest.name} = {latest.expression}</code><button onClick={undo}><Undo2/> Undo column</button></div>}
    <div className="table-wrap grid-wrap"><table><thead><tr><th>#</th>{fields.map(c=>{
      const Icon = model.numbers.includes(c)?Hash:ds.profiles[c]?.inferredType==='date'?Calendar:Type;
      return <th key={c} className={c===latest?.name?'created':''}><button onClick={()=>{setOrder({column:c,direction:order.column===c?-order.direction:1});setPage(0);}}>
        <Icon/>{c}{order.column===c ? (order.direction===1?' ↑':' ↓') : <ArrowDownUp/>}</button></th>;
    })}</tr></thead><tbody>
      {selected.slice(current*size,(current+1)*size).map((r,i)=><tr key={i}><td>{current*size+i+1}</td>{fields.map(c=>
        <td key={c} title={String(r[c]??'')} className={c===latest?.name?'created':''}>{valueText(r[c])}</td>)}</tr>)}
    </tbody></table></div>
    {!selected.length && <p className="empty">No matching rows.</p>}
    <div className="pager"><select value={size} aria-label="Rows per page" onChange={e=>{setSize(+e.target.value);setPage(0);}}>
      {[20,50,100].map(n=><option key={n} value={n}>{n} rows</option>)}</select>
      <button className="btn" aria-label="Previous page" disabled={!current} onClick={()=>setPage(current-1)}><ChevronLeft/></button>
      {current+1} of {pages}
      <button className="btn" aria-label="Next page" disabled={current+1>=pages} onClick={()=>setPage(current+1)}><ChevronRight/></button>
    </div>
  </section>;
}

export function NewColumn({ds,model,save}:{ds:Dataset;model:Model;save:Save}) {
  const [prompt,setPrompt] = useState('');
  const [name,setName] = useState('');
  const [expression,setExpression] = useState('');
  const [error,setError] = useState('');
  const editor = useRef<HTMLTextAreaElement>(null);
  const [a,b] = model.numbers;
  const ideas = [
    ...(model.numbers.some(c=>/^((total|net)[ _]?)?(revenue|sales)([ _]?(inr|usd|gbp|eur))?$/i.test(c)) && (model.gain || model.numbers.some(c=>/^(cost|profit|cogs|expenses)$/i.test(c))) ? ['Calculate profit margin'] : []),
    ...(a && b ? [`Subtract ${b} from ${a}`] : []),
    ...(model.date ? [`Year of ${model.date}`] : []),
    ...(a ? [`If ${a} is above 500, "High" else "Low"`] : []),
    ...(model.groups[0] ? [`Uppercase ${model.groups[0]}`] : []),
  ].slice(0,3);
  function generate(text:string) {
    setPrompt(text);
    try {
      const generated=fromPrompt(text,ds.columns);
      setName(generated.name);setExpression(generated.expression);setError('');
    } catch(err) { setError(errorText(err));setExpression(''); }
  }
  const preview = useMemo(()=>{
    if(!expression.trim()) return null;
    try {
      const evaluate=compileFormula(expression,ds.columns);
      const used=ds.columns.filter(c=>expression.toLowerCase().includes(`[${c.toLowerCase()}]`));
      const target=name.trim() || 'Result';
      const values = ds.data.slice(0,5).map(r=>({...r,[target]:evaluate(r)}));
      return {values,columns:[...used.filter(c=>c!==target).slice(0,4),target]};
    } catch(err) { return {error:errorText(err)}; }
  },[expression,name,ds]);
  const duplicate=ds.columns.some(c=>c.toLowerCase()===name.trim().toLowerCase());
  return <div className="flow">
    <div><label className="section-label" htmlFor="prompt"><Sparkles/> Describe your calculation</label>
      <div className="prompt-row"><input id="prompt" placeholder={ideas[0]??'Describe a calculation'} value={prompt} onChange={e=>setPrompt(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')generate(prompt);}}/>
        <button className="btn" disabled={!prompt.trim()} onClick={()=>generate(prompt)}><WandSparkles/> Generate</button></div>
      <div className="pills">{ideas.map(text=><button key={text} onClick={()=>generate(text)}>{text}</button>)}</div></div>
    <label className="field">Column name<input value={name} placeholder="New column" onChange={e=>{setName(e.target.value);setError('');}}/></label>
    <label className="field">DAX expression<textarea ref={editor} rows={2} value={expression} placeholder="DIVIDE([Profit], [Revenue]) * 100" onChange={e=>{setExpression(e.target.value);setError('');}}/></label>
    <div><div className="section-label"><Columns3/>Insert a column</div><div className="pills fields">
      {ds.columns.map(c=><button key={c} onClick={()=>{
        const area=editor.current!;
        const pos=area.selectionStart, ref=`[${c}]`;
        setExpression(expression.slice(0,pos)+ref+expression.slice(area.selectionEnd)); setError('');
        requestAnimationFrame(()=>{area.focus();area.setSelectionRange(pos+ref.length,pos+ref.length);});
      }}>{c}</button>)}</div></div>
    <details className="muted"><summary>Supported row-level DAX</summary>Use arithmetic, comparisons, double-quoted text, &amp; and these functions — {functions.join(', ')}. Calculations run locally for every row, including filtered-out records. Missing numbers and division by zero return blanks.</details>
    {(error||preview?.error||duplicate) && <p className="warning" role="alert">{error || preview?.error || 'This column already exists. Choose a new name.'}</p>}
    {preview?.values && <div><div className="section-label">Preview · first {preview.values.length} rows</div><Preview rows={preview.values} columns={preview.columns}/></div>}
    <div className="actions"><span className="muted">Applies to {count(ds.rowCount)} rows</span>
      <button className="btn primary" disabled={!preview?.values || !name.trim() || duplicate || !!error} onClick={()=>{
        try {save(prepare(ds,ds.cleaningPlan??original,[...(ds.formulas??[]),{name:name.trim(),expression}]));}
        catch(err){setError(errorText(err));}
      }}><Check/>Create column</button></div>
  </div>;
}
