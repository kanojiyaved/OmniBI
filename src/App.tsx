import { useEffect, useMemo, useState, useLayoutEffect, useRef } from 'react';
import { ArrowLeft, ArrowRight, CalendarDays, ChevronDown, Database, Download, Filter, Fullscreen, LayoutDashboard, Plus, SlidersHorizontal, Table2, Upload, WandSparkles, X } from 'lucide-react';
import { useAppStore } from './store/useAppStore';
import { Dataset } from './types';
import { retailDemo } from './data/retailDemo';
import { applyGlobalFilters, isFilterActive } from './core/filters/filterEngine';
import { original, prepare } from './core/model/prepare';
import { count, inspect, monthLabel } from './workspace/analytics';
import type { Charts } from './workspace/ChartPicker';
import { Dashboard } from './workspace/Dashboard';
import { Explorer, Importer, NewColumn, Preparation } from './workspace/DataTools';
import { DatasetList, Details, Dialog, ExportPanel, Filters } from './workspace/Controls';
import { detectTheme, themes, themeStyle } from './workspace/themes';
import { ThemePicker, useThemePreference } from './workspace/ThemePicker';
import { Backdrop } from './workspace/Backdrop';
import './workspace/workspace.css';
import './workspace/themes.css';

const panels = {
  theme:'Dashboard theme', import:'Import data', datasets:'Your datasets', filters:'Filter data', dates:'Date range',
  column:'New calculated column', export:'Export', details:'KPI details',
};
const views = [
  {key:'dashboard',name:'Dashboard',icon:LayoutDashboard},
  {key:'explorer',name:'Data explorer',icon:Table2},
  {key:'prep',name:'Data prep',icon:WandSparkles},
] as const;
type View = typeof views[number]['key'];

export function App() {
  const store = useAppStore();
  const sample = useMemo(retailDemo,[]);
  const ds = store.datasets.find(d=>d.id===store.activeDatasetId) ?? sample;
  const [view,setView] = useState<View>('dashboard');
  const detected = useMemo(()=>detectTheme(ds),[ds]);
  const [preference,chooseTheme] = useThemePreference(ds.id);
  const theme = view!=='dashboard' ? 'classic' : preference==='auto' ? detected : preference;
  const {icon:ThemeIcon,name:themeName} = themes[theme];
  const [modal,open] = useState<keyof typeof panels | null>(null);
  const [focus,setFocus] = useState(0);
  const [present,setPresent] = useState(false);
  const [chartTypes,setChartTypes] = useState<Record<string,Charts>>({});
  const nav = useRef<HTMLElement>(null);
  useLayoutEffect(()=>{
    const bar = nav.current;
    const activeTab = bar?.querySelector<HTMLElement>('[aria-current]');
    if (!bar || !activeTab) return;
    const position = () => {
      bar.style.setProperty('--tab-x',activeTab.offsetLeft+'px');
      bar.style.setProperty('--tab-width',activeTab.offsetWidth+'px');
    }
    position();
    const observer = new ResizeObserver(position);
    observer.observe(bar);
    observer.observe(activeTab);
    return ()=>observer.disconnect();
  },[view,present]);
  const [version,setVersion] = useState(0);
  const [notice,setNotice]=useState('');
  const model = useMemo(()=>inspect(ds),[ds]);
  const filters = store.filters;
  const rows = useMemo(()=>applyGlobalFilters(ds.data,filters,ds),[ds,filters]);
  const dateRange = filters.dateRange;
  const first = dateRange.start || model.days[0];
  const last = dateRange.end || model.days[model.days.length-1];
  const title = view==='dashboard' ? ds.id===sample.id?'Sales overview':ds.name : view==='explorer'?'Data explorer':'Data preparation';
  const active = isFilterActive(filters);
  const close=()=>open(null);
  function go(next:View) {setNotice('');setView(next); close(); document.documentElement.scrollTop=0;}
  function save(next:Dataset, destination:View) {
    if(store.datasets.some(d=>d.id===next.id)) store.replaceDataset(next.id,next);
    else store.addDataset(next);
    const error = useAppStore.getState().error;
    if(error) throw Error(error);
    const newest = next.formulas?.[next.formulas.length-1];
    const selected = destination==='explorer' && newest ? inspect(next).measures.findIndex(m=>m.column===newest.name) : 0;
    setFocus(Math.max(0,selected)); setVersion(n=>n+1); go(destination);
    const removed=(next.rawRows?.length ?? next.rowCount)-next.rowCount;
    setNotice(destination==='explorer' ? 'Calculated columns updated' :
      `${count(next.rowCount)} rows ready${removed?' · '+count(removed)+' removed':''}`);
  }
  useEffect(()=>{
    if(!notice) return;
    const timer=setTimeout(()=>setNotice(''),4000);
    return ()=>clearTimeout(timer);
  },[notice]);
  useEffect(()=>{
    function escape(e:KeyboardEvent) { if(e.key==='Escape' && !modal) setPresent(false); }
    window.addEventListener('keydown',escape);
    return ()=>window.removeEventListener('keydown',escape);
  },[modal]);
  const dateText = first && last ? dateRange.start || dateRange.end ? `${first} – ${last}` :
    first.slice(0,7)===last.slice(0,7) ? monthLabel(first.slice(0,7)) :
    monthLabel(first.slice(0,7), first.slice(0,4)===last.slice(0,4))+' – '+monthLabel(last.slice(0,7)) : 'All dates';
  return <div className={'bi'+(present?' presenting':'')} data-theme={theme} style={themeStyle(theme)}>
    {theme!=='classic' && <Backdrop theme={theme} key={theme}/>}
    {!present && <header className="topbar"><div className="frame bar-inner">
      <button className="wordmark" aria-label="OmniBI home" onClick={()=>go('dashboard')}>
        <svg viewBox="0 0 36 36" aria-hidden="true"><rect x="1" y="1" width="34" height="34" rx="10" fill="#087b62"/>
          <path d="M8 25V17L13 14V25Z" fill="#a5efd2"/><path d="M15.5 25V13L20.5 10V25Z" fill="#d7f9e9"/><path d="M23 25V9L28 6V25Z" fill="white"/>
        </svg>Omni<span>BI</span>
      </button>
      <nav ref={nav}>{views.map(({key,name,icon:Icon})=>
        <button key={key} aria-current={view===key?'page':undefined} onClick={()=>go(key)}><Icon/>{name}</button>)}</nav>
      <div className="bar-actions">
         {view==='dashboard' && <button className="btn formula-btn" aria-label="New column" title="New calculated column" onClick={()=>open('column')}><em aria-hidden="true">ƒx</em>New column</button>}
        <button className="btn primary" onClick={()=>open('import')}><Upload/>Import data</button>
      </div>
    </div></header>}
    <main className="frame canvas">
      <div className="report-header">
        <div className="report-name">
          {view==='dashboard' && <button className="theme-trigger" aria-label="Dashboard theme"
            title={`${themeName} · ${preference==='auto'?'Automatic':'Manual'}`}
            onClick={()=>open('theme')}><ThemeIcon/>{themeName}<ChevronDown/></button>}
          <div><h1>{title}</h1>{ds.sample && <span className="sample">Sample data</span>}</div>
          <div className="byline"><button title="Switch datasets" onClick={()=>open('datasets')}><Database/><span className="truncate">{ds.name}</span><ChevronDown/></button>
            <span className="separator">·</span>{count(view==='prep'?ds.rowCount:rows.length)}{active && view!=='prep'?' of '+count(ds.rowCount):''} rows
            <span className="separator">·</span>{ds.columnCount} columns
          </div>
        </div>
        <div className="tools">
          {present ? <button className="btn" onClick={()=>setPresent(false)}><ArrowLeft/>Exit presentation</button> : view!=='prep' ? <>
            {model.date && <button className="btn date-button" onClick={()=>open('dates')}><CalendarDays/>{dateText}<ChevronDown/></button>}
            <button className={'btn'+(active?' chosen':'')} onClick={()=>open('filters')}><SlidersHorizontal/>Filters</button>
            <button className="btn" onClick={()=>open('export')}><Download/>Export</button>
            {view==='dashboard' && <button className="btn" title="Presentation mode" aria-label="Presentation mode" onClick={()=>setPresent(true)}><Fullscreen/></button>}
          </> : <button className="btn" onClick={()=>go('explorer')}><Table2/>Explore data <ArrowRight/></button>}
        </div>
      </div>
      {view!=='prep' && ds.cleaningPlan && !ds.reviewSummary &&
        <button className="review-status" onClick={()=>go('prep')}><WandSparkles/>Recheck saved data in Data prep<ArrowRight/></button>}
      {view!=='prep' && ds.reviewSummary && (ds.reviewSummary.flagged>0 || ds.cleaningPlan?.normalize===false) &&
        <button className="review-status" onClick={()=>go('prep')}><WandSparkles/>
          {ds.reviewSummary.flagged ? `${ds.cleaningPlan?.hold ? count(ds.reviewSummary.held)+' held for review' : count(ds.reviewSummary.flagged)+' flagged · review holds off'} · ${count(ds.reviewSummary.conflicts)} conflicting IDs` : 'Source view · Standardization off'}<ArrowRight/></button>}
      {active && view!=='prep' && <div className="active-filters"><Filter/>
        {Object.entries(filters.categoricalFilters).map(([col,values])=><button key={col} onClick={()=>store.setCategoricalFilter(col,[])}>{col} · {values.join(', ') || 'Blank'}<X/></button>)}
        {(dateRange.start || dateRange.end) && <button onClick={()=>store.setDateRangeFilter(null,null)}>{dateText}<X/></button>}
        <button onClick={store.resetFilters}>Clear all</button></div>}
      {view==='dashboard' && (rows.length ? <Dashboard key={ds.id+version} rows={rows} model={model} focus={focus} setFocus={setFocus}
        charts={chartTypes[ds.id] ?? {}} updateCharts={next=>setChartTypes(prev=>({...prev,[ds.id]:{...prev[ds.id],...next}}))}
        onDetails={()=>open('details')} onFilter={(c,v)=>store.setCategoricalFilter(c,filters.categoricalFilters[c]?.includes(v)?[]:[v])}
        explore={()=>go('explorer')}/> : <section className="surface empty"><Filter/><h2>No matching rows</h2><button className="btn" onClick={store.resetFilters}>Clear filters</button></section>)}
      {view==='explorer' && <Explorer key={ds.id+version} ds={ds} rows={rows} model={model} add={()=>open('column')}
        undo={()=>save(prepare(ds,ds.cleaningPlan??original,ds.formulas?.slice(0,-1)),'explorer')}/>}
      {view==='prep' && <div className="prep-layout">
        <section className="surface prep-card"><h2>Clean your data</h2><p className="muted">Review all source rows before updating your dashboard.</p>
          <Preparation key={ds.id} ds={ds} save={d=>save(d,'dashboard')}/></section>
        <aside className="surface prep-card">
          <h2>Current data profile</h2><p className="muted">Across all {count(ds.rowCount)} rows</p>
          <div className="quality"><b>{ds.quality.overallScore}<small>/100</small></b><span>Quality score</span></div>
          <div className="audit"><span>Missing cells</span><b>{count(ds.quality.missingCellsCount)}</b></div>
          <div className="audit"><span>Duplicate rows</span><b>{count(ds.quality.duplicateRowsCount)}</b></div>
          <div className="audit"><span>Potential outliers</span><b>{count(Object.values(ds.profiles).reduce((n,p)=>n+(p.outlierCount??0),0))}</b></div>
          <div className="profile-fields">{ds.columns.map(c=><div key={c}><span className="truncate" title={c}>{c}</span><small>{ds.profiles[c]?.inferredType} · {ds.profiles[c]?.nullCount} missing</small></div>)}</div>
          <button className="btn" onClick={()=>open('column')}><Plus/>New column</button>
        </aside></div>}
    </main>
    {notice && <button className="notice" role="status" onClick={()=>setNotice('')}>{notice}<X/></button>}
    {modal && <Dialog title={panels[modal]} close={close} wide={modal==='import'||modal==='column'}>
      {modal==='theme' && <ThemePicker detected={detected} preference={preference} choose={value=>{chooseTheme(value);close();}}/>}
      {modal==='import' && <Importer save={d=>save(d,'dashboard')}/>}
      {modal==='column' && <NewColumn ds={ds} model={model} save={d=>save(d,'explorer')}/>}
      {modal==='datasets' && <DatasetList ds={ds} sample={sample} done={()=>{setFocus(0);go('dashboard');}} importData={()=>open('import')}/>}
      {modal==='details' && <Details rows={rows} model={model} choose={i=>{setFocus(i);close();}}/>}
      {(modal==='dates'||modal==='filters') && <Filters ds={ds} model={model} datesOnly={modal==='dates'} done={f=>{store.updateFilter(()=>f);close();}}/>}
      {modal==='export' && <ExportPanel ds={ds} model={model} rows={rows} close={close}/>}
    </Dialog>}
  </div>;
}
export default App;
